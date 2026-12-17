import type { LearningGapRecord } from "./learningGapEngine";
import { analyzeRootCauseCandidates } from "./rootCauseAnalyzer";
import { prerequisiteModel } from "./aiLearningService";
import { predictRiskForStudentSubject } from "./riskAnalysisService";
import { generateInterventionPlan, type InterventionPlan } from "./interventionEngine";
import type { LearningMaterial } from "../../types";

export function generatePlanForStudentSubject(gaps: LearningGapRecord[], identity: { studentUid: string; schoolId: string; classId: string; sectionId: string; subjectId: string }, materials: LearningMaterial[] = []): InterventionPlan {
  const scoped = gaps.filter((gap) => gap.studentUid === identity.studentUid && gap.schoolId === identity.schoolId && gap.classId === identity.classId && gap.sectionId === identity.sectionId && gap.subjectId === identity.subjectId);
  const risk = predictRiskForStudentSubject(scoped, identity);
  const primaryGap = [...scoped].filter((gap) => gap.severity !== "STRONG").sort((left, right) => left.performanceScore - right.performanceScore)[0] ?? null;
  const rootCause = primaryGap ? analyzeRootCauseCandidates(primaryGap, scoped, prerequisiteModel) : null;
  return generateInterventionPlan(primaryGap, risk, rootCause?.candidates ?? [], materials);
}