/**
 * Pure, deterministic Admission Rules Engine & Tuition Calculator.
 *
 * Single source of truth used both by the public zero-PII `/explore` page and
 * server-side re-validation on application submission.
 */
import type { CollegeSlug, ProgramLevel } from "@/lib/program-filters";
import type {
  CampusCode,
  EligibilityStatus,
  ExplorerBranch,
  ExplorerCertificateType,
  ExplorerQuery,
  RuleConditions,
  StudyMode,
} from "@/lib/program-explorer.schemas";

export interface AdmissionRuleSpec {
  id: string;
  version: number;
  programSlug: string;
  nameAr: string;
  nameEn: string;
  facultyAr: string;
  facultyEn: string;
  applyLevel: ProgramLevel;
  applyCollege?: CollegeSlug;
  campus: CampusCode;
  studyMode: StudyMode;
  durationYears: number;
  creditHours: number;
  feePerCredit: number;
  registrationFee: number;
  currency: "USD" | "SYP";
  minGpa: number;
  acceptedCertificates: readonly ExplorerCertificateType[];
  acceptedBranches: readonly ExplorerBranch[];
  requiresExam: boolean;
  examNameAr?: string;
  examNameEn?: string;
  seatCapacity: number | null;
  seatsRemaining?: number | null;
  registrationOpen?: boolean;
  conditions?: RuleConditions;
}

export type EligibilityReasonCode =
  | "gpa_below_min"
  | "certificate_not_accepted"
  | "branch_not_accepted"
  | "foreign_equivalency_required"
  | "entrance_exam_required"
  | "graduation_year_expired"
  | "registration_closed"
  | "seats_full";

export interface EligibilityReason {
  code: EligibilityReasonCode;
  params?: Record<string, string | number>;
}

export interface TuitionEstimate {
  creditHours: number;
  feePerCredit: number;
  registrationFee: number;
  grossTotal: number;
  discountAmount: number;
  netTotal: number;
  currency: "USD" | "SYP";
}

export interface EvaluatedProgram {
  rule: AdmissionRuleSpec;
  status: EligibilityStatus;
  reasons: EligibilityReason[];
  ruleVersionId: string;
  tuition: TuitionEstimate;
  gpaDelta: number;
}

/**
 * Normalizes a raw score/max pair into a 0..100 percentage rounded to 2 decimals.
 */
export function normalizeGpa(score: number, maxScore: number): number | null {
  if (!Number.isFinite(score) || !Number.isFinite(maxScore) || maxScore <= 0 || score < 0) {
    return null;
  }
  const pct = (score / maxScore) * 100;
  return Number(Math.min(100, Math.max(0, pct)).toFixed(2));
}

/**
 * Tuition calculator:
 *   Estimated Tuition = (Credit Hours * Fee / Credit) + Registration Fee - Discount
 * Supports flatTotalFee override via rule.conditions.flatTotalFee.
 */
export function calculateTuition(
  rule: Pick<
    AdmissionRuleSpec,
    "creditHours" | "feePerCredit" | "registrationFee" | "currency" | "conditions"
  >,
  discountPercent = 0,
): TuitionEstimate {
  const clampedDiscount = Math.min(
    100,
    Math.max(0, Number.isFinite(discountPercent) ? discountPercent : 0),
  );
  const baseTuition =
    rule.conditions?.flatTotalFee !== undefined
      ? rule.conditions.flatTotalFee
      : rule.creditHours * rule.feePerCredit;
  const grossTotal = Number((baseTuition + rule.registrationFee).toFixed(2));
  const discountAmount = Number(((baseTuition * clampedDiscount) / 100).toFixed(2));
  const netTotal = Number(Math.max(0, grossTotal - discountAmount).toFixed(2));
  return {
    creditHours: rule.creditHours,
    feePerCredit: rule.feePerCredit,
    registrationFee: rule.registrationFee,
    grossTotal,
    discountAmount,
    netTotal,
    currency: rule.currency,
  };
}

/**
 * Evaluates a single admission rule against a zero-PII student profile following
 * the 5-step verification sequence:
 *   1. Scope / cycle status
 *   2. Certificate & branch validation (+ foreign equivalency)
 *   3. GPA threshold comparison
 *   4. Conditional checks (entrance exam, graduation recency, seat capacity)
 *   5. Deterministic result payload + ruleVersionId
 */
export function evaluateRule(
  rule: AdmissionRuleSpec,
  query: ExplorerQuery,
  currentYear = new Date().getUTCFullYear(),
): EvaluatedProgram {
  const reasons: EligibilityReason[] = [];
  let hardFail = false;
  let needsReview = false;
  let conditional = false;

  const isForeign = query.isForeignCertificate || query.certificateType === "foreign_secondary";

  if (!rule.acceptedCertificates.includes(query.certificateType)) {
    if (isForeign && (rule.conditions?.requireEquivalencyForForeign ?? true)) {
      needsReview = true;
      reasons.push({ code: "foreign_equivalency_required" });
    } else {
      hardFail = true;
      reasons.push({ code: "certificate_not_accepted" });
    }
  } else if (isForeign && (rule.conditions?.requireEquivalencyForForeign ?? true)) {
    needsReview = true;
    reasons.push({ code: "foreign_equivalency_required" });
  }

  if (
    !hardFail &&
    rule.acceptedBranches.length > 0 &&
    !rule.acceptedBranches.includes(query.branch)
  ) {
    hardFail = true;
    reasons.push({ code: "branch_not_accepted" });
  }

  if (query.gpa < rule.minGpa) {
    hardFail = true;
    reasons.push({
      code: "gpa_below_min",
      params: { required: rule.minGpa, current: query.gpa },
    });
  }

  const maxAge = rule.conditions?.maxGraduationAgeYears;
  if (maxAge && currentYear - query.graduationYear > maxAge) {
    hardFail = true;
    reasons.push({
      code: "graduation_year_expired",
      params: { maxYears: maxAge },
    });
  }

  if (rule.registrationOpen === false) {
    conditional = true;
    reasons.push({ code: "registration_closed" });
  }

  if (
    rule.seatsRemaining !== undefined &&
    rule.seatsRemaining !== null &&
    rule.seatsRemaining <= 0
  ) {
    conditional = true;
    reasons.push({ code: "seats_full" });
  }

  if (rule.requiresExam) {
    conditional = true;
    reasons.push({
      code: "entrance_exam_required",
      params: {
        examEn: rule.examNameEn ?? "Entrance exam",
        examAr: rule.examNameAr ?? "امتحان قبول",
      },
    });
  }

  const status: EligibilityStatus = hardFail
    ? "ineligible"
    : needsReview
      ? "needs_review"
      : conditional
        ? "conditional"
        : "eligible";

  return {
    rule,
    status,
    reasons,
    ruleVersionId: `${rule.id}:v${rule.version}`,
    tuition: calculateTuition(rule, query.discountPercent),
    gpaDelta: Number((query.gpa - rule.minGpa).toFixed(2)),
  };
}

const STATUS_RANK: Record<EligibilityStatus, number> = {
  eligible: 0,
  conditional: 1,
  needs_review: 2,
  ineligible: 3,
};

/** Evaluates, filters (campus, studyMode, eligibleOnly), and sorts a catalog of rules. */
export function evaluateCatalog(
  rules: readonly AdmissionRuleSpec[],
  query: ExplorerQuery,
  sortBy: "match" | "cost_asc" | "cost_desc" = "match",
  currentYear = new Date().getUTCFullYear(),
): EvaluatedProgram[] {
  const scoped = rules.filter((r) => {
    if (query.campus !== "all" && r.campus !== query.campus) return false;
    if (query.studyMode !== "all" && r.studyMode !== query.studyMode) return false;
    return true;
  });

  let evaluated = scoped.map((r) => evaluateRule(r, query, currentYear));
  if (query.eligibleOnly) {
    evaluated = evaluated.filter((e) => e.status === "eligible" || e.status === "conditional");
  }

  return evaluated.sort((a, b) => {
    if (sortBy === "cost_asc") return a.tuition.netTotal - b.tuition.netTotal;
    if (sortBy === "cost_desc") return b.tuition.netTotal - a.tuition.netTotal;
    const rankDiff = STATUS_RANK[a.status] - STATUS_RANK[b.status];
    if (rankDiff !== 0) return rankDiff;
    return b.rule.minGpa - a.rule.minGpa;
  });
}

/**
 * Default PIU illustrative rules catalog used when `admission_rules` has not
 * yet been populated in Supabase. Staff-published DB rows override these.
 */
export const DEFAULT_EXPLORER_RULES: readonly AdmissionRuleSpec[] = [
  {
    id: "piu-rule-informatics",
    version: 1,
    programSlug: "informatics-engineering",
    nameAr: "الهندسة المعلوماتية",
    nameEn: "Informatics Engineering",
    facultyAr: "كلية الهندسة وتقنية المعلومات",
    facultyEn: "Faculty of Engineering & IT",
    applyLevel: "undergraduate",
    campus: "main",
    studyMode: "on_campus",
    durationYears: 5,
    creditHours: 165,
    feePerCredit: 55,
    registrationFee: 150,
    currency: "USD",
    minGpa: 80,
    acceptedCertificates: ["general_secondary", "technical_institute"],
    acceptedBranches: ["scientific", "technical"],
    requiresExam: false,
    seatCapacity: 180,
    registrationOpen: true,
  },
  {
    id: "piu-rule-architecture",
    version: 1,
    programSlug: "architecture",
    nameAr: "الهندسة المعمارية",
    nameEn: "Architecture",
    facultyAr: "كلية الهندسة وتقنية المعلومات",
    facultyEn: "Faculty of Engineering & IT",
    applyLevel: "undergraduate",
    campus: "main",
    studyMode: "on_campus",
    durationYears: 5,
    creditHours: 165,
    feePerCredit: 60,
    registrationFee: 150,
    currency: "USD",
    minGpa: 75,
    acceptedCertificates: ["general_secondary"],
    acceptedBranches: ["scientific"],
    requiresExam: true,
    examNameAr: "امتحان الرسم والقدرات الفنية",
    examNameEn: "Drawing & Artistic Aptitude Exam",
    seatCapacity: 150,
    registrationOpen: true,
  },
  {
    id: "piu-rule-business",
    version: 1,
    programSlug: "business-administration",
    nameAr: "إدارة الأعمال",
    nameEn: "Business Administration",
    facultyAr: "كلية الإدارة والاقتصاد",
    facultyEn: "Faculty of Business & Economics",
    applyLevel: "undergraduate",
    campus: "main",
    studyMode: "blended",
    durationYears: 4,
    creditHours: 132,
    feePerCredit: 35,
    registrationFee: 100,
    currency: "USD",
    minGpa: 60,
    acceptedCertificates: ["general_secondary", "vocational_secondary", "technical_institute"],
    acceptedBranches: ["scientific", "literary", "commercial"],
    requiresExam: false,
    seatCapacity: 240,
    registrationOpen: true,
  },
  {
    id: "piu-rule-law",
    version: 1,
    programSlug: "law",
    nameAr: "الحقوق",
    nameEn: "Law",
    facultyAr: "كلية الحقوق والعلوم السياسية",
    facultyEn: "Faculty of Law & Political Science",
    applyLevel: "undergraduate",
    campus: "gulf",
    studyMode: "online",
    durationYears: 4,
    creditHours: 132,
    feePerCredit: 30,
    registrationFee: 100,
    currency: "USD",
    minGpa: 60,
    acceptedCertificates: ["general_secondary"],
    acceptedBranches: ["scientific", "literary"],
    requiresExam: false,
    seatCapacity: 200,
    registrationOpen: true,
  },
  {
    id: "piu-rule-pharmacy",
    version: 1,
    programSlug: "pharmacy",
    nameAr: "الصيدلة",
    nameEn: "Pharmacy",
    facultyAr: "كلية الصيدلة والعلوم الصحية",
    facultyEn: "Faculty of Pharmacy & Health Sciences",
    applyLevel: "undergraduate",
    campus: "main",
    studyMode: "on_campus",
    durationYears: 5,
    creditHours: 165,
    feePerCredit: 70,
    registrationFee: 200,
    currency: "USD",
    minGpa: 85,
    acceptedCertificates: ["general_secondary"],
    acceptedBranches: ["scientific"],
    requiresExam: false,
    seatCapacity: 120,
    registrationOpen: true,
  },
  {
    id: "piu-rule-dentistry",
    version: 1,
    programSlug: "dentistry",
    nameAr: "طب الأسنان",
    nameEn: "Dentistry",
    facultyAr: "كلية طب الأسنان",
    facultyEn: "Faculty of Dentistry",
    applyLevel: "undergraduate",
    campus: "main",
    studyMode: "on_campus",
    durationYears: 5,
    creditHours: 180,
    feePerCredit: 100,
    registrationFee: 250,
    currency: "USD",
    minGpa: 90,
    acceptedCertificates: ["general_secondary"],
    acceptedBranches: ["scientific"],
    requiresExam: false,
    seatCapacity: 100,
    registrationOpen: true,
  },
];
