import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";
import { guardMobileApiResponse } from "./lib/mobile-router-guard";
import { applySecurityHeaders } from "./lib/security-headers";

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
function isConnectionAbort(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const cause = error.cause;
  return (
    error.name === "AbortError" ||
    error.message === "aborted" ||
    (cause instanceof Error && (cause.name === "AbortError" || cause.message === "aborted"))
  );
}

async function normalizeCatastrophicSsrResponse(
  request: Request,
  response: Response,
): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!isH3SwallowedErrorBody(body)) return response;

  const capturedError = consumeLastCapturedError();
  if (request.signal.aborted || isConnectionAbort(capturedError)) {
    return new Response(null, { status: 499, statusText: "Client Closed Request" });
  }
  console.error(capturedError ?? new Error(`h3 swallowed SSR error: ${body}`));
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

function isH3SwallowedErrorBody(body: string): boolean {
  try {
    const payload = JSON.parse(body) as { unhandled?: unknown; message?: unknown };
    return payload.unhandled === true && payload.message === "HTTPError";
  } catch {
    return false;
  }
}

const PUBLIC_CACHEABLE_PATHS = new Set([
  "/",
  "/about",
  "/programs-info",
  "/admissions-info",
  "/accreditations",
  "/faqs",
  "/news",
  "/contact",
]);

function applyPublicCacheHeaders(request: Request, response: Response): Response {
  if (request.method !== "GET") return response;
  const url = new URL(request.url);
  if (!PUBLIC_CACHEABLE_PATHS.has(url.pathname)) return response;
  if (response.status !== 200) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("text/html")) return response;
  // Do not cache authenticated responses (Supabase cookie / Authorization).
  if (request.headers.get("cookie")?.includes("sb-") || request.headers.get("authorization")) {
    return response;
  }
  const headers = new Headers(response.headers);
  if (!headers.has("cache-control")) {
    headers.set("cache-control", "public, s-maxage=300, stale-while-revalidate=3600");
    headers.set("vary", "Accept-Language, Cookie");
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    try {
      const handler = await getServerEntry();
      const response = await handler.fetch(request, env, ctx);
      // Mobile API paths must never answer the SPA shell: a non-JSON body there
      // becomes a JSON 404/405 envelope. Non-API paths fall through unchanged.
      const guarded = guardMobileApiResponse(request, response);
      if (guarded) return applySecurityHeaders(guarded);
      const normalized = await normalizeCatastrophicSsrResponse(request, response);
      return applySecurityHeaders(applyPublicCacheHeaders(request, normalized));
    } catch (error) {
      if (request.signal.aborted || isConnectionAbort(error)) {
        return new Response(null, { status: 499, statusText: "Client Closed Request" });
      }
      console.error(error);
      return applySecurityHeaders(
        new Response(renderErrorPage(), {
          status: 500,
          headers: { "content-type": "text/html; charset=utf-8" },
        }),
      );
    }
  },
};
