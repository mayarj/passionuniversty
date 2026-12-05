/**
 * Messaging server logic (server-only).
 *
 * The chat participant lookup cannot run from the browser: profiles RLS hides
 * other users' rows, so an exact-email search would always come back empty.
 * The lookup therefore runs here with the service role, is rate-limited per
 * caller against address-book enumeration, and returns only the minimum the
 * UI needs (id + display name) — never phone, national id, or other PII.
 */
import { ErrorCode, fail } from "@/lib/server-errors";
import { RATE_RULES, enforceRateLimit } from "@/lib/rate-limit.server";

export interface Ctx {
  userId: string;
}

export type ChatParticipant = {
  id: string;
  full_name_ar: string | null;
  full_name_en: string | null;
  email: string | null;
};

/** Exact, case-insensitive email match. Returns null when there is no user. */
export async function findParticipantByEmail(
  ctx: Ctx,
  rawEmail: string,
): Promise<ChatParticipant | null> {
  const email = rawEmail.trim().toLowerCase();
  if (!/^[^\s@%_\\]+@[^\s@%_\\]+\.[^\s@%_\\]+$/.test(email) || email.length > 320) {
    fail(ErrorCode.INVALID_INPUT, "not an email address");
  }
  await enforceRateLimit(RATE_RULES.chatLookup, ctx.userId, { userId: ctx.userId });

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin
    .from("profiles")
    .select("id, full_name_ar, full_name_en, email")
    .eq("email", email)
    .limit(1)
    .maybeSingle();
  if (error) fail(ErrorCode.INTERNAL, error);
  if (!data || data.id === ctx.userId) return null;
  return data as ChatParticipant;
}
