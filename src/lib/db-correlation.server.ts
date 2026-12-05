/**
 * Correlation-id propagation into the database (plan §2.3).
 *
 * `correlationMiddleware` gives every server-function call an id, but a write
 * issued through PostgREST does not carry it, so audit rows written by database
 * triggers had no id at all. PostgREST exposes incoming HTTP headers to SQL as
 * the `request.headers` GUC, so the fix is to send the id as a header on the
 * data-API request: `private.current_correlation_id()` reads it and the
 * `audit_log_stamp_correlation_trg` trigger stamps it onto trigger-written rows.
 *
 * Rows written without a header still get `txid:<xid>`, so a trigger cascade
 * remains groupable — see docs/system-bible/70-observability-and-failure-modes.md.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

export const CORRELATION_HEADER = "x-correlation-id";

const cache = new Map<string, SupabaseClient<Database>>();

/**
 * A service-role client that tags every data-API request with `correlationId`.
 * Falls back to the shared admin client when the environment is incomplete, so
 * observability plumbing can never be the reason a write fails.
 */
export async function adminForCorrelation(
  correlationId: string | null | undefined,
): Promise<SupabaseClient<Database>> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const id = correlationId?.trim();
  const url = process.env["SUPABASE_URL"];
  const key = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (!id || !url || !key) return supabaseAdmin as unknown as SupabaseClient<Database>;

  const cached = cache.get(id);
  if (cached) return cached;
  // Bounded: one entry per in-flight correlation id, cleared as ids rotate.
  if (cache.size > 32) cache.clear();

  const isOpaqueSecret = key.startsWith("sb_secret_");
  const client = createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      headers: { [CORRELATION_HEADER]: id, apikey: key },
      fetch: isOpaqueSecret
        ? (input, init) => {
            const headers = new Headers(init?.headers);
            headers.delete("authorization");
            return fetch(input, { ...init, headers });
          }
        : undefined,
    },
  });
  cache.set(id, client);
  return client;
}
