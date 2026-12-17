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
  DEMO_CLASS_12,
  DEMO_SECTION_12A,
  DEMO_SECTION_12B,
  DEMO_SUBJ_ML,
  DEMO_SUBJ_NLP,
  assignmentId,
} from "./demoIds.js";

const DEMO_PASSWORD = "GapSens@Demo2026";

const STUDENTS = [
  { name: "Adhithya Kumar", regNo: "GAP12A001", section: "A", idx: 0 },
  { name: "Ananya Sri", regNo: "GAP12A002", section: "A", idx: 1 },
  { name: "Aravind Raj", regNo: "GAP12A003", section: "A", idx: 2 },
  { name: "Dhivya Lakshmi", regNo: "GAP12A004", section: "A", idx: 3 },
  { name: "Harish Kumar", regNo: "GAP12A005", section: "A", idx: 4 },
  { name: "Janani Devi", regNo: "GAP12A006", section: "A", idx: 5 },
  { name: "Karthik Raj", regNo: "GAP12A007", section: "A", idx: 6 },
  { name: "Keerthana Devi", regNo: "GAP12A008", section: "A", idx: 7 },
  { name: "Lokesh Kumar", regNo: "GAP12A009", section: "A", idx: 8 },
  { name: "Meenakshi S", regNo: "GAP12A010", section: "A", idx: 9 },

  { name: "Naveen Kumar", regNo: "GAP12B001", section: "B", idx: 10 },
  { name: "Nandhini Priya", regNo: "GAP12B002", section: "B", idx: 11 },
  { name: "Pradeep Raj", regNo: "GAP12B003", section: "B", idx: 12 },
  { name: "Rithika Devi", regNo: "GAP12B004", section: "B", idx: 13 },
  { name: "Sanjay Kumar", regNo: "GAP12B005", section: "B", idx: 14 },
  { name: "Sowmya Lakshmi", regNo: "GAP12B006", section: "B", idx: 15 },
  { name: "Surya Prakash", regNo: "GAP12B007", section: "B", idx: 16 },
  { name: "Tamilarasan M", regNo: "GAP12B008", section: "B", idx: 17 },
  { name: "Vishnu Priya", regNo: "GAP12B009", section: "B", idx: 18 },
  { name: "Yashwanth K", regNo: "GAP12B010", section: "B", idx: 19 },
] as const;

// ============================================================================
// FIREBASE AUTH UPSERT
// ============================================================================

// ---------------------------------------------------------------------------
// Upsert Firebase Auth user (idempotent + email-conflict safe)
// ---------------------------------------------------------------------------
async function upsertAuthUser(
  uid: string,
  email: string,
  displayName: string,
): Promise<void> {
  const auth = getAdminAuth();

  // 1. Check whether the expected UID already exists.
  try {
    await auth.getUser(uid);

    // UID exists, so update the existing demo account.
    await auth.updateUser(uid, {
      email,
      displayName,
    });

    console.log(`  Auth exists, updated: ${email}`);
    return;
  } catch (err) {
    const e = err as { code?: string };

    // Any error other than "UID not found" should stop the seed.
    if (e.code !== "auth/user-not-found") {
      throw err;
    }
  }

  // 2. UID does not exist.
  // Check whether the email already belongs to another Auth account.
  try {
    const existingByEmail = await auth.getUserByEmail(email);

    console.log(
      `  Removing stale Auth account: ${email} ` +
        `(old uid: ${existingByEmail.uid})`,
    );

    // This is a demo Firebase project.
    // Remove the old account so the deterministic demo UID can be used.
    await auth.deleteUser(existingByEmail.uid);

    console.log(`  Removed stale Auth account: ${email}`);
  } catch (err) {
    const e = err as { code?: string };

    // Email does not exist. That is fine.
    if (e.code !== "auth/user-not-found") {
      throw err;
    }
  }

  // 3. Create the account using the deterministic demo UID.
  await auth.createUser({
    uid,
    email,
    password: DEMO_PASSWORD,
    displayName,
  });

  console.log(`  Auth created: ${email}`);
}

// ============================================================================
// MAIN SEED
// ============================================================================

export async function seedDemoOrganisation(): Promise<void> {
  const now = ts();

  const audit = {
    createdAt: now,
    updatedAt: now,
    createdBy: DEMO_ADMIN_UID,
    updatedBy: DEMO_ADMIN_UID,
  };

  console.log(
    "\n============================================================",
  );
  console.log(
    "  GapSens AI — Class 12 Demo Data Seed",
  );
  console.log(
    "============================================================",
  );

  console.log(
    "\n📚  Seeding Class 12 demo school organisation…",
  );

  // ==========================================================================
  // SCHOOL
  // ==========================================================================

  console.log("\n  School…");

  await setDoc("schools", DEMO_SCHOOL_ID, {
    schoolId: DEMO_SCHOOL_ID,
    schoolName: "GapSens Demo Higher Secondary School",
    organizationName: "GapSens Education Group",
    address: "1 Learning Lane",
    city: "Chennai",
    state: "Tamil Nadu",
    country: "India",
    academicYear: DEMO_ACADEMIC_YEAR,
    status: "ACTIVE",
    ...audit,
  });

  // ==========================================================================
  // ADMIN
  // ==========================================================================

  console.log("\n  Admin…");

  await upsertAuthUser(
    DEMO_ADMIN_UID,
    "admin@gapsens-demo.school",
    "Demo Admin",
  );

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

  // ==========================================================================
  // TEACHERS
  // ==========================================================================

  console.log("\n  Teachers…");

  const teachers = [
    [
      DEMO_TEACHER1_UID,
      DEMO_TEACHER1_ID,
      "Suresh Kumar",
      "teacher1@gapsens-demo.school",
      "EMP-T001",
    ],
    [
      DEMO_TEACHER2_UID,
      DEMO_TEACHER2_ID,
      "Priya Devi",
      "teacher2@gapsens-demo.school",
      "EMP-T002",
    ],
  ] as const;

  for (const [
    uid,
    id,
    name,
    email,
    employeeId,
  ] of teachers) {
    await upsertAuthUser(uid, email, name);

    await setDoc("users", uid, {
      uid,
      role: "TEACHER",
      name,
      email,
      schoolId: DEMO_SCHOOL_ID,
      profileStatus: "ACTIVE",
      ...audit,
    });

    await setDoc("teachers", id, {
      teacherId: id,
      uid,
      schoolId: DEMO_SCHOOL_ID,
      name,
      email,
      employeeId,
      role: "TEACHER",
      status: "ACTIVE",
      ...audit,
    });
  }

  // ==========================================================================
  // CLASS 12
  // ==========================================================================

  console.log("\n  Classes…");

  await setDoc("classes", DEMO_CLASS_12, {
    classId: DEMO_CLASS_12,
    schoolId: DEMO_SCHOOL_ID,
    className: "Class 12",
    academicYear: DEMO_ACADEMIC_YEAR,
    status: "ACTIVE",
    ...audit,
  });

  // ==========================================================================
  // SECTIONS
  // ==========================================================================

  console.log("\n  Sections…");

  const sections = [
    [DEMO_SECTION_12A, "Section A"],
    [DEMO_SECTION_12B, "Section B"],
  ] as const;

  for (const [sectionId, sectionName] of sections) {
    await setDoc("sections", sectionId, {
      sectionId,
      schoolId: DEMO_SCHOOL_ID,
      classId: DEMO_CLASS_12,
      sectionName,
      academicYear: DEMO_ACADEMIC_YEAR,
      status: "ACTIVE",
      ...audit,
    });
  }

  // ==========================================================================
  // SUBJECTS
  // ==========================================================================

  console.log("\n  Subjects…");

  await setDoc("subjects", DEMO_SUBJ_ML, {
    subjectId: DEMO_SUBJ_ML,
    schoolId: DEMO_SCHOOL_ID,
    subjectName: "Machine Learning",
    subjectCode: "ML",
    classId: DEMO_CLASS_12,
    status: "ACTIVE",
    ...audit,
  });

  await setDoc("subjects", DEMO_SUBJ_NLP, {
    subjectId: DEMO_SUBJ_NLP,
    schoolId: DEMO_SCHOOL_ID,
    subjectName: "Natural Language Processing",
    subjectCode: "NLP",
    classId: DEMO_CLASS_12,
    status: "ACTIVE",
    ...audit,
  });

  // ==========================================================================
  // TEACHER ASSIGNMENTS + SCOPES
  // ==========================================================================

  console.log("\n  Teacher assignments & scopes…");

  const assignments = [
    [
      DEMO_TEACHER1_UID,
      DEMO_CLASS_12,
      DEMO_SECTION_12A,
      DEMO_SUBJ_ML,
    ],
    [
      DEMO_TEACHER1_UID,
      DEMO_CLASS_12,
      DEMO_SECTION_12B,
      DEMO_SUBJ_ML,
    ],
    [
      DEMO_TEACHER2_UID,
      DEMO_CLASS_12,
      DEMO_SECTION_12A,
      DEMO_SUBJ_NLP,
    ],
    [
      DEMO_TEACHER2_UID,
      DEMO_CLASS_12,
      DEMO_SECTION_12B,
      DEMO_SUBJ_NLP,
    ],
  ] as const;

  for (const [
    teacherUid,
    classId,
    sectionId,
    subjectId,
  ] of assignments) {
    const aId = assignmentId(
      teacherUid,
      classId,
      sectionId,
      subjectId,
      DEMO_ACADEMIC_YEAR,
    );

    await setDoc("teacherAssignments", aId, {
      assignmentId: aId,
      teacherId: teacherUid,
      schoolId: DEMO_SCHOOL_ID,
      classId,
      sectionId,
      subjectId,
      academicYear: DEMO_ACADEMIC_YEAR,
      status: "ACTIVE",
      ...audit,
    });

    await setDoc(
      "teacherScopes",
      `${teacherUid}_${classId}_${sectionId}`,
      {
        teacherUid,
        schoolId: DEMO_SCHOOL_ID,
        classId,
        sectionId,
        ...audit,
      },
    );

    await setDoc(
      "teacherClassScopes",
      `${teacherUid}_${classId}`,
      {
        teacherUid,
        schoolId: DEMO_SCHOOL_ID,
        classId,
        ...audit,
      },
    );

    await setDoc(
      "teacherSubjectScopes",
      `${teacherUid}_${subjectId}_${classId}`,
      {
        teacherUid,
        schoolId: DEMO_SCHOOL_ID,
        subjectId,
        classId,
        ...audit,
      },
    );
  }

  // ==========================================================================
  // STUDENTS
  // ==========================================================================

  console.log("\n  Students…");

  for (const student of STUDENTS) {
    const uid = DEMO_STUDENT_UIDS[student.idx];
    const studentId = DEMO_STUDENT_IDS[student.idx];

    const sectionId =
      student.section === "A"
        ? DEMO_SECTION_12A
        : DEMO_SECTION_12B;

    const email =
      `student${student.idx + 1}@gapsens-demo.school`;

    // ------------------------------------------------------------------------
    // Firebase Auth
    // ------------------------------------------------------------------------

    await upsertAuthUser(
      uid,
      email,
      student.name,
    );

    // ------------------------------------------------------------------------
    // users
    // ------------------------------------------------------------------------

    await setDoc("users", uid, {
      uid,
      role: "STUDENT",
      name: student.name,
      email,
      schoolId: DEMO_SCHOOL_ID,
      profileStatus: "ACTIVE",
      ...audit,
    });

    // ------------------------------------------------------------------------
    // students
    // ------------------------------------------------------------------------

    await setDoc("students", studentId, {
      studentId,
      uid,
      schoolId: DEMO_SCHOOL_ID,
      name: student.name,
      email,
      registrationNumber: student.regNo,
      classId: DEMO_CLASS_12,
      sectionId,
      status: "ACTIVE",
      ...audit,
    });

    // ------------------------------------------------------------------------
    // Student class scope
    // ------------------------------------------------------------------------

    await setDoc(
      "studentClassScopes",
      `${uid}_${DEMO_CLASS_12}`,
      {
        studentUid: uid,
        schoolId: DEMO_SCHOOL_ID,
        classId: DEMO_CLASS_12,
        ...audit,
      },
    );

    // ------------------------------------------------------------------------
    // Student section scope
    // ------------------------------------------------------------------------

    await setDoc(
      "studentSectionScopes",
      `${uid}_${sectionId}`,
      {
        studentUid: uid,
        schoolId: DEMO_SCHOOL_ID,
        classId: DEMO_CLASS_12,
        sectionId,
        ...audit,
      },
    );

    // ------------------------------------------------------------------------
    // Student subjects
    // ------------------------------------------------------------------------

    const studentSubjects = [
      [DEMO_SUBJ_ML, DEMO_TEACHER1_ID],
      [DEMO_SUBJ_NLP, DEMO_TEACHER2_ID],
    ] as const;

    for (const [
      subjectId,
      teacherId,
    ] of studentSubjects) {
      const studentSubjectId =
        `demo-ss-${studentId}-${subjectId}`;

      await setDoc(
        "studentSubjects",
        studentSubjectId,
        {
          studentSubjectId,
          studentId,
          studentUid: uid,
          schoolId: DEMO_SCHOOL_ID,
          subjectId,
          classId: DEMO_CLASS_12,
          sectionId,
          teacherId,
          status: "ACTIVE",
          ...audit,
        },
      );

      await setDoc(
        "studentSubjectScopes",
        `${uid}_${subjectId}`,
        {
          studentUid: uid,
          schoolId: DEMO_SCHOOL_ID,
          subjectId,
          ...audit,
        },
      );

      await setDoc(
        "studentTeacherScopes",
        `${uid}_${teacherId}`,
        {
          studentUid: uid,
          schoolId: DEMO_SCHOOL_ID,
          teacherId,
          ...audit,
        },
      );
    }
  }

  // ==========================================================================
  // COMPLETE
  // ==========================================================================

  console.log(
    "\n============================================================",
  );
  console.log(
    "  ✅ Class 12 organisation seeded successfully",
  );
  console.log(
    "============================================================",
  );

  console.log("  • 1 school");
  console.log("  • 1 admin");
  console.log("  • 2 teachers");
  console.log("  • 1 class — Class 12");
  console.log("  • 2 sections — A + B");
  console.log("  • 2 subjects — ML + NLP");
  console.log("  • 4 teacher assignments");
  console.log("  • 20 students");
  console.log("  • Student class scopes");
  console.log("  • Student section scopes");
  console.log("  • Student subject scopes");
  console.log("  • Student teacher scopes");
  console.log("  • Teacher class scopes");
  console.log("  • Teacher subject scopes");

  console.log(
    "\n⚠️ No AI outputs, learning gaps, risk levels, " +
      "or interventions were seeded.",
  );

  console.log(
    "   Those values must be generated by the existing " +
      "runtime analytics/AI engines after assessment data is uploaded.",
  );

  console.log(
    "\n============================================================\n",
  );
}