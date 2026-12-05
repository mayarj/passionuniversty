/**
 * Pure ShamCash payment helpers, shared by the server functions, the webhook
 * route and the unit tests. Nothing here touches the network or the database,
 * so every rule below is independently testable.
 */

export const PROVIDER_CODE = "shamcash";

export type AttemptStatus = "pending" | "succeeded" | "failed" | "expired" | "cancelled";

/** Terminal statuses the settlement routine accepts. */
export type SettleStatus = Exclude<AttemptStatus, "pending">;

/** Gateway statuses mapped onto our own lifecycle. Unknown values are rejected. */
const GATEWAY_STATUS_MAP: Record<string, SettleStatus> = {
  paid: "succeeded",
  captured: "succeeded",
  success: "succeeded",
  succeeded: "succeeded",
  completed: "succeeded",
  failed: "failed",
  declined: "failed",
  error: "failed",
  expired: "expired",
  timeout: "expired",
  cancelled: "cancelled",
  canceled: "cancelled",
  voided: "cancelled",
};

export function mapGatewayStatus(raw: string | undefined | null): SettleStatus | null {
  if (!raw) return null;
  return GATEWAY_STATUS_MAP[raw.trim().toLowerCase()] ?? null;
}

export function attemptStatusVariant(
  status: AttemptStatus | string,
): "default" | "secondary" | "destructive" | "outline" {
  switch (status) {
    case "succeeded":
      return "default";
    case "pending":
      return "secondary";
    case "failed":
      return "destructive";
    default:
      return "outline";
  }
}

/** A pending attempt is only reusable while it has not timed out and has a checkout URL. */
export function isReusable(attempt: {
  status: string;
  expires_at?: string | null;
  checkout_url?: string | null;
}): boolean {
  if (attempt.status !== "pending") return false;
  if ("checkout_url" in attempt && !attempt.checkout_url) return false;
  if (!attempt.expires_at) return true;
  return new Date(attempt.expires_at).getTime() > Date.now();
}

/** Amount a student may still pay on an invoice, rounded to cents. */
export function outstandingOf(invoice: {
  total_amount?: number | string | null;
  paid_amount?: number | string | null;
}): number {
  const total = Number(invoice.total_amount ?? 0);
  const paid = Number(invoice.paid_amount ?? 0);
  return Number(Math.max(total - paid, 0).toFixed(2));
}

/**
 * Canonical string the gateway signs: `<timestamp>.<raw body>`. Signing the
 * timestamp too is what makes an intercepted callback un-replayable.
 */
export function signaturePayload(timestamp: string, rawBody: string): string {
  return `${timestamp}.${rawBody}`;
}

/** Callbacks older than this are refused even with a valid signature. */
export const WEBHOOK_TOLERANCE_SECONDS = 300;

export function isFreshTimestamp(
  timestamp: string,
  nowMs: number = Date.now(),
  toleranceSeconds: number = WEBHOOK_TOLERANCE_SECONDS,
): boolean {
  const seconds = Number(timestamp);
  if (!Number.isFinite(seconds) || seconds <= 0) return false;
  return Math.abs(nowMs / 1000 - seconds) <= toleranceSeconds;
}

/** Deterministic reference we hand to the gateway for one attempt. */
export function providerRefFor(idempotencyKey: string): string {
  return `SC-${idempotencyKey.replace(/-/g, "").slice(0, 24).toUpperCase()}`;
}

/** ShamCash bill status ids (E-Payment spec §6.3). Refunds are handled separately via review flags. */
export function mapShamCashStatusId(statusId: unknown): SettleStatus | null {
  switch (Number(statusId)) {
    case 4: // paid
      return "succeeded";
    case 3:
      return "expired";
    default:
      return null; // 1 = pending, 2 = refunded, 5 = partly refunded, or unknown
  }
}

/** True when ShamCash reports a full (2) or partial (5) refund that requires finance review. */
export function isShamCashRefundStatusId(statusId: unknown): boolean {
  const n = Number(statusId);
  return n === 2 || n === 5;
}

/** ShamCash currency ids: 1 = USD, 2 = SYP. Anything else is unsupported. */
export function shamCashCurrencyId(currency: string | null | undefined): 1 | 2 | null {
  const c = (currency ?? "").trim().toUpperCase();
  if (c === "USD") return 1;
  if (c === "SYP") return 2;
  return null;
}

/** Reverse map from ShamCash currencyId back to ISO currency code. */
export function shamCashCurrencyCode(currencyId: unknown): "USD" | "SYP" | null {
  switch (Number(currencyId)) {
    case 1:
      return "USD";
    case 2:
      return "SYP";
    default:
      return null;
  }
}

/** Only absolute https URLs on the gateway's own hosts are ever handed to a browser. */
export function isSafeCheckoutUrl(url: string | null | undefined, allowedHost?: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return false;
    if (allowedHost && parsed.hostname.toLowerCase() !== allowedHost.toLowerCase()) return false;
    return true;
  } catch {
    return false;
  }
}
