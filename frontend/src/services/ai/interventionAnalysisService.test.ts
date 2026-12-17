import { describe, expect, it } from "vitest";
import { generatePlanForStudentSubject } from "./interventionAnalysisService";
import type { LearningGapRecord } from "./learningGapEngine";

const gap = (studentUid: string, subjectId: string, conceptId: string, score: number, severity: LearningGapRecord["severity"]): LearningGapRecord => ({ studentUid, schoolId: "schoolA", classId: "classA", sectionId: "sectionA", subjectId, conceptId, conceptName: conceptId, performanceScore: score, severity, evidence: [`Latest assessment: ${score}%`], assessmentCount: 1, recentPerformance: score, historicalPerformance: null, attendancePercentage: null, possibleContributingPrerequisites: conceptId === "fractions" ? [{ conceptId: "division", conceptName: "division", performanceScore: 45, severity: "AT_RISK" }] : [], strongPrerequisites: [], generatedAt: "" });

describe("intervention analysis composition", () => {
  it("uses the scoped subject and student data only", () => {
    const plan = generatePlanForStudentSubject([gap("studentA", "math", "fractions", 42, "CRITICAL"), gap("studentA", "science", "physics", 10, "CRITICAL"), gap("studentB", "math", "fractions", 10, "CRITICAL")], { studentUid: "studentA", schoolId: "schoolA", classId: "classA", sectionId: "sectionA", subjectId: "math" });
    expect(plan.recommendations.map((item) => item.subjectId)).toEqual(["math", "math", "math"]);
    expect(plan.recommendations.every((item) => item.studentUid === "studentA")).toBe(true);
  });

  it("does not invent a plan when no scoped learning evidence exists", () => {
    expect(generatePlanForStudentSubject([], { studentUid: "studentA", schoolId: "schoolA", classId: "classA", sectionId: "sectionA", subjectId: "math" }).status).toBe("INSUFFICIENT_DATA");
  });
});