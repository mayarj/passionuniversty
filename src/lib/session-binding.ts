/**
 * Pure session-binding logic. No I/O, so the drift rules are unit-testable and
 * shared between the middleware and the step-up flow.
 *
 * A session is bound to two signals: the browser signature (user-agent) and the
 * network it came from. The user-agent must never change inside one session; the
 * network is treated differently depending on how much damage the session can
 * do (see `driftDecision`).
 */

/** Roles whose sessions can move money, grades, or records. */
export const PRIVILEGED_ROLES = [
  "super_admin",
  "admin",
  "staff",
  "registrar",
  "finance_staff",
  "teacher",
  "trainer",
  "student_affairs",
  "exam_board",
  "department_head",
  "dean",
] as const;

/** Error message thrown when a privileged session must re-prove its identity. */
export const STEP_UP_REQUIRED = "forbidden:requires_mfa";

export type SessionTier = "standard" | "privileged";

export function tierForRoles(roles: readonly string[]): SessionTier {
  return roles.some((role) => (PRIVILEGED_ROLES as readonly string[]).includes(role))
    ? "privileged"
    : "standard";
}

/**
 * Collapses a client address to the block it belongs to so that ordinary
 * carrier/NAT roaming inside one network does not read as a new location:
 * /24 for IPv4, /48 for IPv6. Unknown addresses collapse to "unknown", which
 * matches itself and therefore never triggers a false anomaly.
 */
export function ipPrefixOf(rawIp: string | null | undefined): string {
  const ip = (rawIp ?? "").trim().split(",")[0]?.trim() ?? "";
  if (!ip) return "unknown";

  if (ip.includes(".") && !ip.includes(":")) {
    const parts = ip.split(".");
    if (parts.length !== 4) return "unknown";
    return `${parts[0]}.${parts[1]}.${parts[2]}.0/24`;
  }

  if (ip.includes(":")) {
    const groups = ip.split(":").filter((g) => g.length > 0);
    if (groups.length < 3) return "unknown";
    return `${groups[0]}:${groups[1]}:${groups[2]}::/48`;
  }

  return "unknown";
}

/** Reads the client address the Cloudflare edge saw, falling back to proxy headers. */
export function clientIpFrom(headers: Headers): string {
  return (
    headers.get("cf-connecting-ip") ??
    headers.get("x-forwarded-for") ??
    headers.get("x-real-ip") ??
    ""
  );
}

export function userAgentFrom(headers: Headers): string {
  return (headers.get("user-agent") ?? "").trim().slice(0, 512) || "unknown";
}

export interface StoredFingerprint {
  ua_hash: string;
  ip_prefix: string;
  status: string;
}

export interface CurrentFingerprint {
  uaHash: string;
  ipPrefix: string;
}

export type DriftDecision =
  | { outcome: "ok"; refreshIp: boolean }
  | { outcome: "revoke"; reason: "user_agent_drift" | "revoked" }
  | { outcome: "step_up"; reason: "ip_drift" };

/**
 * The single decision table for session drift.
 *
 * - user-agent drift always kills the session: no legitimate client changes it
 *   mid-session, so it means the token is being replayed elsewhere.
 * - network drift is tolerated for standard (student) sessions, and forces a
 *   TOTP step-up for privileged sessions instead of destroying their work.
 */
export function driftDecision(
  stored: StoredFingerprint,
  current: CurrentFingerprint,
  tier: SessionTier,
): DriftDecision {
  if (stored.status === "revoked") return { outcome: "revoke", reason: "revoked" };
  if (stored.ua_hash !== current.uaHash) {
    return { outcome: "revoke", reason: "user_agent_drift" };
  }

  const ipChanged = stored.ip_prefix !== current.ipPrefix;

  if (stored.status === "step_up_required") return { outcome: "step_up", reason: "ip_drift" };
  if (!ipChanged) return { outcome: "ok", refreshIp: false };
  if (tier === "privileged") return { outcome: "step_up", reason: "ip_drift" };
  return { outcome: "ok", refreshIp: true };
}
