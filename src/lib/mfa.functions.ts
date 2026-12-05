import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { ErrorCode, fail } from "@/lib/server-errors";
import { deny } from "@/lib/deny";
import { correlationIdOf } from "@/lib/correlation";

/**
 * MFA lives in Supabase Auth (native TOTP factors, AAL2 assurance level), so
 * no TOTP secret is ever stored in our own schema. These functions exist for
 * the parts the browser must not be trusted with:
 *   - mirroring the verified factor state onto `profiles.mfa_enabled`
 *   - issuing / redeeming recovery codes
 *   - creating an exam attempt only after a real MFA challenge
 */

const CODE_COUNT = 8;

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function newCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(5));
  const raw = Array.from(bytes)
    .map((b) => b.toString(36).padStart(2, "0"))
    .join("")
    .toUpperCase()
    .slice(0, 10);
  return `${raw.slice(0, 5)}-${raw.slice(5, 10)}`;
}

async function verifiedFactorIds(userId: string): Promise<string[]> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.auth.admin.mfa.listFactors({ userId });
  if (error) fail(ErrorCode.INTERNAL, error);
  return (data?.factors ?? []).filter((f) => f.status === "verified").map((f) => f.id);
}

/**
 * Reconciles `profiles.mfa_enabled` with the real factor list. Called after
 * enrollment or unenrollment; the browser can no longer set the flag itself
 * (a database trigger reverts client-side changes).
 */
export const syncMfaState = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const factors = await verifiedFactorIds(context.userId);
    const enabled = factors.length > 0;

    const { error } = await supabaseAdmin
      .from("profiles")
      .update({ mfa_enabled: enabled })
      .eq("id", context.userId);
    if (error) fail(ErrorCode.INTERNAL, error);

    if (!enabled) {
      await supabaseAdmin.from("mfa_recovery_codes").delete().eq("user_id", context.userId);
    }

    await supabaseAdmin.from("audit_log").insert({
      actor_id: context.userId,
      correlation_id: correlationIdOf(context),
      action: enabled ? "mfa.enabled" : "mfa.disabled",
      entity: "profiles",
      entity_id: context.userId,
      metadata: { factors: factors.length } as never,
    });

    return { enabled, factors: factors.length };
  });

/** Issues a fresh set of one-time recovery codes, returned in plain text once. */
export const issueRecoveryCodes = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const factors = await verifiedFactorIds(context.userId);
    if (factors.length === 0) deny(ErrorCode.FORBIDDEN, context);

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const codes = Array.from({ length: CODE_COUNT }, () => newCode());
    const rows = await Promise.all(
      codes.map(async (code) => ({
        user_id: context.userId,
        code_hash: await sha256(code),
      })),
    );

    await supabaseAdmin.from("mfa_recovery_codes").delete().eq("user_id", context.userId);
    const { error } = await supabaseAdmin.from("mfa_recovery_codes").insert(rows);
    if (error) fail(ErrorCode.INTERNAL, error);

    await supabaseAdmin.from("audit_log").insert({
      actor_id: context.userId,
      correlation_id: correlationIdOf(context),
      action: "mfa.recovery_codes_issued",
      entity: "mfa_recovery_codes",
      entity_id: context.userId,
      metadata: { count: codes.length } as never,
    });

    return { codes };
  });

const RedeemInput = z.object({ code: z.string().min(4).max(32) });

/**
 * Redeeming a recovery code burns the code and removes the TOTP factor, so a
 * user with a lost device regains access and must re-enroll. It deliberately
 * does not fake an AAL2 session.
 */
export const redeemRecoveryCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => {
    const parsed = RedeemInput.safeParse(input);
    if (!parsed.success) throw new Error(ErrorCode.INVALID_INPUT);
    return parsed.data;
  })
  .handler(async ({ data, context }) => {
    const { RATE_RULES, enforceRateLimit } = await import("@/lib/rate-limit.server");
    await enforceRateLimit(RATE_RULES.authMfa, `user:${context.userId}`, {
      userId: context.userId,
      metadata: { action: "recovery_redeem" },
    });

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const hash = await sha256(data.code.trim().toUpperCase());

    // Burn the code in one conditional UPDATE: the `used_at is null` guard is
    // evaluated under the row lock, so two concurrent redemptions of the same
    // code cannot both succeed (no select-then-update window).
    const { data: burned, error } = await supabaseAdmin
      .from("mfa_recovery_codes")
      .update({ used_at: new Date().toISOString() })
      .eq("user_id", context.userId)
      .eq("code_hash", hash)
      .is("used_at", null)
      .select("id");
    if (error) fail(ErrorCode.INTERNAL, error);
    if (!burned || burned.length === 0) deny(ErrorCode.FORBIDDEN, context);

    for (const id of await verifiedFactorIds(context.userId)) {
      await supabaseAdmin.auth.admin.mfa.deleteFactor({ userId: context.userId, id });
    }
    await supabaseAdmin.from("profiles").update({ mfa_enabled: false }).eq("id", context.userId);

    await supabaseAdmin.from("audit_log").insert({
      actor_id: context.userId,
      correlation_id: correlationIdOf(context),
      action: "mfa.recovery_code_redeemed",
      entity: "mfa_recovery_codes",
      entity_id: context.userId,
      metadata: null as never,
    });

    return { ok: true };
  });

const StartAttemptInput = z.object({
  examId: z.string().uuid(),
  studentId: z.string().uuid(),
});

/**
 * Creates (or returns) an exam attempt. `mfa_verified` is decided here from the
 * session assurance level, so a student can no longer self-assert it, and a
 * locked attempt is never reopened.
 */
export const startExamAttempt = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => {
    const parsed = StartAttemptInput.safeParse(input);
    if (!parsed.success) throw new Error(ErrorCode.INVALID_INPUT);
    return parsed.data;
  })
  .handler(async ({ data, context }) => {
    const { data: student, error: sErr } = await context.supabase
      .from("students")
      .select("id, user_id")
      .eq("id", data.studentId)
      .maybeSingle();
    if (sErr) fail(ErrorCode.INTERNAL, sErr);
    if (!student || student.user_id !== context.userId) deny(ErrorCode.FORBIDDEN, context);

    const { data: exam, error: eErr } = await context.supabase
      .from("exams")
      .select("id, requires_mfa, starts_at, ends_at")
      .eq("id", data.examId)
      .maybeSingle();
    if (eErr) fail(ErrorCode.INTERNAL, eErr);
    if (!exam) throw new Error(ErrorCode.NOT_FOUND);

    const now = Date.now();
    if (exam.starts_at && new Date(exam.starts_at).getTime() > now) {
      throw new Error("exam_not_open");
    }
    if (exam.ends_at && new Date(exam.ends_at).getTime() < now) {
      throw new Error("exam_closed");
    }

    const aal = (context.claims as { aal?: string } | null)?.aal ?? "aal1";
    if (exam.requires_mfa && aal !== "aal2") throw new Error("mfa_required");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: existing } = await supabaseAdmin
      .from("exam_attempts")
      .select("*")
      .eq("exam_id", data.examId)
      .eq("student_id", data.studentId)
      .order("started_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (existing) {
      if (existing.locked || existing.submitted_at) throw new Error("attempt_locked");
      if (exam.requires_mfa && !existing.mfa_verified) {
        await supabaseAdmin
          .from("exam_attempts")
          .update({ mfa_verified: true })
          .eq("id", existing.id);
        return { ...existing, mfa_verified: true };
      }
      return existing;
    }

    const { data: created, error: cErr } = await supabaseAdmin
      .from("exam_attempts")
      .insert({
        exam_id: data.examId,
        student_id: data.studentId,
        mfa_verified: exam.requires_mfa ? aal === "aal2" : true,
      })
      .select("*")
      .single();
    if (cErr) fail(ErrorCode.INTERNAL, cErr);

    await supabaseAdmin.from("audit_log").insert({
      actor_id: context.userId,
      correlation_id: correlationIdOf(context),
      action: "exam_attempt.start",
      entity: "exam_attempts",
      entity_id: created!.id,
      metadata: { exam_id: data.examId, mfa: exam.requires_mfa } as never,
    });

    return created!;
  });

const UnlockInput = z.object({
  attemptId: z.string().uuid(),
  reason: z.string().max(500).optional(),
});

/** Staff/teacher override for an attempt locked by the integrity guard. */
export const unlockExamAttempt = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => {
    const parsed = UnlockInput.safeParse(input);
    if (!parsed.success) throw new Error(ErrorCode.INVALID_INPUT);
    return parsed.data;
  })
  .handler(async ({ data, context }) => {
    // A blanket teaching role must never be enough: the caller must either hold
    // an institution-wide role or actually teach the attempt's course.
    const { assertCourseGrader, courseIdForAttempt } = await import("@/lib/course-access.server");
    try {
      await assertCourseGrader(context.userId, await courseIdForAttempt(data.attemptId));
    } catch {
      deny(ErrorCode.FORBIDDEN, context);
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("exam_attempts")
      .update({ locked: false })
      .eq("id", data.attemptId)
      .is("submitted_at", null);
    if (error) fail(ErrorCode.INTERNAL, error);

    await supabaseAdmin.from("audit_log").insert({
      actor_id: context.userId,
      correlation_id: correlationIdOf(context),
      action: "exam_attempt.unlock",
      entity: "exam_attempts",
      entity_id: data.attemptId,
      metadata: { reason: data.reason ?? null } as never,
    });

    return { ok: true };
  });
