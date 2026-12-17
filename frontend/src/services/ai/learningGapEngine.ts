import type { Attendance, Assessment, AssessmentResult } from "../../types";

export type LearningGapSeverity = "STRONG" | "DEVELOPING" | "AT_RISK" | "CRITICAL";

export type LearningGapThresholds = {
  developing: number;
  atRisk: number;
  critical: number;
};

export const DEFAULT_LEARNING_GAP_THRESHOLDS: LearningGapThresholds = {
  developing: 75,
  atRisk: 60,
  critical: 40,
};

export type ConceptPrerequisite = {
  id: string;
  subjectId: string;
  name: string;
  prerequisiteConceptIds: string[];
};

export type LearningDataPoint = {
  assessment: Pick<Assessment, "assessmentId" | "schoolId" | "classId" | "sectionId" | "subjectId" | "title" | "assessmentDate" | "maxMarks"> & { conceptId?: string; conceptName?: string };
  result: Pick<AssessmentResult, "studentUid" | "marksObtained" | "maxMarks" | "percentage" | "questionResults">;
  attendance?: Array<Pick<Attendance, "studentUid" | "status">>;
};

export type LearningGapRecord = {
  studentUid: string;
  schoolId: string;
  classId: string;
  sectionId: string;
  subjectId: string;
  conceptId: string;
  conceptName: string;
  performanceScore: number;
  severity: LearningGapSeverity;
  evidence: string[];
  assessmentCount: number;
  recentPerformance: number | null;
  historicalPerformance: number | null;
  attendancePercentage: number | null;
  possibleContributingPrerequisites: Array<{ conceptId: string; conceptName: string; performanceScore: number; severity: LearningGapSeverity }>;
  strongPrerequisites: Array<{ conceptId: string; conceptName: string; performanceScore: number; severity: LearningGapSeverity }>;
  generatedAt: string;
  latestAssessmentId?: string;
  latestAssessmentTitle?: string;
  latestAssessmentDate?: string;
  threshold?: number;
  questionEvidence?: string[];
  questionNumbers?: string[];
  misconceptions?: string[];
};

const round = (value: number): number => Number(value.toFixed(2));

export function classifyLearningGap(score: number, thresholds: LearningGapThresholds = DEFAULT_LEARNING_GAP_THRESHOLDS): LearningGapSeverity {
  if (score >= thresholds.developing) return "STRONG";
  if (score >= thresholds.atRisk) return "DEVELOPING";
  if (score >= thresholds.critical) return "AT_RISK";
  return "CRITICAL";
}

function attendancePercentage(points: LearningDataPoint[]): number | null {
  const attendance = points.flatMap((point) => point.attendance ?? []);
  if (attendance.length === 0) return null;
  return round((attendance.filter((item) => item.status === "PRESENT").length / attendance.length) * 100);
}

export function analyzeLearningGaps(
  points: LearningDataPoint[],
  prerequisites: ConceptPrerequisite[] = [],
  thresholds: LearningGapThresholds = DEFAULT_LEARNING_GAP_THRESHOLDS,
  generatedAt = new Date().toISOString(),
): LearningGapRecord[] {
  const validPoints = points.filter((point) => Number.isFinite(point.result.percentage));
  const groups = new Map<string, LearningDataPoint[]>();
  for (const point of validPoints) {
    const conceptId = point.assessment.conceptId ?? point.assessment.title;
    const key = `${point.result.studentUid}|${point.assessment.subjectId}|${conceptId}`;
    groups.set(key, [...(groups.get(key) ?? []), point]);
  }

  const summaries = new Map<string, { studentUid: string; conceptId: string; conceptName: string; score: number; severity: LearningGapSeverity }>();
  for (const [key, conceptPoints] of groups) {
    const ordered = [...conceptPoints].sort((left, right) => left.assessment.assessmentDate.localeCompare(right.assessment.assessmentDate));
    const score = round(ordered[ordered.length - 1].result.percentage);
    const conceptId = ordered[0].assessment.conceptId ?? ordered[0].assessment.title;
    summaries.set(key, { studentUid: ordered[0].result.studentUid, conceptId, conceptName: ordered[0].assessment.conceptName ?? ordered[0].assessment.title, score, severity: classifyLearningGap(score, thresholds) });
  }

  return [...groups.entries()].map(([key, conceptPoints]) => {
    const ordered = [...conceptPoints].sort((left, right) => left.assessment.assessmentDate.localeCompare(right.assessment.assessmentDate));
    const latest = ordered[ordered.length - 1].result.percentage;
    const historicalValues = ordered.slice(0, -1).map((point) => point.result.percentage);
    const summary = summaries.get(key)!;
    const belowThreshold = ordered.filter((point) => point.result.percentage < thresholds.developing).length;
    const concept = prerequisites.find((item) => item.id === summary.conceptId && item.subjectId === ordered[0].assessment.subjectId);
    const related = concept?.prerequisiteConceptIds.flatMap((prerequisiteId) => {
      const prerequisite = [...summaries.values()].find((item) => item.studentUid === ordered[0].result.studentUid && item.conceptId === prerequisiteId);
      return prerequisite ? [{ conceptId: prerequisite.conceptId, conceptName: prerequisite.conceptName, performanceScore: prerequisite.score, severity: prerequisite.severity }] : [];
    }) ?? [];
    const possibleContributors = related.filter((item) => item.severity !== "STRONG");
    const strongPrerequisites = related.filter((item) => item.severity === "STRONG");
    const attendance = attendancePercentage(conceptPoints);
    const latestQuestionResults = ordered[ordered.length - 1].result.questionResults ?? [];
    const questionEvidence = latestQuestionResults.filter((item) => item.conceptId === summary.conceptId && item.evidence).map((item) => item.evidence!);
    const questionNumbers = latestQuestionResults.filter((item) => item.conceptId === summary.conceptId).map((item) => item.questionNumber);
    const misconceptions = latestQuestionResults.filter((item) => item.conceptId === summary.conceptId && item.misconception).map((item) => item.misconception!);
    return {
      studentUid: ordered[0].result.studentUid,
      schoolId: ordered[0].assessment.schoolId,
      classId: ordered[0].assessment.classId,
      sectionId: ordered[0].assessment.sectionId,
      subjectId: ordered[0].assessment.subjectId,
      conceptId: summary.conceptId,
      conceptName: summary.conceptName,
      performanceScore: summary.score,
      severity: summary.severity,
      evidence: [
        `Latest assessment: ${round(latest)}%`,
        `Latest assessment performance: ${summary.score}%`,
        ...(historicalValues.length ? [`Previous average: ${round(historicalValues.reduce((sum, value) => sum + value, 0) / historicalValues.length)}%`] : []),
        ...(ordered.length > 1 ? [`${belowThreshold} of ${ordered.length} assessments below ${thresholds.developing}%`] : []),
        ...(attendance === null ? [] : [`Attendance on record: ${attendance}%`]),
        ...questionEvidence,
        ...misconceptions.map((item) => `Misconception evidence: ${item}`),
      ],
      assessmentCount: ordered.length,
      recentPerformance: round(latest),
      historicalPerformance: historicalValues.length ? round(historicalValues.reduce((sum, value) => sum + value, 0) / historicalValues.length) : null,
      attendancePercentage: attendance,
      possibleContributingPrerequisites: summary.severity === "STRONG" ? [] : possibleContributors,
      strongPrerequisites,
      generatedAt,
      latestAssessmentId: ordered[ordered.length - 1].assessment.assessmentId,
      latestAssessmentTitle: ordered[ordered.length - 1].assessment.title,
      latestAssessmentDate: ordered[ordered.length - 1].assessment.assessmentDate,
      threshold: thresholds.developing,
      questionEvidence,
      questionNumbers,
      misconceptions,
    } satisfies LearningGapRecord;
  }).sort((left, right) => left.performanceScore - right.performanceScore);
}