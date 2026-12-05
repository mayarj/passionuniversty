/**
 * Scholarships and fee waivers — server logic.
 *
 * Nothing here recalculates money. An approved award writes one negative
 * invoice line (a waiver) on the student's invoice for that term and lets the
 * existing invoice triggers recompute the subtotal, total and balance. A
 * revocation writes the mirror-image positive line rather than deleting the
 * original, so the history stays readable for an accreditor.
 *
 * The database is still the authority: caps, seat counts, overlap reasons and
 * the 14-day appeal window are enforced by triggers, and every state change is
 * written to the audit trail here.
 */
import { ErrorCode, fail } from "@/lib/server-errors";
import {
  awardAmount,
  type DecideAppealValue,
  type DecideAwardValue,
  type FileAppealValue,
  type ProposeAwardValue,
  type SaveProgrammeValue,
  type AwardQueueValue,
} from "@/lib/scholarships.schemas";

type Ctx = { supabase: any; userId: string; correlationId?: string | null };

/** Finance decides awards and appeals. */
export const FINANCE_ROLES = ["super_admin", "admin", "staff"] as const;
/** Registry may propose awards and curate programmes, but never decide. */
export const PROPOSER_ROLES = [...FINANCE_ROLES, "registrar", "student_affairs"] as const;

async function rolesOf(ctx: Ctx): Promise<string[]> {
  const { data } = await ctx.supabase.from("user_roles").select("role").eq("user_id", ctx.userId);
  return (data ?? []).map((r: { role: string }) => r.role as string);
}

async function assertRole(ctx: Ctx, allowed: readonly string[], reason: string) {
  const roles = await rolesOf(ctx);
  if (!roles.some((r) => allowed.includes(r))) {
    const { denyForbidden } = await import("@/lib/deny");
    denyForbidden(ctx, reason);
  }
}

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}

async function audit(
  action: string,
  ctx: Ctx,
  entityId: string | null,
  metadata: Record<string, unknown>,
) {
  const db = await admin();
  await db.from("audit_log").insert({
    actor_id: ctx.userId,
    action,
    entity: "scholarship",
    entity_id: entityId,
    metadata: {
      ...metadata,
      ...(ctx.correlationId ? { correlation_id: ctx.correlationId } : {}),
    } as never,
  });
}

/* ----------------------------- programmes ----------------------------- */

export async function listProgrammes(ctx: Ctx) {
  const { data, error } = await ctx.supabase
    .from("scholarship_programmes")
    .select("*")
    .order("display_order")
    .order("name_en");
  if (error) fail(ErrorCode.INTERNAL, error);
  return (data ?? []) as any[];
}

export async function saveProgramme(ctx: Ctx, input: SaveProgrammeValue) {
  await assertRole(ctx, PROPOSER_ROLES, "not a scholarship curator");
  const db = await admin();
  const row = {
    name_ar: input.nameAr,
    name_en: input.nameEn,
    funder: input.funder ?? null,
    kind: input.kind,
    value: input.value,
    starts_on: input.startsOn ?? null,
    ends_on: input.endsOn ?? null,
    seats_per_term: input.seatsPerTerm,
    is_active: input.isActive,
    display_order: input.displayOrder,
  };
  const query = input.id
    ? db.from("scholarship_programmes").update(row).eq("id", input.id).select("*").single()
    : db
        .from("scholarship_programmes")
        .insert({ ...row, created_by: ctx.userId })
        .select("*")
        .single();
  const { data, error } = await query;
  if (error) fail(ErrorCode.INVALID_INPUT, error.message);
  await audit(
    input.id ? "scholarship.programme_updated" : "scholarship.programme_created",
    ctx,
    data.id,
    row,
  );
  return data;
}

/* ------------------------------- awards ------------------------------- */

async function tuitionFor(db: any, studentId: string, termId: string): Promise<number> {
  const { data: invoices } = await db
    .from("invoices")
    .select("id,status")
    .eq("student_id", studentId)
    .eq("term_id", termId);
  const ids = ((invoices ?? []) as any[])
    .filter((i) => i.status !== "cancelled")
    .map((i) => i.id as string);
  if (ids.length === 0) return 0;
  const { data: lines } = await db.from("invoice_lines").select("line_total").in("invoice_id", ids);
  return ((lines ?? []) as any[]).reduce(
    (sum, l) => sum + Math.max(0, Number(l.line_total ?? 0)),
    0,
  );
}

async function invoiceFor(db: any, studentId: string, termId: string): Promise<string | null> {
  const { data } = await db
    .from("invoices")
    .select("id,status,created_at")
    .eq("student_id", studentId)
    .eq("term_id", termId)
    .neq("status", "cancelled")
    .order("created_at", { ascending: false })
    .limit(1);
  return ((data ?? []) as any[])[0]?.id ?? null;
}

export async function awardQueue(ctx: Ctx, input: AwardQueueValue) {
  await assertRole(ctx, PROPOSER_ROLES, "not a scholarship officer");
  const db = await admin();
  let query = db
    .from("scholarship_awards")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(300);
  if (input.status) query = query.eq("status", input.status);
  if (input.termId) query = query.eq("term_id", input.termId);
  const { data, error } = await query;
  if (error) fail(ErrorCode.INTERNAL, error);
  const awards = (data ?? []) as any[];

  const studentIds = [...new Set(awards.map((a) => a.student_id))];
  const [{ data: students }, { data: programmes }, { data: terms }, { data: appeals }] =
    await Promise.all([
      studentIds.length
        ? db.from("students").select("id,student_number,user_id").in("id", studentIds)
        : Promise.resolve({ data: [] }),
      db.from("scholarship_programmes").select("id,name_ar,name_en,kind,value,seats_per_term"),
      db.from("academic_terms").select("id,name_ar,name_en"),
      db.from("scholarship_appeals").select("*").order("created_at", { ascending: false }),
    ]);
  const userIds = ((students ?? []) as any[]).map((s) => s.user_id).filter(Boolean);
  const { data: profiles } = userIds.length
    ? await db.from("profiles").select("id,full_name_ar,full_name_en").in("id", userIds)
    : { data: [] as any[] };

  const nameOf = (studentId: string) => {
    const s = ((students ?? []) as any[]).find((x) => x.id === studentId);
    const p = ((profiles ?? []) as any[]).find((x) => x.id === s?.user_id);
    return {
      studentNumber: (s?.student_number as string) ?? "",
      nameAr: (p?.full_name_ar as string) ?? null,
      nameEn: (p?.full_name_en as string) ?? null,
    };
  };

  return {
    awards: awards.map((a) => ({
      ...a,
      student: nameOf(a.student_id),
      programme: ((programmes ?? []) as any[]).find((p) => p.id === a.programme_id) ?? null,
      term: ((terms ?? []) as any[]).find((tm) => tm.id === a.term_id) ?? null,
      appeal: ((appeals ?? []) as any[]).find((ap) => ap.award_id === a.id) ?? null,
    })),
    programmes: (programmes ?? []) as any[],
    terms: (terms ?? []) as any[],
  };
}

export async function proposeAward(ctx: Ctx, input: ProposeAwardValue) {
  await assertRole(ctx, PROPOSER_ROLES, "not a scholarship officer");
  const db = await admin();

  const { data: programme } = await db
    .from("scholarship_programmes")
    .select("*")
    .eq("id", input.programmeId)
    .maybeSingle();
  if (!programme) fail(ErrorCode.NOT_FOUND, "programme missing");
  if (!programme.is_active) fail(ErrorCode.INVALID_INPUT, "programme_inactive");

  const tuition = await tuitionFor(db, input.studentId, input.termId);
  const amount = input.amount ?? awardAmount(programme.kind, Number(programme.value ?? 0), tuition);

  const { data, error } = await db
    .from("scholarship_awards")
    .insert({
      programme_id: input.programmeId,
      student_id: input.studentId,
      term_id: input.termId,
      proposed_amount: amount,
      status: "proposed",
      proposed_by: ctx.userId,
      overlap_reason: input.overlapReason ?? null,
    })
    .select("*")
    .single();
  if (error) fail(ErrorCode.INVALID_INPUT, error.message);

  await audit("scholarship.award_proposed", ctx, data.id, {
    student_id: input.studentId,
    term_id: input.termId,
    amount,
  });
  return data;
}

export async function decideAward(ctx: Ctx, input: DecideAwardValue) {
  await assertRole(ctx, FINANCE_ROLES, "not finance staff");
  const db = await admin();

  const { data, error } = await db.rpc("decide_scholarship_award", {
    _award_id: input.awardId,
    _decision: input.decision,
    _actor_id: ctx.userId,
    _amount: input.amount ?? null,
    _reason: input.reason ?? null,
    _overlap_reason: input.overlapReason ?? null,
  });
  if (error) {
    if (error.message?.includes("award_not_found")) fail(ErrorCode.NOT_FOUND, "award missing");
    fail(ErrorCode.INVALID_INPUT, error.message);
  }

  const award = data as any;
  const { data: programme } = await db
    .from("scholarship_programmes")
    .select("name_en,name_ar")
    .eq("id", award.programme_id)
    .maybeSingle();
  const programmeName = programme?.name_en || programme?.name_ar || "Scholarship";

  await audit(`scholarship.award_${input.decision}`, ctx, input.awardId, {
    amount: award.final_amount ?? null,
    reason: input.reason ?? null,
  });
  await notifyStudent(db, award.student_id, "Scholarship decision", programmeName, "/fees");
  return award;
}

async function notifyStudent(
  db: any,
  studentId: string,
  title: string,
  message: string,
  link: string,
) {
  const { data: student } = await db
    .from("students")
    .select("user_id")
    .eq("id", studentId)
    .maybeSingle();
  if (!student?.user_id) return;
  await db.from("notifications").insert({
    user_id: student.user_id,
    source_system: "sis",
    title,
    message,
    link,
  });
}

/* ------------------------------- student ------------------------------ */

export async function myScholarships(ctx: Ctx) {
  const { data: student } = await ctx.supabase
    .from("students")
    .select("id")
    .eq("user_id", ctx.userId)
    .maybeSingle();
  if (!student) return { awards: [] as any[] };

  const [{ data: awards }, { data: programmes }, { data: terms }, { data: appeals }] =
    await Promise.all([
      ctx.supabase
        .from("scholarship_awards")
        .select("*")
        .eq("student_id", student.id)
        .order("created_at", { ascending: false }),
      ctx.supabase.from("scholarship_programmes").select("id,name_ar,name_en"),
      ctx.supabase.from("academic_terms").select("id,name_ar,name_en"),
      ctx.supabase.from("scholarship_appeals").select("*"),
    ]);

  return {
    awards: ((awards ?? []) as any[]).map((a) => ({
      ...a,
      programme: ((programmes ?? []) as any[]).find((p) => p.id === a.programme_id) ?? null,
      term: ((terms ?? []) as any[]).find((tm) => tm.id === a.term_id) ?? null,
      appeal: ((appeals ?? []) as any[]).find((ap) => ap.award_id === a.id) ?? null,
    })),
  };
}

/** The student files their own appeal; the 14-day window is a database rule. */
export async function fileAppeal(ctx: Ctx, input: FileAppealValue) {
  const { data, error } = await ctx.supabase
    .from("scholarship_appeals")
    .insert({
      award_id: input.awardId,
      statement: input.statement,
      contact: input.contact ?? null,
      submitted_by: ctx.userId,
    })
    .select("*")
    .single();
  if (error) fail(ErrorCode.INVALID_INPUT, error.message);
  await audit("scholarship.appeal_filed", ctx, input.awardId, {});
  return data;
}

export async function appealQueue(ctx: Ctx) {
  await assertRole(ctx, FINANCE_ROLES, "not finance staff");
  const db = await admin();
  const { data, error } = await db
    .from("scholarship_appeals")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) fail(ErrorCode.INTERNAL, error);
  return (data ?? []) as any[];
}

/**
 * An upheld appeal never edits the original decision: it records the appeal
 * outcome and, when granted, a fresh award dated after the original.
 */
export async function decideAppeal(ctx: Ctx, input: DecideAppealValue) {
  await assertRole(ctx, FINANCE_ROLES, "not finance staff");
  const db = await admin();

  const { data: appeal } = await db
    .from("scholarship_appeals")
    .select("*")
    .eq("id", input.appealId)
    .maybeSingle();
  if (!appeal) fail(ErrorCode.NOT_FOUND, "appeal missing");

  const { data: original } = await db
    .from("scholarship_awards")
    .select("*")
    .eq("id", appeal.award_id)
    .maybeSingle();

  const { data, error } = await db
    .from("scholarship_appeals")
    .update({
      status: input.outcome,
      reviewer_id: ctx.userId,
      reviewer_notes: input.reviewerNotes ?? null,
      outcome_reason: input.outcomeReason,
      decided_at: new Date().toISOString(),
    })
    .eq("id", input.appealId)
    .select("*")
    .single();
  if (error) fail(ErrorCode.INVALID_INPUT, error.message);

  let replacement: any = null;
  if (input.outcome === "upheld" && original) {
    const { data: fresh, error: freshError } = await db
      .from("scholarship_awards")
      .insert({
        programme_id: original.programme_id,
        student_id: original.student_id,
        term_id: original.term_id,
        proposed_amount: original.final_amount ?? original.proposed_amount,
        status: "proposed",
        proposed_by: ctx.userId,
        decision_reason: `Granted on appeal: ${input.outcomeReason}`,
        overlap_reason: original.overlap_reason,
      })
      .select("*")
      .single();
    if (freshError) fail(ErrorCode.INVALID_INPUT, freshError.message);
    replacement = fresh;
  }

  await audit(`scholarship.appeal_${input.outcome}`, ctx, appeal.award_id, {
    appeal_id: input.appealId,
    replacement_award: replacement?.id ?? null,
  });
  if (original) {
    await notifyStudent(
      db,
      original.student_id,
      "Scholarship appeal decision",
      input.outcomeReason,
      "/fees",
    );
  }
  return { appeal: data, replacement };
}
