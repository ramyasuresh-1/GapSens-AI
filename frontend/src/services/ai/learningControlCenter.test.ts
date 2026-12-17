import { describe, expect, it } from "vitest";
import { buildAttentionRows, filterControlCenterRows, type AttentionRow } from "./learningControlCenter";
import type { LearningGapRecord } from "./learningGapEngine";

const gap = (studentUid: string, conceptName: string, severity: LearningGapRecord["severity"], classId = "classA"): LearningGapRecord => ({ studentUid, schoolId: "schoolA", classId, sectionId: "sectionA", subjectId: "math", conceptId: conceptName.toLowerCase(), conceptName, performanceScore: 42, severity, evidence: [], assessmentCount: 1, recentPerformance: 42, historicalPerformance: null, attendancePercentage: null, possibleContributingPrerequisites: [], strongPrerequisites: [], generatedAt: "" });
const filters = { search: "", classId: "", sectionId: "", subjectId: "", conceptId: "", severity: "" as const, interventionStatus: "" as const, reassessmentStatus: "" as const };

describe("teacher learning control center projection", () => {
  it("builds attention rows only from non-strong actual gaps", () => { expect(buildAttentionRows([gap("studentA", "Fractions", "CRITICAL"), gap("studentB", "Multiplication", "STRONG")], [], [])).toHaveLength(1); });
  it("filters by authorized dimensions and student/concept search", () => { const rows = buildAttentionRows([gap("studentA", "Fractions", "CRITICAL"), gap("studentB", "Division", "AT_RISK", "classB")], [], []); expect(filterControlCenterRows(rows, { ...filters, search: "fractions" }, { studentA: "Rahul" })).toHaveLength(1); expect(filterControlCenterRows(rows, { ...filters, classId: "classB" }, { studentA: "Rahul", studentB: "Asha" })[0].studentUid).toBe("studentB"); });
  it("does not create rows or statistics without gap evidence", () => { const rows: AttentionRow[] = buildAttentionRows([], [], []); expect(filterControlCenterRows(rows, filters, {})).toEqual([]); });
});