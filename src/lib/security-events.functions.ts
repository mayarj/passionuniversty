import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { ErrorCode } from "@/lib/server-errors";
import { deny } from "@/lib/deny";
import { securityEventSchema } from "@/lib/security-events.schemas";

/**
 * Reports a denied media permission check or a rejected realtime subscription.
 * Authenticated by design: the actor is taken from the session, never the body.
 */
export const reportSecurityEvent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => {
    const parsed = securityEventSchema.safeParse(input);
    if (!parsed.success) throw new Error(ErrorCode.INVALID_INPUT);
    return parsed.data;
  })
  .handler(async ({ data, context }) => {
    const { enforceRateLimit, RATE_RULES } = await import("@/lib/rate-limit.server");
    await enforceRateLimit(RATE_RULES.securityEvent, context.userId, { userId: context.userId });
    const { recordSecurityEvent } = await import("@/lib/security-events.server");
    const { clientIpFrom, userAgentFrom } = await import("@/lib/session-binding");
    let request: {
      ip?: string | null;
      userAgent?: string | null;
      referer?: string | null;
      requestId?: string | null;
    } = {};
    try {
      const headers = getRequest().headers;
      request = {
        ip: clientIpFrom(headers) || null,
        userAgent: userAgentFrom(headers),
        referer: headers.get("referer"),
        requestId: headers.get("cf-ray") ?? headers.get("x-request-id"),
      };
    } catch {
      // Header access is best-effort; the denial still gets audited.
    }
    return recordSecurityEvent(data, context.userId, request);
  });

/** Staff-only view of denial counters for the current server instance. */
export const readSecurityMetrics = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await context.supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", context.userId);
    const roles = (data ?? []).map((r) => r.role as string);
    if (!roles.some((r) => ["staff", "super_admin"].includes(r))) {
      deny(ErrorCode.FORBIDDEN, context);
    }
    const { securityMetrics } = await import("@/lib/security-events.server");
    return { metrics: securityMetrics() };
  });
