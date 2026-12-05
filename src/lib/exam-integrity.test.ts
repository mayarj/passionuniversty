import { describe, expect, it } from "vitest";
import { autoGrade, countsTowardLock, severityFor } from "./exam-integrity";

describe("severityFor", () => {
  it("counts leaving the exam surface toward the lock threshold", () => {
    expect(severityFor("fullscreen_exit")).toBe("violation");
    expect(severityFor("tab_blur")).toBe("violation");
    expect(severityFor("devtools")).toBe("violation");
    expect(countsTowardLock("visibility_hidden")).toBe(true);
  });

  it("records clipboard and right-click attempts as warnings only", () => {
    expect(severityFor("copy")).toBe("warning");
    expect(severityFor("paste")).toBe("warning");
    expect(severityFor("context_menu")).toBe("warning");
    expect(countsTowardLock("copy")).toBe(false);
  });
});

describe("autoGrade", () => {
  it("always defers essays to a human", () => {
    expect(autoGrade("essay", null, "a long answer", 10)).toBeNull();
  });

  it("awards a matching short answer and defers the rest", () => {
    expect(autoGrade("short_answer", "Damascus", " damascus ", 5)).toBe(5);
    expect(autoGrade("short_answer", "Damascus", "Aleppo", 5)).toBeNull();
    expect(autoGrade("short_answer", "Damascus", undefined, 5)).toBeNull();
  });

  it("scores true/false strictly", () => {
    expect(autoGrade("true_false", true, true, 2)).toBe(2);
    expect(autoGrade("true_false", true, false, 2)).toBe(0);
    expect(autoGrade("true_false", true, undefined, 2)).toBe(0);
  });

  it("scores single choice", () => {
    expect(autoGrade("mcq_single", 2, 2, 3)).toBe(3);
    expect(autoGrade("mcq_single", 2, 1, 3)).toBe(0);
    expect(autoGrade("mcq_single", 2, null, 3)).toBe(0);
    expect(autoGrade("mcq_single", 0, 0, 3)).toBe(3);
    expect(autoGrade("mcq_single", 0, "", 3)).toBe(0);
    expect(autoGrade("mcq_single", 0, " ", 3)).toBe(0);
    expect(autoGrade("mcq_single", 0, false, 3)).toBe(0);
  });

  it("scores multiple choice only on an exact set match", () => {
    expect(autoGrade("mcq_multi", [0, 2], [2, 0], 4)).toBe(4);
    expect(autoGrade("mcq_multi", [0, 2], [0], 4)).toBe(0);
    expect(autoGrade("mcq_multi", [0, 2], [0, 1, 2], 4)).toBe(0);
    expect(autoGrade("mcq_multi", [0, 2], "nope", 4)).toBe(0);
    expect(autoGrade("mcq_multi", [0], [""], 4)).toBe(0);
    expect(autoGrade("mcq_multi", [0], [false], 4)).toBe(0);
  });
});
