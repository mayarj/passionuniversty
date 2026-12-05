/**
 * Request approval workflow.
 *
 * Stages are data, not code: `request_stage_definitions` holds the ordered
 * chain per request type, who approves each stage, and its SLA. Advancing a
 * request therefore means "look up the next row", which lets staff re-shape a
 * chain without a deploy.
 */
import { ErrorCode, fail } from "@/lib/server-errors";

type Ctx = { supabase: any; userId: string; correlationId?: string | null };

export type StageDef = {
  id: string;
  request_type: string;
  stage_key: string;
  position: number;
  label_ar: string;
  label_en: string;
  /** Internal workflow config — only present for staff callers. */
  approver_role?: string;
  requires_upload: boolean;
  /** Internal workflow config — only present for staff callers. */
  sla_days?: number;
  is_terminal: boolean;
};

/** A stage row as read from the table — internal config fields guaranteed. */
export type FullStageDef = StageDef & { approver_role: string; sla_days: number };

export type Decision = "approve" | "reject" | "return" | "comment";

const STAFFISH = [
  "staff",
  "registrar",
  "super_admin",
  "dean",
  "department_head",
  "teacher",
  "trainer",
];

export async function rolesOf(ctx: Ctx): Promise<string[]> {
  const { data } = await ctx.supabase.from("user_roles").select("role").eq("user_id", ctx.userId);
  return (data ?? []).map((r: any) => r.role as string);
}

export async function loadChain(admin: any, type: string): Promise<FullStageDef[]> {
  const { data, error } = await admin
    .from("request_stage_definitions")
    .select("*")
    .eq("request_type", type)
    .order("position");
  if (error) fail(ErrorCode.INTERNAL, error);
  if (!data?.length) fail(ErrorCode.INVALID_INPUT, `no stage chain for ${type}`);
  return data as FullStageDef[];
}

export function dueDate(slaDays: number): string {
  return new Date(Date.now() + slaDays * 86_400_000).toISOString();
}

/** A user may act on a stage when they hold its approver role (super_admin always can). */
export function canActOnStage(roles: string[], stage: StageDef | undefined): boolean {
  if (!stage) return false;
  if (roles.includes("super_admin")) return true;
  if (!stage.approver_role || stage.approver_role === "student") return false;
  return roles.includes(stage.approver_role);
}

async function firstAssignee(admin: any, role: string): Promise<string | null> {
  if (role === "student") return null;
  const { data } = await admin
    .from("user_roles")
    .select("user_id")
    .eq("role", role)
    .limit(1)
    .maybeSingle();
  return data?.user_id ?? null;
}

async function notify(
  admin: any,
  userId: string | null,
  title: string,
  message: string,
  link: string,
) {
  if (!userId) return;
  await admin.from("notifications").insert({
    user_id: userId,
    source_system: "requests",
    title,
    message,
    link,
  });
}

async function audit(
  admin: any,
  actorId: string,
  action: string,
  entityId: string,
  metadata: unknown,
  correlationId?: string | null,
) {
  const base =
    typeof metadata === "object" && metadata !== null
      ? (metadata as Record<string, unknown>)
      : { value: metadata };
  await admin.from("audit_log").insert({
    actor_id: actorId,
    action,
    entity: "requests",
    entity_id: entityId,
    metadata: { ...base, ...(correlationId ? { correlation_id: correlationId } : {}) } as never,
  });
}

/* ------------------------------ submission ------------------------------ */

export async function createRequest(
  ctx: Ctx,
  input: { type: string; title: string; description?: string; metadata?: Record<string, unknown> },
  options?: { allowSystemMetadata?: boolean },
) {
  const { supabaseAdmin: admin } = await import("@/integrations/supabase/client.server");
  const chain = await loadChain(admin, input.type);
  const first = chain[0]!;

  const { data: student } = await admin
    .from("students")
    .select("id")
    .eq("user_id", ctx.userId)
    .maybeSingle();

  const assignee = await firstAssignee(admin, first.approver_role);

  const RESERVED_META_KEYS = new Set([
    "kind",
    "executed_at",
    "erasure_request_id",
    "auto_approved",
    "system",
  ]);
  const safeMetadata = options?.allowSystemMetadata
    ? (input.metadata ?? {})
    : Object.fromEntries(
        Object.entries(input.metadata ?? {}).filter(([k]) => !RESERVED_META_KEYS.has(k)),
      );

  const { data: created, error } = await admin
    .from("requests")
    .insert({
      requester_id: ctx.userId,
      student_id: student?.id ?? null,
      type: input.type as never,
      status: "open",
      current_stage: first.stage_key,
      title: input.title,
      description: input.description ?? null,
      metadata: safeMetadata as never,
      assigned_to: assignee,
      due_at: dueDate(first.sla_days),
    })
    .select("id,type,title,description,status,current_stage,due_at,created_at")
    .single();
  if (error) fail(ErrorCode.INTERNAL, error);

  await admin.from("request_history").insert({
    request_id: created!.id,
    stage: first.stage_key,
    from_stage: null,
    to_stage: first.stage_key,
    action: "submit",
    decision: null,
    actor_id: ctx.userId,
    note: null,
  });

  await notify(
    admin,
    assignee,
    "New request awaiting review",
    input.title,
    `/requests?request=${created!.id}`,
  );
  await audit(
    admin,
    ctx.userId,
    "request.create",
    created!.id,
    {
      type: input.type,
      stage: first.stage_key,
    },
    ctx.correlationId,
  );

  return created;
}

/* ------------------------------- advance ------------------------------- */

export async function advanceRequest(
  ctx: Ctx,
  input: { requestId: string; decision: Decision; note?: string },
) {
  const { supabaseAdmin: admin } = await import("@/integrations/supabase/client.server");
  const roles = await rolesOf(ctx);
  if (!STAFFISH.some((r) => roles.includes(r))) fail(ErrorCode.FORBIDDEN, "not staff");

  const { data: request } = await admin
    .from("requests")
    .select("id,type,status,current_stage,title,requester_id,assigned_to")
    .eq("id", input.requestId)
    .maybeSingle();
  if (!request) fail(ErrorCode.NOT_FOUND, "request missing");

  const chain = await loadChain(admin, request!.type);
  const index = chain.findIndex((s) => s.stage_key === request!.current_stage);
  const current = chain[index];
  if (!canActOnStage(roles, current)) fail(ErrorCode.FORBIDDEN, "wrong approver role for stage");

  let nextStage = current!.stage_key;
  let nextStatus = request!.status as string;
  let nextAssignee: string | null = request!.assigned_to;
  let due: string | null = dueDate(current!.sla_days);

  if (input.decision === "approve") {
    const next = chain[index + 1];
    if (!next || current!.is_terminal) {
      nextStage = current!.stage_key;
      nextStatus = "approved";
      nextAssignee = null;
      due = null;
    } else {
      nextStage = next.stage_key;
      nextStatus = next.is_terminal ? "in_review" : "in_review";
      nextAssignee = await firstAssignee(admin, next.approver_role);
      due = dueDate(next.sla_days);
    }
  } else if (input.decision === "reject") {
    nextStatus = "rejected";
    nextAssignee = null;
    due = null;
  } else if (input.decision === "return") {
    const prev = chain[Math.max(0, index - 1)]!;
    nextStage = prev.stage_key;
    nextStatus = "open";
    nextAssignee = await firstAssignee(admin, prev.approver_role);
    due = dueDate(prev.sla_days);
  } else {
    nextStatus = request!.status === "open" ? "in_review" : request!.status;
  }

  const { error } = await admin
    .from("requests")
    .update({
      current_stage: nextStage,
      status: nextStatus as never,
      assigned_to: nextAssignee,
      due_at: due,
    })
    .eq("id", input.requestId);
  if (error) fail(ErrorCode.INTERNAL, error);

  await admin.from("request_history").insert({
    request_id: input.requestId,
    stage: nextStage,
    from_stage: request!.current_stage,
    to_stage: nextStage,
    action: input.decision,
    decision: input.decision === "comment" ? null : input.decision,
    actor_id: ctx.userId,
    note: input.note ?? null,
  });

  if (input.decision !== "comment") {
    const { notifyAndEmail } = await import("@/lib/email.server");
    await notifyAndEmail(admin, {
      userId: request!.requester_id,
      sourceSystem: "requests",
      title: `Request ${nextStatus}`,
      message: `${request!.title} — ${nextStage}`,
      link: `/requests?request=${input.requestId}`,
      template: "request_status",
      vars: {
        title: request!.title,
        status: String(nextStatus),
        stage: String(nextStage),
        note: input.note ?? "",
      },
    });
  }
  if (nextAssignee && nextAssignee !== ctx.userId) {
    await notify(
      admin,
      nextAssignee,
      "Request awaiting your review",
      request!.title,
      `/requests?request=${input.requestId}`,
    );
  }
  await audit(
    admin,
    ctx.userId,
    `request.${input.decision}`,
    input.requestId,
    {
      from: request!.current_stage,
      to: nextStage,
      status: nextStatus,
    },
    ctx.correlationId,
  );

  // Approved staff leave is not finished when it is approved: every affected
  // class must end up reassigned or cancelled. Opening the resolution tasks here
  // is what stops a class from hanging.
  let scheduleTasks: { opened: number; affected: number } | null = null;
  if (request!.type === "leave" && nextStatus === "approved") {
    const { data: full } = await admin
      .from("requests")
      .select("metadata")
      .eq("id", input.requestId)
      .maybeSingle();
    const meta = (full?.metadata ?? {}) as Record<string, unknown>;
    // Two entry points write the dates: the teaching self-service helper
    // (start_date/end_date) and the requests form (leave_start/leave_end).
    const start = String(meta["start_date"] ?? meta["leave_start"] ?? "");
    const end = String(meta["end_date"] ?? meta["leave_end"] ?? "");
    if (start && end) {
      const { openLeaveScheduleTasks } = await import("@/lib/leave-schedule.server");
      scheduleTasks = await openLeaveScheduleTasks(admin, {
        requestId: input.requestId,
        instructorId: request!.requester_id,
        startDate: start,
        endDate: end,
      });
      await admin
        .from("requests")
        .update({
          metadata: {
            ...meta,
            schedule_impact: scheduleTasks.opened > 0 ? "pending" : "no_sessions",
            schedule_pending: scheduleTasks.opened,
          } as never,
        })
        .eq("id", input.requestId);
    }
  }

  return {
    status: nextStatus,
    stage: nextStage,
    assignedTo: nextAssignee,
    dueAt: due,
    scheduleTasks,
  };
}

/* ------------------------------- reassign ------------------------------- */

export async function reassignRequest(
  ctx: Ctx,
  input: { requestId: string; assigneeId: string | null },
) {
  const { supabaseAdmin: admin } = await import("@/integrations/supabase/client.server");
  const roles = await rolesOf(ctx);
  if (!["registrar", "super_admin", "staff"].some((r) => roles.includes(r)))
    fail(ErrorCode.FORBIDDEN, "not staff");

  const { data: request } = await admin
    .from("requests")
    .select("id,current_stage,title")
    .eq("id", input.requestId)
    .maybeSingle();
  if (!request) fail(ErrorCode.NOT_FOUND, "request missing");

  const { error } = await admin
    .from("requests")
    .update({ assigned_to: input.assigneeId })
    .eq("id", input.requestId);
  if (error) fail(ErrorCode.INTERNAL, error);

  await admin.from("request_history").insert({
    request_id: input.requestId,
    stage: request!.current_stage,
    from_stage: request!.current_stage,
    to_stage: request!.current_stage,
    action: "assign",
    actor_id: ctx.userId,
    note: null,
  });
  await notify(
    admin,
    input.assigneeId,
    "Request assigned to you",
    request!.title,
    `/requests?request=${input.requestId}`,
  );
  await audit(
    admin,
    ctx.userId,
    "request.assign",
    input.requestId,
    { assignee: input.assigneeId },
    ctx.correlationId,
  );
  return { assignedTo: input.assigneeId };
}

/* --------------------------- SLA escalation --------------------------- */

const ESCALATION_STAFF = ["registrar", "super_admin", "staff"];
/** Supervisors who receive SLA-breach notifications. */
const ESCALATION_TARGETS = ["super_admin", "registrar"] as const;

/**
 * Escalates every open/in-review request past its deadline exactly once:
 * stamps `escalated_at`, notifies supervisors, and writes an audit row per
 * request. Safe to run repeatedly — already-escalated rows are skipped, and
 * the conditional update keeps concurrent runs idempotent.
 */
export async function escalateOverdue(ctx: Ctx) {
  const roles = await rolesOf(ctx);
  if (!ESCALATION_STAFF.some((r) => roles.includes(r))) fail(ErrorCode.FORBIDDEN, "not staff");

  const { supabaseAdmin: admin } = await import("@/integrations/supabase/client.server");
  const now = new Date().toISOString();

  const { data: overdue, error } = await admin
    .from("requests")
    .select("id,title,current_stage,due_at")
    .in("status", ["open", "in_review"])
    .not("due_at", "is", null)
    .lt("due_at", now)
    .is("escalated_at", null)
    .order("due_at")
    .limit(100);
  if (error) fail(ErrorCode.INTERNAL, error);
  if (!overdue?.length) return { escalated: 0 };

  const { data: supervisorRows } = await admin
    .from("user_roles")
    .select("user_id")
    .in("role", ESCALATION_TARGETS);
  const supervisors = Array.from(
    new Set((supervisorRows ?? []).map((r: { user_id: string }) => r.user_id)),
  );

  for (const request of overdue) {
    const { error: updateError } = await admin
      .from("requests")
      .update({ escalated_at: now })
      .eq("id", request.id)
      .is("escalated_at", null);
    if (updateError) fail(ErrorCode.INTERNAL, updateError);

    for (const supervisor of supervisors) {
      await notify(
        admin,
        supervisor,
        "SLA breach: request overdue",
        request.title,
        `/requests?request=${request.id}`,
      );
    }
    await audit(
      admin,
      ctx.userId,
      "request.sla_escalate",
      request.id,
      {
        stage: request.current_stage,
        due_at: request.due_at,
        supervisors_notified: supervisors.length,
      },
      ctx.correlationId,
    );
  }

  return { escalated: overdue.length };
}

/* -------------------------------- reads -------------------------------- */

export async function loadWorkflowContext(ctx: Ctx) {
  const roles = await rolesOf(ctx);
  const isStaff = [
    "registrar",
    "super_admin",
    "staff",
    "dean",
    "department_head",
    "teacher",
    "trainer",
  ].some((r) => roles.includes(r));
  // Stage definitions are staff-only at the table level. Students still need
  // stage labels for their own request timeline, so those are read through the
  // service role and stripped of internal config (approver role, SLA).
  const defsPromise = isStaff
    ? ctx.supabase
        .from("request_stage_definitions")
        .select("*")
        .order("request_type")
        .order("position")
    : (async () => {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data } = await supabaseAdmin
          .from("request_stage_definitions")
          .select(
            "id,request_type,stage_key,position,label_ar,label_en,requires_upload,is_terminal",
          )
          .order("request_type")
          .order("position");
        return { data };
      })();
  const [defs, staff] = await Promise.all([
    defsPromise,
    isStaff
      ? ctx.supabase
          .from("user_roles")
          .select("user_id,role,profiles:user_id(full_name_ar,full_name_en,email)")
      : Promise.resolve({ data: [] }),
  ]);

  const assignees = new Map<string, any>();
  for (const row of staff.data ?? []) {
    if (row.role === "student") continue;
    const existing = assignees.get(row.user_id) ?? {
      id: row.user_id,
      profile: row.profiles ?? null,
      roles: [],
    };
    existing.roles.push(row.role);
    assignees.set(row.user_id, existing);
  }

  return {
    roles,
    stageDefinitions: (defs.data ?? []) as StageDef[],
    assignees: Array.from(assignees.values()),
  };
}
