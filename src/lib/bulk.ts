/**
 * Bulk import/export primitives.
 *
 * Pure, client-safe module: CSV parsing, per-entity Zod row schemas, template
 * builders and CSV serialisation. The browser uses it to parse a chosen file
 * and render a per-row preview; the server re-runs the exact same validators
 * on commit, so the preview can never smuggle a row past the schema.
 *
 * CSV rules (same guarantees as the fees export):
 * - UTF-8, BOM tolerated on input and prepended on download so Arabic stays
 *   readable in Excel.
 * - Quoted cells with escaped quotes (`""`), commas and newlines inside quotes.
 * - Leading `=+-@` is neutralised on export so spreadsheets never evaluate a
 *   cell as a formula.
 */
import { z } from "zod";

/* ------------------------------------------------------------------ *
 * CSV parsing
 * ------------------------------------------------------------------ */

export type ParsedCsv = {
  headers: string[];
  /** One object per data row, keyed by the header row. */
  records: Record<string, string>[];
  /** Data rows whose cell count did not match the header count. */
  malformed: { line: number; cells: number }[];
};

/** Splits CSV text into rows of cells, honouring quoted segments. */
export function parseCsvGrid(text: string): string[][] {
  const input = text.replace(/^\uFEFF/, ""); // strips a UTF-8 BOM
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && input[i + 1] === "\n") i += 1;
      row.push(cell);
      cell = "";
      if (row.length > 1 || row[0] !== "") rows.push(row);
      row = [];
    } else {
      cell += ch;
    }
  }
  if (cell !== "" || row.length > 0) {
    row.push(cell);
    if (row.length > 1 || row[0] !== "") rows.push(row);
  }
  return rows;
}

/** Parses CSV text into header-keyed records. Throws when the file is empty. */
export function rowsFromCsv(text: string): ParsedCsv {
  const grid = parseCsvGrid(text);
  if (grid.length === 0) throw new Error("empty_file");
  const headers = grid[0].map((h) => h.trim());
  const records: Record<string, string>[] = [];
  const malformed: ParsedCsv["malformed"] = [];
  grid.slice(1).forEach((cells, idx) => {
    if (cells.length !== headers.length) {
      malformed.push({ line: idx + 2, cells: cells.length });
      return;
    }
    const record: Record<string, string> = {};
    headers.forEach((h, i) => {
      record[h] = cells[i].trim();
    });
    records.push(record);
  });
  return { headers, records, malformed };
}

/* ------------------------------------------------------------------ *
 * CSV serialisation
 * ------------------------------------------------------------------ */

export function csvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  let text = String(value);
  if (/^[\t\r\n ]*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export function toCsv(headers: readonly string[], rows: unknown[][]): string {
  const lines = [headers.join(",")];
  for (const row of rows) lines.push(row.map(csvCell).join(","));
  return lines.join("\r\n");
}

/* ------------------------------------------------------------------ *
 * Import row schemas
 * ------------------------------------------------------------------ */

const optionalText = (max: number) =>
  z
    .string()
    .max(max)
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined));

export const STUDENT_IMPORT_HEADERS = [
  "email",
  "full_name_en",
  "full_name_ar",
  "student_number",
  "program_code",
  "nationality",
  "academic_stage",
  "phone",
] as const;

export const StudentImportRow = z.object({
  email: z.string().email().max(200),
  full_name_en: z.string().min(2).max(120),
  full_name_ar: optionalText(120),
  student_number: z
    .string()
    .min(3)
    .max(30)
    .regex(/^[A-Za-z0-9-]+$/, "student_number_charset"),
  program_code: z.string().min(1).max(30),
  nationality: optionalText(80),
  academic_stage: optionalText(60),
  phone: optionalText(30),
});
export type StudentImportValue = z.infer<typeof StudentImportRow>;

export const COURSE_IMPORT_HEADERS = [
  "code",
  "title_en",
  "title_ar",
  "credits",
  "program_code",
  "description_en",
  "description_ar",
] as const;

export const CourseImportRow = z.object({
  code: z
    .string()
    .min(2)
    .max(20)
    .regex(/^[A-Za-z0-9-]+$/, "course_code_charset"),
  title_en: z.string().min(2).max(160),
  title_ar: z.string().min(2).max(160),
  credits: z.coerce.number().int().min(0).max(30),
  program_code: optionalText(30),
  description_en: optionalText(2000),
  description_ar: optionalText(2000),
});
export type CourseImportValue = z.infer<typeof CourseImportRow>;

export const ENROLLMENT_IMPORT_HEADERS = [
  "student_number",
  "course_code",
  "term",
  "override",
  "override_reason",
] as const;

export const EnrollmentImportRow = z.object({
  student_number: z.string().min(3).max(30),
  course_code: z.string().min(2).max(20),
  /** Academic term name (English) or the term UUID. */
  term: z.string().min(2).max(80),
  override: z
    .enum(["yes", "no", ""])
    .optional()
    .transform((v) => v === "yes"),
  override_reason: optionalText(300),
});
export type EnrollmentImportValue = z.infer<typeof EnrollmentImportRow>;

/**
 * Admission applications. Leads only: no account is created, and the columns
 * mirror the electronic registration form, including the guardian block that
 * an under-age applicant must carry.
 */
export const APPLICATION_IMPORT_HEADERS = [
  "applicant_full_name",
  "applicant_email",
  "applicant_phone",
  "date_of_birth",
  "gender",
  "nationality",
  "passport_no",
  "prior_certificate_level",
  "guardian_full_name",
  "guardian_relation",
  "guardian_phone",
  "notes",
] as const;

export const ApplicationImportRow = z.object({
  applicant_full_name: z.string().min(3).max(150),
  applicant_email: z.string().email().max(200),
  applicant_phone: z
    .string()
    .min(7)
    .max(40)
    .regex(/^[+()\-\s\d]+$/, "phone_charset"),
  date_of_birth: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "date_format")
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined)),
  gender: z
    .enum(["male", "female", "other", ""])
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined)),
  nationality: optionalText(100),
  passport_no: optionalText(40),
  prior_certificate_level: optionalText(60),
  guardian_full_name: optionalText(150),
  guardian_relation: optionalText(60),
  guardian_phone: optionalText(40),
  notes: optionalText(2000),
});
export type ApplicationImportValue = z.infer<typeof ApplicationImportRow>;

export type ImportEntity = "students" | "courses" | "enrollments" | "applications";

export const IMPORT_SCHEMAS = {
  students: StudentImportRow,
  courses: CourseImportRow,
  enrollments: EnrollmentImportRow,
  applications: ApplicationImportRow,
} as const;

export const IMPORT_HEADERS: Record<ImportEntity, readonly string[]> = {
  students: STUDENT_IMPORT_HEADERS,
  courses: COURSE_IMPORT_HEADERS,
  enrollments: ENROLLMENT_IMPORT_HEADERS,
  applications: APPLICATION_IMPORT_HEADERS,
};

/* ------------------------------------------------------------------ *
 * Row validation + templates
 * ------------------------------------------------------------------ */

export type RowCheck<T> = { ok: true; value: T } | { ok: false; errors: string[] };

/** Per-row outcome of a committed import, plus the totals. */
export type BulkRowResult = { row: number; ok: boolean; error?: string };
export type BulkCommitSummary = {
  results: BulkRowResult[];
  succeeded: number;
  failed: number;
};

/** Validates one raw CSV record against an entity schema. */
export function checkRow<T>(
  schema: z.ZodType<T, z.ZodTypeDef, unknown>,
  record: unknown,
): RowCheck<T> {
  const parsed = schema.safeParse(record);
  if (parsed.success) return { ok: true, value: parsed.data };
  return {
    ok: false,
    errors: parsed.error.issues.map((i) => `${String(i.path[0] ?? "")}: ${i.code}`),
  };
}

/** Headers a valid file must carry, in canonical order. */
export function missingHeaders(entity: ImportEntity, headers: string[]): string[] {
  const required = IMPORT_HEADERS[entity];
  return required.filter((h) => !headers.includes(h));
}

/** One downloadable template per entity: header row plus one example row. */
export function importTemplate(entity: ImportEntity): string {
  const example: Record<ImportEntity, string[]> = {
    students: [
      "student@example.edu",
      "Jane Example",
      "جين مثال",
      "PIU-2026-0001",
      "BSC-SE",
      "Syrian",
      "Year 1",
      "+963900000000",
    ],
    courses: [
      "SE-101",
      "Introduction to Software Engineering",
      "مدخل إلى هندسة البرمجيات",
      "3",
      "BSC-SE",
      "Foundations of software engineering.",
      "أسس هندسة البرمجيات.",
    ],
    enrollments: ["PIU-2026-0001", "SE-101", "Fall 2026", "no", ""],
    applications: [
      "Jane Example",
      "applicant@example.com",
      "+963900000000",
      "2008-05-14",
      "female",
      "Syrian",
      "N1234567",
      "general_secondary",
      "Guardian Example",
      "parent",
      "+963900000001",
      "",
    ],
  };
  return toCsv(IMPORT_HEADERS[entity], [example[entity]]);
}
