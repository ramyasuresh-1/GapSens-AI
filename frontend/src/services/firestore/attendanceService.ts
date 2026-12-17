import type { Attendance, AttendanceStatus } from "../../types";
import { getUserProfile, listStudentsForSection, listTeacherScopes } from "./organizationService";
import { deleteEntity, getEntity, listEntities, mergeEntity, now, where } from "./firestoreRepository";

const idFor = (input: Pick<Attendance, "schoolId" | "date" | "classId" | "sectionId" | "studentUid">): string =>
  [input.schoolId, input.date, input.classId, input.sectionId, input.studentUid].map(encodeURIComponent).join("_");
const validStatuses: AttendanceStatus[] = ["PRESENT", "ABSENT", "LATE"];
function assert(condition: boolean, message: string): asserts condition { if (!condition) throw new Error(message); }

export type AttendanceInput = Pick<Attendance, "schoolId" | "classId" | "sectionId" | "teacherUid" | "studentUid" | "date" | "status"> & Pick<Attendance, "remarks">;

async function validateInput(input: AttendanceInput, authenticatedUid: string): Promise<void> {
  assert(input.schoolId.length > 0 && input.classId.length > 0 && input.sectionId.length > 0 && input.date.length > 0 && input.studentUid.length > 0, "Attendance requires a school, class, section, date, and student.");
  assert(validStatuses.includes(input.status), "Attendance status must be PRESENT, ABSENT, or LATE.");
  assert(input.teacherUid === authenticatedUid, "Attendance teacher identity does not match the authenticated teacher.");
  const profile = await getUserProfile(authenticatedUid);
  assert(profile?.role === "TEACHER" && profile.schoolId === input.schoolId, "The authenticated teacher is not authorized for this school.");
  const [teacherScopes, students] = await Promise.all([
    listTeacherScopes(input.schoolId, authenticatedUid),
    listStudentsForSection(input.schoolId, input.classId, input.sectionId),
  ]);
  assert(teacherScopes.some((scope) => scope.classId === input.classId && scope.sectionId === input.sectionId), "The teacher is not authorized for this class and section.");
  assert(students.some((student) => student.uid === input.studentUid), "The student is not in the authorized class and section.");
}

export function attendanceIdFor(input: Pick<Attendance, "schoolId" | "date" | "classId" | "sectionId" | "studentUid">): string { return idFor(input); }

export async function createAttendance(input: AttendanceInput, authenticatedUid: string): Promise<Attendance> {
  await validateInput(input, authenticatedUid);
  const attendanceId = idFor(input);
  const entity = { ...input, attendanceId, createdAt: now(), updatedAt: now(), createdBy: authenticatedUid, updatedBy: authenticatedUid };
  await mergeEntity("attendance", attendanceId, entity);
  return entity;
}

export async function updateAttendance(attendanceId: string, input: AttendanceInput, authenticatedUid: string): Promise<void> {
  await validateInput(input, authenticatedUid);
  assert(attendanceId === idFor(input), "Attendance ID does not match its logical attendance key.");
  await mergeEntity("attendance", attendanceId, { ...input, updatedAt: now(), updatedBy: authenticatedUid });
}

async function readAttendanceForDate(schoolId: string, teacherUid: string, date: string, classId: string, sectionId: string): Promise<Attendance[]> {
  const students = await listStudentsForSection(schoolId, classId, sectionId);
  const records = await Promise.all(students.flatMap((student) => student.uid ? [getEntity<Attendance>("attendance", idFor({ schoolId, date, classId, sectionId, studentUid: student.uid }))] : []));
  return records.filter((record): record is Attendance => Boolean(record && record.teacherUid === teacherUid && record.schoolId === schoolId && record.date === date && record.classId === classId && record.sectionId === sectionId));
}

export const getAttendanceByDate = readAttendanceForDate;
export async function getAttendanceByDateRange(schoolId: string, teacherUid: string, startDate: string, endDate: string, classId: string, sectionId: string): Promise<Attendance[]> {
  const dates: string[] = [];
  const cursor = new Date(`${startDate}T00:00:00Z`);
  const end = new Date(`${endDate}T00:00:00Z`);
  while (cursor <= end) {
    dates.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  const records = await Promise.all(dates.map((date) => readAttendanceForDate(schoolId, teacherUid, date, classId, sectionId)));
  return records.flat();
}
export const getAttendanceByStudent = (schoolId: string, studentUid: string) => listEntities<Attendance>("attendance", [where("schoolId", "==", schoolId), where("studentUid", "==", studentUid)]);
export const getAttendanceBySchool = (schoolId: string, startDate: string, endDate: string, classId?: string, sectionId?: string) => listEntities<Attendance>("attendance", [where("schoolId", "==", schoolId), where("date", ">=", startDate), where("date", "<=", endDate), ...(classId ? [where("classId", "==", classId)] : []), ...(sectionId ? [where("sectionId", "==", sectionId)] : [])]);
export const getAttendanceByTeacher = (schoolId: string, teacherUid: string) => listEntities<Attendance>("attendance", [where("schoolId", "==", schoolId), where("teacherUid", "==", teacherUid)]);
export const getAttendanceByClass = (schoolId: string, classId: string, sectionId: string) => listEntities<Attendance>("attendance", [where("schoolId", "==", schoolId), where("classId", "==", classId), where("sectionId", "==", sectionId)]);
export const deleteAttendance = (attendanceId: string) => deleteEntity("attendance", attendanceId);

export { idFor };