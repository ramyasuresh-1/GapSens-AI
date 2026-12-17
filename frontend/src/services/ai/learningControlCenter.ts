import type { LearningGapRecord } from "./learningGapEngine";
import type { InterventionRecord } from "./interventionTracking";
import type { RiskPrediction } from "./riskPrediction";

export type ControlCenterFilters = {
  search: string;
  classId: string;
  sectionId: string;
  subjectId: string;
  conceptId: string;
  severity: LearningGapRecord["severity"] | "";
  interventionStatus: InterventionRecord["status"] | "";
  reassessmentStatus: "READY" | "AWAITING" | "";
};

export type AttentionRow = {
  studentUid: string;
  classId: string;
  sectionId: string;
  subjectId: string;
  gap: LearningGapRecord;
  risk?: RiskPrediction;
  intervention?: InterventionRecord;
};

export function filterControlCenterRows(rows: AttentionRow[], filters: ControlCenterFilters, studentNames: Record<string, string>): AttentionRow[] {
  const search = filters.search.trim().toLowerCase();
  return rows.filter((row) => {
    const studentName = studentNames[row.studentUid] ?? "";
    return (!search || studentName.toLowerCase().includes(search) || row.gap.conceptName.toLowerCase().includes(search))
      && (!filters.classId || row.classId === filters.classId)
      && (!filters.sectionId || row.sectionId === filters.sectionId)
      && (!filters.subjectId || row.subjectId === filters.subjectId)
      && (!filters.conceptId || row.gap.conceptId === filters.conceptId)
      && (!filters.severity || row.gap.severity === filters.severity)
      && (!filters.interventionStatus || row.intervention?.status === filters.interventionStatus)
      && (!filters.reassessmentStatus || (filters.reassessmentStatus === "READY" ? row.intervention?.reassessmentRequired && row.intervention.status === "COMPLETED" : row.intervention?.reassessmentRequired && row.intervention.status !== "REASSESSED"));
  });
}

export function buildAttentionRows(
  gaps: LearningGapRecord[],
  risks: RiskPrediction[],
  interventions: InterventionRecord[],
): AttentionRow[] {
  // STRONG gaps represent adequate performance — exclude from attention rows.
  return gaps.filter((gap) => gap.severity !== "STRONG").map((gap) => ({
    gap,
    studentUid: gap.studentUid,
    classId: gap.classId,
    sectionId: gap.sectionId,
    subjectId: gap.subjectId,

    risk: risks.find(
      (risk) =>
        risk.studentUid === gap.studentUid &&
        risk.classId === gap.classId &&
        risk.sectionId === gap.sectionId &&
        risk.subjectId === gap.subjectId,
    ),

    intervention: interventions.find(
      (item) =>
        item.studentUid === gap.studentUid &&
        item.classId === gap.classId &&
        item.sectionId === gap.sectionId &&
        item.subjectId === gap.subjectId &&
        item.conceptId === gap.conceptId,
    ),
  }));
}