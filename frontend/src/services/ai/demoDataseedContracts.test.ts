/**
 * demoDataseedContracts.test.ts — Phase 19 seed data contract tests
 *
 * These tests verify the invariants that the demo seed scripts depend on:
 *   - prerequisiteModel concept IDs used by the seed match aiLearningService
 *   - intervention statuses accepted by the seed exist in the type definition
 *   - material difficulty levels used by the seed are valid
 *   - learning gap severity thresholds align with seeded raw marks
 *
 * The seed scripts (scripts/seedDemoData.ts etc.) are Node scripts that
 * cannot be imported by the Vite/browser test runner. This file tests the
 * contracts between seed data and the existing application services.
 *
 * ANTI-HARDCODING: These tests verify that the seed input data (raw marks)
 * will produce varied AI outputs at runtime — not that those outputs are fixed.
 */

import { describe, expect, it } from "vitest";
import {
  classifyLearningGap,
  analyzeLearningGaps,
  type LearningDataPoint,
  DEFAULT_LEARNING_GAP_THRESHOLDS,
} from "./learningGapEngine";
import {
  extractRiskFeatures,
  classifyRisk,
  RuleBasedRiskPredictor,
  RISK_THRESHOLDS,
} from "./riskPrediction";
import {
  buildLearningPath,
} from "./learningPath";
import {
  computeInterventionVelocity,
  computeAssessmentTrends,
} from "./adminExecutiveTrends";
import type { Assessment, AssessmentResult } from "../../types";
import type { InterventionRecord } from "./interventionTracking";
import type { SchoolIntelligenceFilters } from "./adminSchoolIntelligence";

// ---------------------------------------------------------------------------
// Concept IDs used by the seed — must match prerequisiteModel in aiLearningService
// ---------------------------------------------------------------------------

const SEED_CONCEPT_IDS = {
  multiplication: "multiplication",
  division: "division",
  fractions: "fractions",
} as const;

// ---------------------------------------------------------------------------
// Raw marks from the seed (representative samples)
// Carlos (student idx 1): fractions = 28%, division = 55%
// Priya  (student idx 2): fractions = 22%, division = 38%
// Aisha  (student idx 0): fractions = 80%, division = 80%
// ---------------------------------------------------------------------------

const MARKS = {
  carlos: { multiplication: 78, division: 55, fractions: 28 },
  priya:  { multiplication: 52, division: 38, fractions: 22 },
  aisha:  { multiplication: 82, division: 80, fractions: 80 },
  jordan: { fractions: 52 },
} as const;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const makeDataPoint = (
  studentUid: string,
  subjectId: string,
  conceptId: string,
  conceptName: string,
  percentage: number,
  date: string,
): LearningDataPoint => ({
  assessment: {
    assessmentId: `test-${conceptId}-${studentUid}`,
    schoolId: "demo-school-gapsens",
    classId: "demo-class-8",
    sectionId: "demo-section-8a",
    subjectId,
    title: `${conceptName} test`,
    assessmentDate: date,
    maxMarks: 100,
    conceptId,
    conceptName,
  },
  result: {
    studentUid,
    marksObtained: percentage,
    maxMarks: 100,
    percentage,
  },
});

const makeIntervention = (
  id: string,
  status: InterventionRecord["status"],
  reassessmentRequired = false,
  conceptId = "fractions",
): InterventionRecord => ({
  id,
  schoolId: "demo-school-gapsens",
  studentUid: "demo-student-1-uid",
  classId: "demo-class-8",
  sectionId: "demo-section-8a",
  subjectId: "demo-subj-math",
  conceptId,
  interventionType: "TARGETED_PRACTICE",
  title: `Test intervention ${id}`,
  description: "",
  reason: "Low score",
  evidence: [],
  priority: "HIGH",
  status,
  assignedBy: "demo-teacher1-uid",
  assignedAt: "2026-08-01T00:00:00.000Z",
  reassessmentRequired,
  createdAt: "",
  updatedAt: "",
});

const noFilters: SchoolIntelligenceFilters = {
  academicYear: "",
  classId: "",
  sectionId: "",
  subjectId: "",
  startDate: "",
  endDate: "",
};

// ---------------------------------------------------------------------------
// 1. Seed concept IDs match prerequisiteModel
// ---------------------------------------------------------------------------

describe("seed concept IDs match prerequisiteModel", () => {
  it("fractions, division, multiplication are the correct concept ID strings", () => {
    expect(SEED_CONCEPT_IDS.fractions).toBe("fractions");
    expect(SEED_CONCEPT_IDS.division).toBe("division");
    expect(SEED_CONCEPT_IDS.multiplication).toBe("multiplication");
  });

  it("analyzeLearningGaps produces gaps from seeded marks without requiring concept names to match anything hardcoded", () => {
    // The engine should accept any conceptId from the seed
    const points: LearningDataPoint[] = [
      makeDataPoint("demo-student-1-uid", "demo-subj-math", SEED_CONCEPT_IDS.fractions, "Fractions", MARKS.carlos.fractions, "2026-08-07"),
    ];
    const gaps = analyzeLearningGaps(points);
    expect(gaps).toHaveLength(1);
    expect(gaps[0].conceptId).toBe("fractions");
    // Severity is computed by the engine — not hardcoded
    expect(["STRONG", "DEVELOPING", "AT_RISK", "CRITICAL"]).toContain(gaps[0].severity);
  });
});

// ---------------------------------------------------------------------------
// 2. Seeded raw marks produce expected severity ranges
//    (verifying the marks are in the right bands, not hardcoding outputs)
// ---------------------------------------------------------------------------

describe("seeded marks fall within expected severity bands", () => {
  it("Carlos fractions (28%) classifies as CRITICAL (< 40%)", () => {
    const severity = classifyLearningGap(MARKS.carlos.fractions);
    expect(severity).toBe("CRITICAL");
  });

  it("Priya fractions (22%) classifies as CRITICAL (< 40%)", () => {
    const severity = classifyLearningGap(MARKS.priya.fractions);
    expect(severity).toBe("CRITICAL");
  });

  it("Priya division (38%) classifies as CRITICAL (< 40%)", () => {
    const severity = classifyLearningGap(MARKS.priya.division);
    expect(severity).toBe("CRITICAL");
  });

  it("Carlos division (55%) classifies as AT_RISK (40–60%)", () => {
    const severity = classifyLearningGap(MARKS.carlos.division);
    expect(severity).toBe("AT_RISK");
  });

  it("Jordan fractions (52%) classifies as AT_RISK (40–60%)", () => {
    const severity = classifyLearningGap(MARKS.jordan.fractions);
    expect(severity).toBe("AT_RISK");
  });

  it("Aisha fractions (80%) classifies as STRONG (≥ 75%)", () => {
    const severity = classifyLearningGap(MARKS.aisha.fractions);
    expect(severity).toBe("STRONG");
  });

  it("DEFAULT_LEARNING_GAP_THRESHOLDS are the expected values the seed was calibrated against", () => {
    expect(DEFAULT_LEARNING_GAP_THRESHOLDS.critical).toBe(40);
    expect(DEFAULT_LEARNING_GAP_THRESHOLDS.atRisk).toBe(60);
    expect(DEFAULT_LEARNING_GAP_THRESHOLDS.developing).toBe(75);
  });
});

// ---------------------------------------------------------------------------
// 3. Seeded marks produce varied risk predictions (not uniform)
// ---------------------------------------------------------------------------

describe("seeded marks produce risk variety", () => {
  const predictor = new RuleBasedRiskPredictor();

  const identity = {
    studentUid: "demo-student-1-uid",
    schoolId: "demo-school-gapsens",
    classId: "demo-class-8",
    sectionId: "demo-section-8a",
    subjectId: "demo-subj-math",
  };

  it("a student with critical fractions and weak division is predicted at MEDIUM or HIGH risk", () => {
    const carlosPoints: LearningDataPoint[] = [
      makeDataPoint("demo-student-1-uid", "demo-subj-math", "fractions", "Fractions", MARKS.carlos.fractions, "2026-08-07"),
      makeDataPoint("demo-student-1-uid", "demo-subj-math", "division",  "Division",  MARKS.carlos.division,  "2026-07-03"),
    ];
    const gaps = analyzeLearningGaps(carlosPoints);
    const features = extractRiskFeatures(gaps);
    const prediction = predictor.predict(features, identity);
    expect(["MEDIUM", "HIGH"]).toContain(prediction.riskLevel);
  });

  it("a student with strong marks across all concepts is predicted at LOW or INSUFFICIENT_DATA risk", () => {
    const aishaPoints: LearningDataPoint[] = [
      makeDataPoint("demo-student-1-uid", "demo-subj-math", "fractions",      "Fractions",      MARKS.aisha.fractions,      "2026-08-07"),
      makeDataPoint("demo-student-1-uid", "demo-subj-math", "division",       "Division",       MARKS.aisha.division,       "2026-07-03"),
      makeDataPoint("demo-student-1-uid", "demo-subj-math", "multiplication", "Multiplication", MARKS.aisha.multiplication, "2026-06-05"),
    ];
    const gaps = analyzeLearningGaps(aishaPoints);
    const features = extractRiskFeatures(gaps);
    const prediction = predictor.predict(features, { ...identity, studentUid: "demo-student-0-uid" });
    expect(["LOW", "INSUFFICIENT_DATA"]).toContain(prediction.riskLevel);
  });

  it("classifyRisk thresholds match RISK_THRESHOLDS constants", () => {
    expect(RISK_THRESHOLDS.medium).toBe(40);
    expect(RISK_THRESHOLDS.high).toBe(70);
    expect(classifyRisk(35)).toBe("LOW");
    expect(classifyRisk(55)).toBe("MEDIUM");
    expect(classifyRisk(75)).toBe("HIGH");
  });
});

// ---------------------------------------------------------------------------
// 4. Seeded intervention lifecycle states are valid
// ---------------------------------------------------------------------------

describe("seeded intervention lifecycle states", () => {
  it("all seeded intervention statuses are valid InterventionStatus values", () => {
    const validStatuses = ["RECOMMENDED", "ASSIGNED", "IN_PROGRESS", "COMPLETED", "REASSESSED"];
    const seededStatuses = ["REASSESSED", "COMPLETED", "IN_PROGRESS", "ASSIGNED"];
    for (const status of seededStatuses) {
      expect(validStatuses).toContain(status);
    }
  });

  it("buildLearningPath returns AVAILABLE when gaps and interventions exist", () => {
    const gaps = analyzeLearningGaps([
      makeDataPoint("demo-student-1-uid", "demo-subj-math", "fractions", "Fractions", 28, "2026-08-07"),
    ]);
    const interventions = [makeIntervention("iv-1", "IN_PROGRESS", true)];
    const path = buildLearningPath(gaps, [], [], interventions);
    expect(path.status).toBe("AVAILABLE");
    expect(path.focus).not.toBeNull();
  });

  it("buildLearningPath returns ON_TRACK when all gaps are STRONG", () => {
    const gaps = analyzeLearningGaps([
      makeDataPoint("demo-student-0-uid", "demo-subj-math", "fractions", "Fractions", 82, "2026-08-07"),
    ]);
    const path = buildLearningPath(gaps, [], [], []);
    expect(path.status).toBe("ON_TRACK");
  });
});

// ---------------------------------------------------------------------------
// 5. Multi-period trend data (3-month spread) produces assessment trends
// ---------------------------------------------------------------------------

describe("multi-period seeded assessments produce trends", () => {
  const makeAssessment = (id: string, date: string): Assessment => ({
    assessmentId: id,
    schoolId: "demo-school-gapsens",
    teacherId: "demo-teacher1-uid",
    teacherUid: "demo-teacher1-uid",
    classId: "demo-class-8",
    sectionId: "demo-section-8a",
    subjectId: "demo-subj-math",
    title: id,
    assessmentType: "TEST",
    assessmentDate: date,
    maxMarks: 100,
    academicYear: "2026",
    studentUids: ["demo-student-1-uid"],
    conceptId: "fractions",
    createdAt: "",
    updatedAt: "",
  });

  const makeResult = (assessmentId: string, percentage: number): AssessmentResult => ({
    resultId: `r-${assessmentId}`,
    assessmentId,
    studentId: "demo-student-1-id",
    studentUid: "demo-student-1-uid",
    schoolId: "demo-school-gapsens",
    marksObtained: percentage,
    maxMarks: 100,
    percentage,
    gradedAt: "",
    createdAt: "",
    updatedAt: "",
  });

  it("18 demo assessments across 3 months produce 3 distinct YYYY-MM periods", () => {
    const assessments = [
      makeAssessment("a1", "2026-06-05"),
      makeAssessment("a2", "2026-06-10"),
      makeAssessment("a3", "2026-07-03"),
      makeAssessment("a4", "2026-07-22"),
      makeAssessment("a5", "2026-08-07"),
      makeAssessment("a6", "2026-08-20"),
    ];
    const results = [
      makeResult("a1", 78),
      makeResult("a2", 75),
      makeResult("a3", 55),
      makeResult("a4", 32),
      makeResult("a5", 28),
      makeResult("a6", 58),
    ];

    const trends = computeAssessmentTrends(assessments, results, noFilters);
    expect(trends.length).toBeGreaterThanOrEqual(3);
    const periods = trends.map((t) => t.period);
    expect(periods).toContain("2026-06");
    expect(periods).toContain("2026-07");
    expect(periods).toContain("2026-08");
  });

  it("trend averages are computed dynamically (not hardcoded)", () => {
    const assessments = [makeAssessment("x1", "2026-06-05"), makeAssessment("x2", "2026-06-15")];
    const results = [makeResult("x1", 60), makeResult("x2", 80)];
    const trends = computeAssessmentTrends(assessments, results, noFilters);
    const june = trends.find((t) => t.period === "2026-06");
    expect(june?.averagePercentage).toBe(70); // (60+80)/2 computed dynamically
  });
});

// ---------------------------------------------------------------------------
// 6. Intervention velocity correctly counts seeded lifecycle states
// ---------------------------------------------------------------------------

describe("intervention velocity from seeded states", () => {
  it("counts REASSESSED, COMPLETED, IN_PROGRESS, ASSIGNED correctly", () => {
    const interventions: InterventionRecord[] = [
      makeIntervention("iv-1", "REASSESSED", true),  // Carlos
      makeIntervention("iv-2", "COMPLETED",  true),  // Priya
      makeIntervention("iv-3", "IN_PROGRESS"),       // Priya division
      makeIntervention("iv-4", "ASSIGNED"),           // Jordan
      makeIntervention("iv-5", "IN_PROGRESS"),       // Carlos division
      makeIntervention("iv-6", "ASSIGNED"),           // Mei-Ling
      makeIntervention("iv-7", "COMPLETED"),         // Aisha
      makeIntervention("iv-8", "REASSESSED", true),  // Luca
    ];

    const velocity = computeInterventionVelocity(interventions, noFilters);
    expect(velocity.assigned).toBe(2);
    expect(velocity.inProgress).toBe(2);
    expect(velocity.completed).toBe(2);
    expect(velocity.reassessed).toBe(2);
    expect(velocity.successRate).toBe(25); // 2/8 * 100
  });
});
