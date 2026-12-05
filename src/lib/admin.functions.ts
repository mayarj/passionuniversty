import { enrollmentResult } from "@/lib/enrollment-result";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { correlationIdOf } from "@/lib/correlation";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { ErrorCode, fail } from "@/lib/server-errors";
import { deny } from "@/lib/deny";
import { letterForGrade, pointsForLetter } from "@/lib/grading";

type Ctx = { supabase: any; userId: string };

/** Must stay in sync with the database `app_role` enum. */
const AppRole = z.enum([
  "student",
  "teacher",
  "staff",
  "trainer",
  "company",
  "admin",
  "super_admin",
  "registrar",
  "department_head",
  "dean",
  "student_affairs",
  "exam_board",
  "finance_staff",
]);

/** Privileged audit prefixes that may only be emitted by server-side handlers, never client calls. */
const RESERVED_CLIENT_AUDIT_PREFIXES = [
  "role.",
  "roles.",
  "mpa.",
  "gdpr.",
  "admin.",
  "mfa.",
  "scholarship.",
  "payment.",
  "payments.",
  "grades.",
  "final_grades.",
  "security.",
  "exam_attempt.",
  "account.",
] as const;

const MAX_CLIENT_AUDIT_METADATA_BYTES = 4096;

async function rolesOf(context: Ctx): Promise<string[]> {
  const { data } = await context.supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", context.userId);
  return (data ?? []).map((r: { role: string }) => r.role);
}

function parse<T extends z.ZodTypeAny>(schema: T, input: unknown): z.infer<T> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) throw new Error(ErrorCode.INVALID_INPUT);
  return parsed.data;
}

const AuditInput = z.object({
  action: z
    .string()
    .min(1)
    .max(100)
    .regex(/^[a-z0-9_]+\.[a-z0-9_]+$/),
  entity: z.string().min(1).max(100),
  entityId: z.string().uuid().nullish(),
  metadata: z.record(z.unknown()).nullish(),
});

/** Writes a client-initiated audit entry as the service role (audit_log inserts are locked down). */
export const recordAudit = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => parse(AuditInput, input))
  .handler(async ({ data, context }) => {
    const lowerAction = data.action.toLowerCase();
    if (RESERVED_CLIENT_AUDIT_PREFIXES.some((prefix) => lowerAction.startsWith(prefix))) {
      deny(ErrorCode.FORBIDDEN, context);
    }

    const { enforceRateLimit, RATE_RULES } = await import("@/lib/rate-limit.server");
    await enforceRateLimit(RATE_RULES.recordAudit, context.userId, { userId: context.userId });

    const { redact } = await import("@/lib/redact");
    const safeMetadata = data.metadata ? (redact(data.metadata) as Record<string, unknown>) : null;
    if (safeMetadata && JSON.stringify(safeMetadata).length > MAX_CLIENT_AUDIT_METADATA_BYTES) {
      throw new Error(ErrorCode.INVALID_INPUT);
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("audit_log").insert({
      actor_id: context.userId,
      action: data.action,
      entity: data.entity,
      entity_id: data.entityId ?? null,
      metadata: safeMetadata as never,
      // Ties the change to the request that caused it, so a user-reported
      // failure can be traced from the error screen to the row that moved.
      correlation_id: correlationIdOf(context),
    });
    if (error) fail(ErrorCode.INTERNAL, error);
    return { ok: true };
  });

const SetRoleInput = z.object({
  userId: z.string().uuid(),
  role: AppRole,
  grant: z.boolean(),
});

/** Founder accounts: the only users who may manage roles. Must stay in sync
 *  with `public.is_founder()` in the database. */
const FOUNDER_EMAILS = new Set(["waleed.halaoua.dbxv@gmail.com", "abd1.attar@gmail.com"]);

/** Grants or revokes a role. Founders only — a granted super_admin role does
 *  not confer founder powers. */
export const setUserRole = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => parse(SetRoleInput, input))
  .handler(async ({ data, context }) => {
    const email = (context.claims as { email?: string }).email?.toLowerCase();
    if (!email || !FOUNDER_EMAILS.has(email)) deny(ErrorCode.FORBIDDEN, context);
    if (data.userId === context.userId && data.role === "super_admin" && !data.grant) {
      throw new Error("cannot_revoke_own_super_admin");
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    if (data.grant) {
      const { data: existing, error: readError } = await supabaseAdmin
        .from("user_roles")
        .select("role")
        .eq("user_id", data.userId);
      if (readError) fail(ErrorCode.INTERNAL, readError);
      const current = (existing ?? []).map((r) => r.role as string);
      if (!current.includes(data.role) && current.length >= 2) {
        throw new Error("max_two_roles");
      }
      const { error } = await supabaseAdmin
        .from("user_roles")
        .upsert({ user_id: data.userId, role: data.role as never }, { onConflict: "user_id,role" });
      if (error) fail(ErrorCode.INTERNAL, error);
    } else {
      const { error } = await supabaseAdmin
        .from("user_roles")
        .delete()
        .eq("user_id", data.userId)
        .eq("role", data.role as never);
      if (error) fail(ErrorCode.INTERNAL, error);
    }
    await supabaseAdmin.from("audit_log").insert({
      actor_id: context.userId,
      action: data.grant ? "role.grant" : "role.revoke",
      entity: "user_roles",
      entity_id: data.userId,
      metadata: { role: data.role } as never,
    });
    return { ok: true };
  });

const TranscriptInput = z.object({ studentId: z.string().uuid() });

/** Snapshots a student's enrollments into transcripts and computes the GPA. */
export const generateTranscript = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => parse(TranscriptInput, input))
  .handler(async ({ data, context }) => {
    const roles = await rolesOf(context as Ctx);
    const privileged = roles.includes("staff") || roles.includes("super_admin");
    if (!privileged) {
      const { data: own } = await context.supabase
        .from("students")
        .select("id")
        .eq("user_id", context.userId)
        .maybeSingle();
      if (!own || own.id !== data.studentId) deny(ErrorCode.FORBIDDEN, context);
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: student, error: sErr } = await supabaseAdmin
      .from("students")
      .select("id, user_id, student_number, program_id, enrolled_at, programs(name_ar,name_en)")
      .eq("id", data.studentId)
      .maybeSingle();
    if (sErr) fail(ErrorCode.INTERNAL, sErr);
    if (!student) throw new Error(ErrorCode.NOT_FOUND);

    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("full_name_ar, full_name_en")
      .eq("id", student.user_id)
      .maybeSingle();

    const { data: rows, error: eErr } = await supabaseAdmin
      .from("enrollments")
      .select(
        "grade, grade_letter, final_released, enrollment_marks(*), courses(code,title_ar,title_en,credits), academic_terms:term_id(name_ar,name_en,start_date)",
      )
      .eq("student_id", data.studentId);
    if (eErr) fail(ErrorCode.INTERNAL, eErr);

    let credits = 0;
    let points = 0;
    const courses = (rows ?? [])
      .map(enrollmentResult)
      .filter((r: any) => r.final_released)
      .map((r: any) => {
        const c = r.courses;
        const letter = r.grade_letter || (r.grade != null ? letterForGrade(Number(r.grade)) : null);
        if (letter && c?.credits && !r.enrollment_marks) {
          credits += c.credits;
          points += pointsForLetter(letter) * c.credits;
        }
        return {
          code: c?.code ?? "",
          title_ar: c?.title_ar ?? "",
          title_en: c?.title_en ?? "",
          credits: c?.credits ?? 0,
          grade: r.grade,
          grade_letter: letter,
          component_marks: r.enrollment_marks ?? null,
          term_ar: r.academic_terms?.name_ar ?? "",
          term_en: r.academic_terms?.name_en ?? "",
          term_start: r.academic_terms?.start_date ?? "",
        };
      });

    const gpa = credits > 0 ? Number((points / credits).toFixed(2)) : 0;

    const snapshot = {
      student_number: student.student_number,
      full_name_ar: profile?.full_name_ar ?? null,
      full_name_en: profile?.full_name_en ?? null,
      program_ar: (student as any).programs?.name_ar ?? null,
      program_en: (student as any).programs?.name_en ?? null,
      enrolled_at: student.enrolled_at,
      total_credits: credits,
      gpa,
      courses,
    };

    const { data: inserted, error: tErr } = await supabaseAdmin
      .from("transcripts")
      .insert({ student_id: data.studentId, snapshot_json: snapshot as never })
      .select("id, generated_at, snapshot_json")
      .single();
    if (tErr) fail(ErrorCode.INTERNAL, tErr);

    await supabaseAdmin.from("audit_log").insert({
      actor_id: context.userId,
      action: "transcript.generate",
      entity: "transcripts",
      entity_id: inserted!.id,
      metadata: { student_id: data.studentId, gpa } as never,
    });

    return inserted!;
  });
