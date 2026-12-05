/**
 * Scheduler entry point for the operations jobs.
 *
 * Lives under /api/public/* because the caller is a scheduler with no session,
 * so authentication is the shared secret checked here — constant-time, and
 * required before any work happens. Two ticks are supported:
 *
 *   POST /api/public/ops/cron?tick=frequent   (every 5 minutes)
 *   POST /api/public/ops/cron?tick=daily      (once a day)
 *
 * Header: `x-ops-cron-secret: <OPS_CRON_SECRET>`
 */
import { createFileRoute } from "@tanstack/react-router";

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function handle(request: Request): Promise<Response> {
  const expected = process.env["OPS_CRON_SECRET"] ?? "";
  const provided = request.headers.get("x-ops-cron-secret") ?? "";
  if (!expected || !safeEqual(provided, expected)) {
    return new Response(JSON.stringify({ ok: false, error: { code: "unauthorized" } }), {
      status: 401,
      headers: { "content-type": "application/json", "cache-control": "no-store" },
    });
  }

  const tick = new URL(request.url).searchParams.get("tick") === "daily" ? "daily" : "frequent";
  const { runJobs, FREQUENT_JOBS, DAILY_JOBS } = await import("@/lib/ops-jobs.server");
  const { sanitizeCorrelationId } = await import("@/lib/correlation");
  const correlationId = sanitizeCorrelationId(
    request.headers.get("x-correlation-id"),
    `cron-${tick}-${Date.now().toString(36)}`,
  );
  const results = await runJobs(tick === "daily" ? DAILY_JOBS : FREQUENT_JOBS, correlationId);

  return new Response(JSON.stringify({ ok: true, data: { tick, correlationId, results } }), {
    status: results.some((r) => r.status === "failed") ? 500 : 200,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}

export const Route = createFileRoute("/api/public/ops/cron")({
  server: {
    handlers: {
      POST: async ({ request }) => handle(request),
      // GET is accepted so schedulers that only issue GETs still work; the
      // secret check is identical, so this is not a weaker path.
      GET: async ({ request }) => handle(request),
    },
  },
});
