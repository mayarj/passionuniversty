import { describe, expect, it } from "vitest";
import {
  calculateTuition,
  DEFAULT_EXPLORER_RULES,
  evaluateCatalog,
  evaluateRule,
  normalizeGpa,
} from "@/lib/program-explorer";
import type { ExplorerQuery } from "@/lib/program-explorer.schemas";

const baseQuery: ExplorerQuery = {
  certificateType: "general_secondary",
  branch: "scientific",
  graduationYear: 2026,
  gpa: 82,
  isForeignCertificate: false,
  campus: "all",
  studyMode: "all",
  eligibleOnly: false,
  discountPercent: 0,
};

describe("Program Explorer rules engine", () => {
  it("evaluates an 82% scientific student matching the spec table", () => {
    const results = evaluateCatalog(DEFAULT_EXPLORER_RULES, baseQuery, "match", 2026);
    const bySlug = new Map(results.map((r) => [r.rule.programSlug, r]));

    expect(bySlug.get("informatics-engineering")?.status).toBe("eligible");
    expect(bySlug.get("architecture")?.status).toBe("conditional");
    expect(bySlug.get("architecture")?.reasons.map((r) => r.code)).toContain(
      "entrance_exam_required",
    );
    expect(bySlug.get("business-administration")?.status).toBe("eligible");
    expect(bySlug.get("law")?.status).toBe("eligible");
    expect(bySlug.get("pharmacy")?.status).toBe("ineligible");
    expect(bySlug.get("pharmacy")?.reasons[0]).toEqual({
      code: "gpa_below_min",
      params: { required: 85, current: 82 },
    });
    expect(bySlug.get("dentistry")?.status).toBe("ineligible");
  });

  it("marks GPA equal to minimum as eligible and below minimum as ineligible", () => {
    const pharmacy = DEFAULT_EXPLORER_RULES.find((r) => r.programSlug === "pharmacy")!;
    expect(evaluateRule(pharmacy, { ...baseQuery, gpa: 85 }, 2026).status).toBe("eligible");
    expect(evaluateRule(pharmacy, { ...baseQuery, gpa: 84.99 }, 2026).status).toBe("ineligible");
  });

  it("routes foreign certificates to needs_review for equivalency", () => {
    const info = DEFAULT_EXPLORER_RULES.find((r) => r.programSlug === "informatics-engineering")!;
    const res = evaluateRule(info, { ...baseQuery, isForeignCertificate: true }, 2026);
    expect(res.status).toBe("needs_review");
    expect(res.reasons.map((r) => r.code)).toContain("foreign_equivalency_required");
  });

  it("rejects incompatible certificate branch", () => {
    const info = DEFAULT_EXPLORER_RULES.find((r) => r.programSlug === "informatics-engineering")!;
    const res = evaluateRule(info, { ...baseQuery, branch: "literary", gpa: 95 }, 2026);
    expect(res.status).toBe("ineligible");
    expect(res.reasons.map((r) => r.code)).toContain("branch_not_accepted");
  });

  it("filters by campus, studyMode, and eligibleOnly", () => {
    const gulfOnly = evaluateCatalog(
      DEFAULT_EXPLORER_RULES,
      { ...baseQuery, campus: "gulf" },
      "match",
      2026,
    );
    expect(gulfOnly.map((r) => r.rule.programSlug)).toEqual(["law"]);

    const eligibleOnly = evaluateCatalog(
      DEFAULT_EXPLORER_RULES,
      { ...baseQuery, eligibleOnly: true },
      "cost_asc",
      2026,
    );
    expect(eligibleOnly.every((r) => r.status === "eligible" || r.status === "conditional")).toBe(
      true,
    );
    expect(eligibleOnly[0]!.tuition.netTotal).toBeLessThanOrEqual(
      eligibleOnly[eligibleOnly.length - 1]!.tuition.netTotal,
    );
  });

  it("calculates tuition with scholarships/discounts and supports flat fees", () => {
    const info = DEFAULT_EXPLORER_RULES.find((r) => r.programSlug === "informatics-engineering")!;
    const full = calculateTuition(info, 0);
    expect(full.grossTotal).toBe(165 * 55 + 150);
    expect(full.netTotal).toBe(9225);

    const half = calculateTuition(info, 50);
    expect(half.discountAmount).toBe(4537.5);
    expect(half.netTotal).toBe(4687.5);

    const flat = calculateTuition(
      { ...info, conditions: { flatTotalFee: 4600, requireEquivalencyForForeign: true } },
      25,
    );
    expect(flat.grossTotal).toBe(4750);
    expect(flat.discountAmount).toBe(1150);
    expect(flat.netTotal).toBe(3600);
  });

  it("normalizes raw scores into 0..100 percentages safely", () => {
    expect(normalizeGpa(2160, 2400)).toBe(90);
    expect(normalizeGpa(0, 2400)).toBe(0);
    expect(normalizeGpa(-5, 100)).toBeNull();
    expect(normalizeGpa(50, 0)).toBeNull();
  });

  it("binds a deterministic ruleVersionId to every evaluation", () => {
    const info = DEFAULT_EXPLORER_RULES.find((r) => r.programSlug === "informatics-engineering")!;
    expect(evaluateRule(info, baseQuery, 2026).ruleVersionId).toBe("piu-rule-informatics:v1");
  });
});
