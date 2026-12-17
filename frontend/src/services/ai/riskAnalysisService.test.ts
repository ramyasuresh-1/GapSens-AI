import { describe, expect, it } from "vitest";
import { predictRiskForStudentSubject } from "./riskAnalysisService";
import type { LearningGapRecord } from "./learningGapEngine";

const gap = (studentUid: string, subjectId: string, score: number): LearningGapRecord => ({ studentUid, schoolId: "schoolA", classId: "classA", sectionId: "sectionA", subjectId, conceptId: "fractions", conceptName: "Fractions", performanceScore: score, severity: score < 40 ? "CRITICAL" : "AT_RISK", evidence: [], assessmentCount: 1, recentPerformance: score, historicalPerformance: null, attendancePercentage: null, possibleContributingPrerequisites: [], strongPrerequisites: [], generatedAt: "" });

describe("risk analysis service boundary", () => {
  it("filters data by the complete authorized student and academic identity", () => {
    const identity = { studentUid: "studentA", schoolId: "schoolA", classId: "classA", sectionId: "sectionA", subjectId: "math" } as const;
    const prediction = predictRiskForStudentSubject([gap("studentA", "math", 42), gap("studentB", "math", 10), gap("studentA", "science", 10)], identity);
    expect(prediction.features.assessmentAverage).toBe(42);
    expect(prediction.studentUid).toBe("studentA");
  });

  it("returns an honest insufficient-data result for an authorized student without marks", () => {
    const prediction = predictRiskForStudentSubject([], { studentUid: "studentA", schoolId: "schoolA", classId: "classA", sectionId: "sectionA", subjectId: "math" });
    expect(prediction.riskLevel).toBe("INSUFFICIENT_DATA");
    expect(prediction.riskScore).toBeNull();
  });
});