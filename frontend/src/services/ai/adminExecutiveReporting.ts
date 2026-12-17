import type { Assessment, AssessmentResult, Attendance, LearningMaterial, MaterialAssignment } from "../../types";
import type { InterventionRecord } from "./interventionTracking";
import type { LearningGapRecord } from "./learningGapEngine";
import { academicCsv } from "../firestore/academicReporting";
import { filterSchoolData, resourceSummary, summarizeClassOverview, summarizeSchoolGaps, type SchoolIntelligenceFilters } from "./adminSchoolIntelligence";
import { computeSubjectBreakdown, computeRiskDistribution, computeAssessmentTrends, computeInterventionVelocity, type SubjectBreakdown, type RiskDistribution, type AssessmentPeriod, type InterventionVelocity } from "./adminExecutiveTrends";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type AdminInsight = {
  category: string;
  insight: string;
  evidence: string[];
  context: string;
  action: string;
  href: string;
  priority: "HIGH PRIORITY" | "NEEDS ATTENTION" | "MONITORING" | "POSITIVE TREND";
};

export type ExecutiveReport = {
  filters: SchoolIntelligenceFilters;
  assessments: Assessment[];
  results: AssessmentResult[];
  attendance: Attendance[];
  gaps: LearningGapRecord[];
  interventions: InterventionRecord[];
  materials: LearningMaterial[];
  materialAssignments: MaterialAssignment[];
  classOverview: ReturnType<typeof summarizeClassOverview>;
  gapOverview: ReturnType<typeof summarizeSchoolGaps>;
  resources: ReturnType<typeof resourceSummary>;
  subjectBreakdown: SubjectBreakdown[];
  riskDistribution: RiskDistribution;
  assessmentTrends: AssessmentPeriod[];
  interventionVelocity: InterventionVelocity;
  insights: AdminInsight[];
  generatedAt: string;
};

// Re-export trend types so pages only import from this file
export type { SubjectBreakdown, RiskDistribution, AssessmentPeriod, InterventionVelocity };

// ---------------------------------------------------------------------------
// buildAdminInsights
// ---------------------------------------------------------------------------

export function buildAdminInsights(
  input: Pick<ExecutiveReport, "assessments" | "results" | "attendance" | "gaps" | "interventions" | "materials" | "materialAssignments">,
  filters: SchoolIntelligenceFilters,
  generatedAt = new Date().toISOString(),
): ExecutiveReport {
  // Apply filters
  const assessments = filterSchoolData(input.assessments, filters);
  const assessmentIds = new Set(assessments.map((a) => a.assessmentId));
  const results = input.results.filter((r) => assessmentIds.has(r.assessmentId));
  const attendance = input.attendance.filter(
    (item) =>
      (!filters.classId || item.classId === filters.classId) &&
      (!filters.sectionId || item.sectionId === filters.sectionId) &&
      (!filters.startDate || item.date >= filters.startDate) &&
      (!filters.endDate || item.date <= filters.endDate),
  );
  const gaps = input.gaps.filter(
    (gap) =>
      (!filters.classId || gap.classId === filters.classId) &&
      (!filters.sectionId || gap.sectionId === filters.sectionId) &&
      (!filters.subjectId || gap.subjectId === filters.subjectId),
  );
  const interventions = input.interventions.filter(
    (item) =>
      (!filters.classId || item.classId === filters.classId) &&
      (!filters.sectionId || item.sectionId === filters.sectionId) &&
      (!filters.subjectId || item.subjectId === filters.subjectId),
  );
  const materials = input.materials.filter(
    (item) =>
      (!filters.classId || item.classId === filters.classId) &&
      (!filters.sectionId || item.sectionId === filters.sectionId) &&
      (!filters.subjectId || item.subjectId === filters.subjectId),
  );

  // Core aggregations — reuse existing Phase 16.1 functions
  const classOverview = summarizeClassOverview(assessments, results, attendance, gaps, interventions, filters);
  const gapOverview = summarizeSchoolGaps(gaps, filters);
  const resources = resourceSummary(materials, input.materialAssignments, gaps, filters);

  // Phase 16.2 trend aggregations
  const subjectBreakdown = computeSubjectBreakdown(assessments, results, gaps, interventions, filters);
  const riskDistribution = computeRiskDistribution(gaps, filters);
  const assessmentTrends = computeAssessmentTrends(assessments, results, filters);
  const interventionVelocity = computeInterventionVelocity(interventions, filters);

  // Scalar metrics for insights
  const academicAverage = results.length
    ? Number((results.reduce((sum, r) => sum + r.percentage, 0) / results.length).toFixed(2))
    : null;
  const attendanceAverage = attendance.length
    ? Number(((attendance.filter((a) => a.status === "PRESENT").length / attendance.length) * 100).toFixed(2))
    : null;
  const positiveOutcomes = interventions.filter((i) => i.status === "REASSESSED").length;

  // ---------------------------------------------------------------------------
  // Insight generation — evidence-backed, responsible AI language throughout
  // ---------------------------------------------------------------------------
  const insights: AdminInsight[] = [];

  // 1. Top learning gap
  if (gapOverview[0]) {
    const top = gapOverview[0];
    insights.push({
      category: "Learning Gap",
      insight: `${top.conceptName} appears in ${top.affectedStudents} affected student record${top.affectedStudents === 1 ? "" : "s"} within the selected scope.`,
      evidence: [
        `Affected students: ${top.affectedStudents}`,
        `Severity: ${top.severity}`,
        `Subject: ${top.subjectId}`,
        `Class: ${top.classId} / Section: ${top.sectionId}`,
        ...(top.prerequisite ? [`Possible contributing prerequisite: ${top.prerequisite}`] : []),
      ],
      context: "Based on available learning-gap records within the selected filters. Gap severity is derived from assessment score thresholds.",
      action: "Review prerequisite coverage and intervention coverage for the affected classes.",
      href: "/admin/school-intelligence",
      priority: top.affectedStudents > 1 || top.severity === "CRITICAL" ? "HIGH PRIORITY" : "NEEDS ATTENTION",
    });
  }

  // 2. Academic performance
  if (academicAverage !== null) {
    insights.push({
      category: "Academic Performance",
      insight: `The selected academic records average ${academicAverage}% across ${results.length} result${results.length === 1 ? "" : "s"}.`,
      evidence: [
        `Results analyzed: ${results.length}`,
        `Average percentage: ${academicAverage}%`,
        `Assessments in scope: ${assessments.length}`,
      ],
      context: "Assessment results are summarized without causal interpretation. Individual student records are not exposed.",
      action: "Review the academic report for the underlying assessments and identify subjects needing attention.",
      href: "/admin/academic",
      priority: academicAverage < 60 ? "NEEDS ATTENTION" : "MONITORING",
    });
  }

  // 3. Attendance context
  if (attendanceAverage !== null) {
    insights.push({
      category: "Attendance Context",
      insight: `Attendance in the selected period is ${attendanceAverage}%.`,
      evidence: [
        `Attendance records: ${attendance.length}`,
        `Present percentage: ${attendanceAverage}%`,
        `Absent/Late records: ${attendance.filter((a) => a.status !== "PRESENT").length}`,
      ],
      context: "Attendance is provided as supporting context. Low attendance may be associated with academic risk but does not establish causation.",
      action: "Review attendance alongside academic evidence.",
      href: "/admin/attendance",
      priority: attendanceAverage < 75 ? "NEEDS ATTENTION" : "MONITORING",
    });
  }

  // 4. Reassessment — positive trend
  if (positiveOutcomes > 0) {
    insights.push({
      category: "Reassessment",
      insight: `${positiveOutcomes} intervention record${positiveOutcomes === 1 ? " has" : "s have"} a linked reassessment in the selected scope.`,
      evidence: [
        `Reassessed interventions: ${positiveOutcomes}`,
        `Total interventions in scope: ${interventions.length}`,
      ],
      context: "This reflects recorded reassessment linkage. It does not confirm that learning outcomes improved — that requires comparing before-and-after marks.",
      action: "Review observed before-and-after outcomes in the intervention progress view.",
      href: "/teacher/intervention-progress",
      priority: "POSITIVE TREND",
    });
  }

  // 5. Subject hot-spot — subject with highest gap count
  if (subjectBreakdown.length > 0) {
    const hotSpot = [...subjectBreakdown].sort((a, b) => b.gapCount - a.gapCount)[0];
    if (hotSpot.gapCount > 0) {
      insights.push({
        category: "Subject Hot-Spot",
        insight: `Subject ${hotSpot.subjectId} has the highest recorded gap count (${hotSpot.gapCount}) among subjects in the selected scope.`,
        evidence: [
          `Gap count: ${hotSpot.gapCount}`,
          `Critical gaps: ${hotSpot.criticalGapCount}`,
          `Academic average: ${hotSpot.academicAverage !== null ? `${hotSpot.academicAverage}%` : "Insufficient data"}`,
          `Active interventions: ${hotSpot.activeInterventions}`,
          `Reassessments recorded: ${hotSpot.reassessmentCount}`,
        ],
        context: "Gap count reflects available assessment evidence within the authorized scope. This suggests areas that may benefit from focused review — not a definitive ranking of subject difficulty.",
        action: "Review learning materials and intervention coverage for this subject.",
        href: "/admin/school-intelligence",
        priority: hotSpot.criticalGapCount > 0 ? "HIGH PRIORITY" : "NEEDS ATTENTION",
      });
    }
  }

  // 6. Risk concentration — when high-risk student-subjects are present
  if (riskDistribution.total > 0 && riskDistribution.highCount > 0) {
    const highPercent = Number(((riskDistribution.highCount / riskDistribution.total) * 100).toFixed(1));
    insights.push({
      category: "Risk Concentration",
      insight: `${riskDistribution.highCount} of ${riskDistribution.total} student-subject record${riskDistribution.total === 1 ? "" : "s"} (${highPercent}%) suggests elevated risk based on current evidence.`,
      evidence: [
        `HIGH: ${riskDistribution.highCount}`,
        `MEDIUM: ${riskDistribution.mediumCount}`,
        `LOW: ${riskDistribution.lowCount}`,
        `Insufficient data: ${riskDistribution.insufficientCount}`,
        `Total analyzed: ${riskDistribution.total}`,
      ],
      context: "Risk levels are computed using the same rule-based, SHAP-style predictor as the teacher risk-analysis view. They may indicate areas needing attention. They are not diagnostic conclusions.",
      action: "Review risk analysis and consider targeted intervention planning for high-risk students.",
      href: "/teacher/risk-analysis",
      priority: highPercent >= 30 ? "HIGH PRIORITY" : "NEEDS ATTENTION",
    });
  }

  // 7. Resource coverage — positive if materials are linked to gaps
  if (resources.available > 0 && resources.linkedToGaps > 0) {
    insights.push({
      category: "Resource Coverage",
      insight: `${resources.linkedToGaps} of ${resources.available} available learning material${resources.available === 1 ? "" : "s"} ${resources.linkedToGaps === 1 ? "is" : "are"} linked to identified gaps.`,
      evidence: [
        `Available materials: ${resources.available}`,
        `Published: ${resources.published}`,
        `Linked to gaps: ${resources.linkedToGaps}`,
        `Assigned: ${resources.assigned}`,
        `Completed: ${resources.completed}`,
      ],
      context: "Material-gap linkage is based on matching concept and subject IDs. Completion reflects student assignment records.",
      action: "Review material assignment coverage for students with active gaps.",
      href: "/teacher/materials",
      priority: "POSITIVE TREND",
    });
  }

  // Fallback — no data
  if (insights.length === 0) {
    insights.push({
      category: "School Intelligence",
      insight: "No actionable insights are available for the selected data.",
      evidence: [],
      context: "More authorized learning evidence is needed to generate insights.",
      action: "Continue collecting academic and intervention evidence.",
      href: "/admin/academic",
      priority: "MONITORING",
    });
  }

  return {
    ...input,
    assessments,
    results,
    attendance,
    gaps,
    interventions,
    materials,
    materialAssignments: input.materialAssignments,
    classOverview,
    gapOverview,
    resources,
    subjectBreakdown,
    riskDistribution,
    assessmentTrends,
    interventionVelocity,
    insights,
    filters,
    generatedAt,
  };
}

// ---------------------------------------------------------------------------
// executiveReportCsv — multi-section export
// ---------------------------------------------------------------------------

export function executiveReportCsv(report: ExecutiveReport): string {
  const header = [
    `"GapSens AI — School Performance Report"`,
    `"Generated: ${new Date(report.generatedAt).toLocaleString()}"`,
    "",
  ].join("\n");

  // Learning gaps section
  const gapRows: Array<Array<string | number>> = report.gapOverview.map((gap) => [
    gap.conceptName, gap.subjectId, gap.classId, gap.sectionId,
    gap.affectedStudents, gap.severity, gap.prerequisite ?? "",
  ]);
  const gapSection = [
    `"=== LEARNING GAPS ==="`,
    academicCsv(
      ["Concept", "Subject", "Class", "Section", "Affected Students", "Severity", "Possible Prerequisite"],
      gapRows,
    ),
  ].join("\n");

  // Subject breakdown section
  const subjectRows: Array<Array<string | number>> = report.subjectBreakdown.map((row) => [
    row.subjectId, row.assessmentCount,
    row.academicAverage !== null ? row.academicAverage : "Insufficient data",
    row.gapCount, row.criticalGapCount, row.activeInterventions, row.reassessmentCount,
  ]);
  const subjectSection = [
    `"=== SUBJECT BREAKDOWN ==="`,
    academicCsv(
      ["Subject", "Assessment Count", "Academic Average (%)", "Gap Count", "Critical Gaps", "Active Interventions", "Reassessments"],
      subjectRows,
    ),
  ].join("\n");

  // Assessment trends section
  const trendRows: Array<Array<string | number>> = report.assessmentTrends.map((p) => [
    p.period, p.count, p.averagePercentage !== null ? p.averagePercentage : "Insufficient data",
  ]);
  const trendSection = [
    `"=== ASSESSMENT TRENDS ==="`,
    trendRows.length > 0
      ? academicCsv(["Period (YYYY-MM)", "Assessment Count", "Average Percentage (%)"], trendRows)
      : `"More historical data is needed."`,
  ].join("\n");

  // Risk distribution section
  const riskSection = [
    `"=== RISK DISTRIBUTION ==="`,
    academicCsv(
      ["Risk Level", "Count"],
      [
        ["HIGH", report.riskDistribution.highCount],
        ["MEDIUM", report.riskDistribution.mediumCount],
        ["LOW", report.riskDistribution.lowCount],
        ["INSUFFICIENT DATA", report.riskDistribution.insufficientCount],
      ],
    ),
  ].join("\n");

  // Intervention velocity section
  const v = report.interventionVelocity;
  const velocitySection = [
    `"=== INTERVENTION VELOCITY ==="`,
    academicCsv(
      ["Assigned", "In Progress", "Completed", "Reassessed", "Reassessment Rate"],
      [[v.assigned, v.inProgress, v.completed, v.reassessed, v.successRate !== null ? `${v.successRate}%` : "No data"]],
    ),
  ].join("\n");

  return [header, gapSection, "", subjectSection, "", trendSection, "", riskSection, "", velocitySection].join("\n");
}
