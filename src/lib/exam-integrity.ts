/**
 * Pure exam-integrity rules shared by the server functions and the UI:
 * which browser events count as a violation, and how an objective answer is
 * scored. Kept dependency-free so it can be unit-tested and imported from
 * either side without dragging server code into the browser bundle.
 */

export const VIOLATION_KINDS = [
  "fullscreen_exit",
  "tab_blur",
  "visibility_hidden",
  "copy",
  "paste",
  "cut",
  "context_menu",
  "devtools",
  "print",
  "other",
] as const;

export type ViolationKind = (typeof VIOLATION_KINDS)[number];
export type ViolationSeverity = "warning" | "violation";

/**
 * Leaving the exam surface is a violation and counts toward the lock
 * threshold. Clipboard and right-click attempts are recorded as warnings: they
 * are noisy and often accidental, so they inform the instructor without ending
 * anyone's exam.
 */
const COUNTED: ReadonlySet<string> = new Set<ViolationKind>([
  "fullscreen_exit",
  "tab_blur",
  "visibility_hidden",
  "devtools",
  "print",
]);

export function severityFor(kind: ViolationKind): ViolationSeverity {
  return COUNTED.has(kind) ? "violation" : "warning";
}

/** True when this kind of event pushes the student toward an auto-lock. */
export function countsTowardLock(kind: ViolationKind): boolean {
  return severityFor(kind) === "violation";
}

function parseStrictNumber(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string") {
    const trimmed = v.trim();
    if (trimmed === "") return null;
    const n = Number(trimmed);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function sameNumberSet(a: unknown, b: unknown): boolean {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
  const ga: number[] = [];
  const gb: number[] = [];
  for (const item of a) {
    const n = parseStrictNumber(item);
    if (n === null) return false;
    ga.push(n);
  }
  for (const item of b) {
    const n = parseStrictNumber(item);
    if (n === null) return false;
    gb.push(n);
  }
  ga.sort((x, y) => x - y);
  gb.sort((x, y) => x - y);
  return ga.every((v, i) => v === gb[i]);
}

/**
 * Scores one answer.
 *
 * Returns the points earned, or `null` when the question needs a human — every
 * essay, and any short answer that does not match the stored key exactly.
 */
export function autoGrade(
  type: string,
  correctAnswer: unknown,
  given: unknown,
  max: number,
): number | null {
  switch (type) {
    case "essay":
      return null;
    case "short_answer": {
      if (typeof given !== "string" || typeof correctAnswer !== "string") return null;
      const match = given.trim().toLowerCase() === correctAnswer.trim().toLowerCase();
      return match ? max : null;
    }
    case "true_false":
      return typeof given === "boolean" && given === correctAnswer ? max : 0;
    case "mcq_single": {
      const g = parseStrictNumber(given);
      const c = parseStrictNumber(correctAnswer);
      return g !== null && c !== null && g === c ? max : 0;
    }
    case "mcq_multi":
      return sameNumberSet(given, correctAnswer) ? max : 0;
    default:
      return null;
  }
}
