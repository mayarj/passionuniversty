import { z } from "zod";

export const EXPLORER_CERTIFICATE_TYPES = [
  "general_secondary",
  "vocational_secondary",
  "technical_institute",
  "foreign_secondary",
  "bachelor",
  "master",
] as const;

export type ExplorerCertificateType = (typeof EXPLORER_CERTIFICATE_TYPES)[number];

export const EXPLORER_BRANCHES = [
  "scientific",
  "literary",
  "commercial",
  "technical",
  "general",
] as const;

export type ExplorerBranch = (typeof EXPLORER_BRANCHES)[number];

export const STUDY_MODES = ["all", "on_campus", "online", "blended"] as const;
export type StudyModeFilter = (typeof STUDY_MODES)[number];
export type StudyMode = Exclude<StudyModeFilter, "all">;

export const CAMPUSES = ["all", "main", "gulf", "online_hub"] as const;
export type CampusFilter = (typeof CAMPUSES)[number];
export type CampusCode = Exclude<CampusFilter, "all">;

export const EligibilityStatusSchema = z.enum([
  "eligible",
  "conditional",
  "ineligible",
  "needs_review",
]);
export type EligibilityStatus = z.infer<typeof EligibilityStatusSchema>;

/** Zero-PII exploration input validated on both client and server. */
export const ExplorerQuerySchema = z.object({
  certificateType: z.enum(EXPLORER_CERTIFICATE_TYPES).default("general_secondary"),
  branch: z.enum(EXPLORER_BRANCHES).default("scientific"),
  graduationYear: z.coerce.number().int().min(1980).max(2035).default(2026),
  gpa: z.coerce.number().min(0).max(100),
  isForeignCertificate: z.boolean().default(false),
  campus: z.enum(CAMPUSES).default("all"),
  studyMode: z.enum(STUDY_MODES).default("all"),
  eligibleOnly: z.boolean().default(false),
  discountPercent: z.coerce.number().min(0).max(100).default(0),
});

export type ExplorerQuery = z.infer<typeof ExplorerQuerySchema>;

export const RuleConditionsSchema = z.object({
  maxGraduationAgeYears: z.number().int().min(1).max(50).optional(),
  requireEquivalencyForForeign: z.boolean().default(true),
  flatTotalFee: z.number().min(0).optional(),
  installmentCount: z.number().int().min(1).max(24).optional(),
});

export type RuleConditions = z.infer<typeof RuleConditionsSchema>;
