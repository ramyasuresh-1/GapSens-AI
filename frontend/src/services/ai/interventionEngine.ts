import type { LearningGapRecord } from "./learningGapEngine";
import type { RootCauseCandidate } from "./rootCauseAnalyzer";
import type { RiskPrediction } from "./riskPrediction";
import type { LearningMaterial } from "../../types";

export type InterventionType = "CONCEPT_REVIEW" | "PREREQUISITE_REVIEW" | "TARGETED_PRACTICE" | "ADDITIONAL_EXPLANATION" | "GUIDED_EXAMPLES" | "REASSESSMENT";
export type InterventionPriority = "HIGH" | "MEDIUM" | "LOW";
export type InterventionStatus = "RECOMMENDED" | "ASSIGNED" | "IN_PROGRESS" | "COMPLETED" | "REASSESSED";

export type InterventionRecommendation = {
  id: string;
  studentUid: string;
  schoolId: string;
  classId: string;
  sectionId: string;
  subjectId: string;
  conceptId: string;
  type: InterventionType;
  priority: InterventionPriority;
  title: string;
  description: string;
  reason: string;
  evidence: string[];
  latestAssessmentId?: string;
  questionNumbers?: string[];
  recommendedMaterials?: Array<{ materialId: string; title: string }>;
  prerequisiteConceptId?: string;
  estimatedDifficulty: "FOUNDATION" | "CORE";
  recommendedSequence: number;
  nextAssessmentRecommended: boolean;
  status: "RECOMMENDED";
};

export type InterventionPlan = {
  status: "RECOMMENDED" | "INSUFFICIENT_DATA";
  message?: string;
  recommendations: InterventionRecommendation[];
};

function priorityFor(gap: LearningGapRecord, risk: RiskPrediction): InterventionPriority {
  if (risk.riskLevel === "HIGH" || gap.severity === "CRITICAL") return "HIGH";
  if (risk.riskLevel === "MEDIUM" || gap.severity === "AT_RISK") return "MEDIUM";
  return "LOW";
}

function recommendation(
  gap: LearningGapRecord,
  risk: RiskPrediction,
  type: InterventionType,
  sequence: number,
  title: string,
  description: string,
  reason: string,
  evidence: string[],
  prerequisiteConceptId?: string,
  recommendedMaterials: Array<{ materialId: string; title: string }> = [],
): InterventionRecommendation {
  return {
    id: `${gap.studentUid}-${gap.subjectId}-${gap.conceptId}-${type}-${sequence}`,
    studentUid: gap.studentUid,
    schoolId: gap.schoolId,
    classId: gap.classId,
    sectionId: gap.sectionId,
    subjectId: gap.subjectId,
    conceptId: gap.conceptId,
    type,
    priority: priorityFor(gap, risk),
    title,
    description,
    reason,
    evidence,
    ...(gap.latestAssessmentId ? { latestAssessmentId: gap.latestAssessmentId } : {}),
    ...(gap.questionNumbers?.length ? { questionNumbers: gap.questionNumbers } : {}),
    ...(recommendedMaterials.length ? { recommendedMaterials } : {}),
    prerequisiteConceptId,
    estimatedDifficulty: prerequisiteConceptId ? "FOUNDATION" : "CORE",
    recommendedSequence: sequence,
    nextAssessmentRecommended: type === "REASSESSMENT",
    status: "RECOMMENDED",
  };
}

export function generateInterventionPlan(
  gap: LearningGapRecord | null,
  risk: RiskPrediction,
  prerequisiteCandidates: RootCauseCandidate[] = [],
  materials: LearningMaterial[] = [],
): InterventionPlan {
  if (!gap || risk.riskLevel === "INSUFFICIENT_DATA" || gap.assessmentCount === 0) {
    return { status: "INSUFFICIENT_DATA", message: "Not enough learning data to generate a personalized intervention.", recommendations: [] };
  }
  if (gap.severity === "STRONG") return { status: "RECOMMENDED", recommendations: [] };

  const recommendations: InterventionRecommendation[] = [];
  const evidence = [...gap.evidence, ...(gap.misconceptions?.map((item) => `Observed misconception: ${item}`) ?? []), ...(risk.explanation.length ? [`Predicted risk: ${risk.riskLevel}${risk.riskScore === null ? "" : ` (${risk.riskScore}%)`}`] : [])];
  const recommendedMaterials = materials.filter((material) => material.schoolId === gap.schoolId && material.subjectId === gap.subjectId && material.status === "ACTIVE" && material.conceptId === gap.conceptId && (!material.classId || material.classId === gap.classId) && (!material.sectionId || material.sectionId === gap.sectionId)).map((material) => ({ materialId: material.materialId, title: material.title }));
  const orderedCandidates = [...prerequisiteCandidates].sort((left, right) => left.relationshipDepth - right.relationshipDepth || left.performanceScore - right.performanceScore);
  let sequence = 1;
  for (const candidate of orderedCandidates) {
    recommendations.push(recommendation(gap, risk, "PREREQUISITE_REVIEW", sequence++, `Review ${candidate.conceptName} fundamentals`, `Review ${candidate.conceptName} before attempting ${gap.conceptName}.`, `${candidate.conceptName} is a possible contributing prerequisite gap for ${gap.conceptName}.`, [...candidate.evidence, `${gap.conceptName} performance: ${gap.performanceScore}%`], candidate.conceptId));
    recommendations.push(recommendation(gap, risk, "TARGETED_PRACTICE", sequence++, `Practice ${candidate.conceptName}`, `Complete targeted ${candidate.conceptName} practice at foundation level.`, `${candidate.conceptName} performance is ${candidate.performanceScore}%, below the configured target.`, candidate.evidence, candidate.conceptId));
  }
  recommendations.push(recommendation(gap, risk, orderedCandidates.length ? "TARGETED_PRACTICE" : "CONCEPT_REVIEW", sequence++, orderedCandidates.length ? `Practice ${gap.conceptName}` : `Review ${gap.conceptName}`, orderedCandidates.length ? `Complete targeted ${gap.conceptName} exercises after prerequisite practice.` : `Review ${gap.conceptName} with examples focused on the observed gap.`, gap.misconceptions?.[0] ? `Target the observed misconception: ${gap.misconceptions[0]}` : `${gap.conceptName} performance is currently ${gap.performanceScore}%.`, evidence, undefined, recommendedMaterials));
  if (gap.severity === "CRITICAL") recommendations.push(recommendation(gap, risk, "GUIDED_EXAMPLES", sequence++, `Work through guided ${gap.conceptName} examples`, `Use worked examples before independent practice.`, `${gap.conceptName} is a critical learning gap based on observed assessment evidence.`, gap.evidence));
  recommendations.push(recommendation(gap, risk, "REASSESSMENT", sequence, `Reassess ${gap.conceptName}`, `Complete a new assessment after the recommended practice sequence.`, `Reassessment is needed to determine whether performance improved; completion or success is not assumed.`, gap.evidence));
  return { status: "RECOMMENDED", recommendations };
}