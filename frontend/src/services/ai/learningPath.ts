import type { LearningMaterial, MaterialAssignment } from "../../types";
import type { LearningGapRecord } from "./learningGapEngine";
import type { InterventionRecord } from "./interventionTracking";
import { recommendLearningMaterials, type ResourceRecommendation } from "./resourceRecommendation";

export type LearningPathStepStatus = "COMPLETED" | "CURRENT" | "UPCOMING" | "BLOCKED";

export type LearningPathStep = {
  id: string;
  title: string;
  conceptId: string;
  conceptName: string;
  status: LearningPathStepStatus;
  material?: LearningMaterial;
  materialAssignment?: MaterialAssignment;
  intervention?: InterventionRecord;
  estimatedMinutes: number | null;
  difficulty: LearningMaterial["difficulty"] | null;
  reason: string;
};

export type LearningPath = {
  status: "AVAILABLE" | "ON_TRACK" | "INSUFFICIENT_DATA";
  focus: LearningPathStep | null;
  currentGoal: { conceptId: string; conceptName: string; objective: string; material?: LearningMaterial } | null;
  steps: LearningPathStep[];
  recommendations: ResourceRecommendation[];
  completedActivities: number;
  activeInterventions: number;
  completedMaterials: number;
  reassessmentStatus: "AVAILABLE" | "AWAITING" | "NONE";
};

export function buildLearningPath(
  gaps: LearningGapRecord[],
  materials: LearningMaterial[],
  materialAssignments: MaterialAssignment[],
  interventions: InterventionRecord[],
): LearningPath {
  const weakGaps = gaps.filter((gap) => gap.severity !== "STRONG").sort((left, right) => left.performanceScore - right.performanceScore);
  if (weakGaps.length === 0) return { status: gaps.length ? "ON_TRACK" : "INSUFFICIENT_DATA", focus: null, currentGoal: null, steps: [], recommendations: [], completedActivities: 0, activeInterventions: interventions.filter((item) => !["COMPLETED", "REASSESSED"].includes(item.status)).length, completedMaterials: materialAssignments.filter((item) => item.status === "COMPLETED").length, reassessmentStatus: interventions.some((item) => item.reassessmentRequired) ? "AWAITING" : "NONE" };

  const target = weakGaps[0];
  const recommendations = recommendLearningMaterials(target, materials);
  const prerequisite = target.possibleContributingPrerequisites[0];
  const prerequisiteMaterial = prerequisite ? recommendations.find((item) => item.material.prerequisiteConceptId === prerequisite.conceptId) : undefined;
  const prerequisiteAssignment = prerequisiteMaterial ? materialAssignments.find((item) => item.materialId === prerequisiteMaterial.material.materialId) : undefined;
  const targetMaterial = recommendations.find((item) => item.material.conceptId === target.conceptId);
  const targetAssignment = targetMaterial ? materialAssignments.find((item) => item.materialId === targetMaterial.material.materialId) : undefined;
  const targetIntervention = interventions.find((item) => item.conceptId === target.conceptId);
  const steps: LearningPathStep[] = [];
  if (prerequisite) steps.push({ id: `prerequisite-${prerequisite.conceptId}`, title: prerequisiteMaterial?.material.title ?? `Review ${prerequisite.conceptName}`, conceptId: prerequisite.conceptId, conceptName: prerequisite.conceptName, status: prerequisiteAssignment?.status === "COMPLETED" ? "COMPLETED" : "CURRENT", material: prerequisiteMaterial?.material, materialAssignment: prerequisiteAssignment, estimatedMinutes: prerequisiteMaterial?.material.estimatedMinutes ?? null, difficulty: prerequisiteMaterial?.material.difficulty ?? "FOUNDATION", reason: `${prerequisite.conceptName} is a possible prerequisite need to review before ${target.conceptName}.` });
  steps.push({ id: `concept-${target.conceptId}`, title: targetMaterial?.material.title ?? `${target.conceptName} foundations`, conceptId: target.conceptId, conceptName: target.conceptName, status: prerequisite && prerequisiteAssignment?.status !== "COMPLETED" ? "UPCOMING" : targetAssignment?.status === "COMPLETED" ? "COMPLETED" : "CURRENT", material: targetMaterial?.material, materialAssignment: targetAssignment, intervention: targetIntervention, estimatedMinutes: targetMaterial?.material.estimatedMinutes ?? null, difficulty: targetMaterial?.material.difficulty ?? "CORE", reason: `Your current ${target.conceptName} learning evidence indicates this is the next concept to strengthen.` });
  if (targetIntervention) steps.push({ id: `intervention-${targetIntervention.id}`, title: targetIntervention.title, conceptId: target.conceptId, conceptName: target.conceptName, status: ["COMPLETED", "REASSESSED"].includes(targetIntervention.status) ? "COMPLETED" : "UPCOMING", intervention: targetIntervention, estimatedMinutes: null, difficulty: null, reason: "This step follows the assigned intervention sequence." });
  if (targetIntervention?.reassessmentRequired || target.severity === "CRITICAL") steps.push({ id: `reassessment-${target.conceptId}`, title: `Reassess ${target.conceptName}`, conceptId: target.conceptId, conceptName: target.conceptName, status: targetIntervention?.status === "REASSESSED" ? "COMPLETED" : "UPCOMING", estimatedMinutes: null, difficulty: null, reason: "A reassessment provides new evidence after practice; improvement is not assumed beforehand." });
  const focus = steps.find((step) => step.status === "CURRENT") ?? steps[0] ?? null;
  return { status: "AVAILABLE", focus, currentGoal: { conceptId: target.conceptId, conceptName: target.conceptName, objective: targetMaterial?.material.learningObjective ?? `Strengthen understanding of ${target.conceptName}`, material: targetMaterial?.material }, steps, recommendations, completedActivities: steps.filter((step) => step.status === "COMPLETED").length, activeInterventions: interventions.filter((item) => !["COMPLETED", "REASSESSED"].includes(item.status)).length, completedMaterials: materialAssignments.filter((item) => item.status === "COMPLETED").length, reassessmentStatus: targetIntervention?.reassessmentRequired ? targetIntervention.status === "REASSESSED" ? "AVAILABLE" : "AWAITING" : "NONE" };
}
