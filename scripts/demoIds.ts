/**
 * demoIds.ts
 *
 * Single source of truth for all deterministic demo-data identifiers.
 * Every demo record uses a "demo-" prefix so cleanup can target them safely.
 *
 * These are IDs only — no derived intelligence (risk, gaps, SHAP) is defined here.
 */

// ---------------------------------------------------------------------------
// School
// ---------------------------------------------------------------------------

export const DEMO_SCHOOL_ID = "demo-school-gapsens";
export const DEMO_ACADEMIC_YEAR = "2026";

// ---------------------------------------------------------------------------
// Auth UIDs — must match Firebase Auth accounts created by the seed
// ---------------------------------------------------------------------------

export const DEMO_ADMIN_UID = "demo-admin-uid";
export const DEMO_TEACHER1_UID = "demo-teacher1-uid";
export const DEMO_TEACHER2_UID = "demo-teacher2-uid";

export const DEMO_STUDENT_UIDS: readonly string[] = [
  "demo-student-1-uid",
  "demo-student-2-uid",
  "demo-student-3-uid",
  "demo-student-4-uid",
  "demo-student-5-uid",
  "demo-student-6-uid",
  "demo-student-7-uid",
  "demo-student-8-uid",
  "demo-student-9-uid",
  "demo-student-10-uid",
];

// ---------------------------------------------------------------------------
// Teacher record IDs (same as UIDs for simplicity, matches createTeacher())
// ---------------------------------------------------------------------------

export const DEMO_TEACHER1_ID = DEMO_TEACHER1_UID;
export const DEMO_TEACHER2_ID = DEMO_TEACHER2_UID;

// ---------------------------------------------------------------------------
// Student record IDs (separate from UIDs — matches createStudent() pattern)
// ---------------------------------------------------------------------------

export const DEMO_STUDENT_IDS: readonly string[] = DEMO_STUDENT_UIDS.map(
  (uid) => uid.replace("-uid", "-id"),
);

// ---------------------------------------------------------------------------
// Classes
// ---------------------------------------------------------------------------

export const DEMO_CLASS_8 = "demo-class-8";
export const DEMO_CLASS_9 = "demo-class-9";
export const DEMO_CLASS_10 = "demo-class-10";

// ---------------------------------------------------------------------------
// Sections (classId → sectionId)
// ---------------------------------------------------------------------------

export const DEMO_SECTION_8A = "demo-section-8a";
export const DEMO_SECTION_8B = "demo-section-8b";
export const DEMO_SECTION_9A = "demo-section-9a";

// ---------------------------------------------------------------------------
// Subjects
// ---------------------------------------------------------------------------

export const DEMO_SUBJ_MATH = "demo-subj-math";
export const DEMO_SUBJ_ML = "demo-subj-ml";
export const DEMO_SUBJ_SCIENCE = "demo-subj-science";
export const DEMO_SUBJ_ENGLISH = "demo-subj-english";
export const DEMO_SUBJ_HISTORY = "demo-subj-history";

// ---------------------------------------------------------------------------
// Concept IDs (must match prerequisiteModel in aiLearningService.ts)
// multiplication → division → fractions
// ---------------------------------------------------------------------------

export const CONCEPT_MULTIPLICATION = "multiplication";
export const CONCEPT_DIVISION = "division";
export const CONCEPT_FRACTIONS = "fractions";

// Science concepts (no prerequisite chain — used for baseline variety)
export const CONCEPT_CELLS = "cells";
export const CONCEPT_ECOSYSTEMS = "ecosystems";

// ---------------------------------------------------------------------------
// Teacher assignment IDs (deterministic, mirrors assignmentIdFor())
// Format: teacherId_classId_sectionId_subjectId_academicYear (URL-encoded)
// ---------------------------------------------------------------------------

const enc = encodeURIComponent;
export const assignmentId = (
  teacherId: string,
  classId: string,
  sectionId: string,
  subjectId: string,
  academicYear: string,
): string =>
  [teacherId, classId, sectionId, subjectId, academicYear].map(enc).join("_");

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** True if an ID belongs to the demo dataset. Used by cleanup scripts. */
export const isDemoId = (id: string): boolean => id.startsWith("demo-");

/** All demo Firebase Auth UIDs — used for targeted Auth cleanup. */
export const ALL_DEMO_UIDS: readonly string[] = [
  DEMO_ADMIN_UID,
  DEMO_TEACHER1_UID,
  DEMO_TEACHER2_UID,
  ...DEMO_STUDENT_UIDS,
];
