import { isTeachingRole } from "@/lib/roles";
/**
 * Global search aggregation.
 *
 * Every query runs through the caller's own Supabase client, so row-level rules
 * still apply underneath. The role check here decides *which* groups are
 * queried at all — a student never even asks for the student directory.
 */

export type SearchResultType = "student" | "course" | "program" | "request" | "exam" | "cms_page";

export type SearchResult = {
  type: SearchResultType;
  id: string;
  title: string;
  subtitle: string | null;
  /** In-app destination, already resolved server-side. */
  url: string;
};

export type SearchPayload = { query: string; results: SearchResult[] };

type Ctx = { supabase: any; userId: string; correlationId?: string | null };

const PER_GROUP = 5;

/** Escapes PostgREST `or()` separators and ILIKE wildcards so a query can't break out or scan whole tables. */
function safe(term: string) {
  return term
    .slice(0, 100)
    .replace(/[,()*\\."%_]/g, " ")
    .trim();
}

function ilikeAny(columns: string[], term: string) {
  return columns.map((c) => `${c}.ilike.%${term}%`).join(",");
}

async function roles(ctx: Ctx): Promise<string[]> {
  const { data } = await ctx.supabase.from("user_roles").select("role").eq("user_id", ctx.userId);
  return (data ?? []).map((r: { role: string }) => r.role);
}

/**
 * Identifier lookup (plan §1.6). The filter is resolved by the crypto layer,
 * which owns both the permission gate and the refusal audit; the query itself
 * still runs through the caller's client, so row-level rules apply. Every
 * successful probe is logged — an exact-match endpoint is an oracle, and an
 * oracle without a trail is worse than one with it.
 */
async function studentsByNationalId(ctx: Ctx, rawQuery: string): Promise<any[]> {
  const { resolveNationalIdLookup, recordNationalIdLookup } =
    await import("@/lib/national-id.server");
  const lookup = await resolveNationalIdLookup({
    actorId: ctx.userId,
    rawQuery,
    correlationId: ctx.correlationId ?? null,
  });
  if (!lookup) return [];

  const query = ctx.supabase
    .from("students")
    .select("id,user_id,student_number,programs(name_ar,name_en)")
    .limit(PER_GROUP);
  const { data } =
    lookup.mode === "exact"
      ? await query.eq("national_id_hash", lookup.hash)
      : await query.eq("national_id_last4", lookup.last4);
  const rows = data ?? [];
  await recordNationalIdLookup({
    actorId: ctx.userId,
    mode: lookup.mode,
    matches: rows.length,
    correlationId: ctx.correlationId ?? null,
  });
  return rows;
}

export async function runSearch(ctx: Ctx, rawQuery: string): Promise<SearchPayload> {
  const q = safe(rawQuery);
  if (q.length < 2) return { query: rawQuery, results: [] };

  const userRoles = await roles(ctx);
  const isStaff = userRoles.some((r) =>
    ["super_admin", "staff", "registrar", "dean", "department_head"].includes(r),
  );
  const isTeacher = isTeachingRole(userRoles);
  const results: SearchResult[] = [];

  /* ------------------------------ students ------------------------------ */
  if (isStaff || isTeacher) {
    const { data: profs } = await ctx.supabase
      .from("profiles")
      .select("id,full_name_ar,full_name_en,email")
      .or(ilikeAny(["full_name_ar", "full_name_en", "email"], q))
      .limit(PER_GROUP * 4);
    const profileIds = (profs ?? []).map((p: { id: string }) => p.id);

    const byNumber = ctx.supabase
      .from("students")
      .select("id,user_id,student_number,programs(name_ar,name_en)")
      .ilike("student_number", `%${q}%`)
      .limit(PER_GROUP);
    const byProfile = profileIds.length
      ? ctx.supabase
          .from("students")
          .select("id,user_id,student_number,programs(name_ar,name_en)")
          .in("user_id", profileIds)
          .limit(PER_GROUP)
      : null;

    const [a, b, c] = await Promise.all([
      byNumber,
      byProfile ?? Promise.resolve({ data: [] }),
      // Identifier lookup (plan §1.6): exact HMAC probe or last-4 shortlist.
      // Substring search over identifiers is intentionally not offered.
      studentsByNationalId(ctx, rawQuery),
    ]);

    const idMatches = (c as any[]) ?? [];
    const profileById = new Map<string, string>(
      (profs ?? []).map((p: any) => [p.id, p.full_name_en || p.full_name_ar || p.email]),
    );
    // Identifier hits rarely overlap the name query, so their display names are
    // fetched separately rather than left as bare student numbers.
    const missing = idMatches.map((s) => s.user_id).filter((id) => id && !profileById.has(id));
    if (missing.length) {
      const { data: extra } = await ctx.supabase
        .from("profiles")
        .select("id,full_name_ar,full_name_en,email")
        .in("id", missing);
      for (const p of extra ?? [])
        profileById.set(p.id, p.full_name_en || p.full_name_ar || p.email);
    }
    const seen = new Set<string>();
    // Exact/last-4 identifier hits lead: they are the most specific match.
    for (const s of [...idMatches, ...(a.data ?? []), ...((b as any).data ?? [])]) {
      if (seen.has(s.id) || results.filter((r) => r.type === "student").length >= PER_GROUP)
        continue;
      seen.add(s.id);
      results.push({
        type: "student",
        id: s.id,
        title: (profileById.get(s.user_id) as string) ?? s.student_number,
        subtitle: s.programs
          ? `${s.student_number} · ${s.programs.name_en || s.programs.name_ar}`
          : s.student_number,
        url: `/students/${s.id}`,
      });
    }
  }

  /* ------------------------------ courses ------------------------------- */
  const { data: courses } = await ctx.supabase
    .from("courses")
    .select("id,code,title_ar,title_en,programs(name_ar,name_en)")
    .or(ilikeAny(["code", "title_ar", "title_en"], q))
    .limit(PER_GROUP);
  for (const c of courses ?? []) {
    results.push({
      type: "course",
      id: c.id,
      title: `${c.code} — ${c.title_en || c.title_ar}`,
      subtitle: c.programs ? c.programs.name_en || c.programs.name_ar : null,
      url: `/courses/${c.id}`,
    });
  }

  /* ------------------------------ programs ------------------------------ */
  const { data: programs } = await ctx.supabase
    .from("programs")
    .select("id,code,name_ar,name_en,degree_level")
    .or(ilikeAny(["code", "name_ar", "name_en"], q))
    .limit(PER_GROUP);
  for (const p of programs ?? []) {
    results.push({
      type: "program",
      id: p.id,
      title: p.name_en || p.name_ar,
      subtitle: [p.code, p.degree_level].filter(Boolean).join(" · ") || null,
      url: "/admin/programs",
    });
  }

  /* ------------------------------ requests ------------------------------ */
  // RLS already limits a student to their own rows here.
  const { data: requests } = await ctx.supabase
    .from("requests")
    .select("id,title,type,status,created_at")
    .or(ilikeAny(["title", "description"], q))
    .order("created_at", { ascending: false })
    .limit(PER_GROUP);
  for (const r of requests ?? []) {
    results.push({
      type: "request",
      id: r.id,
      title: r.title,
      subtitle: `${r.type} · ${r.status}`,
      url: "/requests",
    });
  }

  /* -------------------------------- exams ------------------------------- */
  const { data: exams } = await ctx.supabase
    .from("exams")
    .select("id,title_ar,title_en,course_id,courses(code)")
    .or(ilikeAny(["title_ar", "title_en"], q))
    .limit(PER_GROUP);
  for (const e of exams ?? []) {
    results.push({
      type: "exam",
      id: e.id,
      title: e.title_en || e.title_ar,
      subtitle: e.courses?.code ?? null,
      url: "/exams",
    });
  }

  /* ------------------------------ cms pages ----------------------------- */
  if (isStaff) {
    const { data: pages } = await ctx.supabase
      .from("cms_pages")
      .select("id,slug,title_ar,title_en,is_published")
      .or(ilikeAny(["slug", "title_ar", "title_en"], q))
      .limit(PER_GROUP);
    for (const p of pages ?? []) {
      results.push({
        type: "cms_page",
        id: p.id,
        title: p.title_en || p.title_ar,
        subtitle: `/${p.slug}${p.is_published ? "" : " · draft"}`,
        url: "/cms",
      });
    }
  }

  return { query: rawQuery, results };
}
