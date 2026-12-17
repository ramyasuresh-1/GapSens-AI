/**
 * alertService.ts — Phase 17.1 Intelligent Alerts
 *
 * Pure computation layer. No Firestore calls.
 * All alert data derives from existing AI engine outputs only.
 * No values are fabricated.
 */

import type { MaterialAssignment } from "../../types";
import type { AttentionRow } from "./learningControlCenter";
import type { InterventionRecord } from "./interventionTracking";
import type { LearningPath } from "./learningPath";
import type { ExecutiveReport } from "./adminExecutiveReporting";
import type { InterventionProgress } from "./interventionProgress";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type AlertSeverity = "CRITICAL" | "HIGH" | "MEDIUM" | "LOW" | "INFO";

export type AlertCategory =
  | "HIGH_RISK_STUDENT"
  | "LEARNING_GAP"
  | "INTERVENTION_DUE"
  | "REASSESSMENT_READY"
  | "MATERIAL_RECOMMENDATION"
  | "LEARNING_PLAN_REMINDER"
  | "PROGRESS_UPDATE"
  | "SCHOOL_RISK"
  | "CLASS_ATTENTION"
  | "INTERVENTION_OUTCOME"
  | "LEARNING_TREND";

export type GapSensAlert = {
  id: string;
  category: AlertCategory;
  title: string;
  message: string;
  severity: AlertSeverity;
  href: string;
  evidence: string[];
  context: string;
  generatedAt: string;
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const alertId = (category: string, key: string): string => `${category}:${key}`;

// ---------------------------------------------------------------------------
// Teacher alerts
// ---------------------------------------------------------------------------

/**
 * Computes teacher-scoped alerts from already-authorized AI outputs.
 * rows must come from buildAttentionRows() scoped to the teacher's classes.
 * interventions must come from listInterventionsForTeacher().
 * progressMap keys are intervention IDs; values from progressFromAssessmentEvidence().
 */
export function computeTeacherAlerts(
  rows: AttentionRow[],
  interventions: InterventionRecord[],
  progressMap: Map<string, InterventionProgress>,
  generatedAt = new Date().toISOString(),
): GapSensAlert[] {
  const alerts: GapSensAlert[] = [];

  // 1. High-risk students — deduplicated by student×class×section×subject
  const highRiskKeys = new Map<string, AttentionRow>();
  for (const row of rows) {
    if (row.risk?.riskLevel === "HIGH") {
      highRiskKeys.set(`${row.studentUid}|${row.classId}|${row.sectionId}|${row.subjectId}`, row);
    }
  }
  for (const row of [...highRiskKeys.values()].slice(0, 10)) {
    alerts.push({
      id: alertId("HIGH_RISK_STUDENT", `${row.studentUid}|${row.subjectId}`),
      category: "HIGH_RISK_STUDENT",
      title: "High-risk student detected",
      message: `A student in ${row.classId}/${row.sectionId} shows elevated risk signals for ${row.subjectId} based on current learning evidence.`,
      severity: "HIGH",
      href: "/teacher/risk-analysis",
      evidence: row.risk?.explanation.slice(0, 3) ?? [
        `Gap severity: ${row.gap.severity}`,
        `Performance score: ${row.gap.performanceScore}%`,
      ],
      context: "Risk level is computed from rule-based evidence weighting. It may indicate areas needing attention — not a diagnostic conclusion.",
      generatedAt,
    });
  }

  // 2. Critical learning gaps — deduplicated by concept×class×section
  const criticalGapKeys = new Map<string, AttentionRow>();
  for (const row of rows) {
    if (row.gap.severity === "CRITICAL") {
      criticalGapKeys.set(`${row.gap.conceptId}|${row.classId}|${row.sectionId}|${row.subjectId}`, row);
    }
  }
  for (const row of [...criticalGapKeys.values()].slice(0, 8)) {
    const affectedCount = rows.filter(
      (r) =>
        r.gap.conceptId === row.gap.conceptId &&
        r.classId === row.classId &&
        r.sectionId === row.sectionId &&
        r.subjectId === row.subjectId &&
        r.gap.severity === "CRITICAL",
    ).length;
    alerts.push({
      id: alertId("LEARNING_GAP", `${row.gap.conceptId}|${row.classId}|${row.sectionId}`),
      category: "LEARNING_GAP",
      title: `Critical gap: ${row.gap.conceptName}`,
      message: `${row.gap.conceptName} has ${affectedCount} critical learning record${affectedCount === 1 ? "" : "s"} in ${row.classId}/${row.sectionId}.`,
      severity: "CRITICAL",
      href: "/teacher/learning-gaps",
      evidence: [
        `Affected records: ${affectedCount}`,
        `Subject: ${row.subjectId}`,
        ...(row.gap.possibleContributingPrerequisites[0]
          ? [`Possible prerequisite: ${row.gap.possibleContributingPrerequisites[0].conceptName}`]
          : []),
      ],
      context: "Based on available assessment records in the authorized teaching scope.",
      generatedAt,
    });
  }

  // 3. Interventions awaiting start (ASSIGNED)
  const assignedCount = interventions.filter((i) => i.status === "ASSIGNED").length;
  if (assignedCount > 0) {
    alerts.push({
      id: alertId("INTERVENTION_DUE", "assigned"),
      category: "INTERVENTION_DUE",
      title: "Interventions awaiting start",
      message: `${assignedCount} assigned intervention${assignedCount === 1 ? "" : "s"} ha${assignedCount === 1 ? "s" : "ve"} not yet started.`,
      severity: "MEDIUM",
      href: "/teacher/interventions",
      evidence: [
        `Assigned (not started): ${assignedCount}`,
        `In progress: ${interventions.filter((i) => i.status === "IN_PROGRESS").length}`,
      ],
      context: "Students with assigned interventions benefit from active engagement. This does not guarantee improvement.",
      generatedAt,
    });
  }

  // 4. Reassessment ready — COMPLETED + reassessmentRequired
  const readyCount = interventions.filter(
    (i) => i.reassessmentRequired && i.status === "COMPLETED",
  ).length;
  if (readyCount > 0) {
    alerts.push({
      id: alertId("REASSESSMENT_READY", "teacher"),
      category: "REASSESSMENT_READY",
      title: "Students ready for reassessment",
      message: `${readyCount} student intervention${readyCount === 1 ? "" : "s"} ${readyCount === 1 ? "is" : "are"} ready for a linked reassessment.`,
      severity: "MEDIUM",
      href: "/teacher/intervention-progress",
      evidence: [`Ready for reassessment: ${readyCount}`],
      context: "Reassessment links a follow-up assessment to the intervention. Compare before-and-after marks before drawing conclusions.",
      generatedAt,
    });
  }

  // 5. Positive — recorded improvement
  const improved = [...progressMap.values()].filter(
    (p) =>
      p.status === "ANALYZED" &&
      (p.outcome === "IMPROVED" || p.outcome === "RESOLVED") &&
      (p.improvementPoints ?? 0) > 0,
  );
  if (improved.length > 0) {
    const avgPts = Math.round(
      improved.reduce((s, p) => s + (p.improvementPoints ?? 0), 0) / improved.length,
    );
    alerts.push({
      id: alertId("PROGRESS_UPDATE", "improvement"),
      category: "PROGRESS_UPDATE",
      title: "Recorded improvement observed",
      message: `${improved.length} reassessed intervention${improved.length === 1 ? "" : "s"} show${improved.length === 1 ? "s" : ""} a positive score change after intervention.`,
      severity: "INFO",
      href: "/teacher/intervention-progress",
      evidence: [
        `Interventions with improvement: ${improved.length}`,
        `Average score change: +${avgPts}pts`,
      ],
      context: "Score change is observed after the intervention — it suggests the intervention may have been helpful but does not establish causation.",
      generatedAt,
    });
  }

  return alerts;
}

// ---------------------------------------------------------------------------
// Student alerts
// ---------------------------------------------------------------------------

/**
 * Computes student-scoped alerts from the student's own LearningPath and intervention data.
 * All input must already be scoped to the authenticated student only.
 */
export function computeStudentAlerts(
  path: LearningPath,
  interventions: InterventionRecord[],
  materialAssignments: MaterialAssignment[],
  generatedAt = new Date().toISOString(),
): GapSensAlert[] {
  const alerts: GapSensAlert[] = [];

  // 1. Learning plan focus reminder
  if (path.status === "AVAILABLE" && path.focus) {
    alerts.push({
      id: alertId("LEARNING_PLAN_REMINDER", path.focus.conceptId),
      category: "LEARNING_PLAN_REMINDER",
      title: "Your learning focus is active",
      message: path.focus.title,
      severity: "INFO",
      href: "/student/learning-path",
      evidence: [
        `Current step: ${path.focus.conceptName}`,
        ...(path.focus.estimatedMinutes
          ? [`Estimated time: ${path.focus.estimatedMinutes} min`]
          : []),
        path.focus.reason,
      ],
      context: "Based on your current learning-gap evidence. This is a suggested focus, not a fixed requirement.",
      generatedAt,
    });
  }

  // 2. In-progress intervention tasks
  const inProgressInterventions = interventions.filter((i) => i.status === "IN_PROGRESS");
  if (inProgressInterventions.length > 0) {
    alerts.push({
      id: alertId("INTERVENTION_DUE", "student-in-progress"),
      category: "INTERVENTION_DUE",
      title: "Intervention in progress",
      message: `You have ${inProgressInterventions.length} active intervention task${inProgressInterventions.length === 1 ? "" : "s"} to complete.`,
      severity: "MEDIUM",
      href: "/student/interventions",
      evidence: inProgressInterventions.slice(0, 3).map((i) => i.title),
      context: "Complete your intervention tasks to unlock the reassessment step.",
      generatedAt,
    });
  }

  // 3. New assigned interventions
  const assignedInterventions = interventions.filter((i) => i.status === "ASSIGNED");
  if (assignedInterventions.length > 0) {
    alerts.push({
      id: alertId("INTERVENTION_DUE", "student-assigned"),
      category: "INTERVENTION_DUE",
      title: "New intervention assigned",
      message: `${assignedInterventions.length} new intervention task${assignedInterventions.length === 1 ? "" : "s"} ${assignedInterventions.length === 1 ? "has" : "have"} been assigned to you.`,
      severity: "HIGH",
      href: "/student/interventions",
      evidence: assignedInterventions.slice(0, 3).map((i) => `${i.title} — ${i.reason}`),
      context: "Your teacher assigned this intervention based on your learning-gap evidence.",
      generatedAt,
    });
  }

  // 4. Reassessment reminder
  const reassessmentDue = interventions.filter(
    (i) => i.reassessmentRequired && i.status === "COMPLETED",
  );
  if (reassessmentDue.length > 0) {
    alerts.push({
      id: alertId("REASSESSMENT_READY", "student"),
      category: "REASSESSMENT_READY",
      title: "Reassessment available",
      message: `You have completed ${reassessmentDue.length} intervention${reassessmentDue.length === 1 ? "" : "s"} that require${reassessmentDue.length === 1 ? "s" : ""} a reassessment.`,
      severity: "MEDIUM",
      href: "/student/progress",
      evidence: reassessmentDue.slice(0, 3).map((i) => `${i.title} — ready for reassessment`),
      context: "A reassessment will be assigned by your teacher to measure your progress.",
      generatedAt,
    });
  }

  // 5. Material recommendation
  if (path.recommendations.length > 0) {
    const top = path.recommendations[0];
    alerts.push({
      id: alertId("MATERIAL_RECOMMENDATION", top.material.materialId),
      category: "MATERIAL_RECOMMENDATION",
      title: "Recommended learning material",
      message: top.material.title,
      severity: "INFO",
      href: "/student/materials",
      evidence: [
        ...top.matchReasons.slice(0, 3),
        ...(top.material.estimatedMinutes
          ? [`Estimated: ${top.material.estimatedMinutes} min`]
          : []),
      ],
      context: "Recommended based on your current learning gaps and available materials.",
      generatedAt,
    });
  }

  // 6. Completed materials — positive signal
  const completedCount = materialAssignments.filter((a) => a.status === "COMPLETED").length;
  if (completedCount > 0) {
    alerts.push({
      id: alertId("PROGRESS_UPDATE", "materials-completed"),
      category: "PROGRESS_UPDATE",
      title: "Learning materials completed",
      message: `You have completed ${completedCount} learning material${completedCount === 1 ? "" : "s"}.`,
      severity: "INFO",
      href: "/student/materials",
      evidence: [`Completed materials: ${completedCount}`],
      context: "Material completion is recorded. Progress in your learning gaps will be reflected after your next assessment.",
      generatedAt,
    });
  }

  return alerts;
}

// ---------------------------------------------------------------------------
// Admin alerts
// ---------------------------------------------------------------------------

/**
 * Computes school-level admin alerts from an already-built ExecutiveReport.
 * The report must be produced by buildAdminInsights() — no data is fabricated here.
 */
export function computeAdminAlerts(
  report: ExecutiveReport,
  generatedAt = new Date().toISOString(),
): GapSensAlert[] {
  const alerts: GapSensAlert[] = [];

  // 1. High-risk concentration
  if (report.riskDistribution.total > 0 && report.riskDistribution.highCount > 0) {
    const pct = Number(
      ((report.riskDistribution.highCount / report.riskDistribution.total) * 100).toFixed(1),
    );
    alerts.push({
      id: alertId("SCHOOL_RISK", "high-concentration"),
      category: "SCHOOL_RISK",
      title: "Elevated risk concentration detected",
      message: `${report.riskDistribution.highCount} of ${report.riskDistribution.total} student-subject record${report.riskDistribution.total === 1 ? "" : "s"} (${pct}%) shows elevated risk signals.`,
      severity: pct >= 30 ? "HIGH" : "MEDIUM",
      href: "/teacher/risk-analysis",
      evidence: [
        `HIGH: ${report.riskDistribution.highCount}`,
        `MEDIUM: ${report.riskDistribution.mediumCount}`,
        `LOW: ${report.riskDistribution.lowCount}`,
        `Insufficient data: ${report.riskDistribution.insufficientCount}`,
      ],
      context: "Risk levels are computed using the same rule-based predictor as the teacher view. May indicate areas needing attention — not diagnostic conclusions.",
      generatedAt,
    });
  }

  // 2. Class/section attention — up to 5 classes with highest gap counts
  const classesWithGaps = [...report.classOverview]
    .filter((c) => c.gapCount > 0)
    .sort((a, b) => b.gapCount - a.gapCount)
    .slice(0, 5);

  for (const cls of classesWithGaps) {
    alerts.push({
      id: alertId("CLASS_ATTENTION", `${cls.classId}|${cls.sectionId}`),
      category: "CLASS_ATTENTION",
      title: "Class requires attention",
      message: `${cls.classId}/${cls.sectionId} has ${cls.gapCount} learning gap record${cls.gapCount === 1 ? "" : "s"} and ${cls.activeInterventions} active intervention${cls.activeInterventions === 1 ? "" : "s"}.`,
      severity: cls.gapCount >= 5 ? "HIGH" : "MEDIUM",
      href: "/admin/school-intelligence",
      evidence: [
        `Learning gaps: ${cls.gapCount}`,
        `Active interventions: ${cls.activeInterventions}`,
        `Academic average: ${cls.academicPercentage !== null ? `${cls.academicPercentage}%` : "Insufficient data"}`,
        `Attendance: ${cls.attendancePercentage !== null ? `${cls.attendancePercentage}%` : "Insufficient data"}`,
      ],
      context: "Based on aggregated assessment and gap records. Individual student data is not exposed.",
      generatedAt,
    });
  }

  // 3. Subject hot-spot — highest criticalGapCount
  if (report.subjectBreakdown.length > 0) {
    const hotSpot = [...report.subjectBreakdown].sort(
      (a, b) => b.criticalGapCount - a.criticalGapCount,
    )[0];
    if (hotSpot.criticalGapCount > 0) {
      alerts.push({
        id: alertId("LEARNING_TREND", `subject-hotspot-${hotSpot.subjectId}`),
        category: "LEARNING_TREND",
        title: "Subject hot-spot identified",
        message: `Subject ${hotSpot.subjectId} has ${hotSpot.criticalGapCount} critical gap record${hotSpot.criticalGapCount === 1 ? "" : "s"} — the highest in the selected scope.`,
        severity: "HIGH",
        href: "/admin/school-intelligence",
        evidence: [
          `Critical gaps: ${hotSpot.criticalGapCount}`,
          `Total gaps: ${hotSpot.gapCount}`,
          `Academic average: ${hotSpot.academicAverage !== null ? `${hotSpot.academicAverage}%` : "Insufficient data"}`,
          `Active interventions: ${hotSpot.activeInterventions}`,
        ],
        context: "Gap count reflects available assessment evidence within the authorized scope. Not a definitive measure of subject difficulty.",
        generatedAt,
      });
    }
  }

  // 4. Intervention reassessments recorded — positive signal
  if (report.interventionVelocity.reassessed > 0) {
    alerts.push({
      id: alertId("INTERVENTION_OUTCOME", "reassessed"),
      category: "INTERVENTION_OUTCOME",
      title: "Intervention reassessments recorded",
      message: `${report.interventionVelocity.reassessed} intervention${report.interventionVelocity.reassessed === 1 ? "" : "s"} ha${report.interventionVelocity.reassessed === 1 ? "s" : "ve"} a linked reassessment in the selected scope.`,
      severity: "INFO",
      href: "/teacher/intervention-progress",
      evidence: [
        `Reassessed: ${report.interventionVelocity.reassessed}`,
        `Reassessment rate: ${report.interventionVelocity.successRate !== null ? `${report.interventionVelocity.successRate}%` : "No data"}`,
      ],
      context: "Reassessment rate does not confirm academic improvement — compare before-and-after marks for evidence.",
      generatedAt,
    });
  }

  // 5. Escalate HIGH PRIORITY AI insights (up to 3)
  for (const insight of report.insights
    .filter((i) => i.priority === "HIGH PRIORITY")
    .slice(0, 3)) {
    alerts.push({
      id: alertId("LEARNING_TREND", `insight-${insight.category}`),
      category: "LEARNING_TREND",
      title: insight.category,
      message: insight.insight,
      severity: "HIGH",
      href: insight.href,
      evidence: insight.evidence.slice(0, 4),
      context: insight.context,
      generatedAt,
    });
  }

  return alerts;
}
