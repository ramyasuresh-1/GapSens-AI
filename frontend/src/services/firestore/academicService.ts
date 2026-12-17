import { collection, doc } from "firebase/firestore";

import { firestore } from "../../config/firebase";
import type { AcademicAssignment, Assessment, AssessmentQuestion, AssessmentResult, LearningMaterial, Quiz } from "../../types";
import { createEntity, getEntity, listEntities, mergeEntity, now, updateEntity, where } from "./firestoreRepository";
import { getCache, putCache, userCacheKey } from "../offline/database";
import { queueOfflineOperation, registerSyncHandler } from "../offline/syncManager";

const idFor = (collectionName: string): string => firestore ? doc(collection(firestore, collectionName)).id : crypto.randomUUID();
const audit = (uid: string) => ({ createdAt: now(), updatedAt: now(), createdBy: uid, updatedBy: uid });
const percentageFor = (marksObtained: number, maxMarks: number): number => maxMarks > 0 ? Number(((marksObtained / maxMarks) * 100).toFixed(2)) : 0;
const assessmentResultIdFor = (assessmentId: string, studentUid: string): string => [assessmentId, studentUid].map(encodeURIComponent).join("_");
function assert(condition: boolean, message: string): asserts condition { if (!condition) throw new Error(message); }
export function validateMarks(marksObtained: number, maxMarks: number): void {
  assert(Number.isFinite(marksObtained) && Number.isFinite(maxMarks), "Marks must be valid numbers.");
  assert(marksObtained >= 0, "Marks cannot be negative.");
  assert(maxMarks > 0, "Maximum marks must be greater than zero.");
  assert(marksObtained <= maxMarks, "Marks cannot exceed maximum marks.");
}

type AssessmentInput = Pick<Assessment, "schoolId" | "teacherId" | "teacherUid" | "classId" | "sectionId" | "subjectId" | "title" | "conceptId" | "conceptName" | "assessmentType" | "assessmentDate" | "maxMarks" | "academicYear" | "studentUids" | "questions"> & Pick<Assessment, "description">;
type AssessmentResultInput = Pick<AssessmentResult, "assessmentId" | "studentId" | "studentUid" | "schoolId" | "marksObtained" | "maxMarks" | "remarks" | "conceptScores" | "questionResults">;
type LearningMaterialInput = Pick<LearningMaterial, "schoolId" | "teacherId" | "teacherUid" | "classId" | "sectionId" | "subjectId" | "title" | "fileType" | "fileUrl" | "status"> & Partial<Pick<LearningMaterial, "description" | "conceptId" | "conceptName" | "prerequisiteConceptId" | "difficulty" | "materialType" | "tags" | "learningObjective" | "estimatedMinutes" | "visibility" | "resourceUrl" | "fileName" | "fileSize" | "storagePath" | "uploadedAt" | "uploadedBy">>;
export function sanitizeResultInput(input: Omit<AssessmentResultInput, "remarks"> & { remarks?: string }): AssessmentResultInput {
  return { ...input, remarks: input.remarks ?? "" };
}

export async function listAssessmentsForTeacher(schoolId: string, teacherUid: string): Promise<Assessment[]> {
  const [sectionScopes, subjectScopes] = await Promise.all([
    listEntities<{ classId: string; sectionId: string }>("teacherScopes", [
      where("schoolId", "==", schoolId),
      where("teacherUid", "==", teacherUid),
    ]),
    listEntities<{ classId: string; subjectId: string }>("teacherSubjectScopes", [
      where("schoolId", "==", schoolId),
      where("teacherUid", "==", teacherUid),
    ]),
  ]);

  const authorizedSubjects = new Set(
    subjectScopes.map((scope) => `${scope.classId}|${scope.subjectId}`),
  );
  const authorizedScopes = sectionScopes.flatMap((sectionScope) =>
    subjectScopes
      .filter(
        (subjectScope) =>
          subjectScope.classId === sectionScope.classId &&
          authorizedSubjects.has(`${sectionScope.classId}|${subjectScope.subjectId}`),
      )
      .map((subjectScope) => ({
        classId: sectionScope.classId,
        sectionId: sectionScope.sectionId,
        subjectId: subjectScope.subjectId,
      })),
  );

  const assessments = await Promise.all(
    authorizedScopes.map((scope) =>
      listEntities<Assessment>("assessments", [
        where("schoolId", "==", schoolId),
        where("teacherUid", "==", teacherUid),
        where("classId", "==", scope.classId),
        where("sectionId", "==", scope.sectionId),
        where("subjectId", "==", scope.subjectId),
      ]),
    ),
  );
  return [...new Map(assessments.flat().map((assessment) => [assessment.assessmentId, assessment])).values()];
}
export async function listAssessmentsForTeacherOfflineAware(schoolId: string, teacherUid: string): Promise<Assessment[]> {
  const cacheKey = userCacheKey(teacherUid, "assessments", schoolId);
  try {
    const assessments = await listAssessmentsForTeacher(schoolId, teacherUid);
    await putCache(cacheKey, assessments);
    return assessments;
  } catch (reason) {
    if (navigator.onLine) throw reason;
    const cached = await getCache<Assessment[]>(cacheKey);
    if (cached !== undefined) return cached;
    throw reason;
  }
}
export const listAssessmentsForSchool = (schoolId: string) => listEntities<Assessment>("assessments", [where("schoolId", "==", schoolId)]);
export const listAssessmentsForStudent = (schoolId: string, studentUid: string) => listEntities<Assessment>("assessments", [where("schoolId", "==", schoolId), where("studentUids", "array-contains", studentUid)]);
export async function listAssessmentsForStudentOfflineAware(schoolId: string, studentUid: string): Promise<Assessment[]> {
  const cacheKey = userCacheKey(studentUid, "assessments", schoolId);
  try {
    const assessments = await listAssessmentsForStudent(schoolId, studentUid);
    await putCache(cacheKey, assessments);
    return assessments;
  } catch (reason) {
    if (navigator.onLine) throw reason;
    const cached = await getCache<Assessment[]>(cacheKey);
    if (cached !== undefined) return cached;
    throw reason;
  }
}
export const getAssessment = (assessmentId: string) => getEntity<Assessment>("assessments", assessmentId);

export async function createAssessment(input: AssessmentInput, uid: string): Promise<Assessment> {
  assert(input.title.trim().length > 0, "Assessment name is required.");
  assert(Number.isFinite(input.maxMarks) && input.maxMarks > 0, "Maximum marks must be greater than zero.");
  assert(input.teacherUid === uid, "Assessment teacher identity does not match the authenticated teacher.");
  const profile = await getEntity<{ role: string; schoolId: string; profileStatus?: string }>("users", uid);
  assert(profile?.role === "TEACHER" && profile.profileStatus === "ACTIVE" && profile.schoolId === input.schoolId, "The authenticated teacher is not authorized for this school.");
  const [scopes, subjectScopes, students] = await Promise.all([listEntities<{ classId: string; sectionId: string }>("teacherScopes", [where("schoolId", "==", input.schoolId), where("teacherUid", "==", uid)]), listEntities<{ classId: string; subjectId: string }>("teacherSubjectScopes", [where("schoolId", "==", input.schoolId), where("teacherUid", "==", uid)]), listEntities<{ uid?: string }>("students", [where("schoolId", "==", input.schoolId), where("classId", "==", input.classId), where("sectionId", "==", input.sectionId)])]);
  assert(scopes.some((scope) => scope.classId === input.classId && scope.sectionId === input.sectionId), "The teacher is not authorized for this class and section.");
  assert(subjectScopes.some((scope) => scope.classId === input.classId && scope.subjectId === input.subjectId), "The teacher is not authorized for this subject.");
  assert(input.studentUids.every((studentUid) => students.some((student) => student.uid === studentUid)), "Assessment includes an unauthorized student.");
  const entity = { ...input, assessmentId: idFor("assessments"), ...audit(uid) } as Assessment;
  return createEntity("assessments", entity.assessmentId, entity);
}

export async function updateAssessmentQuestions(assessment: Assessment, questions: AssessmentQuestion[], uid: string): Promise<void> {
  assert(assessment.teacherUid === uid, "Only the assessment teacher can update question mappings.");
  assert(questions.every((question) => question.questionNumber.trim() && question.conceptId.trim() && question.conceptName.trim() && Number.isFinite(question.maxMarks) && question.maxMarks > 0), "Each question mapping must have a question number, concept, and maximum marks.");
  const current = await getAssessment(assessment.assessmentId);
  assert(Boolean(current) && current!.schoolId === assessment.schoolId && current!.teacherUid === uid, "The teacher is not authorized for this assessment.");
  await updateEntity("assessments", assessment.assessmentId, { questions, updatedAt: now(), updatedBy: uid });
}

export async function createAssessmentResult(input: AssessmentResultInput, uid: string): Promise<AssessmentResult> {
  input = sanitizeResultInput(input);
  validateMarks(input.marksObtained, input.maxMarks);
  const assessment = await getAssessment(input.assessmentId);
  assert(Boolean(assessment), "Assessment does not exist.");
  assert(assessment!.schoolId === input.schoolId && assessment!.teacherUid === uid, "The teacher is not authorized for this assessment.");
  assert(input.maxMarks === assessment!.maxMarks, "Result maximum marks must match the assessment.");
  const [scopes, students] = await Promise.all([listEntities<{ classId: string; sectionId: string }>("teacherScopes", [where("schoolId", "==", input.schoolId), where("teacherUid", "==", uid)]), listEntities<{ studentId: string; uid?: string }>("students", [where("schoolId", "==", input.schoolId), where("classId", "==", assessment!.classId), where("sectionId", "==", assessment!.sectionId)])]);
  assert(scopes.some((scope) => scope.classId === assessment!.classId && scope.sectionId === assessment!.sectionId), "The teacher is not authorized for this class and section.");
  assert(assessment!.studentUids.includes(input.studentUid) && students.some((student) => student.uid === input.studentUid && student.studentId === input.studentId), "The student is not in the authorized assessment scope.");
  const entity = { ...input, resultId: assessmentResultIdFor(input.assessmentId, input.studentUid), percentage: percentageFor(input.marksObtained, input.maxMarks), gradedAt: now(), ...audit(uid) } as AssessmentResult;
  return mergeEntity("assessmentResults", entity.resultId, entity);
}

const writeAssessmentResultOnline = createAssessmentResult;

export async function createAssessmentResultOfflineAware(input: AssessmentResultInput, uid: string): Promise<{ result: AssessmentResult; offline: boolean }> {
  input = sanitizeResultInput(input);
  validateMarks(input.marksObtained, input.maxMarks);
  const result = { ...input, resultId: assessmentResultIdFor(input.assessmentId, input.studentUid), percentage: percentageFor(input.marksObtained, input.maxMarks), gradedAt: now(), updatedAt: now() } as AssessmentResult;
  if (navigator.onLine) return { result: await writeAssessmentResultOnline(input, uid), offline: false };
  await putCache(userCacheKey(uid, "assessmentResults", input.assessmentId), result);
  await queueOfflineOperation({ action: "CREATE_OR_UPDATE_MARKS", entityType: "assessmentResult", entityId: result.resultId, userUid: uid, payload: { input, uid } });
  return { result, offline: true };
}

registerSyncHandler("CREATE_OR_UPDATE_MARKS", async (item) => {
  const payload = item.payload as { input: AssessmentResultInput; uid: string };
  await writeAssessmentResultOnline(payload.input, payload.uid);
});

export const updateAssessmentResult = async (resultId: string, marksObtained: number, maxMarks: number, remarks: string | undefined, uid: string): Promise<void> => {
  validateMarks(marksObtained, maxMarks);
  const existing = await getEntity<AssessmentResult>("assessmentResults", resultId);
  assert(Boolean(existing), "Assessment result does not exist.");
  const assessment = await getAssessment(existing!.assessmentId);
  assert(Boolean(assessment) && assessment!.schoolId === existing!.schoolId && assessment!.teacherUid === uid, "The teacher is not authorized for this assessment result.");
  assert(maxMarks === assessment!.maxMarks, "Result maximum marks must match the assessment.");
  await updateEntity("assessmentResults", resultId, { marksObtained, maxMarks, percentage: percentageFor(marksObtained, maxMarks), remarks, gradedAt: now(), updatedAt: now(), updatedBy: uid });
};
export const listResultsForAssessment = (schoolId: string, assessmentId: string) => listEntities<AssessmentResult>("assessmentResults", [where("schoolId", "==", schoolId), where("assessmentId", "==", assessmentId)]);
export async function listResultsForAssessmentOfflineAware(schoolId: string, teacherUid: string, assessmentId: string): Promise<AssessmentResult[]> {
  const cacheKey = userCacheKey(teacherUid, "assessmentResults", assessmentId);
  try {
    const results = await listResultsForAssessment(schoolId, assessmentId);
    await putCache(cacheKey, results);
    return results;
  } catch (reason) {
    if (navigator.onLine) throw reason;
    const cached = await getCache<AssessmentResult[]>(cacheKey);
    if (cached !== undefined) return cached;
    throw reason;
  }
}
export const listResultsForStudent = (schoolId: string, studentUid: string) => listEntities<AssessmentResult>("assessmentResults", [where("schoolId", "==", schoolId), where("studentUid", "==", studentUid)]);
export async function listResultsForStudentOfflineAware(schoolId: string, studentUid: string): Promise<AssessmentResult[]> {
  const cacheKey = userCacheKey(studentUid, "assessmentResults", "student");
  try {
    const results = await listResultsForStudent(schoolId, studentUid);
    await putCache(cacheKey, results);
    return results;
  } catch (reason) {
    if (navigator.onLine) throw reason;
    const cached = await getCache<AssessmentResult[]>(cacheKey);
    if (cached !== undefined) return cached;
    throw reason;
  }
}
export const listResultsForSchool = (schoolId: string) => listEntities<AssessmentResult>("assessmentResults", [where("schoolId", "==", schoolId)]);

export async function createAcademicAssignment(input: Omit<AcademicAssignment, keyof AcademicAssignment | "assignmentId" | "createdAt" | "updatedAt" | "createdBy" | "updatedBy">, uid: string): Promise<AcademicAssignment> {
  const entity = { ...input, assignmentId: idFor("academicAssignments"), ...audit(uid) } as AcademicAssignment;
  return createEntity("academicAssignments", entity.assignmentId, entity);
}
export const listAcademicAssignmentsForTeacher = (schoolId: string, teacherUid: string) => listEntities<AcademicAssignment>("academicAssignments", [where("schoolId", "==", schoolId), where("teacherUid", "==", teacherUid)]);
export const listAcademicAssignmentsForStudent = (schoolId: string, classId: string, sectionId: string, subjectId: string) => listEntities<AcademicAssignment>("academicAssignments", [where("schoolId", "==", schoolId), where("classId", "==", classId), where("sectionId", "==", sectionId), where("subjectId", "==", subjectId)]);

export async function createQuiz(input: Omit<Quiz, keyof Quiz | "quizId" | "createdAt" | "updatedAt" | "createdBy" | "updatedBy">, uid: string): Promise<Quiz> {
  const entity = { ...input, quizId: idFor("quizzes"), ...audit(uid) } as Quiz;
  return createEntity("quizzes", entity.quizId, entity);
}
export const listQuizzesForTeacher = (schoolId: string, teacherUid: string) => listEntities<Quiz>("quizzes", [where("schoolId", "==", schoolId), where("teacherUid", "==", teacherUid)]);

export async function createLearningMaterial(input: LearningMaterialInput, uid: string): Promise<LearningMaterial> {
  const { description, conceptId, conceptName, prerequisiteConceptId, difficulty, materialType, tags, learningObjective, estimatedMinutes, visibility, resourceUrl, fileName, fileSize, storagePath, uploadedAt, uploadedBy, ...requiredInput } = input;
  const entity = {
    ...requiredInput,
    materialId: idFor("learningMaterials"),
    ...audit(uid),
    ...(description !== undefined ? { description } : {}),
    ...(conceptId !== undefined ? { conceptId } : {}),
    ...(conceptName !== undefined ? { conceptName } : {}),
    ...(prerequisiteConceptId !== undefined ? { prerequisiteConceptId } : {}),
    ...(difficulty !== undefined ? { difficulty } : {}),
    ...(materialType !== undefined ? { materialType } : {}),
    ...(tags !== undefined ? { tags } : {}),
    ...(learningObjective !== undefined ? { learningObjective } : {}),
    ...(estimatedMinutes !== undefined ? { estimatedMinutes } : {}),
    ...(visibility !== undefined ? { visibility } : {}),
    ...(resourceUrl !== undefined ? { resourceUrl } : {}),
    ...(fileName !== undefined ? { fileName } : {}),
    ...(fileSize !== undefined ? { fileSize } : {}),
    ...(storagePath !== undefined ? { storagePath } : {}),
    ...(uploadedAt !== undefined ? { uploadedAt } : {}),
    ...(uploadedBy !== undefined ? { uploadedBy } : {}),
  } as LearningMaterial;
  return createEntity("learningMaterials", entity.materialId, entity);
}
export const listMaterialsForTeacher = (schoolId: string, teacherUid: string) => listEntities<LearningMaterial>("learningMaterials", [where("schoolId", "==", schoolId), where("teacherUid", "==", teacherUid)]);
export const listMaterialsForStudent = (schoolId: string, classId: string, sectionId: string, subjectId: string) => listEntities<LearningMaterial>("learningMaterials", [where("schoolId", "==", schoolId), where("classId", "==", classId), where("sectionId", "==", sectionId), where("subjectId", "==", subjectId)]);

export { assessmentResultIdFor, percentageFor };
