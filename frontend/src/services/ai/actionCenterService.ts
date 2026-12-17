/**
 * actionCenterService.ts — Phase 17.2 AI Action Center
 *
 * Pure computation layer. No Firestore calls.
 * Derives action-center summaries from existing AI engine outputs only.
 */

import type { LearningMaterial, MaterialAssignment } from "../../types";
import type { AttentionRow } from "./learningControlCenter";
import type { InterventionRecord } from "./interventionTracking";
import type { LearningGapRecord } from "./learningGapEngine";
import type { LearningPath } from "./learningPath";
import type { ExecutiveReport } from "./adminExecutiveReporting";
import type { InterventionProgress } from "./interventionProgress";
import { recommendLearningMaterials, type ResourceRecommendation } from "./resourceRecommendation";

// ---------------------------------------------------------------------------
// Teacher Action Summary
// ---------------------------------------------------------------------------

export type TeacherActionSummary = {
  /** AttentionRows where risk is HIGH */
  urgentRows: AttentionRow[];
  /** Interventions COMPLETED + reassessmentRequired */
  readyForReassessment: InterventionRecord[];
  /** Interventions ASSIGNED or IN_PROGRESS */
  activeInterventions: InterventionRecord[];
  /** Single worst gap by performanceScore */
  topGap: LearningGapRecord | null;
  /** Unique student-subjects at HIGH risk */
  highRiskCount: number;
  /** Recommended materials for the top gap */
  recommendedMaterials: ResourceRecommendation[];
  /** Unique students with severity !== STRONG */
  studentsNeedingAttention: number;
  /** Unique concepts with CRITICAL severity */
  criticalConceptCount: number;
};

/**
 * Builds the teacher action summary from already-authorized AI outputs.
 * All inputs must be scoped to the teacher's authorized classes/sections.
 */
export function buildTeacherActionSummary(
  rows: AttentionRow[],
  interventions: InterventionRecord[],
  gaps: LearningGapRecord[],
  materials: LearningMaterial[],
): TeacherActionSummary {
  const urgentRows = rows.filter((r) => r.risk?.riskLevel === "HIGH").slice(0, 10);

  const readyForReassessment = interventions.filter(
    (i) => i.reassessmentRequired && i.status === "COMPLETED",
  );

  const activeInterventions = interventions.filter(
    (i) => i.status === "ASSIGNED" || i.status === "IN_PROGRESS",
  );

  const weakGaps = gaps
    .filter((g) => g.severity !== "STRONG")
    .sort((a, b) => a.performanceScore - b.performanceScore);

  const topGap = weakGaps[0] ?? null;

  const highRiskCount = new Set(
    rows
      .filter((r) => r.risk?.riskLevel === "HIGH")
      .map((r) => `${r.studentUid}|${r.classId}|${r.sectionId}|${r.subjectId}`),
  ).size;

  const studentsNeedingAttention = new Set(rows.map((r) => r.studentUid)).size;

  const criticalConceptCount = new Set(
    gaps.filter((g) => g.severity === "CRITICAL").map((g) => g.conceptId),
  ).size;

  const recommendedMaterials = topGap
    ? recommendLearningMaterials(topGap, materials).slice(0, 5)
    : [];

  return {
    urgentRows,
    readyForReassessment,
    activeInterventions,
    topGap,
    highRiskCount,
    recommendedMaterials,
    studentsNeedingAttention,
    criticalConceptCount,
  };
}

// ---------------------------------------------------------------------------
// Student Action Summary
// ---------------------------------------------------------------------------

export type StudentActionSummary = {
  todayFocus: LearningPath["focus"];
  pathStatus: LearningPath["status"];
  interventionTasks: InterventionRecord[];
  reassessmentReady: InterventionRecord[];
  topRecommendation: ResourceRecommendation | null;
  completedMaterials: number;
  completedActivities: number;
  activeInterventions: number;
  reassessmentStatus: LearningPath["reassessmentStatus"];
};

/**
 * Builds the student action summary from the student's own learning path and intervention data.
 * All inputs must be scoped to the authenticated student only.
 */
export function buildStudentActionSummary(
  path: LearningPath,
  interventions: InterventionRecord[],
  materialAssignments: MaterialAssignment[],
): StudentActionSummary {
  const interventionTasks = interventions.filter(
    (i) => i.status === "ASSIGNED" || i.status === "IN_PROGRESS",
  );

  const reassessmentReady = interventions.filter(
    (i) => i.reassessmentRequired && i.status === "COMPLETED",
  );

  const completedMaterials = materialAssignments.filter((a) => a.status === "COMPLETED").length;

  return {
    todayFocus: path.focus,
    pathStatus: path.status,
    interventionTasks,
    reassessmentReady,
    topRecommendation: path.recommendations[0] ?? null,
    completedMaterials,
    completedActivities: path.completedActivities,
    activeInterventions: path.activeInterventions,
    reassessmentStatus: path.reassessmentStatus,
  };
}

// ---------------------------------------------------------------------------
// Admin Action Summary
// ---------------------------------------------------------------------------

export type AdminActionSummary = {
  /** HIGH PRIORITY + NEEDS ATTENTION insights */
  highPriorityInsights: ExecutiveReport["insights"];
  /** Classes with gaps, sorted by gapCount desc */
  classesNeedingAttention: ExecutiveReport["classOverview"];
  riskDistribution: ExecutiveReport["riskDistribution"];
  interventionVelocity: ExecutiveReport["interventionVelocity"];
  /** Subjects with criticalGapCount > 0, sorted desc */
  hotSpotSubjects: ExecutiveReport["subjectBreakdown"];
  activeInterventionCount: number;
  /** True when gaps exist but fewer than half of materials are linked */
  resourceCoverageConcern: boolean;
};

/**
 * Builds the admin action summary from an already-built ExecutiveReport.
 */
export function buildAdminActionSummary(report: ExecutiveReport): AdminActionSummary {
  const highPriorityInsights = report.insights.filter(
    (i) => i.priority === "HIGH PRIORITY" || i.priority === "NEEDS ATTENTION",
  );

  const classesNeedingAttention = [...report.classOverview]
    .filter((c) => c.gapCount > 0)
    .sort((a, b) => b.gapCount - a.gapCount);

  const hotSpotSubjects = [...report.subjectBreakdown]
    .filter((s) => s.criticalGapCount > 0)
    .sort((a, b) => b.criticalGapCount - a.criticalGapCount);

  const activeInterventionCount =
    report.interventionVelocity.assigned + report.interventionVelocity.inProgress;

  const resourceCoverageConcern =
    report.gaps.length > 0 &&
    report.resources.available > 0 &&
    report.resources.linkedToGaps < Math.ceil(report.resources.available / 2);

  return {
    highPriorityInsights,
    classesNeedingAttention,
    riskDistribution: report.riskDistribution,
    interventionVelocity: report.interventionVelocity,
    hotSpotSubjects,
    activeInterventionCount,
    resourceCoverageConcern,
  };
}

// ---------------------------------------------------------------------------
// Progress summary helper
// ---------------------------------------------------------------------------

export type ProgressSummary = {
  improved: number;
  partiallyImproved: number;
  unchanged: number;
  worsened: number;
  awaitingReassessment: number;
};

/** Buckets an intervention progress map into outcome counts. */
export function summarizeProgress(
  progressMap: Map<string, InterventionProgress>,
): ProgressSummary {
  const values = [...progressMap.values()];
  return {
    improved: values.filter((p) => p.outcome === "IMPROVED" || p.outcome === "RESOLVED").length,
    partiallyImproved: values.filter((p) => p.outcome === "PARTIALLY_IMPROVED").length,
    unchanged: values.filter((p) => p.outcome === "UNCHANGED").length,
    worsened: values.filter((p) => p.outcome === "WORSENED").length,
    awaitingReassessment: values.filter((p) => p.status === "AWAITING_REASSESSMENT").length,
  };
}
