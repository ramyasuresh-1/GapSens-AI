import { describe, expect, it } from "vitest";
import { classifyRisk, extractRiskFeatures, RuleBasedRiskPredictor, type RiskFeatures } from "./riskPrediction";
import type { LearningGapRecord } from "./learningGapEngine";

const gap = (score: number, severity: LearningGapRecord["severity"], id: string, recent = score, historical: number | null = null): LearningGapRecord => ({ studentUid: "studentA", schoolId: "schoolA", classId: "classA", sectionId: "sectionA", subjectId: "math", conceptId: id, conceptName: id, performanceScore: score, severity, evidence: [`Latest assessment: ${score}%`], assessmentCount: 1, recentPerformance: recent, historicalPerformance: historical, attendancePercentage: 80, possibleContributingPrerequisites: severity === "CRITICAL" ? [{ conceptId: "division", conceptName: "Division", performanceScore: 45, severity: "AT_RISK" }] : [], strongPrerequisites: [], generatedAt: "2026-08-23T00:00:00.000Z" });

const identity = { studentUid: "studentA", schoolId: "schoolA", classId: "classA", sectionId: "sectionA", subjectId: "math" };

describe("risk prediction and additive SHAP-compatible explanation", () => {
  it("extracts actual gap features and keeps missing values distinct", () => {
    expect(extractRiskFeatures([gap(42, "CRITICAL", "fractions", 38, 48), gap(82, "STRONG", "multiplication")])).toMatchObject({ assessmentAverage: 62, recentAverage: 60, historicalAverage: 48, criticalGapCount: 1, weakPrerequisiteCount: 1, attendancePercentage: 80, completedAssessmentCount: 2 });
    expect(extractRiskFeatures([])).toMatchObject({ assessmentAverage: null, recentAverage: null, attendancePercentage: null, completedAssessmentCount: 0 });
  });

  it.each([[0, "LOW"], [39.99, "LOW"], [40, "MEDIUM"], [69.99, "MEDIUM"], [70, "HIGH"]] as const)("classifies score %s as %s", (score, level) => {
    expect(classifyRisk(score)).toBe(level);
  });

  it("returns insufficient data without inventing a risk score or SHAP values", () => {
    const prediction = new RuleBasedRiskPredictor().predict(extractRiskFeatures([]), identity, "2026-08-23T00:00:00.000Z");
    expect(prediction).toMatchObject({ riskScore: null, riskLevel: "INSUFFICIENT_DATA", shapValues: [], generatedAt: "2026-08-23T00:00:00.000Z" });
  });

  it("returns deterministic additive contributions whose sum is the prediction", () => {
    const prediction = new RuleBasedRiskPredictor().predict(extractRiskFeatures([gap(42, "CRITICAL", "fractions", 38, 48), gap(45, "AT_RISK", "division")]), identity, "2026-08-23T00:00:00.000Z");
    expect(prediction.riskLevel).toBe("MEDIUM");
    expect(prediction.shapValues[0].rank).toBe(1);
    expect(prediction.shapValues.some((item) => item.shapValue > 0 && item.direction === "increases risk")).toBe(true);
    expect(prediction.shapValues.some((item) => item.shapValue < 0 && item.direction === "decreases risk")).toBe(true);
    expect(50 + prediction.shapValues.reduce((sum, item) => sum + item.shapValue, 0)).toBe(prediction.riskScore);
    expect(prediction.explanation[0]).toContain("increases");
  });

  it("uses negative additive contributions for protective features", () => {
    const features: RiskFeatures = { assessmentAverage: 90, recentAverage: 90, historicalAverage: null, criticalGapCount: 0, atRiskGapCount: 0, weakPrerequisiteCount: 0, attendancePercentage: 100, assessmentConsistency: null, completedAssessmentCount: 2 };
    const prediction = new RuleBasedRiskPredictor().predict(features, identity);
    expect(prediction.riskScore).toBeLessThan(40);
    expect(prediction.shapValues.find((item) => item.feature === "Attendance")?.direction).toBe("decreases risk");
  });

  it("does not mix students during feature extraction", () => {
    const a = extractRiskFeatures([gap(20, "CRITICAL", "fractions")]);
    const b = extractRiskFeatures([gap(90, "STRONG", "fractions")]);
    expect(a.criticalGapCount).toBe(1);
    expect(b.criticalGapCount).toBe(0);
    expect(a.assessmentAverage).not.toBe(b.assessmentAverage);
  });
});