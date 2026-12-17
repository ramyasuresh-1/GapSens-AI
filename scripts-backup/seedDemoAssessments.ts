/**
 * seedDemoAssessments.ts — Phase 19.2 / 19.5
 *
 * Seeds 12 assessments (Class 8 only) across June–August 2026 with realistic
 * raw marks. Distribution covers different performance levels so the existing
 * GapSens AI engines can detect varied learning gaps and risk levels.
 *
 * TEACHER SUBJECT MODEL:
 *   Teacher 1 (Ramesh Kumar)  — Mathematics only → Class 8 Sections A and B
 *   Teacher 2 (Kavitha Devi)  — Science only     → Class 8 Sections A and B
 *
 * ANTI-HARDCODING: Only raw marks are seeded. Learning gaps, risk, SHAP,
 * intervention recommendations — everything derived — is calculated at
 * runtime by the existing engine functions.
 *
 * Prerequisite chain (matches aiLearningService.prerequisiteModel):
 *   multiplication → division → fractions  (subjectId: math)
 *
 * Student performance design:
 *   - Students 0,9 (Arun, Sathish): consistently strong ≥ 75%
 *   - Student 1 (Kavin):   strong multiplication, weak division, critical fractions
 *   - Student 2 (Nithya):  AT_RISK multiplication, critical division and fractions
 *   - Student 3 (Vignesh): moderate overall, slight fractions weakness
 *   - Student 4 (Keerthana): strong Science, AT_RISK Maths
 */

import { setDoc, ts } from "./firebaseAdmin.js";
import {
  DEMO_SCHOOL_ID,
  DEMO_ACADEMIC_YEAR,
  DEMO_TEACHER1_UID,
  DEMO_TEACHER2_UID,
  DEMO_STUDENT_UIDS,
  DEMO_STUDENT_IDS,
  DEMO_CLASS_8,
  DEMO_SECTION_8A,
  DEMO_SECTION_8B,
  DEMO_SUBJ_MATH,
  DEMO_SUBJ_SCIENCE,
  CONCEPT_MULTIPLICATION,
  CONCEPT_DIVISION,
  CONCEPT_FRACTIONS,
  CONCEPT_CELLS,
  CONCEPT_ECOSYSTEMS,
} from "./demoIds.js";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const MAX_MARKS = 100;
const pct = (p: number): number => Math.round(p);

// ---------------------------------------------------------------------------
// Assessment definitions
// 12 assessments, Class 8 only, June–August 2026
// ---------------------------------------------------------------------------

type AssessmentDef = {
  id: string;
  teacherUid: string;
  teacherId: string;
  classId: string;
  sectionId: string;
  subjectId: string;
  title: string;
  conceptId: string;
  conceptName: string;
  assessmentType: "TEST" | "QUIZ" | "ASSIGNMENT";
  assessmentDate: string;
  studentGroup: "8A" | "8B";
};

const ASSESSMENTS: AssessmentDef[] = [
  // ── June 2026 ─────────────────────────────────────────────────────────
  {
    id: "demo-assess-01", teacherUid: DEMO_TEACHER1_UID, teacherId: DEMO_TEACHER1_UID,
    classId: DEMO_CLASS_8, sectionId: DEMO_SECTION_8A, subjectId: DEMO_SUBJ_MATH,
    title: "Multiplication Foundations", conceptId: CONCEPT_MULTIPLICATION, conceptName: "Multiplication",
    assessmentType: "TEST", assessmentDate: "2026-06-05", studentGroup: "8A",
  },
  {
    id: "demo-assess-02", teacherUid: DEMO_TEACHER2_UID, teacherId: DEMO_TEACHER2_UID,
    classId: DEMO_CLASS_8, sectionId: DEMO_SECTION_8A, subjectId: DEMO_SUBJ_SCIENCE,
    title: "Cell Biology Quiz", conceptId: CONCEPT_CELLS, conceptName: "Cells",
    assessmentType: "QUIZ", assessmentDate: "2026-06-10", studentGroup: "8A",
  },
  {
    id: "demo-assess-03", teacherUid: DEMO_TEACHER1_UID, teacherId: DEMO_TEACHER1_UID,
    classId: DEMO_CLASS_8, sectionId: DEMO_SECTION_8B, subjectId: DEMO_SUBJ_MATH,
    title: "Multiplication Test", conceptId: CONCEPT_MULTIPLICATION, conceptName: "Multiplication",
    assessmentType: "TEST", assessmentDate: "2026-06-07", studentGroup: "8B",
  },

  // ── July 2026 ─────────────────────────────────────────────────────────
  {
    id: "demo-assess-06", teacherUid: DEMO_TEACHER1_UID, teacherId: DEMO_TEACHER1_UID,
    classId: DEMO_CLASS_8, sectionId: DEMO_SECTION_8A, subjectId: DEMO_SUBJ_MATH,
    title: "Division Fundamentals", conceptId: CONCEPT_DIVISION, conceptName: "Division",
    assessmentType: "TEST", assessmentDate: "2026-07-03", studentGroup: "8A",
  },
  {
    id: "demo-assess-07", teacherUid: DEMO_TEACHER1_UID, teacherId: DEMO_TEACHER1_UID,
    classId: DEMO_CLASS_8, sectionId: DEMO_SECTION_8B, subjectId: DEMO_SUBJ_MATH,
    title: "Division Test", conceptId: CONCEPT_DIVISION, conceptName: "Division",
    assessmentType: "TEST", assessmentDate: "2026-07-05", studentGroup: "8B",
  },
  {
    id: "demo-assess-08", teacherUid: DEMO_TEACHER2_UID, teacherId: DEMO_TEACHER2_UID,
    classId: DEMO_CLASS_8, sectionId: DEMO_SECTION_8A, subjectId: DEMO_SUBJ_SCIENCE,
    title: "Ecosystems Quiz", conceptId: CONCEPT_ECOSYSTEMS, conceptName: "Ecosystems",
    assessmentType: "QUIZ", assessmentDate: "2026-07-08", studentGroup: "8A",
  },
  {
    id: "demo-assess-11", teacherUid: DEMO_TEACHER1_UID, teacherId: DEMO_TEACHER1_UID,
    classId: DEMO_CLASS_8, sectionId: DEMO_SECTION_8A, subjectId: DEMO_SUBJ_MATH,
    title: "Fractions Introduction", conceptId: CONCEPT_FRACTIONS, conceptName: "Fractions",
    assessmentType: "QUIZ", assessmentDate: "2026-07-22", studentGroup: "8A",
  },
  {
    id: "demo-assess-12", teacherUid: DEMO_TEACHER1_UID, teacherId: DEMO_TEACHER1_UID,
    classId: DEMO_CLASS_8, sectionId: DEMO_SECTION_8B, subjectId: DEMO_SUBJ_MATH,
    title: "Fractions Introduction", conceptId: CONCEPT_FRACTIONS, conceptName: "Fractions",
    assessmentType: "QUIZ", assessmentDate: "2026-07-24", studentGroup: "8B",
  },

  // ── August 2026 ───────────────────────────────────────────────────────
  {
    id: "demo-assess-13", teacherUid: DEMO_TEACHER1_UID, teacherId: DEMO_TEACHER1_UID,
    classId: DEMO_CLASS_8, sectionId: DEMO_SECTION_8A, subjectId: DEMO_SUBJ_MATH,
    title: "Fractions Test", conceptId: CONCEPT_FRACTIONS, conceptName: "Fractions",
    assessmentType: "TEST", assessmentDate: "2026-08-07", studentGroup: "8A",
  },
  {
    id: "demo-assess-14", teacherUid: DEMO_TEACHER1_UID, teacherId: DEMO_TEACHER1_UID,
    classId: DEMO_CLASS_8, sectionId: DEMO_SECTION_8B, subjectId: DEMO_SUBJ_MATH,
    title: "Fractions Test", conceptId: CONCEPT_FRACTIONS, conceptName: "Fractions",
    assessmentType: "TEST", assessmentDate: "2026-08-07", studentGroup: "8B",
  },
  {
    id: "demo-assess-15", teacherUid: DEMO_TEACHER2_UID, teacherId: DEMO_TEACHER2_UID,
    classId: DEMO_CLASS_8, sectionId: DEMO_SECTION_8A, subjectId: DEMO_SUBJ_SCIENCE,
    title: "Science Mid-Term", conceptId: CONCEPT_CELLS, conceptName: "Cells",
    assessmentType: "TEST", assessmentDate: "2026-08-12", studentGroup: "8A",
  },
  // Fractions reassessment — Kavin (idx 1) only, after intervention
  {
    id: "demo-assess-18", teacherUid: DEMO_TEACHER1_UID, teacherId: DEMO_TEACHER1_UID,
    classId: DEMO_CLASS_8, sectionId: DEMO_SECTION_8A, subjectId: DEMO_SUBJ_MATH,
    title: "Fractions Reassessment", conceptId: CONCEPT_FRACTIONS, conceptName: "Fractions",
    assessmentType: "TEST", assessmentDate: "2026-08-20", studentGroup: "8A",
  },
];

// ---------------------------------------------------------------------------
// Raw marks per student per assessment
//
// Section 8A participants: indices 0,1,2,9  (Arun, Kavin, Nithya, Sathish)
// Section 8B participants: indices 3,4      (Vignesh, Keerthana)
//
// Index map: 0=Arun 1=Kavin 2=Nithya 3=Vignesh 4=Keerthana 9=Sathish
// (indices 5–8 are Class 9 placeholders, not in any assessment)
// ---------------------------------------------------------------------------

type MarksTable = Record<string, (number | null)[]>;

const MARKS: MarksTable = {
  // Indices:                                  [0,   1,   2,   3,   4,   5,   6,   7,   8,   9  ]
  // ─ Multiplication ─────────────────────────────────────────────────────
  "demo-assess-01": /* 8A */                   [82,  78,  52,  null,null,null,null,null,null, 88 ],
  "demo-assess-03": /* 8B */                   [null,null,null, 68,  71, null,null,null,null,null],

  // ─ Cells (Science — Teacher 2) ────────────────────────────────────────
  "demo-assess-02": /* 8A */                   [75,  80,  65,  null,null,null,null,null,null, 70 ],

  // ─ Division ───────────────────────────────────────────────────────────
  "demo-assess-06": /* 8A */                   [80,  55,  38,  null,null,null,null,null,null, 85 ],
  "demo-assess-07": /* 8B */                   [null,null,null, 62,  58, null,null,null,null,null],

  // ─ Ecosystems (Science — Teacher 2) ──────────────────────────────────
  "demo-assess-08": /* 8A */                   [78,  72,  60,  null,null,null,null,null,null, 74 ],

  // ─ Fractions intro ────────────────────────────────────────────────────
  "demo-assess-11": /* 8A */                   [78,  32,  28,  null,null,null,null,null,null, 82 ],
  "demo-assess-12": /* 8B */                   [null,null,null, 55,  48, null,null,null,null,null],

  // ─ Fractions test ─────────────────────────────────────────────────────
  "demo-assess-13": /* 8A */                   [80,  28,  22,  null,null,null,null,null,null, 84 ],
  "demo-assess-14": /* 8B */                   [null,null,null, 52,  44, null,null,null,null,null],

  // ─ Science Mid-Term (Teacher 2) ───────────────────────────────────────
  "demo-assess-15": /* 8A */                   [80,  75,  62,  null,null,null,null,null,null, 78 ],

  // ─ Fractions reassessment — Kavin (idx 1) only ────────────────────────
  "demo-assess-18": /* 8A */                   [null, 58, null,null,null,null,null,null,null,null],
};

// ---------------------------------------------------------------------------
// Result ID mirrors assessmentResultIdFor() in academicService.ts
// Format: encodeURIComponent(assessmentId) + "_" + encodeURIComponent(studentUid)
// ---------------------------------------------------------------------------

const resultId = (assessmentId: string, studentUid: string): string =>
  `${encodeURIComponent(assessmentId)}_${encodeURIComponent(studentUid)}`;

// ---------------------------------------------------------------------------
// Main seed function
// ---------------------------------------------------------------------------

export async function seedDemoAssessments(): Promise<void> {
  const now = ts();

  console.log("\n📝  Seeding demo assessments and results…");

  let assessmentCount = 0;
  let resultCount = 0;

  for (const assessment of ASSESSMENTS) {
    const participantIndices: number[] =
      assessment.studentGroup === "8A" ? [0, 1, 2, 9] : [3, 4];

    const studentUids = participantIndices.map((i) => DEMO_STUDENT_UIDS[i]);

    // Use each assessment's own teacher for the audit trail
    const assessmentAudit = {
      createdAt: now, updatedAt: now,
      createdBy: assessment.teacherUid,
      updatedBy: assessment.teacherUid,
    };

    await setDoc("assessments", assessment.id, {
      assessmentId: assessment.id,
      schoolId: DEMO_SCHOOL_ID,
      teacherId: assessment.teacherId,
      teacherUid: assessment.teacherUid,
      classId: assessment.classId,
      sectionId: assessment.sectionId,
      subjectId: assessment.subjectId,
      title: assessment.title,
      conceptId: assessment.conceptId,
      conceptName: assessment.conceptName,
      assessmentType: assessment.assessmentType,
      assessmentDate: assessment.assessmentDate,
      maxMarks: MAX_MARKS,
      academicYear: DEMO_ACADEMIC_YEAR,
      studentUids,
      ...assessmentAudit,
    });
    assessmentCount++;

    const marksRow = MARKS[assessment.id];
    if (!marksRow) continue;

    for (const idx of participantIndices) {
      const marks = marksRow[idx];
      if (marks === null || marks === undefined) continue;

      const studentUid = DEMO_STUDENT_UIDS[idx];
      const studentId = DEMO_STUDENT_IDS[idx];
      const percentage = Number(((marks / MAX_MARKS) * 100).toFixed(2));

      const rId = resultId(assessment.id, studentUid);
      await setDoc("assessmentResults", rId, {
        resultId: rId,
        assessmentId: assessment.id,
        studentId,
        studentUid,
        schoolId: DEMO_SCHOOL_ID,
        marksObtained: pct(marks),
        maxMarks: MAX_MARKS,
        percentage,
        remarks: "",
        gradedAt: now,
        ...assessmentAudit,
      });
      resultCount++;
    }
  }

  console.log(`\n✅  Seeded ${assessmentCount} assessments and ${resultCount} results.\n`);
}

/** Expose assessment IDs for use in intervention + reassessment seeding. */
export const DEMO_ASSESSMENT_IDS = ASSESSMENTS.map((a) => a.id);
export const DEMO_REASSESSMENT_ASSESSMENT_ID = "demo-assess-18";
