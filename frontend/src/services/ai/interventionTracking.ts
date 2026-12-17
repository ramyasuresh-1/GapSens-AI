import type { AssessmentResult } from "../../types";
import type { InterventionPriority, InterventionRecommendation, InterventionStatus } from "./interventionEngine";
import { getAssessment, listResultsForAssessment } from "../firestore/academicService";
import { getUserProfile, listStudentsForSection, listTeacherScopes, listTeacherSubjectScopes } from "../firestore/organizationService";
import { createEntity, getEntity, listEntities, now, updateEntity, where } from "../firestore/firestoreRepository";

export type InterventionRecord = {
  id: string;
  schoolId: string;
  studentUid: string;
  classId: string;
  sectionId: string;
  subjectId: string;
  conceptId: string;
  interventionType: InterventionRecommendation["type"];
  title: string;
  description: string;
  reason: string;
  evidence: string[];
  latestAssessmentId?: string;
  questionNumbers?: string[];
  priority: InterventionPriority;
  status: InterventionStatus;
  assignedBy: string;
  assignedAt: string;
  startedAt?: string;
  completedAt?: string;
  reassessmentRequired: boolean;
  recommendedMaterials?: Array<{ materialId: string; title: string }>;
  reassessmentId?: string;
  createdAt: string;
  updatedAt: string;
};

const transitions: Record<InterventionStatus, InterventionStatus[]> = {
  RECOMMENDED: ["ASSIGNED"],
  ASSIGNED: ["IN_PROGRESS"],
  IN_PROGRESS: ["COMPLETED"],
  COMPLETED: ["REASSESSED"],
  REASSESSED: [],
};

export function canTransitionIntervention(from: InterventionStatus, to: InterventionStatus): boolean {
  return transitions[from].includes(to);
}

function assert(condition: boolean, message: string): asserts condition { if (!condition) throw new Error(message); }

async function assertTeacherScope(record: Pick<InterventionRecord, "schoolId" | "classId" | "sectionId" | "subjectId" | "studentUid">, teacherUid: string): Promise<void> {
  const profile = await getUserProfile(teacherUid);
  assert(profile?.role === "TEACHER" && profile.schoolId === record.schoolId, "The authenticated teacher is not authorized for this school.");
  const [scopes, subjectScopes, students] = await Promise.all([listTeacherScopes(record.schoolId, teacherUid), listTeacherSubjectScopes(record.schoolId, teacherUid), listStudentsForSection(record.schoolId, record.classId, record.sectionId)]);
  assert(scopes.some((scope) => scope.classId === record.classId && scope.sectionId === record.sectionId), "The teacher is not authorized for this class and section.");
  assert(subjectScopes.some((scope) => scope.classId === record.classId && scope.subjectId === record.subjectId), "The teacher is not authorized for this subject.");
  assert(students.some((student) => student.uid === record.studentUid), "The student is not in the authorized teaching scope.");
}

export const interventionIdFor = (recommendationId: string): string => encodeURIComponent(recommendationId);

export async function assignIntervention(recommendation: InterventionRecommendation, teacherUid: string): Promise<InterventionRecord> {
  await assertTeacherScope(recommendation, teacherUid);
  const id = interventionIdFor(recommendation.id);
  const existing = await getEntity<InterventionRecord>("interventions", id);
  assert(!existing, "This intervention recommendation has already been assigned.");
  const timestamp = now();
  const record: InterventionRecord = { id, schoolId: recommendation.schoolId, studentUid: recommendation.studentUid, classId: recommendation.classId, sectionId: recommendation.sectionId, subjectId: recommendation.subjectId, conceptId: recommendation.conceptId, interventionType: recommendation.type, title: recommendation.title, description: recommendation.description, reason: recommendation.reason, evidence: recommendation.evidence, priority: recommendation.priority, status: "ASSIGNED", assignedBy: teacherUid, assignedAt: timestamp, reassessmentRequired: recommendation.nextAssessmentRecommended, ...(recommendation.latestAssessmentId ? { latestAssessmentId: recommendation.latestAssessmentId } : {}), ...(recommendation.questionNumbers ? { questionNumbers: recommendation.questionNumbers } : {}), ...(recommendation.recommendedMaterials ? { recommendedMaterials: recommendation.recommendedMaterials } : {}), createdAt: timestamp, updatedAt: timestamp };
  return createEntity("interventions", id, record);
}

export async function listInterventionsForTeacher(schoolId: string, teacherUid: string): Promise<InterventionRecord[]> {
  // Fetch the teacher's authorized scopes first so every subsequent interventions
  // query includes classId + sectionId + subjectId as explicit filters.
  // This allows Firestore to evaluate ownsTeacherAcademicScope at query-admission
  // time (the exists() paths are derivable from the query constraints), which is
  // required because the interventions rule uses ownsTeacherAcademicScope on
  // resource.data fields that are otherwise unconstrained in a broad list query.
  const [sectionScopes, subjectScopes] = await Promise.all([
    listTeacherScopes(schoolId, teacherUid),
    listTeacherSubjectScopes(schoolId, teacherUid),
  ]);

  // Build every valid (classId, sectionId, subjectId) triple the teacher owns.
  const academicScopes = sectionScopes.flatMap((ss) =>
    subjectScopes
      .filter((sub) => sub.classId === ss.classId)
      .map((sub) => ({
        classId: ss.classId,
        sectionId: ss.sectionId,
        subjectId: sub.subjectId,
      })),
  );

  if (academicScopes.length === 0) return [];

  // Query interventions per scope so classId/sectionId/subjectId are always
  // present as query filters — satisfying the Firestore rule's query-validation
  // requirement for the exists() calls inside ownsTeacherAcademicScope.
  const perScope = await Promise.all(
    academicScopes.map((scope) =>
      listEntities<InterventionRecord>("interventions", [
        where("schoolId", "==", schoolId),
        where("assignedBy", "==", teacherUid),
        where("classId", "==", scope.classId),
        where("sectionId", "==", scope.sectionId),
        where("subjectId", "==", scope.subjectId),
      ]),
    ),
  );

  // Deduplicate by intervention id (a teacher can only own each intervention once,
  // but the triple expansion could theoretically produce duplicates if data
  // is inconsistent).
  const seen = new Set<string>();
  const records: InterventionRecord[] = [];
  for (const batch of perScope) {
    for (const record of batch) {
      if (!seen.has(record.id)) {
        seen.add(record.id);
        records.push(record);
      }
    }
  }

  // assertTeacherScope kept as defense-in-depth — filters out any record whose
  // stored classId/sectionId/subjectId no longer matches the teacher's live scopes.
  const authorized = await Promise.all(
    records.map(async (record) => {
      try {
        await assertTeacherScope(record, teacherUid);
        return record;
      } catch {
        return null;
      }
    }),
  );
  return authorized.filter((record): record is InterventionRecord => Boolean(record));
}

export const listInterventionsForStudent = (schoolId: string, studentUid: string) => listEntities<InterventionRecord>("interventions", [where("schoolId", "==", schoolId), where("studentUid", "==", studentUid)]);

export async function transitionIntervention(interventionId: string, to: "IN_PROGRESS" | "COMPLETED", studentUid: string): Promise<void> {
  const record = await getEntity<InterventionRecord>("interventions", interventionId);
  assert(Boolean(record) && record!.studentUid === studentUid, "The student is not authorized for this intervention.");
  assert(canTransitionIntervention(record!.status, to), `Invalid intervention transition: ${record!.status} to ${to}.`);
  const timestamp = now();
  await updateEntity("interventions", interventionId, { status: to, ...(to === "IN_PROGRESS" ? { startedAt: timestamp } : { completedAt: timestamp }), updatedAt: timestamp });
}

export async function linkReassessment(interventionId: string, assessmentId: string, teacherUid: string): Promise<AssessmentResult> {
  const record = await getEntity<InterventionRecord>("interventions", interventionId);
  assert(Boolean(record), "Intervention does not exist.");
  assert(record!.assignedBy === teacherUid, "Only the assigning teacher can link this reassessment.");
  await assertTeacherScope(record!, teacherUid);
  assert(record!.status === "COMPLETED", "Only completed interventions can be reassessed.");
  const assessment = await getAssessment(assessmentId);
  assert(Boolean(assessment) && assessment!.schoolId === record!.schoolId && assessment!.classId === record!.classId && assessment!.sectionId === record!.sectionId && assessment!.subjectId === record!.subjectId, "Reassessment does not match the intervention scope.");
  assert(assessment!.conceptId === record!.conceptId, "Reassessment does not match the intervention concept.");
  const results = await listResultsForAssessment(record!.schoolId, assessmentId);
  const result = results.find((item) => item.studentUid === record!.studentUid);
  assert(Boolean(result), "A reassessment mark for this student is required before linking.");
  await updateEntity("interventions", interventionId, { status: "REASSESSED", reassessmentId: assessmentId, updatedAt: now() });
  return result!;
}