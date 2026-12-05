/**
 * MPA execution core. Server-only: holds the action registry, its executors,
 * and the state machine calls that the database trigger also enforces.
 */
import {
  canDecide,
  MpaPayloads,
  type ApprovalRequestRow,
  type MpaActionKey,
} from "@/lib/mpa.schemas";
import { ErrorCode, fail } from "@/lib/server-errors";

type Admin = Awaited<typeof import("@/integrations/supabase/client.server")>["supabaseAdmin"];

interface ActionDefinition {
  /** Roles allowed to APPROVE this action (and, by default, to propose it). */
  roles: readonly string[];
  /**
   * Roles allowed to propose but NOT to approve. Used where the person who
   * needs the change is deliberately not one of the people who may sign it off
   * — a teacher requesting a campus-wide broadcast, for example.
   */
  proposerRoles?: readonly string[];
  execute: (
    admin: Admin,
    payload: unknown,
    actorId: string,
    initiatorId: string,
  ) => Promise<unknown>;
}

const ACTIONS: Record<MpaActionKey, ActionDefinition> = {
  "role.bulk_grant": {
    roles: ["super_admin"],
    execute: async (admin, payload, approverId) => {
      const { userIds, role } = MpaPayloads["role.bulk_grant"].parse(payload);
      if (role === "super_admin" || role === "admin") {
        const { isFounderEmail } = await import("@/lib/roles");
        const { data: approver } = await admin.auth.admin.getUserById(approverId);
        if (!isFounderEmail(approver?.user?.email)) {
          throw new Error(ErrorCode.FORBIDDEN);
        }
      }
      const { error } = await admin.from("user_roles").upsert(
        userIds.map((user_id) => ({ user_id, role: role as never })),
        { onConflict: "user_id,role" },
      );
      if (error) fail(ErrorCode.INTERNAL, error);
      return { granted: userIds.length, role };
    },
  },
  "grades.release_final": {
    roles: ["super_admin", "registrar", "exam_board"],
    execute: async (admin, payload) => {
      const { courseId, termId, released } = MpaPayloads["grades.release_final"].parse(payload);
      let query = admin
        .from("enrollments")
        .update({ final_released: released })
        .eq("course_id", courseId);
      if (termId) query = query.eq("term_id", termId);
      const { error } = await query;
      if (error) fail(ErrorCode.INTERNAL, error);
      if (released) {
        const { notifyFinalRelease } = await import("@/lib/grade-release.server");
        await notifyFinalRelease(courseId);
      }
      return { courseId, termId: termId ?? null, released };
    },
  },
  "invoice.cancel": {
    roles: ["super_admin", "finance_staff"],
    execute: async (admin, payload) => {
      const { invoiceId } = MpaPayloads["invoice.cancel"].parse(payload);
      const { error } = await admin
        .from("invoices")
        .update({ status: "cancelled" as never })
        .eq("id", invoiceId);
      if (error) fail(ErrorCode.INTERNAL, error);
      return { invoiceId, status: "cancelled" };
    },
  },
  /**
   * A teacher cannot write an `all_students` announcement — RLS forbids it —
   * so the draft is held here and written on approval, attributed to the
   * teacher who proposed it (`initiatorId`, never a payload field), then fanned
   * out through the normal announcement path.
   */
  "announcement.broadcast_all": {
    roles: ["super_admin", "admin", "registrar", "student_affairs"],
    proposerRoles: ["teacher", "trainer", "dean", "department_head"],
    execute: async (admin, payload, _actorId, initiatorId) => {
      const draft = MpaPayloads["announcement.broadcast_all"].parse(payload);
      const { data, error } = await admin
        .from("announcements")
        .insert({
          author_id: initiatorId,
          audience: "all_students",
          course_id: null,
          title_ar: draft.titleAr,
          title_en: draft.titleEn,
          body_ar: draft.bodyAr,
          body_en: draft.bodyEn,
          reply_allowed: draft.replyAllowed,
          publish_at: draft.publishAt ?? new Date().toISOString(),
          expires_at: draft.expiresAt ?? null,
        })
        .select("*")
        .single();
      if (error || !data) fail(ErrorCode.INTERNAL, error);

      let notified = 0;
      if (new Date(data.publish_at).getTime() <= Date.now()) {
        const { fanOutAnnouncement } = await import("@/lib/announcements.server");
        notified = await fanOutAnnouncement(data as never);
      }
      return { announcementId: data.id, notified, scheduledFor: data.publish_at };
    },
  },
};

export function actionDefinition(key: MpaActionKey): ActionDefinition {
  return ACTIONS[key];
}

async function admin(): Promise<Admin> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

async function rolesOf(userId: string): Promise<string[]> {
  const db = await admin();
  const { data } = await db.from("user_roles").select("role").eq("user_id", userId);
  return (data ?? []).map((r: { role: string }) => r.role);
}

export async function assertActionRole(
  userId: string,
  key: MpaActionKey,
  mode: "propose" | "approve" = "approve",
): Promise<void> {
  const definition = ACTIONS[key];
  const allowed =
    mode === "propose"
      ? [...definition.roles, ...(definition.proposerRoles ?? [])]
      : definition.roles;
  const roles = await rolesOf(userId);
  if (!roles.some((role) => allowed.includes(role))) throw new Error(ErrorCode.FORBIDDEN);
}

async function audit(actorId: string, action: string, requestId: string, metadata: unknown) {
  const db = await admin();
  await db.from("audit_log").insert({
    actor_id: actorId,
    action,
    entity: "approval_requests",
    entity_id: requestId,
    metadata: metadata as never,
  });
}

export async function proposeAction(
  userId: string,
  actionKey: MpaActionKey,
  payload: unknown,
  reason: string,
): Promise<ApprovalRequestRow> {
  await assertActionRole(userId, actionKey, "propose");
  // Validate the payload at proposal time so an approver never signs off on
  // something that cannot execute.
  const parsed = MpaPayloads[actionKey].safeParse(payload);
  if (!parsed.success) fail(ErrorCode.INVALID_INPUT, parsed.error.issues);

  const db = await admin();
  const { data, error } = await db
    .from("approval_requests")
    .insert({
      action_key: actionKey,
      mutation_payload: parsed.data as never,
      initiator_id: userId,
      reason,
    })
    .select("*")
    .single();
  if (error || !data) fail(ErrorCode.INTERNAL, error);

  await audit(userId, "mpa.proposed", data.id, { action_key: actionKey });
  return data as unknown as ApprovalRequestRow;
}

export async function decideAction(
  approverId: string,
  requestId: string,
  approve: boolean,
  note?: string,
): Promise<ApprovalRequestRow> {
  const db = await admin();
  const { data: row } = await db
    .from("approval_requests")
    .select("*")
    .eq("id", requestId)
    .maybeSingle();
  if (!row) throw new Error(ErrorCode.NOT_FOUND);

  const request = row as unknown as ApprovalRequestRow;
  const key = request.action_key as MpaActionKey;
  if (!(key in ACTIONS)) throw new Error(ErrorCode.INVALID_INPUT);
  await assertActionRole(approverId, key);

  if (!canDecide(request, approverId)) throw new Error(ErrorCode.FORBIDDEN);

  if (!approve) {
    const { data: rejected, error } = await db
      .from("approval_requests")
      .update({ status: "rejected", approver_id: approverId, decision_note: note ?? null })
      .eq("id", requestId)
      .eq("status", "pending")
      .select("*")
      .single();
    if (error || !rejected) fail(ErrorCode.INVALID_INPUT, error);
    await audit(approverId, "mpa.rejected", requestId, { action_key: key });
    return rejected as unknown as ApprovalRequestRow;
  }

  // Claim the request first: the conditional update is the concurrency guard,
  // so two approvers cannot both execute the same mutation.
  const { data: claimed, error: claimError } = await db
    .from("approval_requests")
    .update({ status: "approved", approver_id: approverId, decision_note: note ?? null })
    .eq("id", requestId)
    .eq("status", "pending")
    .select("*")
    .single();
  if (claimError || !claimed) fail(ErrorCode.INVALID_INPUT, claimError);

  let result: unknown;
  try {
    result = await ACTIONS[key].execute(
      db,
      request.mutation_payload,
      approverId,
      request.initiator_id,
    );
  } catch (err) {
    // Release the claim so a transient execution error does not leave the request
    // permanently stuck in `approved` with `executed_at = null`.
    await db
      .from("approval_requests")
      .update({ status: "pending", approver_id: null, decision_note: null })
      .eq("id", requestId)
      .eq("status", "approved")
      .is("executed_at", null);
    throw err;
  }

  const { data: executed } = await db
    .from("approval_requests")
    .update({ executed_at: new Date().toISOString(), execution_result: result as never })
    .eq("id", requestId)
    .select("*")
    .single();

  await audit(approverId, "mpa.approved", requestId, { action_key: key, result });
  return (executed ?? claimed) as unknown as ApprovalRequestRow;
}

export async function cancelAction(userId: string, requestId: string): Promise<void> {
  const db = await admin();
  const { data, error } = await db
    .from("approval_requests")
    .update({ status: "cancelled" })
    .eq("id", requestId)
    .eq("initiator_id", userId)
    .eq("status", "pending")
    .select("id")
    .single();
  if (error || !data) fail(ErrorCode.INVALID_INPUT, error);
  await audit(userId, "mpa.cancelled", requestId, {});
}

/**
 * The approval queue. Approvers see every request for the actions they may sign
 * off; a proposer who may NOT approve (a teacher requesting a broadcast) still
 * sees their own requests, so they can follow or cancel them without gaining
 * sight of anybody else's.
 */
export async function listActionable(userId: string): Promise<ApprovalRequestRow[]> {
  const db = await admin();
  const roles = await rolesOf(userId);
  const all = Object.keys(ACTIONS) as MpaActionKey[];
  const approvable = all.filter((key) => ACTIONS[key].roles.some((role) => roles.includes(role)));
  const proposable = all.filter(
    (key) =>
      !approvable.includes(key) &&
      (ACTIONS[key].proposerRoles ?? []).some((role) => roles.includes(role)),
  );
  if (approvable.length === 0 && proposable.length === 0) return [];

  const query = db
    .from("approval_requests")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(100);

  const { data } = approvable.length
    ? await query.or(
        [
          `action_key.in.(${approvable.join(",")})`,
          ...(proposable.length
            ? [`and(initiator_id.eq.${userId},action_key.in.(${proposable.join(",")}))`]
            : []),
        ].join(","),
      )
    : await query.eq("initiator_id", userId).in("action_key", proposable);

  return (data ?? []) as unknown as ApprovalRequestRow[];
}
