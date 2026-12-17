/**
 * seedDemoMaterials.ts — Phase 19.2
 *
 * Seeds learning materials and material assignments for the demo school.
 *
 * TEACHER SUBJECT MODEL:
 *   demo-mat-01/02/03  (Mathematics)  — owned by Teacher 1 (Ramesh Kumar)
 *   demo-mat-04        (Science)      — owned by Teacher 2 (Kavitha Devi)
 *
 * Materials are linked to real concept IDs (matching the prerequisiteModel).
 * The matching enables the existing resourceRecommendation engine to produce
 * recommendations at runtime — no recommendation scores are hardcoded here.
 *
 * ANTI-HARDCODING: This file seeds input records only (materialId, conceptId,
 * subjectId, links). The resource-recommendation ranking is calculated at
 * runtime by recommendLearningMaterials() in resourceRecommendation.ts.
 */

import { setDoc, ts } from "./firebaseAdmin.js";
import {
  DEMO_SCHOOL_ID,
  DEMO_TEACHER1_UID,
  DEMO_TEACHER2_UID,
  DEMO_CLASS_8,
  DEMO_SECTION_8A,
  DEMO_SECTION_8B,
  DEMO_SUBJ_MATH,
  DEMO_SUBJ_SCIENCE,
  DEMO_STUDENT_UIDS,
  CONCEPT_MULTIPLICATION,
  CONCEPT_DIVISION,
  CONCEPT_FRACTIONS,
  CONCEPT_CELLS,
} from "./demoIds.js";

// ---------------------------------------------------------------------------
// Material definitions
// teacherUid field determines which teacher owns/can modify the material.
// ---------------------------------------------------------------------------

type MaterialDef = {
  id: string;
  title: string;
  conceptId: string;
  conceptName: string;
  prerequisiteConceptId?: string;
  subjectId: string;
  teacherUid: string;
  difficulty: "FOUNDATION" | "CORE" | "ADVANCED";
  materialType: "STUDY_GUIDE" | "PRACTICE_SET" | "WORKSHEET" | "NOTES" | "VIDEO" | "LINK";
  estimatedMinutes: number;
  tags: readonly string[];
  learningObjective: string;
  fileType: string;
  fileUrl: string;
};

const MATERIALS: readonly MaterialDef[] = [
  // ── Mathematics materials — Teacher 1 (Ramesh Kumar) ──────────────────
  {
    id: "demo-mat-01",
    title: "Fractions Step-by-Step Guide",
    conceptId: CONCEPT_FRACTIONS,
    conceptName: "Fractions",
    prerequisiteConceptId: CONCEPT_DIVISION,
    subjectId: DEMO_SUBJ_MATH,
    teacherUid: DEMO_TEACHER1_UID,
    difficulty: "CORE",
    materialType: "STUDY_GUIDE",
    estimatedMinutes: 25,
    tags: ["fractions", "foundation", "grade-8"],
    learningObjective: "Understand fraction equivalence and basic operations.",
    fileType: "LINK",
    fileUrl: "https://www.khanacademy.org/math/cc-sixth-grade-math/cc-6th-factors-and-multiples/cc-6th-fractions-review/v/fractions-and-division",
  },
  {
    id: "demo-mat-02",
    title: "Division Practice Set",
    conceptId: CONCEPT_DIVISION,
    conceptName: "Division",
    prerequisiteConceptId: CONCEPT_MULTIPLICATION,
    subjectId: DEMO_SUBJ_MATH,
    teacherUid: DEMO_TEACHER1_UID,
    difficulty: "FOUNDATION",
    materialType: "PRACTICE_SET",
    estimatedMinutes: 20,
    tags: ["division", "prerequisite", "grade-8"],
    learningObjective: "Strengthen long division before tackling fractions.",
    fileType: "LINK",
    fileUrl: "https://www.khanacademy.org/math/cc-third-grade-math/cc-third-grade-arith-review/cc-third-grade-division/e/division_1",
  },
  {
    id: "demo-mat-03",
    title: "Multiplication Facts Worksheet",
    conceptId: CONCEPT_MULTIPLICATION,
    conceptName: "Multiplication",
    subjectId: DEMO_SUBJ_MATH,
    teacherUid: DEMO_TEACHER1_UID,
    difficulty: "FOUNDATION",
    materialType: "WORKSHEET",
    estimatedMinutes: 15,
    tags: ["multiplication", "foundation", "grade-8"],
    learningObjective: "Consolidate multiplication facts as prerequisite for division.",
    fileType: "LINK",
    fileUrl: "https://www.khanacademy.org/math/cc-third-grade-math/cc-third-grade-arith-review/cc-third-grade-mult-facts/e/multiplication_facts",
  },
  // ── Science material — Teacher 2 (Kavitha Devi) ───────────────────────
  {
    id: "demo-mat-04",
    title: "Cell Structure Illustrated Notes",
    conceptId: CONCEPT_CELLS,
    conceptName: "Cells",
    subjectId: DEMO_SUBJ_SCIENCE,
    teacherUid: DEMO_TEACHER2_UID,
    difficulty: "CORE",
    materialType: "NOTES",
    estimatedMinutes: 20,
    tags: ["biology", "cells", "grade-8"],
    learningObjective: "Identify and describe the main structures of plant and animal cells.",
    fileType: "LINK",
    fileUrl: "https://www.khanacademy.org/science/high-school-biology/hs-cells/hs-introduction-to-cells/v/introduction-to-the-cell",
  },
];

// ---------------------------------------------------------------------------
// Material assignment definitions
//
// Student index map (Class 8):
//   0 = Arun Kumar     (8A)   9 = Sathish Kumar (8A)
//   1 = Kavin Raj      (8A)   3 = Vignesh Kumar (8B)
//   2 = Nithya Devi    (8A)   4 = Keerthana S   (8B)
// ---------------------------------------------------------------------------

type AssignmentDef = {
  id: string;
  materialId: string;
  studentIdx: number;
  classId: string;
  sectionId: string;
  subjectId: string;
  assignedBy: string;      // must match the material's teacherUid
  status: "ASSIGNED" | "STARTED" | "COMPLETED";
  startedAt?: string;
  completedAt?: string;
};

const MATERIAL_ASSIGNMENTS: AssignmentDef[] = [
  // Kavin (idx 1) — critical fractions + weak division
  { id: "demo-ma-01", materialId: "demo-mat-01", studentIdx: 1, classId: DEMO_CLASS_8, sectionId: DEMO_SECTION_8A, subjectId: DEMO_SUBJ_MATH, assignedBy: DEMO_TEACHER1_UID, status: "STARTED", startedAt: "2026-08-10T10:00:00.000Z" },
  { id: "demo-ma-02", materialId: "demo-mat-02", studentIdx: 1, classId: DEMO_CLASS_8, sectionId: DEMO_SECTION_8A, subjectId: DEMO_SUBJ_MATH, assignedBy: DEMO_TEACHER1_UID, status: "COMPLETED", startedAt: "2026-08-05T09:00:00.000Z", completedAt: "2026-08-08T09:00:00.000Z" },

  // Nithya (idx 2) — critical fractions + critical division
  { id: "demo-ma-03", materialId: "demo-mat-01", studentIdx: 2, classId: DEMO_CLASS_8, sectionId: DEMO_SECTION_8A, subjectId: DEMO_SUBJ_MATH, assignedBy: DEMO_TEACHER1_UID, status: "ASSIGNED" },
  { id: "demo-ma-04", materialId: "demo-mat-02", studentIdx: 2, classId: DEMO_CLASS_8, sectionId: DEMO_SECTION_8A, subjectId: DEMO_SUBJ_MATH, assignedBy: DEMO_TEACHER1_UID, status: "ASSIGNED" },
  { id: "demo-ma-05", materialId: "demo-mat-03", studentIdx: 2, classId: DEMO_CLASS_8, sectionId: DEMO_SECTION_8A, subjectId: DEMO_SUBJ_MATH, assignedBy: DEMO_TEACHER1_UID, status: "ASSIGNED" },

  // Vignesh (idx 3) — AT_RISK fractions, Section B
  { id: "demo-ma-06", materialId: "demo-mat-01", studentIdx: 3, classId: DEMO_CLASS_8, sectionId: DEMO_SECTION_8B, subjectId: DEMO_SUBJ_MATH, assignedBy: DEMO_TEACHER1_UID, status: "STARTED", startedAt: "2026-08-12T11:00:00.000Z" },

  // Sathish (idx 9) — strong, gets fractions guide as extension
  { id: "demo-ma-07", materialId: "demo-mat-01", studentIdx: 9, classId: DEMO_CLASS_8, sectionId: DEMO_SECTION_8A, subjectId: DEMO_SUBJ_MATH, assignedBy: DEMO_TEACHER1_UID, status: "COMPLETED", startedAt: "2026-08-02T09:00:00.000Z", completedAt: "2026-08-04T09:00:00.000Z" },

  // Science material (demo-mat-04) assigned by Teacher 2 (Kavitha Devi)
  { id: "demo-ma-08", materialId: "demo-mat-04", studentIdx: 0, classId: DEMO_CLASS_8, sectionId: DEMO_SECTION_8A, subjectId: DEMO_SUBJ_SCIENCE, assignedBy: DEMO_TEACHER2_UID, status: "COMPLETED", startedAt: "2026-07-20T09:00:00.000Z", completedAt: "2026-07-22T09:00:00.000Z" },
  { id: "demo-ma-09", materialId: "demo-mat-04", studentIdx: 1, classId: DEMO_CLASS_8, sectionId: DEMO_SECTION_8A, subjectId: DEMO_SUBJ_SCIENCE, assignedBy: DEMO_TEACHER2_UID, status: "COMPLETED", startedAt: "2026-07-20T09:00:00.000Z", completedAt: "2026-07-23T09:00:00.000Z" },
  { id: "demo-ma-10", materialId: "demo-mat-04", studentIdx: 2, classId: DEMO_CLASS_8, sectionId: DEMO_SECTION_8A, subjectId: DEMO_SUBJ_SCIENCE, assignedBy: DEMO_TEACHER2_UID, status: "ASSIGNED" },
];

// ---------------------------------------------------------------------------
// Main seed function
// ---------------------------------------------------------------------------

export async function seedDemoMaterials(): Promise<void> {
  const now = ts();

  console.log("\n📖  Seeding demo learning materials…");

  // Seed materials — use each material's own teacher for the audit trail
  for (const mat of MATERIALS) {
    const matAudit = {
      createdAt: now, updatedAt: now,
      createdBy: mat.teacherUid, updatedBy: mat.teacherUid,
    };

    await setDoc("learningMaterials", mat.id, {
      materialId: mat.id,
      schoolId: DEMO_SCHOOL_ID,
      teacherId: mat.teacherUid,
      teacherUid: mat.teacherUid,
      classId: DEMO_CLASS_8,
      // Science material is scoped to 8A; Math materials to 8A as well
      // (teachers can see both sections via teacherScopes)
      sectionId: DEMO_SECTION_8A,
      subjectId: mat.subjectId,
      title: mat.title,
      conceptId: mat.conceptId,
      conceptName: mat.conceptName,
      ...(mat.prerequisiteConceptId ? { prerequisiteConceptId: mat.prerequisiteConceptId } : {}),
      difficulty: mat.difficulty,
      materialType: mat.materialType,
      estimatedMinutes: mat.estimatedMinutes,
      tags: [...mat.tags],
      learningObjective: mat.learningObjective,
      fileType: mat.fileType,
      fileUrl: mat.fileUrl,
      status: "ACTIVE",
      ...matAudit,
    });
    console.log(`  Material: ${mat.title} (teacher: ${mat.teacherUid})`);
  }

  // Seed material assignments
  console.log("\n  Material assignments…");
  for (const ma of MATERIAL_ASSIGNMENTS) {
    const studentUid = DEMO_STUDENT_UIDS[ma.studentIdx];
    const maAudit = {
      createdAt: now, updatedAt: now,
      createdBy: ma.assignedBy, updatedBy: ma.assignedBy,
    };

    await setDoc("materialAssignments", ma.id, {
      materialAssignmentId: ma.id,
      materialId: ma.materialId,
      schoolId: DEMO_SCHOOL_ID,
      studentUid,
      classId: ma.classId,
      sectionId: ma.sectionId,
      subjectId: ma.subjectId,
      assignedBy: ma.assignedBy,
      assignedAt: now,
      status: ma.status,
      ...(ma.startedAt ? { startedAt: ma.startedAt } : {}),
      ...(ma.completedAt ? { completedAt: ma.completedAt } : {}),
      ...maAudit,
    });
  }

  console.log(`\n✅  Seeded ${MATERIALS.length} materials and ${MATERIAL_ASSIGNMENTS.length} assignments.\n`);
}
