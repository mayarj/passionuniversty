/**
 * Multi-Party Authorization (MPA): the shape of a two-person approval.
 *
 * Client-safe. The action registry itself lives in `mpa.server.ts` because its
 * executors touch privileged clients.
 */
import { z } from "zod";

/** Every action that requires a second pair of eyes. */
export const MPA_ACTIONS = [
  "role.bulk_grant",
  "grades.release_final",
  "invoice.cancel",
  "announcement.broadcast_all",
] as const;

export type MpaActionKey = (typeof MPA_ACTIONS)[number];

export const MpaActionKeySchema = z.enum(MPA_ACTIONS);

/**
 * A campus-wide broadcast is drafted by a teacher but written by the approval,
 * so the whole draft travels in the payload. The author is NOT part of the
 * payload on purpose: the executor uses the request's own `initiator_id`, so a
 * proposer cannot attribute a broadcast to somebody else.
 */
export const BroadcastAllPayload = z.object({
  titleAr: z.string().trim().min(2).max(200),
  titleEn: z.string().trim().min(2).max(200),
  bodyAr: z.string().trim().min(2).max(8_000),
  bodyEn: z.string().trim().min(2).max(8_000),
  replyAllowed: z.boolean().default(false),
  publishAt: z.string().datetime().optional(),
  expiresAt: z.string().datetime().nullable().optional(),
});

export const MpaPayloads = {
  "role.bulk_grant": z.object({
    userIds: z.array(z.string().uuid()).min(1).max(200),
    role: z.string().min(1).max(64),
  }),
  "grades.release_final": z.object({
    courseId: z.string().uuid(),
    termId: z.string().uuid().optional(),
    released: z.boolean(),
  }),
  "invoice.cancel": z.object({
    invoiceId: z.string().uuid(),
  }),
  "announcement.broadcast_all": BroadcastAllPayload,
} as const satisfies Record<MpaActionKey, z.ZodTypeAny>;

export const ProposeInput = z.object({
  actionKey: MpaActionKeySchema,
  payload: z.unknown(),
  reason: z.string().trim().min(10).max(1000),
});

export const DecideInput = z.object({
  requestId: z.string().uuid(),
  approve: z.boolean(),
  note: z.string().trim().max(1000).optional(),
});

export const CancelInput = z.object({
  requestId: z.string().uuid(),
});

export type JsonValue =
  string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

export type ApprovalStatus = "pending" | "approved" | "rejected" | "cancelled" | "expired";

export interface ApprovalRequestRow {
  id: string;
  action_key: string;
  mutation_payload: Record<string, JsonValue>;
  initiator_id: string;
  approver_id: string | null;
  status: ApprovalStatus;
  reason: string | null;
  decision_note: string | null;
  decided_at: string | null;
  executed_at: string | null;
  execution_result: Record<string, JsonValue> | null;
  expires_at: string;
  created_at: string;
}

/** A request is actionable only while pending and unexpired. */
export function isActionable(
  row: Pick<ApprovalRequestRow, "status" | "expires_at">,
  now = new Date(),
): boolean {
  return row.status === "pending" && new Date(row.expires_at).getTime() > now.getTime();
}

/** Guards the invariant the database also enforces: no one approves their own request. */
export function canDecide(
  row: Pick<ApprovalRequestRow, "status" | "expires_at" | "initiator_id">,
  approverId: string,
  now = new Date(),
): boolean {
  return isActionable(row, now) && row.initiator_id !== approverId;
}

export function describeAction(key: string): string {
  switch (key) {
    case "role.bulk_grant":
      return "Bulk role grant";
    case "grades.release_final":
      return "Final grade release";
    case "invoice.cancel":
      return "Invoice cancellation";
    case "announcement.broadcast_all":
      return "Campus-wide broadcast";

    default:
      return key;
  }
}
