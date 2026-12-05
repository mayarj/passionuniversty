/**
 * Single rolling-window rate limiter for the whole app.
 *
 * Every throttled action writes one row into `rate_limit_events` with the
 * service role (callers must never be able to edit their own usage ledger) and
 * the limiter counts rows inside the window before allowing the action.
 *
 * Adding a new throttled surface means adding a rule here — never a second
 * counting implementation.
 */
import { ErrorCode, fail } from "@/lib/server-errors";

export interface RateRule {
  bucket: string;
  /** Max events allowed inside the window. */
  limit: number;
  windowSeconds: number;
}

export const RATE_RULES = {
  aiAsk: { bucket: "ai.ask", limit: 10, windowSeconds: 60 },
  /** Per-user daily AI question budget: caps cost spikes even for patient abusers. */
  aiAskDaily: { bucket: "ai.ask_daily", limit: 120, windowSeconds: 86400 },
  authSignIn: { bucket: "auth.sign_in", limit: 8, windowSeconds: 300 },
  authSignUp: { bucket: "auth.sign_up", limit: 5, windowSeconds: 3600 },
  authRecovery: { bucket: "auth.recovery", limit: 4, windowSeconds: 3600 },
  authMagicLink: { bucket: "auth.magic_link", limit: 5, windowSeconds: 3600 },
  authMfa: { bucket: "auth.mfa", limit: 10, windowSeconds: 300 },
  upload: { bucket: "storage.upload", limit: 40, windowSeconds: 600 },
  /** Applicant claiming an interview slot: stops slot-sniping loops. */
  slotBooking: { bucket: "admissions.slot_booking", limit: 10, windowSeconds: 600 },
  /** Applicant cancelling an interview (frees a slot again). */
  interviewCancel: { bucket: "admissions.interview_cancel", limit: 6, windowSeconds: 600 },
  /** Applicant answering a conditional offer. */
  offerResponse: { bucket: "admissions.offer_response", limit: 6, windowSeconds: 3600 },
  /** Staff decisions: generous, but bounded against scripted mass decisions. */
  admissionDecision: { bucket: "admissions.decision", limit: 60, windowSeconds: 600 },
  /** Total bytes a single user may push through uploads per window. */
  uploadBytes: { bucket: "storage.upload_bytes", limit: 200 * 1024 * 1024, windowSeconds: 600 },
  /** Personal-data export: a few per hour is generous for a self-service download. */
  gdprExport: { bucket: "gdpr.export", limit: 3, windowSeconds: 3600 },
  /** Erasure requests: one open request per user is enforced; this caps noise. */
  gdprErasure: { bucket: "gdpr.erasure", limit: 3, windowSeconds: 86400 },
  /** On-site payment declarations: a few per hour is generous for real payments. */
  onsiteDeclare: { bucket: "fees.onsite_declare", limit: 6, windowSeconds: 3600 },
  /** Chat participant email lookups: bounds address-book enumeration. */
  chatLookup: { bucket: "messaging.lookup", limit: 20, windowSeconds: 600 },
  /** Public application form: a few submissions per sender per hour. */
  publicApply: { bucket: "admissions.public_apply", limit: 5, windowSeconds: 3600 },
  /** Public contact form: a few messages per sender per hour is generous. */
  /** Staff-initiated student password resets: per staff member, then per student. */
  studentPasswordResetActor: {
    bucket: "students.password_reset_actor",
    limit: 10,
    windowSeconds: 3600,
  },
  studentPasswordResetTarget: {
    bucket: "students.password_reset_target",
    limit: 3,
    windowSeconds: 3600,
  },
  contactSubmit: { bucket: "contact.submit", limit: 5, windowSeconds: 3600 },
  /** Founder-created admin accounts. */
  adminAccountCreate: { bucket: "admin.account_create", limit: 5, windowSeconds: 3600 },
  /** Client-initiated audit entries (auditedMutation). */
  recordAudit: { bucket: "audit.client_write", limit: 60, windowSeconds: 60 },
  /** Client-reported security events (denied media/realtime). */
  securityEvent: { bucket: "security.event_report", limit: 30, windowSeconds: 60 },
} satisfies Record<string, RateRule>;

export type RateRuleKey = keyof typeof RATE_RULES;

interface EnforceOptions {
  /** Weight of this event; used for byte budgets. Defaults to 1. */
  weight?: number;
  userId?: string | null;
  metadata?: Record<string, unknown>;
  /** When false, only checks the budget without recording an event. */
  record?: boolean;
}

/**
 * Throws `ErrorCode.RATE_LIMITED` when `subject` has exhausted `rule` inside
 * its window, otherwise records the event and returns the remaining budget.
 */
export async function enforceRateLimit(
  rule: RateRule,
  subject: string,
  options: EnforceOptions = {},
): Promise<{ remaining: number }> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const weight = Math.max(1, Math.floor(options.weight ?? 1));
  const since = new Date(Date.now() - rule.windowSeconds * 1000).toISOString();

  const { data, error } = await supabaseAdmin
    .from("rate_limit_events")
    .select("weight")
    .eq("bucket", rule.bucket)
    .eq("subject", subject)
    .gte("created_at", since);
  if (error) fail(ErrorCode.INTERNAL, error);

  const used = (data ?? []).reduce((n, row) => n + (row.weight ?? 1), 0);
  if (used + weight > rule.limit) throw new Error(ErrorCode.RATE_LIMITED);

  if (options.record !== false) {
    await supabaseAdmin.from("rate_limit_events").insert({
      bucket: rule.bucket,
      subject,
      user_id: options.userId ?? null,
      weight,
      metadata: (options.metadata ?? null) as never,
    });
  }

  return { remaining: Math.max(0, rule.limit - used - weight) };
}

/** Stable, non-reversible key so raw emails are not stored in the ledger. */
export async function hashSubject(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value.trim().toLowerCase());
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
