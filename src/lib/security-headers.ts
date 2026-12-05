/**
 * HTTP security headers for every Worker response (audit H06).
 *
 * Sessions live in localStorage, so the CSP is the main XSS backstop.
 * 'unsafe-inline' stays on script-src/style-src because TanStack Start emits
 * inline hydration scripts and Radix/Tailwind set inline styles; nonces would
 * need framework support we do not have yet.
 *
 * - connect-src: same origin plus Lovable Cloud / Supabase (REST, Storage,
 *   Auth over https; Realtime over wss). Every other network call is made
 *   server-side, never from the browser.
 * - frame-src: the PDF preview dialog renders a same-origin blob: URL.
 * - frame-ancestors: blocks third-party framing while keeping the Lovable
 *   editor preview working (used instead of X-Frame-Options: DENY).
 */
export const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https:",
  "connect-src 'self' https://*.supabase.co wss://*.supabase.co",
  "media-src 'self' blob: https:",
  "frame-src 'self' blob:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self' https://*.lovable.app https://*.lovable.dev https://lovable.dev",
].join("; ");

export function applySecurityHeaders(response: Response): Response {
  const contentType = response.headers.get("content-type") ?? "";
  const headers = new Headers(response.headers);
  headers.set("x-content-type-options", "nosniff");
  headers.set("referrer-policy", "strict-origin-when-cross-origin");
  headers.set("strict-transport-security", "max-age=31536000; includeSubDomains");
  headers.set("permissions-policy", "camera=(self), microphone=(self), geolocation=()");
  if (contentType.includes("text/html")) {
    headers.set("content-security-policy", CSP);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
