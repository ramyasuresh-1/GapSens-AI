import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { deleteDoc, doc, getDoc, getDocs, query, setDoc, updateDoc, where } from "firebase/firestore";

let environment: RulesTestEnvironment;

beforeAll(async () => {
  environment = await initializeTestEnvironment({
    projectId: "demo-gapsens-phase2",
    firestore: { host: "127.0.0.1", port: 8080, rules: readFileSync(resolve(process.cwd(), "..", "firestore.rules"), "utf8") },
  });
  await environment.withSecurityRulesDisabled(async (context) => {
    const database = context.firestore();
    await Promise.all([
      setDoc(doc(database, "schools/schoolA"), { schoolId: "schoolA", schoolName: "A" }),
      setDoc(doc(database, "schools/schoolB"), { schoolId: "schoolB", schoolName: "B" }),
      setDoc(doc(database, "users/adminA"), { uid: "adminA", role: "ADMIN", schoolId: "schoolA", profileStatus: "ACTIVE" }),
      setDoc(doc(database, "users/adminB"), { uid: "adminB", role: "ADMIN", schoolId: "schoolB", profileStatus: "ACTIVE" }),
      setDoc(doc(database, "users/teacherA"), { uid: "teacherA", role: "TEACHER", schoolId: "schoolA", profileStatus: "ACTIVE" }),
      setDoc(doc(database, "users/teacherB"), { uid: "teacherB", role: "TEACHER", schoolId: "schoolA", profileStatus: "ACTIVE" }),
      setDoc(doc(database, "users/studentA"), { uid: "studentA", role: "STUDENT", schoolId: "schoolA", profileStatus: "ACTIVE" }),
      setDoc(doc(database, "users/guestA"), { uid: "guestA", role: "GUEST", schoolId: "schoolA", profileStatus: "ACTIVE" }),
      setDoc(doc(database, "teachers/teacherRecordA"), { teacherId: "teacherRecordA", uid: "teacherA", schoolId: "schoolA" }),
      setDoc(doc(database, "classes/classA"), { classId: "classA", schoolId: "schoolA" }),
      setDoc(doc(database, "classes/classB"), { classId: "classB", schoolId: "schoolA" }),
      setDoc(doc(database, "sections/sectionA"), { sectionId: "sectionA", classId: "classA", schoolId: "schoolA" }),
      setDoc(doc(database, "subjects/subjectA"), { subjectId: "subjectA", classId: "classA", schoolId: "schoolA" }),
      setDoc(doc(database, "teacherClassScopes/teacherA_classA"), { teacherUid: "teacherA", schoolId: "schoolA", classId: "classA" }),
      setDoc(doc(database, "teacherScopes/teacherA_classA_sectionA"), { teacherUid: "teacherA", schoolId: "schoolA", classId: "classA", sectionId: "sectionA" }),
      setDoc(doc(database, "teacherSubjectScopes/teacherA_subjectA_classA"), { teacherUid: "teacherA", schoolId: "schoolA", subjectId: "subjectA", classId: "classA" }),
      setDoc(doc(database, "students/studentA"), { studentId: "studentA", uid: "studentA", schoolId: "schoolA", classId: "classA", sectionId: "sectionA" }),
      setDoc(doc(database, "students/studentB"), { studentId: "studentB", uid: "studentB", schoolId: "schoolA", classId: "classA", sectionId: "sectionA" }),
      setDoc(doc(database, "studentClassScopes/studentA_classA"), { studentUid: "studentA", schoolId: "schoolA", classId: "classA" }),
      setDoc(doc(database, "studentSectionScopes/studentA_sectionA"), { studentUid: "studentA", schoolId: "schoolA", sectionId: "sectionA" }),
      setDoc(doc(database, "admins/adminA"), { adminId: "adminA", uid: "adminA", schoolId: "schoolA" }),
    ]);
  });
});

afterAll(async () => environment?.cleanup());

describe("Phase 2 Firestore authorization", () => {
  it("isolates schools for admins", async () => {
    const admin = environment.authenticatedContext("adminA").firestore();
    await assertSucceeds(getDoc(doc(admin, "schools/schoolA")));
    await assertFails(getDoc(doc(admin, "schools/schoolB")));
  });

  it("limits teachers to assigned classes", async () => {
    const teacher = environment.authenticatedContext("teacherA").firestore();
    await assertSucceeds(getDoc(doc(teacher, "classes/classA")));
    await assertFails(getDoc(doc(teacher, "classes/classB")));
  });

  it("limits students to their own profile", async () => {
    const student = environment.authenticatedContext("studentA").firestore();
    await assertSucceeds(getDoc(doc(student, "students/studentA")));
    await assertFails(getDoc(doc(student, "students/studentB")));
    await assertFails(getDoc(doc(student, "admins/adminA")));
  });

  it("rejects unauthenticated and invalid roles", async () => {
    await assertFails(getDoc(doc(environment.unauthenticatedContext().firestore(), "schools/schoolA")));
    await assertFails(getDoc(doc(environment.authenticatedContext("guestA").firestore(), "schools/schoolA")));
  });

  it("limits attendance to the teacher scope and student owner", async () => {
    const attendance = { attendanceId: "attendanceA", schoolId: "schoolA", classId: "classA", sectionId: "sectionA", teacherUid: "teacherA", studentUid: "studentA", date: "2026-08-22", status: "PRESENT", createdAt: "2026-08-22", updatedAt: "2026-08-22" };
    const teacher = environment.authenticatedContext("teacherA").firestore();
    const student = environment.authenticatedContext("studentA").firestore();
    await assertSucceeds(setDoc(doc(teacher, "attendance/attendanceA"), attendance));
    await assertSucceeds(getDoc(doc(teacher, "attendance/attendanceA")));
    await assertSucceeds(getDoc(doc(student, "attendance/attendanceA")));
    const admin = environment.authenticatedContext("adminA").firestore();
    await assertSucceeds(getDoc(doc(admin, "attendance/attendanceA")));
    await assertFails(setDoc(doc(admin, "attendance/attendanceAdmin"), attendance));
    await assertFails(updateDoc(doc(admin, "attendance/attendanceA"), { status: "ABSENT" }));
    await assertFails(deleteDoc(doc(admin, "attendance/attendanceA")));
    await assertFails(setDoc(doc(student, "attendance/attendanceB"), { ...attendance, attendanceId: "attendanceB" }));
    await assertFails(updateDoc(doc(student, "attendance/attendanceA"), { status: "ABSENT" }));
    await assertFails(deleteDoc(doc(student, "attendance/attendanceA")));
    await assertFails(setDoc(doc(teacher, "attendance/attendanceB"), { ...attendance, attendanceId: "attendanceB", sectionId: "sectionB" }));
    await assertFails(setDoc(doc(teacher, "attendance/attendanceC"), { ...attendance, attendanceId: "attendanceC", teacherUid: "teacherB" }));
    await assertFails(getDoc(doc(environment.authenticatedContext("studentB").firestore(), "attendance/attendanceA")));
    await assertFails(getDoc(doc(environment.authenticatedContext("adminB").firestore(), "attendance/attendanceA")));
  });

  it("limits academic records to assigned teachers and students", async () => {
    const assessment = { assessmentId: "assessmentA", schoolId: "schoolA", teacherId: "teacherRecordA", teacherUid: "teacherA", classId: "classA", sectionId: "sectionA", subjectId: "subjectA", title: "Test", assessmentType: "TEST", assessmentDate: "2026-08-22", maxMarks: 100, academicYear: "2026", studentUids: ["studentA"] };
    const teacher = environment.authenticatedContext("teacherA").firestore();
    const otherTeacher = environment.authenticatedContext("teacherB").firestore();
    const student = environment.authenticatedContext("studentA").firestore();
    await assertSucceeds(setDoc(doc(teacher, "assessments/assessmentA"), assessment));
    await assertSucceeds(getDoc(doc(student, "assessments/assessmentA")));
    await assertFails(getDoc(doc(otherTeacher, "assessments/assessmentA")));
    await assertSucceeds(setDoc(doc(teacher, "assessmentResults/resultA"), { resultId: "resultA", assessmentId: "assessmentA", studentId: "studentA", studentUid: "studentA", schoolId: "schoolA", marksObtained: 80, maxMarks: 100, percentage: 80, gradedAt: "2026-08-22", updatedAt: "2026-08-22" }));
    await assertSucceeds(getDoc(doc(student, "assessmentResults/resultA")));
    await assertFails(setDoc(doc(student, "assessmentResults/resultB"), { resultId: "resultB", assessmentId: "assessmentA", studentId: "studentA", studentUid: "studentA", schoolId: "schoolA", marksObtained: 90, maxMarks: 100, percentage: 90, gradedAt: "2026-08-22", updatedAt: "2026-08-22" }));
  });

  it("allows an authorized teacher to list persisted assessments only within an exact scope", async () => {
    const assessment = { assessmentId: "assessmentReload", schoolId: "schoolA", teacherId: "teacherRecordA", teacherUid: "teacherA", classId: "classA", sectionId: "sectionA", subjectId: "subjectA", title: "Persisted assessment", assessmentType: "TEST", assessmentDate: "2026-08-26", maxMarks: 100, academicYear: "2026", studentUids: ["studentA"] };
    const teacher = environment.authenticatedContext("teacherA").firestore();
    await assertSucceeds(setDoc(doc(teacher, "assessments/assessmentReload"), assessment));
    const snapshot = await assertSucceeds(getDocs(query(
      teacher.collection("assessments"),
      where("schoolId", "==", "schoolA"),
      where("teacherUid", "==", "teacherA"),
      where("classId", "==", "classA"),
      where("sectionId", "==", "sectionA"),
      where("subjectId", "==", "subjectA"),
    )));
    expect(snapshot.docs.map((item) => item.id)).toContain("assessmentReload");
    await assertFails(getDoc(doc(environment.authenticatedContext("teacherB").firestore(), "assessments/assessmentReload")));
    await assertFails(getDoc(doc(environment.authenticatedContext("adminB").firestore(), "assessments/assessmentReload")));
  });

  it("limits announcements by role, school, and target scope", async () => {
    const admin = environment.authenticatedContext("adminA").firestore();
    const teacher = environment.authenticatedContext("teacherA").firestore();
    const student = environment.authenticatedContext("studentA").firestore();
    const schoolAnnouncement = { announcementId: "announcementSchool", schoolId: "schoolA", title: "School", message: "Welcome", type: "SCHOOL", status: "PUBLISHED", priority: "NORMAL", createdByUid: "adminA", createdByRole: "ADMIN" };
    const classAnnouncement = { announcementId: "announcementClass", schoolId: "schoolA", title: "Class", message: "Class update", type: "CLASS", classId: "classA", status: "PUBLISHED", priority: "IMPORTANT", createdByUid: "teacherA", createdByRole: "TEACHER" };
    await assertSucceeds(setDoc(doc(admin, "announcements/announcementSchool"), schoolAnnouncement));
    await assertSucceeds(setDoc(doc(teacher, "announcements/announcementClass"), classAnnouncement));
    await assertSucceeds(getDoc(doc(student, "announcements/announcementSchool")));
    await assertSucceeds(getDoc(doc(student, "announcements/announcementClass")));
    await assertFails(setDoc(doc(admin, "announcements/announcementOtherSchool"), { ...schoolAnnouncement, announcementId: "announcementOtherSchool", schoolId: "schoolB" }));
    await assertFails(setDoc(doc(student, "announcements/announcementStudent"), { ...schoolAnnouncement, announcementId: "announcementStudent", createdByUid: "studentA", createdByRole: "STUDENT" }));
    await assertFails(getDoc(doc(environment.authenticatedContext("adminB").firestore(), "announcements/announcementSchool")));
    await assertSucceeds(setDoc(doc(admin, "announcements/announcementDraft"), { ...schoolAnnouncement, announcementId: "announcementDraft", status: "DRAFT" }));
    await assertFails(getDoc(doc(student, "announcements/announcementDraft")));
  });
});
