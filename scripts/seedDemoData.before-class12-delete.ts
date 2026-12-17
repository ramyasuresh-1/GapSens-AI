/**
 * seedDemoData.ts — Phase 19.2
 *
 * Seeds the school, admin, teachers, students, classes, sections, subjects,
 * teacher-scope collections, and student-scope collections for the demo school.
 *
 * TEACHER SUBJECT MODEL (one subject per teacher, multiple sections allowed):
 *   Teacher 1 (Ramesh Kumar)   — Mathematics only → Class 8 Section A + Section B
 *   Teacher 2 (Kavitha Devi)   — Science only     → Class 8 Section A + Section B
 *
 * STUDENT NAMES: Realistic Tamil names with school-style registration IDs.
 *   Visible registration format: GAP8A001 … GAP8B006 (Class 8 Section A/B)
 *   Internal Firestore doc IDs (demo-student-N-id) are preserved for
 *   existing document cross-references.
 *
 * ANTI-HARDCODING: This file writes only organisational input data.
 * No risk values, learning gaps, AI outputs, or dashboard statistics are created.
 */

import { setDoc, getAdminAuth, ts } from "./firebaseAdmin.js";
import {
  DEMO_SCHOOL_ID,
  DEMO_ACADEMIC_YEAR,
  DEMO_ADMIN_UID,
  DEMO_TEACHER1_UID,
  DEMO_TEACHER2_UID,
  DEMO_TEACHER1_ID,
  DEMO_TEACHER2_ID,
  DEMO_STUDENT_UIDS,
  DEMO_STUDENT_IDS,
  DEMO_CLASS_8,
  DEMO_CLASS_9,
  DEMO_CLASS_10,
  DEMO_SECTION_8A,
  DEMO_SECTION_8B,
  DEMO_SECTION_9A,
  DEMO_SUBJ_MATH,
  DEMO_SUBJ_SCIENCE,
  assignmentId,
} from "./demoIds.js";

// ---------------------------------------------------------------------------
// Demo password — same for all accounts (demo environment only)
// ---------------------------------------------------------------------------

const DEMO_PASSWORD = "GapSens@Demo2026";

// ---------------------------------------------------------------------------
// Student definitions
//
// Names: Tamil names, natural and age-appropriate.
// registrationNumber: school-style visible ID (not exposed as Firestore doc ID).
//   Format GAP{class}{section}{seq} — e.g. GAP8A001 for Class 8 Section A student 1.
// Internal doc IDs (demo-student-N-id) are UNCHANGED so all cross-references
// in assessmentResults, interventions, materialAssignments remain intact.
//
// Class 8 Section A: indices 0,1,2,9  (4 students)
// Class 8 Section B: indices 3,4      (2 students)
// (Class 9 Section A not used in new teacher model — kept for data completeness)
// ---------------------------------------------------------------------------

const STUDENTS = [
  // Class 8 Section A
  { name: "Arun Kumar",     regNo: "GAP8A001", classId: DEMO_CLASS_8, sectionId: DEMO_SECTION_8A, idx: 0 },
  { name: "Kavin Raj",      regNo: "GAP8A002", classId: DEMO_CLASS_8, sectionId: DEMO_SECTION_8A, idx: 1 },
  { name: "Nithya Devi",    regNo: "GAP8A003", classId: DEMO_CLASS_8, sectionId: DEMO_SECTION_8A, idx: 2 },
  // Class 8 Section B
  { name: "Vignesh Kumar",  regNo: "GAP8B004", classId: DEMO_CLASS_8, sectionId: DEMO_SECTION_8B, idx: 3 },
  { name: "Keerthana S",    regNo: "GAP8B005", classId: DEMO_CLASS_8, sectionId: DEMO_SECTION_8B, idx: 4 },
  // (indices 5–8 preserved for future Class 9 use — no active teacher assigned)
  { name: "Sanjay Kumar",   regNo: "GAP9A006", classId: DEMO_CLASS_9, sectionId: DEMO_SECTION_9A, idx: 5 },
  { name: "Harini Devi",    regNo: "GAP9A007", classId: DEMO_CLASS_9, sectionId: DEMO_SECTION_9A, idx: 6 },
  { name: "Dinesh Raj",     regNo: "GAP9A008", classId: DEMO_CLASS_9, sectionId: DEMO_SECTION_9A, idx: 7 },
  { name: "Priyanka S",     regNo: "GAP9A009", classId: DEMO_CLASS_9, sectionId: DEMO_SECTION_9A, idx: 8 },
  // Class 8 Section A (continued)
  { name: "Sathish Kumar",  regNo: "GAP8A010", classId: DEMO_CLASS_8, sectionId: DEMO_SECTION_8A, idx: 9 },
] as const;

// ---------------------------------------------------------------------------
// Upsert Firebase Auth user (idempotent)
// ---------------------------------------------------------------------------

async function upsertAuthUser(
  uid: string,
  email: string,
  displayName: string,
): Promise<void> {
  const auth = getAdminAuth();

  // First use the deterministic UID when it already exists.
  try {
    await auth.getUser(uid);
    await auth.updateUser(uid, { email, displayName });
    console.log(`  Auth exists, updated: ${email}`);
    return;
  } catch (err) {
    const e = err as { code?: string };
    if (e.code !== "auth/user-not-found") {
      throw err;
    }
  }

  // A previous partial seed may have created the email under a different UID.
  // Reconcile only this deterministic demo account before recreating it.
  try {
    const existingByEmail = await auth.getUserByEmail(email);
    console.log(`  Removing stale demo Auth account: ${email} (old uid: ${existingByEmail.uid})`);
    await auth.deleteUser(existingByEmail.uid);
  } catch (err) {
    const e = err as { code?: string };
    if (e.code !== "auth/user-not-found") {
      throw err;
    }
  }

  await auth.createUser({ uid, email, password: DEMO_PASSWORD, displayName });
  console.log(`  Auth created: ${email}`);
}

// ---------------------------------------------------------------------------
// Main seed function
// ---------------------------------------------------------------------------

export async function seedDemoOrganisation(): Promise<void> {
  const now = ts();
  const audit = { createdAt: now, updatedAt: now, createdBy: DEMO_ADMIN_UID, updatedBy: DEMO_ADMIN_UID };

  console.log("\n📚  Seeding demo school organisation…");

  // ---- School ----
  console.log("\n  School…");
  await setDoc("schools", DEMO_SCHOOL_ID, {
    schoolId: DEMO_SCHOOL_ID,
    schoolName: "GapSens Demo School",
    organizationName: "GapSens Education Group",
    address: "1 Learning Lane",
    city: "Chennai",
    state: "Tamil Nadu",
    country: "India",
    academicYear: DEMO_ACADEMIC_YEAR,
    status: "ACTIVE",
    ...audit,
  });

  // ---- Admin Auth + profile ----
  console.log("\n  Admin…");
  await upsertAuthUser(DEMO_ADMIN_UID, "admin@gapsens-demo.school", "Demo Admin");
  await setDoc("users", DEMO_ADMIN_UID, {
    uid: DEMO_ADMIN_UID,
    role: "ADMIN",
    name: "Demo Admin",
    email: "admin@gapsens-demo.school",
    schoolId: DEMO_SCHOOL_ID,
    profileStatus: "ACTIVE",
    ...audit,
  });
  await setDoc("admins", DEMO_ADMIN_UID, {
    adminId: DEMO_ADMIN_UID,
    uid: DEMO_ADMIN_UID,
    schoolId: DEMO_SCHOOL_ID,
    name: "Demo Admin",
    email: "admin@gapsens-demo.school",
    role: "ADMIN",
    ...audit,
  });

  // ---- Teachers ----
  // Teacher 1: Mathematics — Class 8 Sections A and B
  // Teacher 2: Science     — Class 8 Sections A and B
  console.log("\n  Teachers…");
  for (const [uid, id, name, email, employeeId] of [
    [DEMO_TEACHER1_UID, DEMO_TEACHER1_ID, "Ramesh Kumar",  "teacher1@gapsens-demo.school", "EMP-T001"],
    [DEMO_TEACHER2_UID, DEMO_TEACHER2_ID, "Kavitha Devi",  "teacher2@gapsens-demo.school", "EMP-T002"],
  ] as [string, string, string, string, string][]) {
    await upsertAuthUser(uid, email, name);
    await setDoc("users", uid, {
      uid, role: "TEACHER", name, email,
      schoolId: DEMO_SCHOOL_ID, profileStatus: "ACTIVE", ...audit,
    });
    await setDoc("teachers", id, {
      teacherId: id, uid, schoolId: DEMO_SCHOOL_ID, name, email,
      employeeId, role: "TEACHER", status: "ACTIVE", ...audit,
    });
  }

  // ---- Classes ----
  console.log("\n  Classes…");
  for (const [classId, className] of [
    [DEMO_CLASS_8,  "Class 8"],
    [DEMO_CLASS_9,  "Class 9"],
    [DEMO_CLASS_10, "Class 10"],
  ] as [string, string][]) {
    await setDoc("classes", classId, {
      classId, schoolId: DEMO_SCHOOL_ID, className,
      academicYear: DEMO_ACADEMIC_YEAR, status: "ACTIVE", ...audit,
    });
  }

  // ---- Sections ----
  console.log("\n  Sections…");
  for (const [sectionId, classId, sectionName] of [
    [DEMO_SECTION_8A, DEMO_CLASS_8, "Section A"],
    [DEMO_SECTION_8B, DEMO_CLASS_8, "Section B"],
    [DEMO_SECTION_9A, DEMO_CLASS_9, "Section A"],
  ] as [string, string, string][]) {
    await setDoc("sections", sectionId, {
      sectionId, schoolId: DEMO_SCHOOL_ID, classId, sectionName,
      academicYear: DEMO_ACADEMIC_YEAR, status: "ACTIVE", ...audit,
    });
  }

  // ---- Subjects ----
  // Only Class 8 subjects have active teachers in this demo.
  console.log("\n  Subjects…");
  for (const [subjectId, subjectName, subjectCode, classId] of [
    [DEMO_SUBJ_MATH,    "Mathematics", "MATH", DEMO_CLASS_8],
    [DEMO_SUBJ_SCIENCE, "Science",     "SCI",  DEMO_CLASS_8],
  ] as [string, string, string, string][]) {
    await setDoc("subjects", subjectId, {
      subjectId, schoolId: DEMO_SCHOOL_ID, subjectName, subjectCode,
      classId, status: "ACTIVE", ...audit,
    });
  }

  // ---- Teacher assignments + scope collections ----
  //
  // Teacher 1 (Ramesh Kumar):  Mathematics → 8A and 8B
  // Teacher 2 (Kavitha Devi):  Science     → 8A and 8B
  //
  // One teacher = one subject, but can span multiple sections.
  // teacherScopes     = {uid}_{classId}_{sectionId}        (section-level access)
  // teacherClassScopes = {uid}_{classId}                    (class-level access)
  // teacherSubjectScopes = {uid}_{subjectId}_{classId}      (subject authorization)
  console.log("\n  Teacher assignments & scopes…");

  // [teacherUid, classId, sectionId, subjectId]
  const teacherAssignments: Array<[string, string, string, string]> = [
    [DEMO_TEACHER1_UID, DEMO_CLASS_8, DEMO_SECTION_8A, DEMO_SUBJ_MATH],
    [DEMO_TEACHER1_UID, DEMO_CLASS_8, DEMO_SECTION_8B, DEMO_SUBJ_MATH],
    [DEMO_TEACHER2_UID, DEMO_CLASS_8, DEMO_SECTION_8A, DEMO_SUBJ_SCIENCE],
    [DEMO_TEACHER2_UID, DEMO_CLASS_8, DEMO_SECTION_8B, DEMO_SUBJ_SCIENCE],
  ];

  for (const [teacherUid, classId, sectionId, subjectId] of teacherAssignments) {
    const teacherId = teacherUid;
    const aId = assignmentId(teacherId, classId, sectionId, subjectId, DEMO_ACADEMIC_YEAR);

    await setDoc("teacherAssignments", aId, {
      assignmentId: aId, teacherId, schoolId: DEMO_SCHOOL_ID,
      classId, sectionId, subjectId, academicYear: DEMO_ACADEMIC_YEAR,
      status: "ACTIVE", ...audit,
    });

    // teacherScopes: one doc per (teacher, class, section) — used by ownsTeacherScope
    await setDoc("teacherScopes", `${teacherUid}_${classId}_${sectionId}`, {
      teacherUid, schoolId: DEMO_SCHOOL_ID, classId, sectionId, ...audit,
    });

    // teacherClassScopes: one doc per (teacher, class) — used by ownsTeacherClass
    await setDoc("teacherClassScopes", `${teacherUid}_${classId}`, {
      teacherUid, schoolId: DEMO_SCHOOL_ID, classId, ...audit,
    });

    // teacherSubjectScopes: one doc per (teacher, subject, class) — used by ownsTeacherSubject
    await setDoc("teacherSubjectScopes", `${teacherUid}_${subjectId}_${classId}`, {
      teacherUid, schoolId: DEMO_SCHOOL_ID, subjectId, classId, ...audit,
    });
  }

  // ---- Students + Auth + scopes ----
  console.log("\n  Students…");
  for (const student of STUDENTS) {
    const uid = DEMO_STUDENT_UIDS[student.idx];
    const studentId = DEMO_STUDENT_IDS[student.idx];
    const email = `student${student.idx + 1}@gapsens-demo.school`;

    await upsertAuthUser(uid, email, student.name);

    await setDoc("users", uid, {
      uid, role: "STUDENT", name: student.name, email,
      schoolId: DEMO_SCHOOL_ID, profileStatus: "ACTIVE", ...audit,
    });

    await setDoc("students", studentId, {
      studentId, uid, schoolId: DEMO_SCHOOL_ID,
      name: student.name,
      registrationNumber: student.regNo,   // Visible school ID: GAP8A001 etc.
      classId: student.classId,
      sectionId: student.sectionId,
      status: "ACTIVE", ...audit,
    });

    // studentClassScopes
    await setDoc("studentClassScopes", `${uid}_${student.classId}`, {
      studentUid: uid, schoolId: DEMO_SCHOOL_ID, classId: student.classId, ...audit,
    });

    // studentSectionScopes
    await setDoc("studentSectionScopes", `${uid}_${student.sectionId}`, {
      studentUid: uid, schoolId: DEMO_SCHOOL_ID, sectionId: student.sectionId, ...audit,
    });
  }

  // ---- Student subjects + scope collections ----
  //
  // All Class 8 students take both Mathematics (Teacher 1) and Science (Teacher 2).
  // studentSubjectScopes authorizes which subjects a student can read.
  // studentTeacherScopes authorizes which teachers a student can look up.
  console.log("\n  Student subjects & subject scopes…");

  for (const student of STUDENTS) {
    if (student.classId !== DEMO_CLASS_8) continue; // only Class 8 has active teachers

    const studentUid = DEMO_STUDENT_UIDS[student.idx];
    const studentId = DEMO_STUDENT_IDS[student.idx];

    const subjectTeacherPairs: Array<{ subjectId: string; teacherId: string }> = [
      { subjectId: DEMO_SUBJ_MATH,    teacherId: DEMO_TEACHER1_ID },
      { subjectId: DEMO_SUBJ_SCIENCE, teacherId: DEMO_TEACHER2_ID },
    ];

    for (const { subjectId, teacherId } of subjectTeacherPairs) {
      const ssId = `demo-ss-${studentId}-${subjectId}`;
      await setDoc("studentSubjects", ssId, {
        studentSubjectId: ssId,
        studentId,
        studentUid,
        schoolId: DEMO_SCHOOL_ID,
        subjectId,
        classId: student.classId,
        sectionId: student.sectionId,
        teacherId,
        status: "ACTIVE",
        ...audit,
      });

      // studentSubjectScopes: authorizes student to read this subject
      await setDoc("studentSubjectScopes", `${studentUid}_${subjectId}`, {
        studentUid, schoolId: DEMO_SCHOOL_ID, subjectId, ...audit,
      });

      // studentTeacherScopes: authorizes student to look up this teacher
      await setDoc("studentTeacherScopes", `${studentUid}_${teacherId}`, {
        studentUid, schoolId: DEMO_SCHOOL_ID, teacherId, ...audit,
      });
    }
  }

  console.log("\n✅  Demo school organisation seeded.\n");
}
