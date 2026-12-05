/**
 * XML sitemap for the public site. Server-rendered so it always reflects the
 * current public route set. Authenticated portal routes, auth/utility pages,
 * and redirect stubs (/faqs, /accreditations) are intentionally excluded.
 *
 * No <lastmod>: there is no authoritative per-page change timestamp, and a
 * build-time value would be a meaningless fallback.
 */
import { createFileRoute } from "@tanstack/react-router";
import { COLLEGE_SLUGS } from "@/lib/program-filters";

/** Canonical public origin (audit M06): the custom domain, not the Lovable preview host. */
export const SITE_URL = "https://www.piu-syr.education";

interface SitemapEntry {
  path: string;
  changefreq?: "always" | "hourly" | "daily" | "weekly" | "monthly" | "yearly" | "never";
  priority?: string;
}

export const STATIC_ENTRIES: SitemapEntry[] = [
  { path: "/", changefreq: "weekly", priority: "1.0" },
  { path: "/programs-info", changefreq: "weekly", priority: "0.9" },
  { path: "/apply", changefreq: "monthly", priority: "0.9" },
  { path: "/about", changefreq: "monthly", priority: "0.8" },
  { path: "/admission-policy", changefreq: "monthly", priority: "0.8" },
  { path: "/degrees", changefreq: "monthly", priority: "0.8" },
  { path: "/degrees/preparatory-diploma", changefreq: "monthly", priority: "0.7" },
  { path: "/degrees/bachelor", changefreq: "monthly", priority: "0.7" },
  { path: "/degrees/master", changefreq: "monthly", priority: "0.7" },
  { path: "/degrees/master/academic", changefreq: "monthly", priority: "0.6" },
  { path: "/degrees/master/qualifying", changefreq: "monthly", priority: "0.6" },
  { path: "/degrees/phd", changefreq: "monthly", priority: "0.7" },
  { path: "/degrees/phd/qualifying", changefreq: "monthly", priority: "0.6" },
  { path: "/degrees/phd/academic", changefreq: "monthly", priority: "0.6" },
  { path: "/degrees/honorary", changefreq: "monthly", priority: "0.6" },
  { path: "/scholarships", changefreq: "monthly", priority: "0.7" },
  { path: "/news", changefreq: "weekly", priority: "0.7" },
  { path: "/contact", changefreq: "monthly", priority: "0.6" },
  { path: "/library-info", changefreq: "monthly", priority: "0.6" },
  { path: "/privacy", changefreq: "yearly", priority: "0.2" },
  { path: "/terms", changefreq: "yearly", priority: "0.2" },
];

/** Builds the sitemap document. Pure, so it is unit-tested directly. */
export function buildSitemapXml(): string {
  const entries: SitemapEntry[] = [
    ...STATIC_ENTRIES,
    // One entry per college detail page (/programs-info/$programId).
    ...COLLEGE_SLUGS.map((slug) => ({
      path: `/programs-info/${slug}`,
      changefreq: "monthly" as const,
      priority: "0.7",
    })),
  ];

  const urls = entries.map((e) =>
    [
      `  <url>`,
      `    <loc>${SITE_URL}${e.path}</loc>`,
      e.changefreq ? `    <changefreq>${e.changefreq}</changefreq>` : null,
      e.priority ? `    <priority>${e.priority}</priority>` : null,
      `  </url>`,
    ]
      .filter(Boolean)
      .join("\n"),
  );

  const xml = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`,
    ...urls,
    `</urlset>`,
  ].join("\n");
  return xml;
}

export const Route = createFileRoute("/sitemap.xml")({
  server: {
    handlers: {
      GET: async () => {
        const xml = buildSitemapXml();
        return new Response(xml, {
          headers: {
            "Content-Type": "application/xml",
            "Cache-Control": "public, max-age=3600",
          },
        });
      },
    },
  },
});
