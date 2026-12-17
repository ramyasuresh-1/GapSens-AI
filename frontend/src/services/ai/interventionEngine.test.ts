import { describe, expect, it } from "vitest";
import { generateInterventionPlan } from "./interventionEngine";
import type { LearningGapRecord } from "./learningGapEngine";
import type { RiskPrediction } from "./riskPrediction";

const gap = (severity: LearningGapRecord["severity"] = "CRITICAL"): LearningGapRecord => ({ studentUid: "studentA", schoolId: "schoolA", classId: "classA", sectionId: "sectionA", subjectId: "math", conceptId: "fractions", conceptName: "Fractions", performanceScore: 42, severity, evidence: ["Latest assessment: 42%", "Average across 3 assessments: 42%"], assessmentCount: 3, recentPerformance: 42, historicalPerformance: 42, attendancePercentage: null, possibleContributingPrerequisites: [], strongPrerequisites: [], generatedAt: "" });
const risk = (riskLevel: RiskPrediction["riskLevel"] = "HIGH"): RiskPrediction => ({ studentUid: "studentA", schoolId: "schoolA", classId: "classA", sectionId: "sectionA", subjectId: "math", riskScore: riskLevel === "HIGH" ? 82 : riskLevel === "MEDIUM" ? 55 : 20, baseValue: 50, riskLevel, features: { assessmentAverage: 42, recentAverage: 42, historicalAverage: 42, criticalGapCount: 1, atRiskGapCount: 0, weakPrerequisiteCount: 1, attendancePercentage: null, assessmentConsistency: 0, completedAssessmentCount: 3 }, shapValues: [], explanation: ["Recent assessment performance increases predicted risk based on value 42%"], generatedAt: "" });
const division = { conceptId: "division", conceptName: "Division", performanceScore: 45, assessmentCount: 2, relationshipDepth: 1, contributionLevel: "HIGH" as const, evidence: ["Division performance: 45%", "Division is connected through a prerequisite relationship"] };

describe("intervention recommendation engine", () => {
  it("prioritizes weak prerequisite review before concept practice and reassessment", () => {
    const plan = generateInterventionPlan(gap(), risk(), [division]);
    expect(plan.status).toBe("RECOMMENDED");
    expect(plan.recommendations.map((item) => item.type)).toEqual(["PREREQUISITE_REVIEW", "TARGETED_PRACTICE", "TARGETED_PRACTICE", "GUIDED_EXAMPLES", "REASSESSMENT"]);
    expect(plan.recommendations[0].title).toContain("Division");
    expect(plan.recommendations[0].priority).toBe("HIGH");
    expect(plan.recommendations.at(-1)?.nextAssessmentRecommended).toBe(true);
  });

  it("does not recommend strong prerequisite remediation", () => {
    const plan = generateInterventionPlan(gap("AT_RISK"), risk("MEDIUM"), []);
    expect(plan.recommendations.some((item) => item.title.includes("Multiplication"))).toBe(false);
    expect(plan.recommendations.every((item) => item.status === "RECOMMENDED")).toBe(true);
  });

  it("handles medium and low risk using the existing risk output", () => {
    expect(generateInterventionPlan(gap("AT_RISK"), risk("MEDIUM"), [division]).recommendations[0].priority).toBe("MEDIUM");
    expect(generateInterventionPlan(gap("DEVELOPING"), risk("LOW"), []).recommendations[0].priority).toBe("LOW");
  });

  it("returns no personalized plan for insufficient or missing evidence", () => {
    expect(generateInterventionPlan(null, risk("INSUFFICIENT_DATA")).message).toBe("Not enough learning data to generate a personalized intervention.");
    expect(generateInterventionPlan({ ...gap(), assessmentCount: 0 }, risk()).recommendations).toEqual([]);
  });

  it("uses only actual evidence and does not claim completion or success", () => {
    const plan = generateInterventionPlan(gap(), risk(), [division]);
    expect(plan.recommendations.flatMap((item) => item.evidence)).not.toContain("Intervention completed");
    expect(plan.recommendations.find((item) => item.type === "REASSESSMENT")?.reason).toContain("not assumed");
  });
});