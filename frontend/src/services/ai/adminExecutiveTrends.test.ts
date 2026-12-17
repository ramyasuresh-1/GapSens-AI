import { describe, expect, it } from "vitest";
import {
  computeAssessmentTrends,
  computeInterventionVelocity,
  computeRiskDistribution,
  computeSubjectBreakdown,
} from "./adminExecutiveTrends";
import type { Assessment, AssessmentResult } from "../../types";
import type { LearningGapRecord } from "./learningGapEngine";
import type { InterventionRecord } from "./interventionTracking";
import type { SchoolIntelligenceFilters } from "./adminSchoolIntelligence";

// ---------------------------------------------------------------------------
// Shared fixtures
// ---------------------------------------------------------------------------

const baseFilters: SchoolIntelligenceFilters = {
  academicYear: "2026",
  classId: "classA",
  sectionId: "sectionA",
  subjectId: "",
  startDate: "",
  endDate: "",
};

const noFilters: SchoolIntelligenceFilters = {
  academicYear: "",
  classId: "",
  sectionId: "",
  subjectId: "",
  startDate: "",
  endDate: "",
};

const makeAssessment = (
  id: string,
  subjectId: string,
  date = "2026-08-10",
  classId = "classA",
  sectionId = "sectionA",
): Assessment => ({
  assessmentId: id,
  schoolId: "schoolA",
  teacherId: "teacherA",
  teacherUid: "teacherA",
  classId,
  sectionId,
  subjectId,
  title: id,
  assessmentType: "TEST",
  assessmentDate: date,
  maxMarks: 100,
  academicYear: "2026",
  studentUids: ["studentA"],
  createdAt: "",
  updatedAt: "",
});

const makeResult = (
  id: string,
  assessmentId: string,
  percentage: number,
  studentUid = "studentA",
): AssessmentResult => ({
  resultId: id,
  assessmentId,
  studentId: studentUid,
  studentUid,
  schoolId: "schoolA",
  marksObtained: percentage,
  maxMarks: 100,
  percentage,
  gradedAt: "",
  createdAt: "",
  updatedAt: "",
});

const makeGap = (
  studentUid: string,
  subjectId: string,
  severity: LearningGapRecord["severity"] = "CRITICAL",
): LearningGapRecord => ({
  studentUid,
  schoolId: "schoolA",
  classId: "classA",
  sectionId: "sectionA",
  subjectId,
  conceptId: "fractions",
  conceptName: "Fractions",
  performanceScore: severity === "STRONG" ? 82 : 36,
  severity,
  evidence: ["Latest assessment: 36%"],
  assessmentCount: 2,
  recentPerformance: 36,
  historicalPerformance: 40,
  attendancePercentage: null,
  possibleContributingPrerequisites: [],
  strongPrerequisites: [],
  generatedAt: "",
});

const makeIntervention = (
  id: string,
  status: InterventionRecord["status"],
  subjectId = "math",
): InterventionRecord => ({
  id,
  schoolId: "schoolA",
  studentUid: "studentA",
  classId: "classA",
  sectionId: "sectionA",
  subjectId,
  conceptId: "fractions",
  interventionType: "TARGETED_PRACTICE",
  title: "Practice Fractions",
  description: "Extra practice",
  reason: "Low score",
  evidence: [],
  priority: "HIGH",
  status,
  assignedBy: "teacherA",
  assignedAt: "",
  reassessmentRequired: false,
  createdAt: "",
  updatedAt: "",
});

// ---------------------------------------------------------------------------
// computeSubjectBreakdown
// ---------------------------------------------------------------------------

describe("computeSubjectBreakdown", () => {
  it("produces one row per unique subject with correct aggregates", () => {
    const assessments = [
      makeAssessment("a1", "math"),
      makeAssessment("a2", "science"),
      // out-of-scope — different class
      makeAssessment("a3", "math", "2026-08-10", "classB", "sectionA"),
    ];
    const results = [
      makeResult("r1", "a1", 60),
      makeResult("r2", "a2", 80),
    ];
    const gaps = [makeGap("studentA", "math"), makeGap("studentB", "math")];
    const interventions = [makeIntervention("i1", "IN_PROGRESS", "math")];

    const rows = computeSubjectBreakdown(assessments, results, gaps, interventions, baseFilters);

    expect(rows).toHaveLength(2);

    const math = rows.find((r) => r.subjectId === "math");
    expect(math).toBeDefined();
    expect(math?.assessmentCount).toBe(1);
    expect(math?.academicAverage).toBe(60);
    expect(math?.gapCount).toBe(2);
    expect(math?.criticalGapCount).toBe(2);
    expect(math?.activeInterventions).toBe(1);
    expect(math?.reassessmentCount).toBe(0);

    const science = rows.find((r) => r.subjectId === "science");
    expect(science?.academicAverage).toBe(80);
    expect(science?.gapCount).toBe(0);
  });

  it("counts reassessed interventions separately from active ones", () => {
    const assessments = [makeAssessment("a1", "math")];
    const interventions = [
      makeIntervention("i1", "ASSIGNED", "math"),
      makeIntervention("i2", "REASSESSED", "math"),
    ];

    const rows = computeSubjectBreakdown(assessments, [], [], interventions, baseFilters);
    const math = rows.find((r) => r.subjectId === "math");

    expect(math?.activeInterventions).toBe(1); // only ASSIGNED counts
    expect(math?.reassessmentCount).toBe(1);
  });

  it("returns empty array when no assessments match filters", () => {
    expect(computeSubjectBreakdown([], [], [], [], baseFilters)).toEqual([]);
  });

  it("returns null academicAverage when no results exist for a subject", () => {
    const rows = computeSubjectBreakdown(
      [makeAssessment("a1", "math")],
      [], // no results
      [],
      [],
      baseFilters,
    );
    expect(rows[0].academicAverage).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// computeRiskDistribution
// ---------------------------------------------------------------------------

describe("computeRiskDistribution", () => {
  it("buckets unique student-subject identities by predicted risk level", () => {
    // studentA has multiple CRITICAL gaps → HIGH or MEDIUM risk
    const gaps = [
      makeGap("studentA", "math", "CRITICAL"),
      makeGap("studentA", "math", "AT_RISK"),
      makeGap("studentB", "math", "STRONG"),
    ];

    const dist = computeRiskDistribution(gaps, noFilters);

    expect(dist.total).toBe(2); // two unique student-subject pairs
    expect(dist.highCount + dist.mediumCount + dist.lowCount + dist.insufficientCount).toBe(2);
  });

  it("returns all-zero distribution when gaps array is empty", () => {
    expect(computeRiskDistribution([], baseFilters)).toEqual({
      highCount: 0,
      mediumCount: 0,
      lowCount: 0,
      insufficientCount: 0,
      total: 0,
    });
  });

  it("respects classId and sectionId filters", () => {
    const gaps = [
      makeGap("studentA", "math", "CRITICAL"),
      // gap from a different class — should be excluded
      { ...makeGap("studentB", "math", "CRITICAL"), classId: "classB" },
    ];

    const dist = computeRiskDistribution(gaps, baseFilters);
    expect(dist.total).toBe(1); // only studentA in classA/sectionA
  });
});

// ---------------------------------------------------------------------------
// computeAssessmentTrends
// ---------------------------------------------------------------------------

describe("computeAssessmentTrends", () => {
  it("groups results by YYYY-MM period in chronological order", () => {
    const assessments = [
      makeAssessment("aug1", "math", "2026-08-10"),
      makeAssessment("aug2", "math", "2026-08-25"),
      makeAssessment("sep1", "math", "2026-09-05"),
    ];
    const results = [
      makeResult("r1", "aug1", 60),
      makeResult("r2", "aug2", 80),
      makeResult("r3", "sep1", 70),
    ];

    const trends = computeAssessmentTrends(assessments, results, baseFilters);

    expect(trends).toHaveLength(2);
    expect(trends[0].period).toBe("2026-08");
    expect(trends[0].count).toBe(2);
    expect(trends[0].averagePercentage).toBe(70); // (60 + 80) / 2
    expect(trends[1].period).toBe("2026-09");
    expect(trends[1].count).toBe(1);
    expect(trends[1].averagePercentage).toBe(70);
  });

  it("returns null averagePercentage when no results exist for a period", () => {
    const assessments = [makeAssessment("a1", "math", "2026-08-10")];
    const trends = computeAssessmentTrends(assessments, [], baseFilters);

    expect(trends).toHaveLength(1);
    expect(trends[0].averagePercentage).toBeNull();
  });

  it("returns empty array when no assessments match filters", () => {
    expect(computeAssessmentTrends([], [], baseFilters)).toEqual([]);
  });

  it("excludes out-of-scope assessments from period grouping", () => {
    const inScope = makeAssessment("a1", "math", "2026-08-10");
    const outOfScope = makeAssessment("a2", "math", "2026-09-05", "classB", "sectionA");
    const results = [makeResult("r1", "a1", 75), makeResult("r2", "a2", 50)];

    const trends = computeAssessmentTrends([inScope, outOfScope], results, baseFilters);
    expect(trends).toHaveLength(1);
    expect(trends[0].period).toBe("2026-08");
  });
});

// ---------------------------------------------------------------------------
// computeInterventionVelocity
// ---------------------------------------------------------------------------

describe("computeInterventionVelocity", () => {
  it("counts interventions by status and computes successRate", () => {
    const interventions = [
      makeIntervention("i1", "ASSIGNED"),
      makeIntervention("i2", "IN_PROGRESS"),
      makeIntervention("i3", "COMPLETED"),
      makeIntervention("i4", "REASSESSED"),
      makeIntervention("i5", "REASSESSED"),
    ];

    const v = computeInterventionVelocity(interventions, noFilters);

    expect(v.assigned).toBe(1);
    expect(v.inProgress).toBe(1);
    expect(v.completed).toBe(1);
    expect(v.reassessed).toBe(2);
    expect(v.successRate).toBe(40); // 2/5 * 100
  });

  it("returns null successRate when no interventions exist", () => {
    const v = computeInterventionVelocity([], baseFilters);
    expect(v.successRate).toBeNull();
    expect(v.assigned + v.inProgress + v.completed + v.reassessed).toBe(0);
  });

  it("respects subjectId filter", () => {
    const interventions = [
      makeIntervention("i1", "REASSESSED", "math"),
      makeIntervention("i2", "ASSIGNED", "science"),
    ];
    const v = computeInterventionVelocity(interventions, { ...noFilters, subjectId: "math" });

    expect(v.reassessed).toBe(1);
    expect(v.assigned).toBe(0);
    expect(v.successRate).toBe(100);
  });

  it("counts RECOMMENDED status interventions as zero (not a tracked velocity stage)", () => {
    const interventions = [makeIntervention("i1", "RECOMMENDED")];
    const v = computeInterventionVelocity(interventions, noFilters);
    // RECOMMENDED is not one of the four tracked statuses
    expect(v.assigned + v.inProgress + v.completed + v.reassessed).toBe(0);
    expect(v.successRate).toBeNull();
  });
});
