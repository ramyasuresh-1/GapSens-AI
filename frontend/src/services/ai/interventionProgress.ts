import type { LearningGapSeverity } from "./learningGapEngine";
import type { RiskStatus } from "./riskPrediction";
import type { Assessment, AssessmentResult } from "../../types";
import type { InterventionRecord } from "./interventionTracking";

export type InterventionProgressOutcome = "IMPROVED" | "PARTIALLY_IMPROVED" | "UNCHANGED" | "WORSENED" | "RESOLVED" | "INSUFFICIENT_DATA";

export type InterventionProgress = {
  status: "AWAITING_REASSESSMENT" | "ANALYZED" | "INSUFFICIENT_DATA";
  baselinePercentage: number | null;
  reassessmentPercentage: number | null;
  improvementPoints: number | null;
  outcome: InterventionProgressOutcome;
  baselineSeverity?: LearningGapSeverity;
  reassessmentSeverity?: LearningGapSeverity;
  previousRisk?: RiskStatus;
  currentRisk?: RiskStatus;
};

export function analyzeInterventionProgress(input: { baselinePercentage: number | null; reassessmentPercentage: number | null; baselineSeverity?: LearningGapSeverity; reassessmentSeverity?: LearningGapSeverity; previousRisk?: RiskStatus; currentRisk?: RiskStatus }): InterventionProgress {
  if (input.reassessmentPercentage === null) return { status: "AWAITING_REASSESSMENT", baselinePercentage: input.baselinePercentage, reassessmentPercentage: null, improvementPoints: null, outcome: "INSUFFICIENT_DATA", baselineSeverity: input.baselineSeverity, previousRisk: input.previousRisk, currentRisk: input.currentRisk };
  if (input.baselinePercentage === null) return { status: "INSUFFICIENT_DATA", baselinePercentage: null, reassessmentPercentage: input.reassessmentPercentage, improvementPoints: null, outcome: "INSUFFICIENT_DATA", reassessmentSeverity: input.reassessmentSeverity, previousRisk: input.previousRisk, currentRisk: input.currentRisk };
  const improvementPoints = Number((input.reassessmentPercentage - input.baselinePercentage).toFixed(2));
  const outcome = input.reassessmentSeverity === "STRONG" ? "RESOLVED" : improvementPoints >= 10 ? "IMPROVED" : improvementPoints > 0 ? "PARTIALLY_IMPROVED" : improvementPoints === 0 ? "UNCHANGED" : "WORSENED";
  return { status: "ANALYZED", baselinePercentage: input.baselinePercentage, reassessmentPercentage: input.reassessmentPercentage, improvementPoints, outcome, baselineSeverity: input.baselineSeverity, reassessmentSeverity: input.reassessmentSeverity, previousRisk: input.previousRisk, currentRisk: input.currentRisk };
}

export function progressFromAssessmentEvidence(intervention: InterventionRecord, assessments: Assessment[], results: AssessmentResult[], baselineGap?: { severity: LearningGapSeverity }, reassessmentGap?: { severity: LearningGapSeverity }, previousRisk?: RiskStatus, currentRisk?: RiskStatus): InterventionProgress {
  const linkedAssessment = intervention.reassessmentId ? assessments.find((assessment) => assessment.assessmentId === intervention.reassessmentId) : undefined;
  const relevant = results.filter((result) => {
    const assessment = assessments.find((item) => item.assessmentId === result.assessmentId);
    return assessment?.schoolId === intervention.schoolId && assessment.classId === intervention.classId && assessment.sectionId === intervention.sectionId && assessment.subjectId === intervention.subjectId && assessment.conceptId === intervention.conceptId && result.studentUid === intervention.studentUid;
  });
  const reassessmentResult = linkedAssessment ? relevant.find((result) => result.assessmentId === linkedAssessment.assessmentId) : undefined;
  const assessmentById = new Map(assessments.map((assessment) => [assessment.assessmentId, assessment]));
  const baselineResults = relevant.filter((result) => result.resultId !== reassessmentResult?.resultId && (!linkedAssessment || assessmentById.get(result.assessmentId)?.assessmentDate && assessmentById.get(result.assessmentId)!.assessmentDate < linkedAssessment.assessmentDate));
  const baselinePercentage = baselineResults.length ? Number((baselineResults.reduce((sum, result) => sum + result.percentage, 0) / baselineResults.length).toFixed(2)) : null;
  return analyzeInterventionProgress({ baselinePercentage, reassessmentPercentage: reassessmentResult?.percentage ?? null, baselineSeverity: baselineGap?.severity, reassessmentSeverity: reassessmentGap?.severity, previousRisk, currentRisk });
}