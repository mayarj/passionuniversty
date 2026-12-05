/**
 * Exam integrity server functions.
 *
 * Everything a student must not control lives here: which questions they get,
 * how violations are counted, whether an attempt locks, and the correct
 * answers. Correct answers never reach the browser during an attempt — the
 * paper is sanitised before it is returned and grading happens server-side.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { ErrorCode, fail } from "@/lib/server-errors";
import { deny } from "@/lib/deny";
import { autoGrade, VIOLATION_KINDS, severityFor, type ViolationKind } from "@/lib/exam-integrity";
import { isTeachingRole } from "@/lib/roles";

type BankRow = {
  id: string;
  type: string;
  difficulty: string;
  prompt: string;
  choices: string[] | null;
  correct_answer: unknown;
  points: number;
};

/** Question as the student sees it: no correct answer. */
export type PaperQuestion = {
  id: string;
  type: string;
  prompt: string;
  choices: string[] | null;
  points: number;
  section_id: string | null;
  section_title: string | null;
  position: number;
};

function shuffled<T>(arr: T[]): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j] as T, out[i] as T];
  }
  return out;
}

async function assertGrader(context: { supabase: any; userId: string }) {
  const { data } = await context.supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", context.userId);
  const roles = (data ?? []).map((r: { role: string }) => r.role);
  if (!isTeachingRole(roles) && !["staff", "super_admin"].some((r) => roles.includes(r))) {
    deny(ErrorCode.FORBIDDEN, context);
  }
}

/**
 * Teachers may only override attempts belonging to courses they teach; a
 * blanket `teacher` role must not reach another course's attempts.
 */
async function assertAttemptGrader(userId: string, attemptId: string, context?: unknown) {
  const { assertCourseGrader, courseIdForAttempt } = await import("@/lib/course-access.server");
  try {
    await assertCourseGrader(userId, await courseIdForAttempt(attemptId));
  } catch {
    deny(ErrorCode.FORBIDDEN, context);
  }
}

async function assertOwnStudent(context: { supabase: any; userId: string }, studentId: string) {
  const { data, error } = await context.supabase
    .from("students")
    .select("id, user_id")
    .eq("id", studentId)
    .maybeSingle();
  if (error) fail(ErrorCode.INTERNAL, error);
  if (!data || data.user_id !== context.userId) deny(ErrorCode.FORBIDDEN, context);
}

const OpenInput = z.object({ examId: z.string().uuid(), studentId: z.string().uuid() });

/**
 * Opens (or resumes) an attempt and returns the student's frozen paper.
 *
 * The question set is materialised once per attempt from the exam's sections —
 * random draws included — so two students get different papers and each paper
 * stays reproducible for audit afterwards.
 */
export const openExamAttempt = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => {
    const parsed = OpenInput.safeParse(input);
    if (!parsed.success) throw new Error(ErrorCode.INVALID_INPUT);
    return parsed.data;
  })
  .middleware([requireSupabaseAuth])
  .handler(async ({ data, context }) => {
    await assertOwnStudent(context, data.studentId);

    const { data: exam, error: eErr } = await context.supabase
      .from("exams")
      .select(
        "id, course_id, title_ar, title_en, duration_minutes, starts_at, ends_at, is_published, requires_mfa, require_fullscreen, enforce_lock, violation_threshold, shuffle_questions",
      )
      .eq("id", data.examId)
      .maybeSingle();
    if (eErr) fail(ErrorCode.INTERNAL, eErr);
    if (!exam) throw new Error(ErrorCode.NOT_FOUND);
    if (!exam.is_published) throw new Error("exam_not_open");

    const now = Date.now();
    if (exam.starts_at && new Date(exam.starts_at).getTime() > now)
      throw new Error("exam_not_open");
    if (exam.ends_at && new Date(exam.ends_at).getTime() < now) throw new Error("exam_closed");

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

    if (existing?.submitted_at) throw new Error("attempt_submitted");
    if (existing?.locked) throw new Error("attempt_locked");

    let attempt = existing;
    if (!attempt) {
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
      attempt = created!;
      await supabaseAdmin.from("audit_log").insert({
        actor_id: context.userId,
        action: "exam_attempt.start",
        entity: "exam_attempts",
        entity_id: attempt.id,
        metadata: { exam_id: data.examId, mfa: exam.requires_mfa } as never,
      });
    } else if (exam.requires_mfa && !attempt.mfa_verified) {
      await supabaseAdmin.from("exam_attempts").update({ mfa_verified: true }).eq("id", attempt.id);
      attempt = { ...attempt, mfa_verified: true };
    }

    // --- materialise the paper once, then reuse it on every resume ---
    const { data: frozen } = await supabaseAdmin
      .from("exam_attempt_questions")
      .select("question_id, section_id, position, points")
      .eq("attempt_id", attempt.id)
      .order("position");

    let paperRows = frozen ?? [];

    if (paperRows.length === 0) {
      const { data: sections } = await supabaseAdmin
        .from("exam_sections")
        .select("*")
        .eq("exam_id", exam.id)
        .order("position");

      const { data: attached } = await supabaseAdmin
        .from("exam_questions")
        .select("question_id, display_order, section_id")
        .eq("exam_id", exam.id)
        .order("display_order");

      const { data: bank } = await supabaseAdmin
        .from("question_bank")
        .select("id, type, difficulty, points")
        .eq("course_id", exam.course_id);
      const bankById = new Map((bank ?? []).map((b) => [b.id, b]));

      const picked: {
        question_id: string;
        section_id: string | null;
        points: number;
      }[] = [];

      const pushFixed = (
        sectionId: string | null,
        pointsOverride: number | null,
        shuffle: boolean,
      ) => {
        const rows = (attached ?? []).filter((a) => a.section_id === sectionId);
        const ordered = shuffle ? shuffled(rows) : rows;
        for (const r of ordered) {
          const q = bankById.get(r.question_id);
          picked.push({
            question_id: r.question_id,
            section_id: sectionId,
            points: pointsOverride ?? Number(q?.points ?? 1),
          });
        }
      };

      for (const s of sections ?? []) {
        if (s.draw_count) {
          const pool = (bank ?? []).filter((b) => !s.difficulty || b.difficulty === s.difficulty);
          const used = new Set(picked.map((p) => p.question_id));
          const draw = shuffled(pool.filter((b) => !used.has(b.id))).slice(0, s.draw_count);
          for (const q of draw) {
            picked.push({
              question_id: q.id,
              section_id: s.id,
              points: s.points_per_question ? Number(s.points_per_question) : Number(q.points ?? 1),
            });
          }
        } else {
          pushFixed(s.id, s.points_per_question ? Number(s.points_per_question) : null, s.shuffle);
        }
      }

      // Questions attached straight to the exam (no section) come last.
      pushFixed(null, null, exam.shuffle_questions);

      if (picked.length === 0)
        return { attempt, exam, questions: [] as PaperQuestion[], violations: 0 };

      const ordered =
        exam.shuffle_questions && (sections ?? []).length === 0 ? shuffled(picked) : picked;
      const insertRows = ordered.map((p, i) => ({
        attempt_id: attempt!.id,
        question_id: p.question_id,
        section_id: p.section_id,
        position: i,
        points: p.points,
      }));
      const { error: iErr } = await supabaseAdmin.from("exam_attempt_questions").insert(insertRows);
      if (iErr) fail(ErrorCode.INTERNAL, iErr);
      paperRows = insertRows.map((r) => ({
        question_id: r.question_id,
        section_id: r.section_id,
        position: r.position,
        points: r.points,
      }));
    }

    const ids = paperRows.map((r) => r.question_id);
    const { data: bankRows } = await supabaseAdmin
      .from("question_bank")
      .select("id, type, difficulty, prompt, choices, points")
      .in("id", ids);
    const byId = new Map((bankRows ?? []).map((b) => [b.id, b]));

    const { data: sectionRows } = await supabaseAdmin
      .from("exam_sections")
      .select("id, title_ar, title_en")
      .eq("exam_id", exam.id);
    const sectionById = new Map((sectionRows ?? []).map((s) => [s.id, s]));

    const questions: PaperQuestion[] = paperRows
      .map((r) => {
        const b = byId.get(r.question_id);
        const s = r.section_id ? sectionById.get(r.section_id) : null;
        return {
          id: r.question_id,
          type: String(b?.type ?? "essay"),
          prompt: String(b?.prompt ?? ""),
          choices: (b?.choices as string[] | null) ?? null,
          points: Number(r.points),
          section_id: r.section_id ?? null,
          section_title: s ? (s.title_ar ?? s.title_en ?? null) : null,
          position: r.position,
        };
      })
      .sort((a, b) => a.position - b.position);

    const { count } = await supabaseAdmin
      .from("exam_violations")
      .select("id", { count: "exact", head: true })
      .eq("attempt_id", attempt.id)
      .eq("severity", "violation");

    return { attempt, exam, questions, violations: count ?? 0 };
  });

const ViolationInput = z.object({
  attemptId: z.string().uuid(),
  kind: z.enum(VIOLATION_KINDS),
  detail: z.record(z.string(), z.unknown()).optional(),
});

/**
 * Records one integrity event and decides what happens next. Counting and the
 * lock decision are server-side so a student cannot suppress either.
 */
export const logExamViolation = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => {
    const parsed = ViolationInput.safeParse(input);
    if (!parsed.success) throw new Error(ErrorCode.INVALID_INPUT);
    return parsed.data;
  })
  .middleware([requireSupabaseAuth])
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: attempt } = await supabaseAdmin
      .from("exam_attempts")
      .select("id, exam_id, student_id, submitted_at, locked")
      .eq("id", data.attemptId)
      .maybeSingle();
    if (!attempt) throw new Error(ErrorCode.NOT_FOUND);
    await assertOwnStudent(context, attempt.student_id);
    if (attempt.submitted_at || attempt.locked) return { count: 0, threshold: 0, locked: true };

    const severity = severityFor(data.kind as ViolationKind);
    const { error } = await supabaseAdmin.from("exam_violations").insert({
      attempt_id: attempt.id,
      kind: data.kind,
      severity,
      detail: (data.detail ?? null) as never,
    });
    if (error) fail(ErrorCode.INTERNAL, error);

    const { count } = await supabaseAdmin
      .from("exam_violations")
      .select("id", { count: "exact", head: true })
      .eq("attempt_id", attempt.id)
      .eq("severity", "violation");
    const violations = count ?? 0;

    const { data: exam } = await supabaseAdmin
      .from("exams")
      .select("enforce_lock, violation_threshold")
      .eq("id", attempt.exam_id)
      .maybeSingle();

    const threshold = exam?.violation_threshold ?? 3;
    const shouldLock = !!exam?.enforce_lock && violations >= threshold;

    await supabaseAdmin
      .from("exam_attempts")
      .update({
        violation_count: violations,
        ...(shouldLock
          ? {
              locked: true,
              locked_at: new Date().toISOString(),
              locked_reason: `integrity:${data.kind}`,
              submitted_at: new Date().toISOString(),
            }
          : {}),
      })
      .eq("id", attempt.id);

    if (shouldLock) {
      await supabaseAdmin.from("audit_log").insert({
        actor_id: context.userId,
        action: "exam_attempt.locked",
        entity: "exam_attempts",
        entity_id: attempt.id,
        metadata: { violations, threshold, kind: data.kind } as never,
      });
    }

    return { count: violations, threshold, locked: shouldLock };
  });

const SubmitInput = z.object({
  attemptId: z.string().uuid(),
  answers: z.record(z.string(), z.unknown()),
});

/**
 * Grades and closes an attempt. Objective questions are scored here (the
 * browser never holds the answer key); essays and unmatched short answers are
 * left for the grading queue.
 */
export const submitExamAttempt = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => {
    const parsed = SubmitInput.safeParse(input);
    if (!parsed.success) throw new Error(ErrorCode.INVALID_INPUT);
    return parsed.data;
  })
  .middleware([requireSupabaseAuth])
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: attempt } = await supabaseAdmin
      .from("exam_attempts")
      .select("id, exam_id, student_id, submitted_at, locked, voided")
      .eq("id", data.attemptId)
      .maybeSingle();
    if (!attempt) throw new Error(ErrorCode.NOT_FOUND);
    await assertOwnStudent(context, attempt.student_id);
    if (attempt.submitted_at) throw new Error("attempt_submitted");
    if (attempt.locked || attempt.voided) throw new Error("attempt_locked");

    const { data: exam } = await supabaseAdmin
      .from("exams")
      .select("id, grades_released, ends_at")
      .eq("id", attempt.exam_id)
      .maybeSingle();
    // Allow a 60s network grace window past exam.ends_at.
    if (exam?.ends_at && Date.now() > new Date(exam.ends_at).getTime() + 60_000) {
      throw new Error("exam_closed");
    }

    const { data: paper } = await supabaseAdmin
      .from("exam_attempt_questions")
      .select("question_id, points")
      .eq("attempt_id", attempt.id);

    const ids = (paper ?? []).map((p) => p.question_id);
    const { data: bank } = await supabaseAdmin
      .from("question_bank")
      .select("id, type, prompt, choices, correct_answer, points")
      .in("id", ids.length > 0 ? ids : ["00000000-0000-0000-0000-000000000000"]);
    const byId = new Map(((bank ?? []) as BankRow[]).map((b) => [b.id, b]));

    let autoScore = 0;
    let totalMax = 0;
    let pending = 0;
    const gradeRows: Record<string, unknown>[] = [];

    for (const p of paper ?? []) {
      const q = byId.get(p.question_id);
      if (!q) continue;
      const max = Number(p.points);
      totalMax += max;
      const outcome = autoGrade(q.type, q.correct_answer, data.answers[p.question_id], max);
      if (outcome === null) {
        pending += 1;
        gradeRows.push({
          attempt_id: attempt.id,
          question_id: p.question_id,
          score: null,
          max_score: max,
          is_auto: false,
          released: false,
        });
      } else {
        autoScore += outcome;
        gradeRows.push({
          attempt_id: attempt.id,
          question_id: p.question_id,
          score: outcome,
          max_score: max,
          is_auto: true,
          graded_at: new Date().toISOString(),
          released: !!exam?.grades_released,
        });
      }
    }

    const submittedAt = new Date().toISOString();
    const { data: claimedAttempt, error: uErr } = await supabaseAdmin
      .from("exam_attempts")
      .update({
        submitted_at: submittedAt,
        answers: data.answers as never,
        locked: true,
        graded_at: pending === 0 ? submittedAt : null,
      })
      .eq("id", attempt.id)
      .is("submitted_at", null)
      .eq("locked", false)
      .select("id")
      .maybeSingle();
    if (uErr) fail(ErrorCode.INTERNAL, uErr);
    if (!claimedAttempt) throw new Error("attempt_submitted");

    // Imported here, not at module scope: this file is client-reachable and the
    // logging sink is server-only.
    const { metric, METRICS } = await import("@/lib/log.server");
    metric(METRICS.examSubmissions);

    if (gradeRows.length > 0) {
      const { error: gErr } = await supabaseAdmin
        .from("exam_answer_grades")
        .upsert(gradeRows as never, { onConflict: "attempt_id,question_id" });
      if (gErr) fail(ErrorCode.INTERNAL, gErr);
    }

    const { error: rErr } = await supabaseAdmin.from("exam_results").upsert(
      {
        attempt_id: attempt.id,
        score: autoScore,
        max_score: totalMax,
        finalized: pending === 0 && !!exam?.grades_released,
        graded_at: pending === 0 ? submittedAt : null,
      } as never,
      { onConflict: "attempt_id" },
    );
    if (rErr) fail(ErrorCode.INTERNAL, rErr);

    await supabaseAdmin.from("audit_log").insert({
      actor_id: context.userId,
      action: "exam_attempt.submit",
      entity: "exam_attempts",
      entity_id: attempt.id,
      metadata: { auto_score: autoScore, max: totalMax, pending } as never,
    });

    return { score: autoScore, max: totalMax, pending };
  });

const AttemptActionInput = z.object({
  attemptId: z.string().uuid(),
  reason: z.string().max(500).optional(),
});

/** Instructor override: void an attempt (it stops counting toward the grade). */
export const voidExamAttempt = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => {
    const parsed = AttemptActionInput.safeParse(input);
    if (!parsed.success) throw new Error(ErrorCode.INVALID_INPUT);
    return parsed.data;
  })
  .middleware([requireSupabaseAuth])
  .handler(async ({ data, context }) => {
    await assertAttemptGrader(context.userId, data.attemptId, context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("exam_attempts")
      .update({ voided: true, void_reason: data.reason ?? null, locked: true })
      .eq("id", data.attemptId);
    if (error) fail(ErrorCode.INTERNAL, error);
    await supabaseAdmin.from("audit_log").insert({
      actor_id: context.userId,
      action: "exam_attempt.void",
      entity: "exam_attempts",
      entity_id: data.attemptId,
      metadata: { reason: data.reason ?? null } as never,
    });
    return { ok: true };
  });

/** Instructor override: treat the flags as a false positive and let them continue. */
export const clearExamFlags = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => {
    const parsed = AttemptActionInput.safeParse(input);
    if (!parsed.success) throw new Error(ErrorCode.INVALID_INPUT);
    return parsed.data;
  })
  .middleware([requireSupabaseAuth])
  .handler(async ({ data, context }) => {
    await assertAttemptGrader(context.userId, data.attemptId, context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("exam_violations").delete().eq("attempt_id", data.attemptId);
    const { error } = await supabaseAdmin
      .from("exam_attempts")
      .update({ violation_count: 0, locked: false, locked_reason: null, locked_at: null })
      .eq("id", data.attemptId)
      .is("submitted_at", null);
    if (error) fail(ErrorCode.INTERNAL, error);
    await supabaseAdmin.from("audit_log").insert({
      actor_id: context.userId,
      action: "exam_attempt.clear_flags",
      entity: "exam_attempts",
      entity_id: data.attemptId,
      metadata: { reason: data.reason ?? null } as never,
    });
    return { ok: true };
  });
