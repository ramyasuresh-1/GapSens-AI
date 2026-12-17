import type { Assessment, AssessmentResult } from "../../types";
import type { LearningGapRecord } from "./learningGapEngine";
import type { InterventionRecord } from "./interventionTracking";
import { predictRiskForStudentSubject } from "./riskAnalysisService";
import type { SchoolIntelligenceFilters } from "./adminSchoolIntelligence";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type SubjectBreakdown = {
  subjectId: string;

  
  assessmentCount: number;
  academicAverage: number | null;  
  gapCount: number;
  criticalGapCount: number;
  activeInterventions: number;
  reassessmentCount: number;
};

export type RiskDistribution = {
  highCount: number;
  mediumCount: number;
  lowCount: number;
  insufficientCount: number;
  total: number;
};

export type AssessmentPeriod = {
  period: string; // YYYY-MM
  count: number;
  averagePercentage: number | null;
};

export type InterventionVelocity = {
  assigned: number;
  inProgress: number;
  completed: number;
  reassessed: number;
  successRate: number | null; // reassessed / total * 100, null when total is 0
};

// ---------------------------------------------------------------------------
// computeSubjectBreakdown
// ---------------------------------------------------------------------------

/**
 * Aggregates per-subject evidence from school data within the given filters.
 * Returns one row per unique subjectId found in scoped assessments.
 * Subject names are not resolved here — callers look them up from snapshot.subjects.
 */
export function computeSubjectBreakdown(
  assessments: Assessment[],
  results: AssessmentResult[],
  gaps: LearningGapRecord[],
  interventions: InterventionRecord[],
  filters: SchoolIntelligenceFilters,
): SubjectBreakdown[] {
  const scoped = assessments.filter(
    (item) =>
      (!filters.classId || item.classId === filters.classId) &&
      (!filters.sectionId || item.sectionId === filters.sectionId) &&
      (!filters.subjectId || item.subjectId === filters.subjectId) &&
      (!filters.academicYear || item.academicYear === filters.academicYear) &&
      (!filters.startDate || !item.assessmentDate || item.assessmentDate >= filters.startDate) &&
      (!filters.endDate || !item.assessmentDate || item.assessmentDate <= filters.endDate),
  );

  const subjectIds = [...new Set(scoped.map((item) => item.subjectId))].sort();

  return subjectIds.map((subjectId) => {
    const subjectAssessments = scoped.filter((item) => item.subjectId === subjectId);
    const assessmentIds = new Set(subjectAssessments.map((item) => item.assessmentId));
    const subjectResults = results.filter((r) => assessmentIds.has(r.assessmentId));

    const academicAverage =
      subjectResults.length > 0
        ? Number(
            (
              subjectResults.reduce((sum, r) => sum + r.percentage, 0) / subjectResults.length
            ).toFixed(2),
          )
        : null;

    const scopedGaps = gaps.filter(
      (gap) =>
        gap.subjectId === subjectId &&
        (!filters.classId || gap.classId === filters.classId) &&
        (!filters.sectionId || gap.sectionId === filters.sectionId),
    );

    const scopedInterventions = interventions.filter(
      (item) =>
        item.subjectId === subjectId &&
        (!filters.classId || item.classId === filters.classId) &&
        (!filters.sectionId || item.sectionId === filters.sectionId),
    );

    return {
      subjectId,
      assessmentCount: subjectResults.length,
      academicAverage,
      gapCount: scopedGaps.length,
      criticalGapCount: scopedGaps.filter((gap) => gap.severity === "CRITICAL").length,
      activeInterventions: scopedInterventions.filter(
        (item) => !["COMPLETED", "REASSESSED"].includes(item.status),
      ).length,
      reassessmentCount: scopedInterventions.filter((item) => item.status === "REASSESSED").length,
    };
  });
}

// ---------------------------------------------------------------------------
// computeRiskDistribution
// ---------------------------------------------------------------------------

/**
 * Predicts risk for each unique (studentUid, schoolId, classId, sectionId, subjectId) identity
 * found in the filtered gaps, then buckets by risk level.
 *
 * Uses the same rule-based predictor as the teacher risk-analysis view.
 * Levels "may indicate" risk — not diagnostic conclusions.
 */
export function computeRiskDistribution(
  gaps: LearningGapRecord[],
  filters: SchoolIntelligenceFilters,
): RiskDistribution {
  const scoped = gaps.filter(
    (gap) =>
      (!filters.classId || gap.classId === filters.classId) &&
      (!filters.sectionId || gap.sectionId === filters.sectionId) &&
      (!filters.subjectId || gap.subjectId === filters.subjectId),
  );

  const identities = [
    ...new Map(
      scoped.map((gap) => [
        `${gap.studentUid}|${gap.schoolId}|${gap.classId}|${gap.sectionId}|${gap.subjectId}`,
        {
          studentUid: gap.studentUid,
          schoolId: gap.schoolId,
          classId: gap.classId,
          sectionId: gap.sectionId,
          subjectId: gap.subjectId,
        },
      ]),
    ).values(),
  ];

  if (identities.length === 0) {
    return { highCount: 0, mediumCount: 0, lowCount: 0, insufficientCount: 0, total: 0 };
  }

  const predictions = identities.map((identity) =>
    predictRiskForStudentSubject(scoped, identity),
  );

  return {
    highCount: predictions.filter((p) => p.riskLevel === "HIGH").length,
    mediumCount: predictions.filter((p) => p.riskLevel === "MEDIUM").length,
    lowCount: predictions.filter((p) => p.riskLevel === "LOW").length,
    insufficientCount: predictions.filter((p) => p.riskLevel === "INSUFFICIENT_DATA").length,
    total: predictions.length,
  };
}

// ---------------------------------------------------------------------------
// computeAssessmentTrends
// ---------------------------------------------------------------------------

/**
 * Groups filtered assessments by YYYY-MM period, sorted chronologically.
 * Returns assessment count and average result percentage per period.
 * Callers should require >= 2 periods before rendering a "trend".
 */
export function computeAssessmentTrends(
  assessments: Assessment[],
  results: AssessmentResult[],
  filters: SchoolIntelligenceFilters,
): AssessmentPeriod[] {
  const scoped = assessments.filter(
    (item) =>
      (!filters.classId || item.classId === filters.classId) &&
      (!filters.sectionId || item.sectionId === filters.sectionId) &&
      (!filters.subjectId || item.subjectId === filters.subjectId) &&
      (!filters.academicYear || item.academicYear === filters.academicYear) &&
      (!filters.startDate || !item.assessmentDate || item.assessmentDate >= filters.startDate) &&
      (!filters.endDate || !item.assessmentDate || item.assessmentDate <= filters.endDate),
  );

  // Map assessmentId → YYYY-MM period
  const idToPeriod = new Map<string, string>();
  const periodCounts = new Map<string, Set<string>>();
  for (const a of scoped) {
    const period = a.assessmentDate?.slice(0, 7) ?? "unknown";
    idToPeriod.set(a.assessmentId, period);
    if (!periodCounts.has(period)) periodCounts.set(period, new Set());
    periodCounts.get(period)!.add(a.assessmentId);
  }

  // Group result percentages by period
  const resultsByPeriod = new Map<string, number[]>();
  for (const r of results) {
    const period = idToPeriod.get(r.assessmentId);
    if (period === undefined) continue;
    if (!resultsByPeriod.has(period)) resultsByPeriod.set(period, []);
    resultsByPeriod.get(period)!.push(r.percentage);
  }

  return [...periodCounts.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([period, ids]) => {
      const periodResults = resultsByPeriod.get(period) ?? [];
      const averagePercentage =
        periodResults.length > 0
          ? Number(
              (
                periodResults.reduce((sum, v) => sum + v, 0) / periodResults.length
              ).toFixed(2),
            )
          : null;
      return { period, count: ids.size, averagePercentage };
    });
}

// ---------------------------------------------------------------------------
// computeInterventionVelocity
// ---------------------------------------------------------------------------

/**
 * Counts interventions by lifecycle status within the filtered scope.
 * successRate = (reassessed / total) * 100. Null when no interventions exist.
 * A "reassessed" intervention does not imply improved academic outcomes.
 */
export function computeInterventionVelocity(
  interventions: InterventionRecord[],
  filters: SchoolIntelligenceFilters,
): InterventionVelocity {
  const scoped = interventions.filter(
    (item) =>
      (!filters.classId || item.classId === filters.classId) &&
      (!filters.sectionId || item.sectionId === filters.sectionId) &&
      (!filters.subjectId || item.subjectId === filters.subjectId),
  );

  const assigned = scoped.filter((item) => item.status === "ASSIGNED").length;
  const inProgress = scoped.filter((item) => item.status === "IN_PROGRESS").length;
  const completed = scoped.filter((item) => item.status === "COMPLETED").length;
  const reassessed = scoped.filter((item) => item.status === "REASSESSED").length;
  const total = assigned + inProgress + completed + reassessed;

  return {
    assigned,
    inProgress,
    completed,
    reassessed,
    successRate: total > 0 ? Number(((reassessed / total) * 100).toFixed(2)) : null,
  };
}
