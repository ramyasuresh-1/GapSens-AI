import type { AssessmentResult } from "../../types";

export interface AcademicSummary {
  totalAssessments: number;
  totalMarks: number;
  totalMaximumMarks: number;
  overallPercentage: number;
}

export function summarizeResults(results: AssessmentResult[]): AcademicSummary {
  const totalMarks = results.reduce((sum, result) => sum + (Number.isFinite(result.marksObtained) ? result.marksObtained : 0), 0);
  const totalMaximumMarks = results.reduce((sum, result) => sum + (Number.isFinite(result.maxMarks) && result.maxMarks > 0 ? result.maxMarks : 0), 0);
  return { totalAssessments: results.length, totalMarks, totalMaximumMarks, overallPercentage: totalMaximumMarks > 0 ? Number(((totalMarks / totalMaximumMarks) * 100).toFixed(2)) : 0 };
}

export interface AcademicInsightRow {
  key: string;
  label: string;
  students: number;
  assessments: number;
  averagePercentage: number | null;
  highestPercentage?: number | null;
  lowestPercentage?: number | null;
}

export interface AcademicTrendRow {
  period: string;
  averagePercentage: number;
}

export type InsightRecord = { key: string; label: string; studentUid: string; assessmentId: string; result: AssessmentResult };

function insightRows(records: InsightRecord[]): AcademicInsightRow[] {
  return [...new Set(records.map((record) => record.key))].map((key) => {
    const group = records.filter((record) => record.key === key);
    const summary = summarizeResults(group.map((record) => record.result));
    const percentages = group
      .map((record) => record.result.maxMarks > 0 ? (record.result.marksObtained / record.result.maxMarks) * 100 : null)
      .filter((value): value is number => value !== null && Number.isFinite(value));
    return {
      key,
      label: group[0]?.label ?? key,
      students: new Set(group.map((record) => record.studentUid)).size,
      assessments: new Set(group.map((record) => record.assessmentId)).size,
      averagePercentage: summary.totalMaximumMarks > 0 ? summary.overallPercentage : null,
      highestPercentage: percentages.length ? Number(Math.max(...percentages).toFixed(2)) : null,
      lowestPercentage: percentages.length ? Number(Math.min(...percentages).toFixed(2)) : null,
    };
  });
}

export function groupBySubject(records: InsightRecord[]): AcademicInsightRow[] { return insightRows(records); }
export function groupByClass(records: InsightRecord[]): AcademicInsightRow[] { return insightRows(records); }
export function groupBySection(records: InsightRecord[]): AcademicInsightRow[] { return insightRows(records); }
export function groupByStudent(records: InsightRecord[]): AcademicInsightRow[] { return insightRows(records); }

export function academicTrends(records: Array<InsightRecord & { date?: string }>): AcademicTrendRow[] {
  return [...new Set(records.map((record) => record.date).filter((date): date is string => Boolean(date)))].sort().map((period) => {
    const summary = summarizeResults(records.filter((record) => record.date === period).map((record) => record.result));
    return { period, averagePercentage: summary.totalMaximumMarks > 0 ? summary.overallPercentage : 0 };
  });
}