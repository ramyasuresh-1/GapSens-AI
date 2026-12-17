/**
 * seedDemoInterventions.ts — Phase 19.2 / 19.6
 *
 * Seeds intervention records in realistic lifecycle states so the demo
 * demonstrates the full intervention → reassessment → progress pipeline.
 *
 * ANTI-HARDCODING: Intervention records are INPUT data (who assigned what,
 * in what lifecycle state). The progress analysis — before/after comparison,
 * improvement points, outcome classification — is calculated at runtime by
 * progressFromAssessmentEvidence() in interventionProgress.ts.
 *
 * Lifecycle distribution:
 *   demo-iv-01  REASSESSED  (Carlos, Fractions — linked to reassessment demo-assess-18)
 *   demo-iv-02  COMPLETED   (Priya, Fractions — ready for reassessment)
 *   demo-iv-03  IN_PROGRESS (Priya, Division prerequisite)
 *   demo-iv-04  ASSIGNED    (Jordan, Fractions)
 *   demo-iv-05  IN_PROGRESS (Carlos, Division prerequisite)
 *   demo-iv-06  ASSIGNED    (Mei-Ling, Fractions intro)
 *   demo-iv-07  COMPLETED   (Aisha, Division — reassessmentRequired = false)
 *   demo-iv-08  REASSESSED  (Luca, Fractions — linked to demo-assess-18)
 */

import { setDoc, ts } from "./firebaseAdmin.js";
import {
  DEMO_SCHOOL_ID,
  DEMO_TEACHER1_UID,
  DEMO_STUDENT_UIDS,
  DEMO_CLASS_8,
  DEMO_SECTION_8A,
  DEMO_SECTION_8B,
  DEMO_SUBJ_MATH,
  CONCEPT_FRACTIONS,
  CONCEPT_DIVISION,
} from "./demoIds.js";
import { DEMO_REASSESSMENT_ASSESSMENT_ID } from "./seedDemoAssessments.js";

// ---------------------------------------------------------------------------
// Intervention definitions
// ---------------------------------------------------------------------------

type InterventionDef = {
  id: string;
  studentIdx: number;
  classId: string;
  sectionId: string;
  conceptId: string;
  conceptName: string;
  interventionType: "TARGETED_PRACTICE" | "PREREQUISITE_REVIEW" | "GUIDED_EXAMPLES" | "REASSESSMENT";
  title: string;
  description: string;
  reason: string;
  evidence: string[];
  priority: "HIGH" | "MEDIUM" | "LOW";
  status: "ASSIGNED" | "IN_PROGRESS" | "COMPLETED" | "REASSESSED";
  reassessmentRequired: boolean;
  reassessmentId?: string;
  assignedAt: string;
  startedAt?: string;
  completedAt?: string;
};

const INTERVENTIONS: InterventionDef[] = [
  // Carlos (idx 1) — REASSESSED fractions (has linked reassessment)
  {
    id: "demo-iv-01",
    studentIdx: 1,
    classId: DEMO_CLASS_8,
    sectionId: DEMO_SECTION_8A,
    conceptId: CONCEPT_FRACTIONS,
    conceptName: "Fractions",
    interventionType: "TARGETED_PRACTICE",
    title: "Practice Fractions",
    description: "Complete targeted fractions exercises after prerequisite practice.",
    reason: "Fractions performance is 28%, below the configured target. Division prerequisite is also weak.",
    evidence: ["Latest assessment: 28%", "Average across 2 assessments: 30%"],
    priority: "HIGH",
    status: "REASSESSED",
    reassessmentRequired: true,
    reassessmentId: DEMO_REASSESSMENT_ASSESSMENT_ID,
    assignedAt: "2026-08-08T09:00:00.000Z",
    startedAt: "2026-08-09T09:00:00.000Z",
    completedAt: "2026-08-15T09:00:00.000Z",
  },

  // Priya (idx 2) — COMPLETED fractions (ready for reassessment)
  {
    id: "demo-iv-02",
    studentIdx: 2,
    classId: DEMO_CLASS_8,
    sectionId: DEMO_SECTION_8A,
    conceptId: CONCEPT_FRACTIONS,
    conceptName: "Fractions",
    interventionType: "TARGETED_PRACTICE",
    title: "Fractions Guided Practice",
    description: "Work through guided fractions exercises after prerequisite review.",
    reason: "Fractions performance is 22%, well below the critical threshold.",
    evidence: ["Latest assessment: 22%", "Average across 2 assessments: 25%"],
    priority: "HIGH",
    status: "COMPLETED",
    reassessmentRequired: true,
    assignedAt: "2026-08-08T09:00:00.000Z",
    startedAt: "2026-08-09T09:00:00.000Z",
    completedAt: "2026-08-18T09:00:00.000Z",
  },

  // Priya (idx 2) — IN_PROGRESS division prerequisite
  {
    id: "demo-iv-03",
    studentIdx: 2,
    classId: DEMO_CLASS_8,
    sectionId: DEMO_SECTION_8A,
    conceptId: CONCEPT_DIVISION,
    conceptName: "Division",
    interventionType: "PREREQUISITE_REVIEW",
    title: "Review Division Fundamentals",
    description: "Review division before attempting fractions.",
    reason: "Division performance is 38%, which is a possible contributing prerequisite for the fractions gap.",
    evidence: ["Latest assessment: 38%", "Average across 1 assessment: 38%"],
    priority: "HIGH",
    status: "IN_PROGRESS",
    reassessmentRequired: false,
    assignedAt: "2026-08-05T09:00:00.000Z",
    startedAt: "2026-08-06T09:00:00.000Z",
  },

  // Jordan (idx 3) — ASSIGNED fractions, Section B
  {
    id: "demo-iv-04",
    studentIdx: 3,
    classId: DEMO_CLASS_8,
    sectionId: DEMO_SECTION_8B,
    conceptId: CONCEPT_FRACTIONS,
    conceptName: "Fractions",
    interventionType: "CONCEPT_REVIEW" as unknown as "TARGETED_PRACTICE",
    title: "Review Fractions",
    description: "Review fraction concepts with examples focused on the observed gap.",
    reason: "Fractions performance is 52%, below the developing threshold.",
    evidence: ["Latest assessment: 52%", "Average across 2 assessments: 53.5%"],
    priority: "MEDIUM",
    status: "ASSIGNED",
    reassessmentRequired: true,
    assignedAt: "2026-08-10T09:00:00.000Z",
  },

  // Carlos (idx 1) — IN_PROGRESS division prerequisite (separate intervention)
  {
    id: "demo-iv-05",
    studentIdx: 1,
    classId: DEMO_CLASS_8,
    sectionId: DEMO_SECTION_8A,
    conceptId: CONCEPT_DIVISION,
    conceptName: "Division",
    interventionType: "PREREQUISITE_REVIEW",
    title: "Division Prerequisite Review",
    description: "Review division as prerequisite for fractions improvement.",
    reason: "Division performance is 55%, which may be contributing to the fractions gap.",
    evidence: ["Latest assessment: 55%"],
    priority: "MEDIUM",
    status: "IN_PROGRESS",
    reassessmentRequired: false,
    assignedAt: "2026-08-01T09:00:00.000Z",
    startedAt: "2026-08-02T09:00:00.000Z",
  },

  // Mei-Ling (idx 4) — ASSIGNED fractions intro, Section B
  {
    id: "demo-iv-06",
    studentIdx: 4,
    classId: DEMO_CLASS_8,
    sectionId: DEMO_SECTION_8B,
    conceptId: CONCEPT_FRACTIONS,
    conceptName: "Fractions",
    interventionType: "TARGETED_PRACTICE",
    title: "Fractions Introduction Practice",
    description: "Complete fractions introduction exercises.",
    reason: "Fractions performance is 44%, at-risk level.",
    evidence: ["Latest assessment: 44%"],
    priority: "MEDIUM",
    status: "ASSIGNED",
    reassessmentRequired: false,
    assignedAt: "2026-08-12T09:00:00.000Z",
  },

  // Aisha (idx 0) — COMPLETED division (no reassessment required)
  {
    id: "demo-iv-07",
    studentIdx: 0,
    classId: DEMO_CLASS_8,
    sectionId: DEMO_SECTION_8A,
    conceptId: CONCEPT_DIVISION,
    conceptName: "Division",
    interventionType: "TARGETED_PRACTICE",
    title: "Division Advanced Practice",
    description: "Extension practice for division to consolidate before fractions.",
    reason: "Preventive intervention: strong multiplication, building division confidence.",
    evidence: ["Latest assessment: 80%", "Strong prerequisite foundation."],
    priority: "LOW",
    status: "COMPLETED",
    reassessmentRequired: false,
    assignedAt: "2026-07-10T09:00:00.000Z",
    startedAt: "2026-07-11T09:00:00.000Z",
    completedAt: "2026-07-20T09:00:00.000Z",
  },

  // Luca (idx 9) — REASSESSED fractions (has reassessment link, strong student)
  {
    id: "demo-iv-08",
    studentIdx: 9,
    classId: DEMO_CLASS_8,
    sectionId: DEMO_SECTION_8A,
    conceptId: CONCEPT_FRACTIONS,
    conceptName: "Fractions",
    interventionType: "TARGETED_PRACTICE",
    title: "Fractions Extension Practice",
    description: "Extension fractions practice for strong student.",
    reason: "Consolidation intervention before reassessment benchmark.",
    evidence: ["Latest assessment: 84%"],
    priority: "LOW",
    status: "REASSESSED",
    reassessmentRequired: true,
    reassessmentId: DEMO_REASSESSMENT_ASSESSMENT_ID,
    assignedAt: "2026-08-01T09:00:00.000Z",
    startedAt: "2026-08-02T09:00:00.000Z",
    completedAt: "2026-08-10T09:00:00.000Z",
  },
];

// ---------------------------------------------------------------------------
// Main seed function
// ---------------------------------------------------------------------------

export async function seedDemoInterventions(): Promise<void> {
  const now = ts();
  const audit = {
    createdAt: now, updatedAt: now,
    createdBy: DEMO_TEACHER1_UID, updatedBy: DEMO_TEACHER1_UID,
  };

  console.log("\n🎯  Seeding demo interventions…");

  for (const iv of INTERVENTIONS) {
    const studentUid = DEMO_STUDENT_UIDS[iv.studentIdx];

    // Intervention ID format mirrors interventionIdFor() in interventionTracking.ts
    // which is encodeURIComponent(recommendationId). We use the id directly as the
    // doc ID so cleanup can target "demo-iv-*" prefix.
    await setDoc("interventions", iv.id, {
      id: iv.id,
      schoolId: DEMO_SCHOOL_ID,
      studentUid,
      classId: iv.classId,
      sectionId: iv.sectionId,
      subjectId: DEMO_SUBJ_MATH,
      conceptId: iv.conceptId,
      interventionType: iv.interventionType,
      title: iv.title,
      description: iv.description,
      reason: iv.reason,
      evidence: iv.evidence,
      priority: iv.priority,
      status: iv.status,
      assignedBy: DEMO_TEACHER1_UID,
      assignedAt: iv.assignedAt,
      reassessmentRequired: iv.reassessmentRequired,
      ...(iv.reassessmentId ? { reassessmentId: iv.reassessmentId } : {}),
      ...(iv.startedAt ? { startedAt: iv.startedAt } : {}),
      ...(iv.completedAt ? { completedAt: iv.completedAt } : {}),
      ...audit,
    });

    console.log(`  Intervention: ${iv.id} — ${iv.title} (${iv.status})`);
  }

  console.log(`\n✅  Seeded ${INTERVENTIONS.length} interventions.\n`);
}
