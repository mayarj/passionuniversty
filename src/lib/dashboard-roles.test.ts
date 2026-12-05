import { describe, expect, it, vi } from "vitest";
import {
  approvalsByStage,
  buildDashboard,
  dashboardRolesFor,
  resolveRole,
} from "./dashboard.server";
import { NAV, canSeeNavItem } from "@/components/layout/nav-items";
import type { AppRole } from "@/contexts/AuthContext";

/** Audit H05: every app_role resolves to a dashboard of its own. */
const EXPECTED: Record<AppRole, string> = {
  student: "student",
  teacher: "teacher",
  trainer: "teacher",
  staff: "staff",
  company: "company",
  super_admin: "registrar",
  admin: "registrar",
  registrar: "registrar",
  department_head: "department_head",
  dean: "dean",
  student_affairs: "student_affairs",
  exam_board: "exam_board",
  finance_staff: "finance_staff",
};

describe("dashboard role resolution (audit H05)", () => {
  for (const [role, dash] of Object.entries(EXPECTED)) {
    it(`['${role}'] alone → ${dash}`, () => {
      expect(resolveRole([role])).toBe(dash);
    });
  }

  it("standalone operational roles never fall back to the student view", () => {
    for (const role of ["finance_staff", "exam_board", "student_affairs", "company", "admin"]) {
      expect(dashboardRolesFor([role])).not.toContain("student");
    }
  });

  it("company only gets its own reserved view, even alongside nothing else", () => {
    expect(dashboardRolesFor(["company"])).toEqual(["company"]);
    expect(dashboardRolesFor(["company", "student"])).toEqual(["student"]);
  });

  it("keeps multi-role accounts on the highest view and lists the rest", () => {
    expect(dashboardRolesFor(["finance_staff", "teacher"])).toEqual(["finance_staff", "teacher"]);
    expect(resolveRole(["finance_staff", "teacher"], "teacher")).toBe("teacher");
    // A role the account does not hold cannot be requested.
    expect(resolveRole(["finance_staff"], "registrar")).toBe("finance_staff");
  });

  it("an account with no roles keeps the existing student fallback", () => {
    expect(resolveRole([])).toBe("student");
  });
});

type Row = Record<string, unknown>;
type OnOk<R> = ((value: R) => unknown) | null | undefined;
type OnErr = ((reason: unknown) => unknown) | null | undefined;

function fakeSupabase(roles: string[], tables: Record<string, Row[]> = {}) {
  const used: string[] = [];
  const supabase = {
    from(table: string) {
      used.push(table);
      const rows = table === "user_roles" ? roles.map((role) => ({ role })) : (tables[table] ?? []);
      const q: Record<string, unknown> = {
        select: () => q,
        eq: () => q,
        in: () => q,
        order: () => q,
        limit: () => q,
        maybeSingle: () => Promise.resolve({ data: null }),
        then: (res: OnOk<{ data: Row[] }>, rej: OnErr) =>
          Promise.resolve({ data: rows }).then(res, rej),
      };
      return q;
    },
  };
  return { supabase, used };
}

vi.mock("@/integrations/supabase/client.server", () => ({
  get supabaseAdmin() {
    throw new Error("desk dashboards must not use the service role");
  },
}));

describe("desk dashboards", () => {
  for (const role of ["finance_staff", "exam_board", "student_affairs"]) {
    it(`${role} gets the request-queue desk via its own RLS client`, async () => {
      const { supabase, used } = fakeSupabase([role], {
        requests: [
          { type: "t", current_stage: "finance", due_at: "2000-01-01T00:00:00Z" },
          { type: "t", current_stage: "finance", due_at: null },
        ],
      });
      const out = await buildDashboard({ supabase, userId: "u1" });
      expect(out.role).toBe(role);
      expect(out.widgets.map((w) => w.type)).toEqual(["desk_queue_summary", "approvals_by_stage"]);
      expect(out.widgets[0].data).toEqual({ openRequests: 2, overdueRequests: 1 });
      expect(used).not.toContain("students");
      expect(used).not.toContain("enrollments");
    });
  }

  it("company gets a neutral placeholder and no data queries", async () => {
    const { supabase, used } = fakeSupabase(["company"]);
    const out = await buildDashboard({ supabase, userId: "u1" });
    expect(out.widgets.map((w) => w.type)).toEqual(["no_dashboard_scope"]);
    expect(used).toEqual(["user_roles", "academic_terms"]);
  });

  it("approvalsByStage groups, labels and sorts by count", () => {
    const rows = approvalsByStage(
      [
        { type: "a", current_stage: "x", due_at: null },
        { type: "a", current_stage: "y", due_at: null },
        { type: "a", current_stage: "y", due_at: "2000-01-01" },
      ],
      [{ request_type: "a", stage_key: "y", label_ar: "ص", label_en: "Y" }],
      Date.now(),
    );
    expect(rows[0]).toMatchObject({ stage: "y", label_en: "Y", count: 2, overdue: 1 });
    expect(rows[1]).toMatchObject({ stage: "x", label_en: "x", count: 1 });
  });
});

function visibleRoutes(roles: AppRole[]): string[] {
  const viewer = {
    hasAnyRole: (rs: AppRole[]) => rs.some((r) => roles.includes(r)),
    hasRole: (r: AppRole) => roles.includes(r),
    department: null,
    hasOwnApplication: false,
  };
  return NAV.flatMap((g) => g.items.filter((i) => canSeeNavItem(i, viewer)).map((i) => i.to));
}

describe("sidebar visibility for standalone roles", () => {
  it("student_affairs reaches admissions and ID cards without `staff`", () => {
    const r = visibleRoutes(["student_affairs"]);
    expect(r).toContain("/admissions");
    expect(r).toContain("/admissions-audit");
    expect(r).toContain("/id-cards");
    expect(r).not.toContain("/id-card");
    expect(r).not.toContain("/portal");
  });

  it("registrar reaches admissions without `staff`", () => {
    expect(visibleRoutes(["registrar"])).toContain("/admissions");
  });

  it("finance_staff and exam_board see no student-only or admin-only entries", () => {
    for (const role of ["finance_staff", "exam_board"] as AppRole[]) {
      const r = visibleRoutes([role]);
      expect(r).toContain("/dashboard");
      expect(r).toContain("/requests");
      expect(r).not.toContain("/id-card");
      expect(r).not.toContain("/portal");
      expect(r).not.toContain("/administration");
      expect(r).not.toContain("/students");
    }
  });

  it("company sees no staff, student or admin areas", () => {
    const r = visibleRoutes(["company"]);
    for (const to of [
      "/students",
      "/admissions",
      "/id-card",
      "/portal",
      "/administration",
      "/ops",
    ]) {
      expect(r).not.toContain(to);
    }
  });
});
