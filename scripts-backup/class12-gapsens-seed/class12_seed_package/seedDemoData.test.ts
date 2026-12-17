import { describe, expect, it } from "vitest";
import { DEMO_CLASS_12, DEMO_SECTION_12A, DEMO_SECTION_12B, DEMO_SUBJ_ML, DEMO_SUBJ_NLP, DEMO_STUDENT_UIDS, DEMO_STUDENT_IDS, ALL_DEMO_UIDS, assignmentId } from "./demoIds.js";

describe("Class 12 demo seed IDs", () => {
  it("has 20 students", () => {
    expect(DEMO_STUDENT_UIDS).toHaveLength(20);
    expect(DEMO_STUDENT_IDS).toHaveLength(20);
    expect(new Set(DEMO_STUDENT_UIDS).size).toBe(20);
  });
  it("uses Class 12 with two sections and two subjects", () => {
    expect(DEMO_CLASS_12).toBe("demo-class-12");
    expect(DEMO_SECTION_12A).toBe("demo-section-12a");
    expect(DEMO_SECTION_12B).toBe("demo-section-12b");
    expect(DEMO_SUBJ_ML).toBe("demo-subj-ml");
    expect(DEMO_SUBJ_NLP).toBe("demo-subj-nlp");
  });
  it("keeps all known demo auth UIDs cleanup-safe", () => {
    expect(ALL_DEMO_UIDS.length).toBe(33);
    expect(ALL_DEMO_UIDS.every((id) => id.startsWith("demo-"))).toBe(true);
  });
  it("generates deterministic teacher assignment IDs", () => {
    const a = assignmentId("demo-teacher1-uid", DEMO_CLASS_12, DEMO_SECTION_12A, DEMO_SUBJ_ML, "2026");
    expect(a).toContain("demo-teacher1-uid");
    expect(a).not.toContain("/");
    expect(a).toBe(assignmentId("demo-teacher1-uid", DEMO_CLASS_12, DEMO_SECTION_12A, DEMO_SUBJ_ML, "2026"));
  });
});
