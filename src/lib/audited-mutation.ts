/**
 * Centralized write + audit layer.
 *
 * Every insert/update/delete on user-facing data goes through `auditedMutation`
 * (or the `useAuditedMutation` hook). The write itself still runs on the browser
 * client so RLS applies as the signed-in user; the audit row is written
 * server-side with the service role because `audit_log` is not client-writable.
 *
 * The ESLint rule `no-restricted-syntax` in eslint.config.js forbids direct
 * `.insert(` / `.update(` / `.delete(` / `.upsert(` calls on the Supabase
 * browser client outside this file, so a missing audit entry fails lint instead
 * of silently shipping.
 */
import { useMutation, type UseMutationOptions } from "@tanstack/react-query";
import { recordAudit } from "@/lib/admin.functions";
import { redact } from "@/lib/redact";

export type AuditOp = "create" | "update" | "delete";

export interface AuditDescriptor {
  /** Table or domain object being changed, e.g. "programs". */
  entity: string;
  op: AuditOp;
  /** Row id when known. Resolved after the write when a function is given. */
  entityId?: string | null;
  metadata?: Record<string, unknown> | null;
}

/**
 * Strips sensitive keys (password, token, secret, national_id, authorization,
 * …) and identifier-length digit runs from audit metadata before it leaves the
 * browser (audit M03). The `audit_log_redact_metadata_trg` trigger applies the
 * same rule in Postgres; this keeps the values off the wire as well.
 */
export function redactAuditMetadata(
  metadata: Record<string, unknown> | null | undefined,
): Record<string, unknown> | null {
  if (metadata == null) return null;
  return redact(metadata) as Record<string, unknown>;
}

function actionName(d: AuditDescriptor) {
  return `${d.entity}.${d.op}`;
}

/**
 * A Postgrest call resolves with `{ data, error }` instead of rejecting, so a
 * denied or failed write looks like a success to `await`. Treat any result that
 * carries an `error` as a non-write: auditing it would fill the trail with
 * changes that never happened.
 */
function isFailedResult(result: unknown): boolean {
  return (
    result != null &&
    typeof result === "object" &&
    "error" in result &&
    (result as { error: unknown }).error != null
  );
}

/**
 * Runs a write and records exactly one audit entry for it. Audit failures never
 * roll back or hide a successful write; they are reported to the console so the
 * gap is visible without breaking the user's action.
 */
export async function auditedMutation<T>(
  descriptor: AuditDescriptor,
  write: () => Promise<T>,
  resolveId?: (result: T) => string | null | undefined,
): Promise<T> {
  const result = await write();
  if (isFailedResult(result)) return result;
  const entityId = resolveId ? resolveId(result) : descriptor.entityId;
  try {
    await recordAudit({
      data: {
        action: actionName(descriptor),
        entity: descriptor.entity,
        entityId: entityId ?? null,
        metadata: redactAuditMetadata(descriptor.metadata),
      },
    });
  } catch (error) {
    console.error("[audit] failed to record", actionName(descriptor), error);
  }
  return result;
}

/**
 * React Query mutation that is audited by construction. Use this instead of
 * `useMutation` for anything that writes user-facing data.
 */
export function useAuditedMutation<TData, TVars>(
  descriptor: AuditDescriptor | ((vars: TVars) => AuditDescriptor),
  write: (vars: TVars) => Promise<TData>,
  options?: Omit<UseMutationOptions<TData, Error, TVars>, "mutationFn">,
  resolveId?: (result: TData) => string | null | undefined,
) {
  return useMutation<TData, Error, TVars>({
    ...options,
    mutationFn: (vars: TVars) =>
      auditedMutation(
        typeof descriptor === "function" ? descriptor(vars) : descriptor,
        () => write(vars),
        resolveId,
      ),
  });
}
