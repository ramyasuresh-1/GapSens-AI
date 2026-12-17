import { collection, doc } from "firebase/firestore";

import { firestore } from "../../config/firebase";
import type { Admin, AuditFields, ClassEntity, ProfileStatus, School, Section, Student, StudentSubject, Subject, Teacher, TeacherAssignment, UserProfile } from "../../types";
import { createEntity, deleteEntity, getEntity, listEntities, listEntitiesByIds, listEntitiesByValues, now, updateEntity, where } from "./firestoreRepository";
import { assertBelongs, assertUnique, assertUniqueForYear } from "./organizationValidation";
import { getCache, putCache, userCacheKey } from "../offline/database";

const idFor = (collectionName: string): string => firestore ? doc(collection(firestore, collectionName)).id : crypto.randomUUID();
const assignmentIdFor = (teacherId: string, classId: string, sectionId: string, subjectId: string, academicYear: string): string => [teacherId, classId, sectionId, subjectId, academicYear].map(encodeURIComponent).join("_");
const audit = (uid?: string) => ({ createdAt: now(), updatedAt: now(), ...(uid ? { createdBy: uid, updatedBy: uid } : {}) });

export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  console.debug("[Auth] getUserProfile started", { uid, path: `users/${uid}` });
  try {
    const profile = await getEntity<UserProfile>("users", uid);
    if (profile) {
      console.debug("[Auth] Firestore users/{uid} read succeeded", { uid });
    } else {
      console.warn("[Auth] Firestore users/{uid} document missing", { uid });
    }
    return profile;
  } catch (reason) {
    const error = reason as { code?: string; message?: string };
    console.error("[Auth] Firestore read failed", {
      uid,
      code: error.code ?? "unknown",
      message: error.message ?? String(reason),
    });
    throw reason;
  }
}
export const getSchool = (schoolId: string) => getEntity<School>("schools", schoolId);
export const listSchools = () => listEntities<School>("schools");
export const listUsersForSchool = (schoolId: string) => listEntities<UserProfile>("users", [where("schoolId", "==", schoolId)]);
export async function updateUserStatus(uid: string, status: ProfileStatus, adminUid: string): Promise<void> {
  const admin = await getUserProfile(adminUid);
  const target = await getUserProfile(uid);
  assertBelongs(admin?.role === "ADMIN", "Only an ADMIN profile can update user status.");
  assertBelongs(Boolean(target) && target!.schoolId === admin!.schoolId, "User does not belong to the administrator school.");
  assertBelongs(status === "ACTIVE" || status === "INACTIVE", "User status is invalid.");
  await updateEntity("users", uid, { profileStatus: status, updatedAt: now(), updatedBy: adminUid });
}
export const listTeachers = async (schoolId: string, uid?: string): Promise<Teacher[]> => {
  console.debug("[OrgService] listTeachers query", {
    collection: "teachers",
    schoolId,
    uid: uid ?? "(all)",
    securityRuleNote: uid
      ? `Rule requires: isTeacher() && resource.data.uid == '${uid}' && sameSchool('${schoolId}'). ` +
        "isTeacher() needs users/{uid}.role=='TEACHER' && profileStatus=='ACTIVE'."
      : "Admin read — requires isAdmin().",
  });
  try {
    const teachers = await listEntities<Teacher>("teachers", [
      where("schoolId", "==", schoolId),
      ...(uid ? [where("uid", "==", uid)] : []),
    ]);
    console.debug("[OrgService] listTeachers result", {
      schoolId,
      uid: uid ?? "(all)",
      returned: teachers.length,
      teacherIds: teachers.map((t) => t.teacherId),
    });
    return teachers;
  } catch (reason) {
    const error = reason as { code?: string; message?: string };
    console.error("[OrgService] listTeachers failed", {
      code: error.code ?? "unknown",
      message: error.message ?? String(reason),
      schoolId,
      uid,
      hint:
        error.code === "permission-denied"
          ? `Firestore rule blocked teachers read. ` +
            `Verify users/${uid ?? "?"} has role='TEACHER' and profileStatus='ACTIVE'.`
          : undefined,
    });
    throw reason;
  }
};
export const listStudents = (schoolId: string) => listEntities<Student>("students", [where("schoolId", "==", schoolId)]);
export const listStudentsForSection = (schoolId: string, classId: string, sectionId: string) => listEntities<Student>("students", [where("schoolId", "==", schoolId), where("classId", "==", classId), where("sectionId", "==", sectionId)]);
async function cacheRead<T>(uid: string, key: string, read: () => Promise<T>): Promise<T> {
  const cacheKey = userCacheKey(uid, key);
  try {
    const value = await read();
    await putCache(cacheKey, value);
    return value;
  } catch (reason) {
    if (navigator.onLine) throw reason;
    const cached = await getCache<T>(cacheKey);
    if (cached !== undefined) return cached;
    throw reason;
  }
}
export const listTeacherClassesOfflineAware = (schoolId: string, teacherUid: string) => cacheRead(teacherUid, `teacherClasses:${schoolId}`, () => listTeacherClasses(schoolId, teacherUid));
export const listTeacherAuthorizedSectionsOfflineAware = (schoolId: string, teacherUid: string) => cacheRead(teacherUid, `teacherSections:${schoolId}`, () => listTeacherAuthorizedSections(schoolId, teacherUid));
export const listTeacherSubjectsOfflineAware = (schoolId: string, teacherUid: string) => cacheRead(teacherUid, `teacherSubjects:${schoolId}`, () => listTeacherSubjects(schoolId, teacherUid));
export const listStudentsForSectionOfflineAware = (schoolId: string, teacherUid: string, classId: string, sectionId: string) => cacheRead(teacherUid, `students:${schoolId}:${classId}:${sectionId}`, () => listStudentsForSection(schoolId, classId, sectionId));
export const listStudentByUid = async (schoolId: string, uid: string) => {
  console.debug("[Student] student profile query", { collection: "students", fields: { schoolId, uid }, uid });
  const students = await listEntities<Student>("students", [where("schoolId", "==", schoolId), where("uid", "==", uid)]);
  console.debug("[Student] student profile query result", { uid, found: students.length > 0, count: students.length });
  return students;
};
export async function listStudentByUidOfflineAware(schoolId: string, uid: string): Promise<Student[]> {
  const cacheKey = userCacheKey(uid, "student", schoolId);
  try {
    const students = await listStudentByUid(schoolId, uid);
    await putCache(cacheKey, students);
    return students;
  } catch (reason) {
    const cached = await getCache<Student[]>(cacheKey);
    if (cached) return cached;
    throw reason;
  }
}
export const listClasses = (schoolId: string) => listEntities<ClassEntity>("classes", [where("schoolId", "==", schoolId)]);
export const listSections = (schoolId: string) => listEntities<Section>("sections", [where("schoolId", "==", schoolId)]);
export const listSubjects = (schoolId: string) => listEntities<Subject>("subjects", [where("schoolId", "==", schoolId)]);
export const listAssignments = (schoolId: string, teacherId?: string) => listEntities<TeacherAssignment>("teacherAssignments", [where("schoolId", "==", schoolId), ...(teacherId ? [where("teacherId", "==", teacherId)] : [])]);
export const listTeacherAssignments = async (schoolId: string, teacherId: string) => {
  console.debug("[OrgService] listTeacherAssignments query", {
    collection: "teacherAssignments",
    schoolId,
    teacherId,
    securityRuleNote:
      `Rule: ownsTeacherAssignment(resource.data.teacherId) — does ` +
      `get(teachers/${teacherId}).data.uid == request.auth.uid? ` +
      `Also requires isTeacher() (profileStatus=='ACTIVE').`,
  });
  try {
    const assignments = await listEntities<TeacherAssignment>("teacherAssignments", [
      where("schoolId", "==", schoolId),
      where("teacherId", "==", teacherId),
    ]);
    console.debug("[OrgService] listTeacherAssignments result", {
      teacherId,
      count: assignments.length,
      assignmentIds: assignments.map((a) => a.assignmentId),
    });
    return assignments;
  } catch (reason) {
    const error = reason as { code?: string; message?: string };
    console.error("[OrgService] listTeacherAssignments failed", {
      code: error.code ?? "unknown",
      message: error.message ?? String(reason),
      schoolId,
      teacherId,
    });
    throw reason;
  }
};
export const listStudentSubjects = (studentId: string, schoolId: string, studentUid: string) => listEntities<StudentSubject>("studentSubjects", [where("studentId", "==", studentId), where("schoolId", "==", schoolId), where("studentUid", "==", studentUid)]);
export async function listStudentSubjectsOfflineAware(studentId: string, schoolId: string, studentUid: string): Promise<StudentSubject[]> {
  const cacheKey = userCacheKey(studentUid, "studentSubjects", `${schoolId}:${studentId}`);
  try {
    const subjects = await listStudentSubjects(studentId, schoolId, studentUid);
    await putCache(cacheKey, subjects);
    return subjects;
  } catch (reason) {
    const cached = await getCache<StudentSubject[]>(cacheKey);
    if (cached) return cached;
    throw reason;
  }
}
export const listTeacherClassScopes = async (schoolId: string, teacherUid: string) => {
  console.debug("[OrgService] listTeacherClassScopes query", {
    collection: "teacherClassScopes",
    schoolId,
    teacherUid,
    securityRuleNote: `Rule: isTeacher() && resource.data.teacherUid == '${teacherUid}'`,
  });
  try {
    const scopes = await listEntities<{ classId: string }>("teacherClassScopes", [
      where("schoolId", "==", schoolId),
      where("teacherUid", "==", teacherUid),
    ]);
    console.debug("[OrgService] listTeacherClassScopes result", {
      teacherUid,
      count: scopes.length,
      classIds: scopes.map((s) => s.classId),
    });
    return scopes;
  } catch (reason) {
    const error = reason as { code?: string; message?: string };
    console.error("[OrgService] listTeacherClassScopes failed", {
      code: error.code ?? "unknown",
      message: error.message ?? String(reason),
      teacherUid,
    });
    throw reason;
  }
};
export const listTeacherScopes = async (schoolId: string, teacherUid: string) => {
  console.debug("[OrgService] listTeacherScopes query", {
    collection: "teacherScopes",
    schoolId,
    teacherUid,
    securityRuleNote: `Rule: isTeacher() && resource.data.teacherUid == '${teacherUid}'`,
  });
  try {
    const scopes = await listEntities<{ classId: string; sectionId: string }>("teacherScopes", [
      where("schoolId", "==", schoolId),
      where("teacherUid", "==", teacherUid),
    ]);
    console.debug("[OrgService] listTeacherScopes result", {
      teacherUid,
      count: scopes.length,
      scopeIds: scopes.map((s) => `${teacherUid}_${s.classId}_${s.sectionId}`),
    });
    return scopes;
  } catch (reason) {
    const error = reason as { code?: string; message?: string };
    console.error("[OrgService] listTeacherScopes failed", {
      code: error.code ?? "unknown",
      message: error.message ?? String(reason),
      teacherUid,
    });
    throw reason;
  }
};
export const listTeacherSubjectScopes = async (schoolId: string, teacherUid: string) => {
  console.debug("[OrgService] listTeacherSubjectScopes query", {
    collection: "teacherSubjectScopes",
    schoolId,
    teacherUid,
    securityRuleNote: `Rule: isTeacher() && resource.data.teacherUid == '${teacherUid}'`,
  });
  try {
    const scopes = await listEntities<{ subjectId: string; classId: string }>("teacherSubjectScopes", [
      where("schoolId", "==", schoolId),
      where("teacherUid", "==", teacherUid),
    ]);
    console.debug("[OrgService] listTeacherSubjectScopes result", {
      teacherUid,
      count: scopes.length,
    });
    return scopes;
  } catch (reason) {
    const error = reason as { code?: string; message?: string };
    console.error("[OrgService] listTeacherSubjectScopes failed", {
      code: error.code ?? "unknown",
      message: error.message ?? String(reason),
      teacherUid,
    });
    throw reason;
  }
};
export const listTeacherClasses = async (schoolId: string, teacherUid: string) => {
  const scopes = await listTeacherClassScopes(schoolId, teacherUid);
  if (scopes.length === 0) return [];
  return listEntitiesByIds<ClassEntity>("classes", [...new Set(scopes.map((scope) => scope.classId))]);
};
export const listTeacherSections = async (schoolId: string, teacherUid: string) => {
  const scopes = await listTeacherClassScopes(schoolId, teacherUid);
  if (scopes.length === 0) return [];
  return listEntitiesByValues<Section>("sections", "classId", [...new Set(scopes.map((scope) => scope.classId))]);
};
export const listTeacherAuthorizedSections = async (schoolId: string, teacherUid: string) => {
  const scopes = await listTeacherScopes(schoolId, teacherUid);
  if (scopes.length === 0) return [];
  return listEntitiesByIds<Section>("sections", [...new Set(scopes.map((scope) => scope.sectionId))]);
};
export const listTeacherSubjects = async (schoolId: string, teacherUid: string) => {
  const scopes = await listTeacherSubjectScopes(schoolId, teacherUid);
  if (scopes.length === 0) return [];
  return listEntitiesByIds<Subject>("subjects", [...new Set(scopes.map((scope) => scope.subjectId))]);
};
export const getStudentClass = (schoolId: string, classId: string) => getEntity<ClassEntity>("classes", classId).then((item) => item?.schoolId === schoolId ? item : null);
export const getStudentSection = (schoolId: string, sectionId: string) => getEntity<Section>("sections", sectionId).then((item) => item?.schoolId === schoolId ? item : null);
export const getStudentSubject = (schoolId: string, subjectId: string) => getEntity<Subject>("subjects", subjectId).then((item) => item?.schoolId === schoolId ? item : null);
export const getTeacher = (schoolId: string, teacherId: string) => getEntity<Teacher>("teachers", teacherId).then((item) => item?.schoolId === schoolId ? item : null);

const createStudentScopes = async (studentUid: string, schoolId: string, classId: string, sectionId: string, subjectId?: string, teacherId?: string, uid?: string) => {
  const auditFields = audit(uid);
  await Promise.all([
    createEntity("studentClassScopes", `${studentUid}_${classId}`, { studentUid, schoolId, classId, ...auditFields }),
    createEntity("studentSectionScopes", `${studentUid}_${sectionId}`, { studentUid, schoolId, sectionId, ...auditFields }),
    ...(subjectId ? [createEntity("studentSubjectScopes", `${studentUid}_${subjectId}`, { studentUid, schoolId, subjectId, ...auditFields })] : []),
    ...(teacherId ? [createEntity("studentTeacherScopes", `${studentUid}_${teacherId}`, { studentUid, schoolId, teacherId, ...auditFields })] : []),
  ]);
};

export async function updateStudentEnrollment(studentId: string, classId: string, sectionId: string, adminUid: string): Promise<void> {
  const admin = await getUserProfile(adminUid);
  assertBelongs(admin?.role === "ADMIN" && Boolean(admin.schoolId), "Only an ADMIN can update student enrollment.");
  const [student, classes, sections] = await Promise.all([getEntity<Student>("students", studentId), listClasses(admin!.schoolId), listSections(admin!.schoolId)]);
  assertBelongs(Boolean(student) && student!.schoolId === admin!.schoolId, "Student does not belong to the administrator school.");
  assertBelongs(classes.some((item) => item.classId === classId), "Class does not belong to the administrator school.");
  assertBelongs(sections.some((item) => item.sectionId === sectionId && item.classId === classId), "Section does not belong to the selected class.");
  await updateEntity("students", studentId, { classId, sectionId, updatedAt: now(), updatedBy: adminUid });
  if (student?.uid) {
    if (student.classId !== classId) await deleteEntity("studentClassScopes", `${student.uid}_${student.classId}`);
    if (student.sectionId !== sectionId) await deleteEntity("studentSectionScopes", `${student.uid}_${student.sectionId}`);
    const existingSubjects = await listEntities<StudentSubject>("studentSubjects", [where("schoolId", "==", admin!.schoolId), where("studentId", "==", studentId)]);
    await Promise.all(existingSubjects.flatMap((item) => [deleteEntity("studentSubjectScopes", `${student.uid}_${item.subjectId}`), ...(item.teacherId ? [deleteEntity("studentTeacherScopes", `${student.uid}_${item.teacherId}`)] : [])]));
    await createStudentScopes(student.uid, admin!.schoolId, classId, sectionId, undefined, undefined, adminUid);
  }
}

export async function createSchool(input: Omit<School, keyof AuditFields | "schoolId">, uid: string): Promise<School> {
  const school = { ...input, schoolId: idFor("schools"), ...audit(uid) } as School;
  return createEntity("schools", school.schoolId, school);
}

export async function createTeacher(input: Omit<Teacher, keyof AuditFields | "teacherId" | "role">, uid: string): Promise<Teacher> {
  assertBelongs(Boolean(input.uid), "Teacher Firebase UID is required.");
  const existing = await listTeachers(input.schoolId);
  assertUnique(existing.map((teacher) => teacher.employeeId), input.employeeId, "Employee ID already exists in this school.");
  const teacher = { ...input, teacherId: input.uid, role: "TEACHER" as const, ...audit(uid) } as Teacher;
  return createEntity("teachers", teacher.teacherId, teacher);
}

export async function createClass(input: Omit<ClassEntity, keyof AuditFields | "classId">, uid: string): Promise<ClassEntity> {
  const existing = await listClasses(input.schoolId);
  assertUniqueForYear(existing.map((item) => ({ name: item.className, academicYear: item.academicYear })), input.className, input.academicYear, "Class already exists for this academic year.");
  const entity = { ...input, classId: idFor("classes"), ...audit(uid) } as ClassEntity;
  return createEntity("classes", entity.classId, entity);
}

export async function createSection(input: Omit<Section, keyof AuditFields | "sectionId">, uid: string): Promise<Section> {
  const existing = await listSections(input.schoolId);
  assertBelongs(!existing.some((item) => item.classId === input.classId && item.sectionName.toLowerCase() === input.sectionName.toLowerCase() && item.academicYear === input.academicYear), "Section already exists for this class and academic year.");
  const entity = { ...input, sectionId: idFor("sections"), ...audit(uid) } as Section;
  return createEntity("sections", entity.sectionId, entity);
}

export async function createSubject(input: Omit<Subject, keyof AuditFields | "subjectId">, uid: string): Promise<Subject> {
  const existing = await listSubjects(input.schoolId);
  assertUnique(existing.map((item) => item.subjectCode), input.subjectCode, "Subject code already exists in this school.");
  const entity = { ...input, subjectId: idFor("subjects"), ...audit(uid) } as Subject;
  return createEntity("subjects", entity.subjectId, entity);
}

export async function createStudent(input: Omit<Student, keyof AuditFields | "studentId">, uid: string): Promise<Student> {
  const existing = await listStudents(input.schoolId);
  assertUnique(existing.map((item) => item.registrationNumber), input.registrationNumber, "Registration number already exists in this school.");
  const [classes, sections] = await Promise.all([listClasses(input.schoolId), listSections(input.schoolId)]);
  assertBelongs(classes.some((item) => item.classId === input.classId), "Student class does not belong to this school.");
  assertBelongs(sections.some((item) => item.sectionId === input.sectionId && item.classId === input.classId), "Student section does not belong to the selected class.");
  const entity = { ...input, studentId: idFor("students"), ...audit(uid) } as Student;
  await createEntity("students", entity.studentId, entity);
  if (entity.uid) await createStudentScopes(entity.uid, entity.schoolId, entity.classId, entity.sectionId, undefined, undefined, uid);
  return entity;
}

export async function createAssignment(input: Omit<TeacherAssignment, keyof AuditFields | "assignmentId">, uid: string): Promise<TeacherAssignment> {
  const adminProfile = await getUserProfile(uid);
  assertBelongs(adminProfile?.role === "ADMIN", "Only an ADMIN profile can create teacher assignments.");
  assertBelongs(Boolean(adminProfile?.schoolId), "Authenticated ADMIN profile has no schoolId.");
  const schoolId = adminProfile!.schoolId;
  console.debug("[Admin] createAssignment schoolId", { uid, schoolId, requestedSchoolId: input.schoolId });
  const [school, teachers, classes, sections, subjects] = await Promise.all([getSchool(schoolId), listTeachers(schoolId), listClasses(schoolId), listSections(schoolId), listSubjects(schoolId)]);
  assertBelongs(Boolean(school), `School ${schoolId} does not exist.`);
  const teacher = teachers.find((item) => item.teacherId === input.teacherId);
  const classItem = classes.find((item) => item.classId === input.classId);
  const section = sections.find((item) => item.sectionId === input.sectionId);
  const subject = subjects.find((item) => item.subjectId === input.subjectId);
  if (!teacher) throw new Error("Teacher assignment references an invalid teacher for the ADMIN school.");
  assertBelongs(Boolean(classItem), "Teacher assignment references an invalid class for the ADMIN school.");
  assertBelongs(Boolean(section), "Teacher assignment references an invalid section for the ADMIN school.");
  assertBelongs(Boolean(subject), "Teacher assignment references an invalid subject for the ADMIN school.");
  assertBelongs(section!.classId === classItem!.classId, "Section does not belong to the selected class.");
  assertBelongs(subject!.classId === classItem!.classId, "Subject does not belong to the selected class.");
  const existingAssignments = await listAssignments(schoolId);
  assertBelongs(!existingAssignments.some((item) => item.teacherId === input.teacherId && item.classId === input.classId && item.sectionId === input.sectionId && item.subjectId === input.subjectId && item.academicYear === input.academicYear && item.status === "ACTIVE"), "This teacher assignment already exists.");
  const entity = { ...input, schoolId, assignmentId: assignmentIdFor(input.teacherId, input.classId, input.sectionId, input.subjectId, input.academicYear), ...audit(uid) } as TeacherAssignment;
  const scopeId = `${teacher.uid}_${input.classId}_${input.sectionId}`;
  await createEntity("teacherAssignments", entity.assignmentId, entity);
  await createEntity("teacherScopes", scopeId, { teacherUid: teacher.uid, schoolId, classId: input.classId, sectionId: input.sectionId, ...audit(uid) });
  await createEntity("teacherClassScopes", `${teacher.uid}_${input.classId}`, { teacherUid: teacher.uid, schoolId, classId: input.classId, ...audit(uid) });
  await createEntity("teacherSubjectScopes", `${teacher.uid}_${input.subjectId}_${input.classId}`, { teacherUid: teacher.uid, schoolId, subjectId: input.subjectId, classId: input.classId, ...audit(uid) });
  return entity;
}

export async function createStudentSubject(input: Omit<StudentSubject, keyof AuditFields | "studentSubjectId" | "studentUid">, uid: string): Promise<StudentSubject> {
  const [students, subjects, assignments] = await Promise.all([listStudents(input.schoolId), listSubjects(input.schoolId), listAssignments(input.schoolId)]);
  const student = students.find((item) => item.studentId === input.studentId);
  assertBelongs(Boolean(student), "Student does not belong to this school.");
  const existing = await listEntities<StudentSubject>("studentSubjects", [where("schoolId", "==", input.schoolId), where("studentId", "==", input.studentId)]);
  assertBelongs(!existing.some((item) => item.subjectId === input.subjectId && item.classId === input.classId && item.sectionId === input.sectionId && item.status === "ACTIVE"), "This student subject assignment already exists.");
  assertBelongs(subjects.some((item) => item.subjectId === input.subjectId && item.classId === input.classId), "Subject does not belong to the selected class.");
  if (input.teacherId) assertBelongs(assignments.some((item) => item.teacherId === input.teacherId && item.classId === input.classId && item.sectionId === input.sectionId && item.subjectId === input.subjectId), "Teacher is not assigned to the selected class, section, and subject.");
  const entity = { ...input, studentUid: student?.uid ?? "", studentSubjectId: idFor("studentSubjects"), ...audit(uid) } as StudentSubject;
  await createEntity("studentSubjects", entity.studentSubjectId, entity);
  if (entity.studentUid) await createStudentScopes(entity.studentUid, entity.schoolId, entity.classId, entity.sectionId, entity.subjectId, entity.teacherId, uid);
  return entity;
}

export async function backfillStudentSubjectOwnership(schoolId: string, uid: string): Promise<number> {
  const [students, links] = await Promise.all([
    listStudents(schoolId),
    listEntities<StudentSubject>("studentSubjects", [where("schoolId", "==", schoolId)]),
  ]);
  const studentsById = new Map(students.map((student) => [student.studentId, student]));
  let updated = 0;
  for (const student of students) {
    if (student.uid) await createStudentScopes(student.uid, schoolId, student.classId, student.sectionId, undefined, undefined, uid);
  }
  for (const link of links) {
    const student = studentsById.get(link.studentId);
    if (!student?.uid) continue;
    await updateEntity("studentSubjects", link.studentSubjectId, { studentUid: student.uid, updatedAt: now(), updatedBy: uid });
    await createStudentScopes(student.uid, schoolId, link.classId, link.sectionId, link.subjectId, link.teacherId, uid);
    updated += 1;
  }
  return updated;
}

export const setUserProfile = (profile: UserProfile) => createEntity("users", profile.uid, profile);
export const touchEntity = (collectionName: string, id: string, uid: string) => updateEntity(collectionName, id, { updatedAt: now(), updatedBy: uid });

export async function updateOrganizationEntity(collectionName: string, id: string, values: Record<string, unknown>, uid: string): Promise<void> {
  await updateEntity(collectionName, id, { ...values, updatedAt: now(), updatedBy: uid });
}

export const deactivateOrganizationEntity = (collectionName: string, id: string, uid: string) => updateOrganizationEntity(collectionName, id, { status: "INACTIVE" }, uid);

export async function upsertSchool(school: School, uid: string): Promise<School> {
  await updateOrganizationEntity("schools", school.schoolId, { schoolName: school.schoolName, organizationName: school.organizationName, address: school.address, city: school.city, state: school.state, country: school.country, academicYear: school.academicYear, status: school.status }, uid);
  return { ...school, updatedAt: now(), updatedBy: uid };
}

export const upsertAdmin = (admin: Admin, uid: string) => createEntity("admins", admin.adminId, { ...admin, ...audit(uid) });
