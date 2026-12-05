/**
 * Grading server functions: human grading of exam answers, release gates, and
 * the weighted course-total recomputation. All of these are grader/registrar
 * actions, so each one re-checks the caller's role server-side.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireBoundSession } from "@/lib/session-binding.functions";
import { ErrorCode, fail } from "@/lib/server-errors";
import { deny } from "@/lib/deny";
import { courseTotal, letterForGrade, type WeightedCategory } from "@/lib/grading";

async function rolesOf(context: { supabase: any; userId: string }): Promise<string[]> {
  const { data } = await context.supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", context.userId);
  return (data ?? []).map((r: { role: string }) => r.role);
}

/**
 * A blanket `teacher` role is not enough: teachers may only act on courses they
 * are assigned to. Registrar-level roles keep institution-wide access.
 */
async function assertGradesCourse(userId: string, courseId: string | null, context?: unknown) {
  const { assertCourseGrader } = await import("@/lib/course-access.server");
  try {
    await assertCourseGrader(userId, courseId);
  } catch {
    deny(ErrorCode.FORBIDDEN, context);
  }
}

async function assertGradesAttempt(userId: string, attemptId: string, context?: unknown) {
  const { courseIdForAttempt } = await import("@/lib/course-access.server");
  await assertGradesCourse(userId, await courseIdForAttempt(attemptId), context);
}

async function assertRegistrar(context: { supabase: any; userId: string }) {
  const roles = await rolesOf(context);
  if (!["staff", "super_admin"].some((r) => roles.includes(r))) {
    deny(ErrorCode.FORBIDDEN, context);
  }
}

const GradeAnswerInput = z.object({
  attemptId: z.string().uuid(),
  questionId: z.string().uuid(),
  score: z.number().min(0),
  comment: z.string().max(2000).optional(),
});

/** Records a human score for one answer and closes the attempt when nothing is left. */
export const gradeExamAnswer = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => {
    const parsed = GradeAnswerInput.safeParse(input);
    if (!parsed.success) throw new Error(ErrorCode.INVALID_INPUT);
    return parsed.data;
  })
  .middleware([requireBoundSession])
  .handler(async ({ data, context }) => {
    await assertGradesAttempt(context.userId, data.attemptId, context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: row } = await supabaseAdmin
      .from("exam_answer_grades")
      .select("id, max_score")
      .eq("attempt_id", data.attemptId)
      .eq("question_id", data.questionId)
      .maybeSingle();
    if (!row) throw new Error(ErrorCode.NOT_FOUND);
    if (data.score > Number(row.max_score)) throw new Error(ErrorCode.INVALID_INPUT);

    const now = new Date().toISOString();
    const { error } = await supabaseAdmin
      .from("exam_answer_grades")
      .update({
        score: data.score,
        comment: data.comment ?? null,
        graded_by: context.userId,
        graded_at: now,
      })
      .eq("id", row.id);
    if (error) fail(ErrorCode.INTERNAL, error);

    // Recompute the attempt total from the per-question scores.
    const { data: all } = await supabaseAdmin
      .from("exam_answer_grades")
      .select("score, max_score, graded_at")
      .eq("attempt_id", data.attemptId);

    const pending = (all ?? []).filter((r) => r.graded_at === null).length;
    const score = (all ?? []).reduce((s, r) => s + Number(r.score ?? 0), 0);
    const max = (all ?? []).reduce((s, r) => s + Number(r.max_score), 0);

    const { data: existingResult } = await supabaseAdmin
      .from("exam_results")
      .select("finalized")
      .eq("attempt_id", data.attemptId)
      .maybeSingle();
    if (existingResult?.finalized) {
      fail(ErrorCode.FORBIDDEN, "result_finalized");
    }

    await supabaseAdmin.from("exam_results").upsert(
      {
        attempt_id: data.attemptId,
        score,
        max_score: max,
        graded_by: pending === 0 ? context.userId : null,
        graded_at: pending === 0 ? now : null,
      } as never,
      {
        onConflict: "attempt_id",
      },
    );

    if (pending === 0) {
      await supabaseAdmin.from("exam_attempts").update({ graded_at: now }).eq("id", data.attemptId);
    }

    await supabaseAdmin.from("audit_log").insert({
      actor_id: context.userId,
      action: "exam_answer.grade",
      entity: "exam_answer_grades",
      entity_id: row.id,
      metadata: {
        attempt_id: data.attemptId,
        question_id: data.questionId,
        score: data.score,
      } as never,
    });

    return { pending, score, max };
  });

const GradeSubmissionInput = z.object({
  submissionId: z.string().uuid(),
  score: z.number().min(0),
  feedback: z.string().max(4000).optional(),
});

/** Scores an assignment submission (kept server-side for the audit trail). */
export const gradeAssignmentSubmission = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => {
    const parsed = GradeSubmissionInput.safeParse(input);
    if (!parsed.success) throw new Error(ErrorCode.INVALID_INPUT);
    return parsed.data;
  })
  .middleware([requireBoundSession])
  .handler(async ({ data, context }) => {
    {
      const { courseIdForSubmission } = await import("@/lib/course-access.server");
      await assertGradesCourse(
        context.userId,
        await courseIdForSubmission(data.submissionId),
        context,
      );
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { error } = await supabaseAdmin
      .from("assignment_submissions")
      .update({
        score: data.score,
        feedback: data.feedback ?? null,
        graded_by: context.userId,
        graded_at: new Date().toISOString(),
      })
      .eq("id", data.submissionId);
    if (error) fail(ErrorCode.INTERNAL, error);

    await supabaseAdmin.from("audit_log").insert({
      actor_id: context.userId,
      action: "assignment_submission.grade",
      entity: "assignment_submissions",
      entity_id: data.submissionId,
      metadata: { score: data.score } as never,
    });
    return { ok: true };
  });

const ReleaseInput = z.object({
  kind: z.enum(["exam", "assignment"]),
  id: z.string().uuid(),
  released: z.boolean(),
});

/** Per-assessment release: flips one exam's or assignment's grades visible/hidden. */
export const releaseAssessmentGrades = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => {
    const parsed = ReleaseInput.safeParse(input);
    if (!parsed.success) throw new Error(ErrorCode.INVALID_INPUT);
    return parsed.data;
  })
  .middleware([requireBoundSession])
  .handler(async ({ data, context }) => {
    {
      const { courseIdForExam, courseIdForAssignment } = await import("@/lib/course-access.server");
      const courseId =
        data.kind === "exam"
          ? await courseIdForExam(data.id)
          : await courseIdForAssignment(data.id);
      await assertGradesCourse(context.userId, courseId, context);
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    if (data.kind === "exam") {
      const { error } = await supabaseAdmin
        .from("exams")
        .update({ grades_released: data.released })
        .eq("id", data.id);
      if (error) fail(ErrorCode.INTERNAL, error);

      const { data: attempts } = await supabaseAdmin
        .from("exam_attempts")
        .select("id")
        .eq("exam_id", data.id);
      const ids = (attempts ?? []).map((a) => a.id);
      if (ids.length > 0) {
        await supabaseAdmin
          .from("exam_answer_grades")
          .update({ released: data.released })
          .in("attempt_id", ids);
        await supabaseAdmin
          .from("exam_results")
          .update({ finalized: data.released })
          .in("attempt_id", ids);
      }
    } else {
      const { error } = await supabaseAdmin
        .from("assignments")
        .update({ grades_released: data.released })
        .eq("id", data.id);
      if (error) fail(ErrorCode.INTERNAL, error);
    }

    await supabaseAdmin.from("audit_log").insert({
      actor_id: context.userId,
      action: data.released ? "grades.release" : "grades.hide",
      entity: data.kind === "exam" ? "exams" : "assignments",
      entity_id: data.id,
      metadata: { released: data.released } as never,
    });

    if (data.released) {
      const { notifyAssessmentRelease } = await import("@/lib/grade-release.server");
      await notifyAssessmentRelease(data.kind, data.id);
    }

    return { ok: true };
  });

const CourseInput = z.object({
  courseId: z.string().uuid(),
  termId: z.string().uuid().optional(),
});

type ItemRef = { categoryId: string | null; score: number | null; max: number };

/**
 * Rebuilds every enrolled student's weighted course total from the course's own
 * categories. Exams contribute their attempt result, assignments their score.
 * Assessments with no category are ignored so an instructor's weighting always
 * adds up to what they configured.
 */
export const recomputeCourseTotals = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => {
    const parsed = CourseInput.safeParse(input);
    if (!parsed.success) throw new Error(ErrorCode.INVALID_INPUT);
    return parsed.data;
  })
  .middleware([requireBoundSession])
  .handler(async ({ data, context }) => {
    await assertGradesCourse(context.userId, data.courseId, context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: categories } = await supabaseAdmin
      .from("course_grade_categories")
      .select("id, name_ar, name_en, weight, position")
      .eq("course_id", data.courseId)
      .order("position");
    if (!categories || categories.length === 0) return { updated: 0, reason: "no_categories" };

    // Resolve target term: explicit termId, or the active term so historical terms are never overwritten.
    let targetTermId = data.termId ?? null;
    if (!targetTermId) {
      const { data: activeTerm } = await supabaseAdmin
        .from("academic_terms")
        .select("id")
        .eq("is_active", true)
        .maybeSingle();
      targetTermId = activeTerm?.id ?? null;
    }

    let enrollmentQuery = supabaseAdmin
      .from("enrollments")
      .select("id, student_id, term_id, grade_code, enrollment_marks(enrollment_id)")
      .eq("course_id", data.courseId);
    if (targetTermId) enrollmentQuery = enrollmentQuery.eq("term_id", targetTermId);
    const { data: enrollments } = await enrollmentQuery;
    if (!enrollments || enrollments.length === 0) return { updated: 0, reason: "no_enrollments" };

    const { data: exams } = await supabaseAdmin
      .from("exams")
      .select("id, category_id")
      .eq("course_id", data.courseId)
      .not("category_id", "is", null);
    const examIds = (exams ?? []).map((e) => e.id);

    const { data: attempts } = examIds.length
      ? await supabaseAdmin
          .from("exam_attempts")
          .select("id, exam_id, student_id, voided")
          .in("exam_id", examIds)
      : { data: [] as { id: string; exam_id: string; student_id: string; voided: boolean }[] };

    const attemptIds = (attempts ?? []).filter((a) => !a.voided).map((a) => a.id);
    const { data: results } = attemptIds.length
      ? await supabaseAdmin
          .from("exam_results")
          .select("attempt_id, score, max_score")
          .in("attempt_id", attemptIds)
      : { data: [] as { attempt_id: string; score: number; max_score: number }[] };
    const resultByAttempt = new Map((results ?? []).map((r) => [r.attempt_id, r]));

    const { data: assignments } = await supabaseAdmin
      .from("assignments")
      .select("id, category_id, max_score")
      .eq("course_id", data.courseId)
      .not("category_id", "is", null);
    const assignmentIds = (assignments ?? []).map((a) => a.id);

    const { data: submissions } = assignmentIds.length
      ? await supabaseAdmin
          .from("assignment_submissions")
          .select("assignment_id, student_id, score")
          .in("assignment_id", assignmentIds)
      : { data: [] as { assignment_id: string; student_id: string; score: number | null }[] };

    const examCategory = new Map((exams ?? []).map((e) => [e.id, e.category_id]));
    const assignmentMeta = new Map(
      (assignments ?? []).map((a) => [
        a.id,
        { categoryId: a.category_id, max: Number(a.max_score ?? 100) },
      ]),
    );

    let updated = 0;
    let skipped = 0;
    for (const en of enrollments) {
      if (en.enrollment_marks) {
        skipped += 1;
        continue;
      }
      const items: ItemRef[] = [];

      for (const a of attempts ?? []) {
        if (a.student_id !== en.student_id || a.voided) continue;
        const r = resultByAttempt.get(a.id);
        if (!r) continue;
        items.push({
          categoryId: examCategory.get(a.exam_id) ?? null,
          score: r.score === null ? null : Number(r.score),
          max: Number(r.max_score ?? 0),
        });
      }

      for (const s of submissions ?? []) {
        if (s.student_id !== en.student_id) continue;
        const meta = assignmentMeta.get(s.assignment_id);
        if (!meta) continue;
        items.push({
          categoryId: meta.categoryId,
          score: s.score === null ? null : Number(s.score),
          max: meta.max,
        });
      }

      const weighted: WeightedCategory[] = categories.map((c) => ({
        id: c.id,
        label: c.name_ar ?? c.name_en ?? "",
        weight: Number(c.weight),
        items: items
          .filter((i) => i.categoryId === c.id && i.max > 0)
          .map((i) => ({ score: i.score, max: i.max })),
      }));

      const totals = courseTotal(weighted);
      const { error } = await supabaseAdmin
        .from("enrollments")
        .update({
          computed_total: totals.total,
          computed_at: new Date().toISOString(),
          grade_letter: totals.total === null ? null : letterForGrade(totals.total),
        })
        .eq("id", en.id);
      if (!error) updated += 1;
    }

    await supabaseAdmin.from("audit_log").insert({
      actor_id: context.userId,
      action: "grades.recompute",
      entity: "courses",
      entity_id: data.courseId,
      metadata: { updated, skipped, term_id: targetTermId } as never,
    });

    return { updated, skipped, reason: null };
  });

const FinalReleaseInput = z.object({
  courseId: z.string().uuid(),
  termId: z.string().uuid().optional(),
  released: z.boolean(),
});

/**
 * Course-wide final-grade release. Separate from per-assessment release: an
 * instructor can hand back every quiz and still hold the final letter grade.
 */
export const releaseFinalGrades = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => {
    const parsed = FinalReleaseInput.safeParse(input);
    if (!parsed.success) throw new Error(ErrorCode.INVALID_INPUT);
    return parsed.data;
  })
  .middleware([requireBoundSession])
  .handler(async ({ data, context }) => {
    await assertGradesCourse(context.userId, data.courseId, context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    let targetTermId = data.termId ?? null;
    if (!targetTermId) {
      const { data: activeTerm } = await supabaseAdmin
        .from("academic_terms")
        .select("id")
        .eq("is_active", true)
        .maybeSingle();
      targetTermId = activeTerm?.id ?? null;
    }

    let releaseQuery = supabaseAdmin
      .from("enrollments")
      .update({ final_released: data.released })
      .eq("course_id", data.courseId);
    if (targetTermId) releaseQuery = releaseQuery.eq("term_id", targetTermId);
    const { error } = await releaseQuery;
    if (error) fail(ErrorCode.INTERNAL, error);

    await supabaseAdmin.from("audit_log").insert({
      actor_id: context.userId,
      action: data.released ? "final_grades.release" : "final_grades.hide",
      entity: "courses",
      entity_id: data.courseId,
      metadata: { released: data.released, term_id: targetTermId } as never,
    });
    if (data.released) {
      const { notifyFinalRelease } = await import("@/lib/grade-release.server");
      await notifyFinalRelease(data.courseId);
    }
    return { ok: true };
  });

const SpecialGradeInput = z.object({
  enrollmentId: z.string().uuid(),
  code: z.enum(["I", "P", "NC", "AU"]).nullable(),
});

/** Registrar action: set or clear a special grade code (I / P / NC / AU). */
export const setSpecialGrade = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => {
    const parsed = SpecialGradeInput.safeParse(input);
    if (!parsed.success) throw new Error(ErrorCode.INVALID_INPUT);
    return parsed.data;
  })
  .middleware([requireBoundSession])
  .handler(async ({ data, context }) => {
    await assertRegistrar(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: before } = await supabaseAdmin
      .from("enrollments")
      .select("grade_code")
      .eq("id", data.enrollmentId)
      .maybeSingle();

    const { error } = await supabaseAdmin
      .from("enrollments")
      .update({ grade_code: data.code })
      .eq("id", data.enrollmentId);
    if (error) fail(ErrorCode.INTERNAL, error);

    await supabaseAdmin.from("audit_log").insert({
      actor_id: context.userId,
      action: "enrollment.special_grade",
      entity: "enrollments",
      entity_id: data.enrollmentId,
      metadata: { from: before?.grade_code ?? null, to: data.code } as never,
    });
    return { ok: true };
  });
