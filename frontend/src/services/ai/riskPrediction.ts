import type { LearningGapRecord } from "./learningGapEngine";

export type RiskLevel = "LOW" | "MEDIUM" | "HIGH";
export type RiskStatus = RiskLevel | "INSUFFICIENT_DATA";

export type RiskFeature = {
  name: string;
  value: number | null;
  unit: "percent" | "count";
  riskWeight: number;
};

export type RiskFeatures = {
  assessmentAverage: number | null;
  recentAverage: number | null;
  historicalAverage: number | null;
  criticalGapCount: number;
  atRiskGapCount: number;
  weakPrerequisiteCount: number;
  attendancePercentage: number | null;
  assessmentConsistency: number | null;
  completedAssessmentCount: number;
};

export type ShapContribution = {
  feature: string;
  featureValue: number;
  shapValue: number;
  direction: "increases risk" | "decreases risk";
  rank: number;
};

export type RiskPrediction = {
  studentUid: string;
  schoolId: string;
  classId: string;
  sectionId: string;
  subjectId: string;
  riskScore: number | null;
  baseValue: number | null;
  riskLevel: RiskStatus;
  features: RiskFeatures;
  shapValues: ShapContribution[];
  explanation: string[];
  generatedAt: string;
};

export const RISK_THRESHOLDS = { medium: 40, high: 70 } as const;

const MODEL_FEATURES: Array<{ key: keyof RiskFeatures; label: string; weight: number; toRisk: (value: number) => number }> = [
  { key: "assessmentAverage", label: "Assessment performance", weight: 0.25, toRisk: (value) => 50 - value },
  { key: "recentAverage", label: "Recent assessment performance", weight: 0.3, toRisk: (value) => 50 - value },
  { key: "criticalGapCount", label: "Critical learning gaps", weight: 0.2, toRisk: (value) => Math.min(value / 3, 1) * 50 },
  { key: "atRiskGapCount", label: "At-risk learning gaps", weight: 0.1, toRisk: (value) => Math.min(value / 3, 1) * 25 },
  { key: "weakPrerequisiteCount", label: "Weak prerequisite concepts", weight: 0.1, toRisk: (value) => Math.min(value / 3, 1) * 25 },
  { key: "attendancePercentage", label: "Attendance", weight: 0.05, toRisk: (value) => 50 - value },
];

const round = (value: number): number => Number(value.toFixed(2));

export interface RiskPredictor {
  predict(features: RiskFeatures, identity: Pick<RiskPrediction, "studentUid" | "schoolId" | "classId" | "sectionId" | "subjectId">, generatedAt?: string): RiskPrediction;
}

export function extractRiskFeatures(gaps: LearningGapRecord[]): RiskFeatures {
  const valid = gaps.filter((gap) => Number.isFinite(gap.performanceScore));
  const scores = valid.map((gap) => gap.performanceScore);
  const recent = valid.map((gap) => gap.recentPerformance).filter((value): value is number => value !== null && Number.isFinite(value));
  const historical = valid.map((gap) => gap.historicalPerformance).filter((value): value is number => value !== null && Number.isFinite(value));
  const attendance = valid.map((gap) => gap.attendancePercentage).filter((value): value is number => value !== null && Number.isFinite(value));
  const average = (values: number[]): number | null => values.length ? round(values.reduce((sum, value) => sum + value, 0) / values.length) : null;
  const mean = average(scores);
  const variance = mean === null ? null : average(scores.map((score) => (score - mean) ** 2));
  return {
    assessmentAverage: mean,
    recentAverage: average(recent),
    historicalAverage: average(historical),
    criticalGapCount: valid.filter((gap) => gap.severity === "CRITICAL").length,
    atRiskGapCount: valid.filter((gap) => gap.severity === "AT_RISK").length,
    weakPrerequisiteCount: new Set(valid.flatMap((gap) => gap.possibleContributingPrerequisites.map((item) => item.conceptId))).size,
    attendancePercentage: average(attendance),
    assessmentConsistency: variance === null ? null : round(Math.sqrt(variance)),
    completedAssessmentCount: valid.reduce((sum, gap) => sum + gap.assessmentCount, 0),
  };
}

export function classifyRisk(score: number): RiskLevel {
  if (score >= RISK_THRESHOLDS.high) return "HIGH";
  if (score >= RISK_THRESHOLDS.medium) return "MEDIUM";
  return "LOW";
}

export class RuleBasedRiskPredictor implements RiskPredictor {
  predict(features: RiskFeatures, identity: Pick<RiskPrediction, "studentUid" | "schoolId" | "classId" | "sectionId" | "subjectId">, generatedAt = new Date().toISOString()): RiskPrediction {
    const available = MODEL_FEATURES.filter((definition) => features[definition.key] !== null && Number.isFinite(features[definition.key] as number));
    if (features.completedAssessmentCount === 0 || available.length === 0) {
      return { ...identity, riskScore: null, baseValue: null, riskLevel: "INSUFFICIENT_DATA", features, shapValues: [], explanation: ["Not enough learning data available yet.", "Need additional assessment evidence."], generatedAt };
    }
    const totalWeight = available.reduce((sum, definition) => sum + definition.weight, 0);
    const contributions = available.map((definition) => {
      const featureValue = features[definition.key] as number;
      const shapValue = round((definition.weight / totalWeight) * definition.toRisk(featureValue));
      return { feature: definition.label, featureValue, shapValue, direction: shapValue >= 0 ? "increases risk" as const : "decreases risk" as const };
    }).sort((left, right) => Math.abs(right.shapValue) - Math.abs(left.shapValue)).map((item, index) => ({ ...item, rank: index + 1 }));
    const baseValue = 50;
    const riskScore = round(baseValue + contributions.reduce((sum, item) => sum + item.shapValue, 0));
    return { ...identity, riskScore, baseValue, riskLevel: classifyRisk(riskScore), features, shapValues: contributions, explanation: contributions.slice(0, 4).map((item) => `${item.feature}: ${item.shapValue >= 0 ? "increases" : "reduces"} predicted risk based on value ${item.featureValue}${item.feature.includes("gap") || item.feature.includes("concept") ? " concepts" : "%"}.`), generatedAt };
  }
}

export const defaultRiskPredictor: RiskPredictor = new RuleBasedRiskPredictor();