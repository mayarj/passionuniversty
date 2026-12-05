import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { CSP, applySecurityHeaders } from "./security-headers";

function directive(name: string): string {
  const d = CSP.split("; ").find((part) => part.startsWith(`${name} `));
  if (!d) throw new Error(`missing directive ${name}`);
  return d;
}

describe("security headers (audit H06)", () => {
  it("adds CSP and transport headers to HTML responses", async () => {
    const res = applySecurityHeaders(
      new Response("<html></html>", {
        status: 200,
        headers: { "content-type": "text/html; charset=utf-8" },
      }),
    );
    expect(res.headers.get("content-security-policy")).toBe(CSP);
    expect(res.headers.get("strict-transport-security")).toBe(
      "max-age=31536000; includeSubDomains",
    );
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("<html></html>");
  });

  it("keeps non-HTML responses (APIs, sitemap) CSP-free but hardened", () => {
    const res = applySecurityHeaders(
      new Response("{}", { status: 404, headers: { "content-type": "application/json" } }),
    );
    expect(res.headers.get("content-security-policy")).toBeNull();
    expect(res.headers.get("strict-transport-security")).not.toBeNull();
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.status).toBe(404);
  });

  it("allows the browser to reach only same-origin and Supabase (https + Realtime wss)", () => {
    expect(directive("connect-src")).toBe(
      "connect-src 'self' https://*.supabase.co wss://*.supabase.co",
    );
    const supabaseUrl = /VITE_SUPABASE_URL="?([^"\n]+)/.exec(readFileSync(".env", "utf8"))?.[1];
    if (supabaseUrl) expect(new URL(supabaseUrl).hostname).toMatch(/\.supabase\.co$/);
  });

  it("lets the PDF preview iframe load its blob: URL", () => {
    expect(directive("frame-src")).toContain("blob:");
  });

  it("allows Google Fonts (Cairo / Roboto) and blocks plugins and foreign framing", () => {
    expect(directive("style-src")).toContain("https://fonts.googleapis.com");
    expect(directive("font-src")).toContain("https://fonts.gstatic.com");
    expect(directive("img-src")).toContain("data:");
    expect(directive("img-src")).toContain("blob:");
    expect(directive("object-src")).toBe("object-src 'none'");
    expect(directive("frame-ancestors")).not.toContain("*;");
    expect(directive("default-src")).toBe("default-src 'self'");
  });
});
