import type {
  LearningMaterial,
  MaterialAssignment,
  MaterialAssignmentStatus,
} from "../../types";
import { auth } from "../../config/firebase";
import { environment } from "../../config/environment";
import {
  createEntity,
  deleteEntity,
  getEntity,
  listEntities,
  now,
  updateEntity,
  where,
} from "./firestoreRepository";
import {
  getUserProfile,
  listStudentsForSection,
  listTeacherScopes,
  listTeacherSubjectScopes,
} from "./organizationService";
import { getCache, putCache, userCacheKey } from "../offline/database";

type MaterialInput = Omit<
  LearningMaterial,
  | "materialId"
  | "createdAt"
  | "updatedAt"
  | "createdBy"
  | "updatedBy"
  | "teacherId"
  | "teacherUid"
  | "schoolId"
> & { schoolId: string; teacherUid: string };

export const definedMaterialFields = <T extends Record<string, unknown>>(values: T): Partial<T> =>
  Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined)) as Partial<T>;

function assert(condition: boolean, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

async function assertTeacherMaterialScope(
  input: Pick<
    LearningMaterial,
    "schoolId" | "classId" | "sectionId" | "subjectId"
  > & { teacherUid: string },
): Promise<void> {
  const profile = await getUserProfile(input.teacherUid);
  assert(
    profile?.role === "TEACHER" && profile.schoolId === input.schoolId,
    "The teacher is not authorized for this school.",
  );
  const [scopes, subjects] = await Promise.all([
    listTeacherScopes(input.schoolId, input.teacherUid),
    listTeacherSubjectScopes(input.schoolId, input.teacherUid),
  ]);
  assert(
    scopes.some(
      (scope) =>
        scope.classId === input.classId && scope.sectionId === input.sectionId,
    ),
    "The teacher is not authorized for this class and section.",
  );
  assert(
    subjects.some(
      (scope) =>
        scope.classId === input.classId && scope.subjectId === input.subjectId,
    ),
    "The teacher is not authorized for this subject.",
  );
}

export const materialIdFor = (
  schoolId: string,
  teacherUid: string,
  title: string,
): string =>
  [schoolId, teacherUid, title.trim().toLowerCase()]
    .map(encodeURIComponent)
    .join("_");

const supportedUploadTypes = new Set([
  "application/pdf",
  "video/mp4",
  "text/plain",
  "image/png",
  "image/jpeg",
]);
const maxUploadBytes = 10 * 1024 * 1024;

export async function uploadLearningMaterialFile(
  file: File,
  _schoolId: string,
  teacherUid: string,
  _materialId: string,
): Promise<{ downloadUrl: string; storagePath: string; fileName: string; fileSize: number; fileType: string; uploadedAt: string; uploadedBy: string }> {
  assert(supportedUploadTypes.has(file.type), "Unsupported material file type.");
  assert(file.size > 0 && file.size <= maxUploadBytes, "Material file must be between 1 byte and 10 MB.");
  const token = auth?.currentUser ? await auth.currentUser.getIdToken() : "";
  const form = new FormData();
  form.append("file", file);
  const response = await fetch(`${environment.apiBaseUrl}/learning-materials/upload`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: form });
  if (!response.ok) throw new Error(`Learning material upload failed (${response.status}).`);
  const data = await response.json() as { file_url: string; file_name: string; file_size: number; mime_type: string; storage_path: string };
  return { downloadUrl: data.file_url, storagePath: data.storage_path, fileName: data.file_name, fileSize: data.file_size, fileType: data.mime_type, uploadedAt: now(), uploadedBy: teacherUid };
}

export async function deleteLearningMaterialFile(storagePath: string): Promise<void> {
  const token = auth?.currentUser ? await auth.currentUser.getIdToken() : "";
  const response = await fetch(`${environment.apiBaseUrl}/learning-materials/upload?storage_path=${encodeURIComponent(storagePath)}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } });
  if (!response.ok) throw new Error(`Learning material cleanup failed (${response.status}).`);
}

export async function createLearningMaterial(
  input: MaterialInput,
  authenticatedUid: string,
): Promise<LearningMaterial> {
  assert(
    input.teacherUid === authenticatedUid,
    "Material teacher identity does not match the authenticated teacher.",
  );
  await assertTeacherMaterialScope(input);
  assert(input.title.trim().length > 0, "Material title is required.");
  const timestamp = now();
  const { description, conceptId, conceptName, prerequisiteConceptId, difficulty, materialType, tags, learningObjective, estimatedMinutes, visibility, resourceUrl, fileName, fileSize, storagePath, uploadedAt, uploadedBy, ...requiredInput } = input;
  const material = {
    ...requiredInput,
    teacherId: authenticatedUid,
    materialId: materialIdFor(input.schoolId, authenticatedUid, input.title),
    createdAt: timestamp,
    updatedAt: timestamp,
    createdBy: authenticatedUid,
    updatedBy: authenticatedUid,
    ...definedMaterialFields({ description, conceptId, conceptName, prerequisiteConceptId, difficulty, materialType, tags, learningObjective, estimatedMinutes, visibility, resourceUrl, fileName, fileSize, storagePath, uploadedAt, uploadedBy }),
  } as LearningMaterial;
  return createEntity("learningMaterials", material.materialId, material);
}

export const listMaterialsForTeacherManaged = async (
  schoolId: string,
  teacherUid: string,
): Promise<LearningMaterial[]> => {
  const [sectionScopes, subjectScopes] = await Promise.all([
    listTeacherScopes(schoolId, teacherUid),
    listTeacherSubjectScopes(schoolId, teacherUid),
  ]);
  const scopeQueries = sectionScopes.flatMap((sectionScope) =>
    subjectScopes
      .filter((subjectScope) => subjectScope.classId === sectionScope.classId)
      .map((subjectScope) =>
        listEntities<LearningMaterial>("learningMaterials", [
          where("schoolId", "==", schoolId),
          where("teacherUid", "==", teacherUid),
          where("classId", "==", sectionScope.classId),
          where("sectionId", "==", sectionScope.sectionId),
          where("subjectId", "==", subjectScope.subjectId),
        ]),
      ),
  );
  const materials = (await Promise.all(scopeQueries)).flat();
  return [...new Map(materials.map((material) => [material.materialId, material])).values()];
};
export const listMaterialsForStudentLibrary = (
  schoolId: string,
  classId: string,
  sectionId: string,
  subjectId: string,
) =>
  listEntities<LearningMaterial>("learningMaterials", [
    where("schoolId", "==", schoolId),
    where("classId", "==", classId),
    where("sectionId", "==", sectionId),
    where("subjectId", "==", subjectId),
    where("status", "==", "ACTIVE"),
  ]);

export async function listMaterialsForStudentLibraryOfflineAware(
  schoolId: string,
  studentUid: string,
  classId: string,
  sectionId: string,
  subjectId: string,
): Promise<LearningMaterial[]> {
  const cacheKey = userCacheKey(studentUid, "learningMaterials", `${schoolId}:${classId}:${sectionId}:${subjectId}`);
  try {
    const materials = await listMaterialsForStudentLibrary(schoolId, classId, sectionId, subjectId);
    await putCache(cacheKey, materials);
    return materials;
  } catch (reason) {
    if (navigator.onLine) throw reason;
    const cached = await getCache<LearningMaterial[]>(cacheKey);
    if (cached) return cached;
    throw reason;
  }
}

export const studentMaterialMatchesScope = (
  material: Pick<LearningMaterial, "schoolId" | "classId" | "sectionId" | "subjectId" | "status">,
  scope: Pick<LearningMaterial, "schoolId" | "classId" | "sectionId" | "subjectId">,
): boolean =>
  material.status === "ACTIVE" &&
  material.schoolId === scope.schoolId &&
  material.classId === scope.classId &&
  material.sectionId === scope.sectionId &&
  material.subjectId === scope.subjectId;
export const updateLearningMaterial = async (
  material: LearningMaterial,
  values: Partial<
    Pick<
      LearningMaterial,
      | "title"
      | "description"
      | "conceptId"
      | "conceptName"
      | "prerequisiteConceptId"
      | "difficulty"
      | "materialType"
      | "tags"
      | "learningObjective"
      | "estimatedMinutes"
      | "visibility"
      | "fileUrl"
      | "status"
    >
  >,
  authenticatedUid: string,
): Promise<void> => {
  assert(
    material.teacherUid === authenticatedUid,
    "Only the material owner can update it.",
  );
  await assertTeacherMaterialScope(material);
  const definedValues = definedMaterialFields(values);
  await updateEntity("learningMaterials", material.materialId, {
    ...definedValues,
    updatedAt: now(),
    updatedBy: authenticatedUid,
  });
};
export const deleteLearningMaterial = async (
  material: LearningMaterial,
  authenticatedUid: string,
): Promise<void> => {
  assert(
    material.teacherUid === authenticatedUid,
    "Only the material owner can delete it.",
  );
  await assertTeacherMaterialScope(material);
  await deleteEntity("learningMaterials", material.materialId);
};

export async function assignLearningMaterial(
  material: LearningMaterial,
  studentUid: string,
  teacherUid: string,
): Promise<MaterialAssignment> {
  await assertTeacherMaterialScope({ ...material, teacherUid });
  const students = await listStudentsForSection(
    material.schoolId,
    material.classId,
    material.sectionId,
  );
  assert(
    students.some((student) => student.uid === studentUid),
    "The student is not in the authorized material scope.",
  );
  const materialAssignmentId = [material.materialId, studentUid]
    .map(encodeURIComponent)
    .join("_");
  const existing = await getEntity<MaterialAssignment>(
    "materialAssignments",
    materialAssignmentId,
  );
  assert(!existing, "This material is already assigned to the student.");
  const timestamp = now();
  const assignment: MaterialAssignment = {
    materialAssignmentId,
    materialId: material.materialId,
    schoolId: material.schoolId,
    studentUid,
    classId: material.classId,
    sectionId: material.sectionId,
    subjectId: material.subjectId,
    assignedBy: teacherUid,
    assignedAt: timestamp,
    status: "ASSIGNED",
    createdAt: timestamp,
    updatedAt: timestamp,
    createdBy: teacherUid,
    updatedBy: teacherUid,
  };
  return createEntity("materialAssignments", materialAssignmentId, assignment);
}

export const listMaterialAssignmentsForTeacher = (
  schoolId: string,
  teacherUid: string,
) =>
  listEntities<MaterialAssignment>("materialAssignments", [
    where("schoolId", "==", schoolId),
    where("assignedBy", "==", teacherUid),
  ]);
export const listMaterialAssignmentsForStudent = (
  schoolId: string,
  studentUid: string,
) =>
  listEntities<MaterialAssignment>("materialAssignments", [
    where("schoolId", "==", schoolId),
    where("studentUid", "==", studentUid),
  ]);
export async function listMaterialAssignmentsForStudentOfflineAware(schoolId: string, studentUid: string): Promise<MaterialAssignment[]> {
  const cacheKey = userCacheKey(studentUid, "materialAssignments", schoolId);
  try {
    const assignments = await listMaterialAssignmentsForStudent(schoolId, studentUid);
    await putCache(cacheKey, assignments);
    return assignments;
  } catch (reason) {
    if (navigator.onLine) throw reason;
    const cached = await getCache<MaterialAssignment[]>(cacheKey);
    if (cached) return cached;
    throw reason;
  }
}

export async function updateMaterialProgress(
  assignmentId: string,
  status: MaterialAssignmentStatus,
  studentUid: string,
): Promise<void> {
  const assignment = await getEntity<MaterialAssignment>(
    "materialAssignments",
    assignmentId,
  );
  assert(
    Boolean(assignment) && assignment!.studentUid === studentUid,
    "The student is not authorized for this material assignment.",
  );
  const allowed: Record<MaterialAssignmentStatus, MaterialAssignmentStatus[]> =
    { ASSIGNED: ["STARTED"], STARTED: ["COMPLETED"], COMPLETED: [] };
  assert(
    allowed[assignment!.status].includes(status),
    `Invalid material progress transition: ${assignment!.status} to ${status}.`,
  );
  const timestamp = now();
  await updateEntity("materialAssignments", assignmentId, {
    status,
    ...(status === "STARTED"
      ? { startedAt: timestamp }
      : { completedAt: timestamp }),
    updatedAt: timestamp,
    updatedBy: studentUid,
  });
}
