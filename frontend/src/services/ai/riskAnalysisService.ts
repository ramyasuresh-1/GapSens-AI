import type { LearningGapRecord } from "./learningGapEngine";
import { defaultRiskPredictor, extractRiskFeatures, type RiskPrediction } from "./riskPrediction";

export type RiskIdentity = Pick<RiskPrediction, "studentUid" | "schoolId" | "classId" | "sectionId" | "subjectId">;

export function predictRiskForStudentSubject(gaps: LearningGapRecord[], identity: RiskIdentity, generatedAt?: string): RiskPrediction {
  const scopedGaps = gaps.filter((gap) => gap.studentUid === identity.studentUid && gap.schoolId === identity.schoolId && gap.classId === identity.classId && gap.sectionId === identity.sectionId && gap.subjectId === identity.subjectId);
  return defaultRiskPredictor.predict(extractRiskFeatures(scopedGaps), identity, generatedAt);
}