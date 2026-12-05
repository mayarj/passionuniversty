import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { Route as SitemapRoute, SITE_URL, buildSitemapXml } from "@/routes/sitemap[.]xml";
import { Route as ContactRoute } from "@/routes/contact";
import { Route as HomeRoute } from "@/routes/index";
import { Route as ResetRoute } from "@/routes/reset-password";
import { Route as AuthedRoute } from "@/routes/_authenticated/route";

/** Audit M06: public routes, sitemap and indexing rules. */
type MetaTag = Record<string, string>;
type WithHead = { options: unknown };
function meta(route: WithHead): MetaTag[] {
  const head = (route.options as { head?: (ctx: never) => { meta?: MetaTag[] } }).head;
  return head?.({} as never)?.meta ?? [];
}
const titleOf = (route: WithHead) => meta(route).find((m) => m.title)?.title;
const robotsOf = (route: WithHead) => meta(route).find((m) => m.name === "robots")?.content;

describe("/sitemap.xml", () => {
  it("answers 200 with XML", async () => {
    const handler = (
      SitemapRoute.options as unknown as {
        server: { handlers: { GET: (ctx: { request: Request }) => Promise<Response> } };
      }
    ).server.handlers.GET;
    const res = await handler({ request: new Request(`${SITE_URL}/sitemap.xml`) });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/xml");
    const body = await res.text();
    expect(body.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(body).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    expect(body.trim().endsWith("</urlset>")).toBe(true);
  });

  it("uses the canonical custom domain for every URL", () => {
    expect(SITE_URL).toBe("https://www.piu-syr.education");
    const locs = [...buildSitemapXml().matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    expect(locs.length).toBeGreaterThan(20);
    for (const loc of locs) expect(loc.startsWith(`${SITE_URL}/`)).toBe(true);
    expect(locs).toContain(`${SITE_URL}/`);
    expect(locs).toContain(`${SITE_URL}/contact`);
    expect(new Set(locs).size).toBe(locs.length);
  });

  it("excludes private, auth and redirect-only routes", () => {
    const xml = buildSitemapXml();
    for (const path of [
      "/dashboard",
      "/reset-password",
      "/auth",
      "/pending",
      "/faqs",
      "/accreditations",
      "/admissions-info",
      "/degrees/master/specialisation",
    ]) {
      expect(xml).not.toContain(`<loc>${SITE_URL}${path}</loc>`);
    }
  });

  it("robots.txt points crawlers at the canonical sitemap", () => {
    const robots = readFileSync("public/robots.txt", "utf8");
    expect(robots).toContain(`Sitemap: ${SITE_URL}/sitemap.xml`);
    expect(robots).not.toContain("lovable.app");
  });
});

describe("page metadata", () => {
  it("/contact has a contact title, not a stale News title", () => {
    expect(titleOf(ContactRoute)).toMatch(/^Contact/);
    expect(titleOf(ContactRoute)).not.toMatch(/news/i);
  });

  it("/ has its own title", () => {
    expect(titleOf(HomeRoute)).toMatch(/PIU/);
  });

  it("private and token pages are noindex", () => {
    expect(robotsOf(AuthedRoute)).toBe("noindex, nofollow");
    expect(robotsOf(ResetRoute)).toBe("noindex, nofollow");
  });

  it("/reset-password names the university correctly", () => {
    const text = JSON.stringify(meta(ResetRoute));
    expect(text).not.toContain("Private International University");
  });
});
