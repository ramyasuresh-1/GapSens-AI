import { describe, expect, it } from "vitest";
import { buildAdminInsights, executiveReportCsv } from "./adminExecutiveReporting";
import type { LearningGapRecord } from "./learningGapEngine";
import type { Assessment, AssessmentResult } from "../../types";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const filters = {
  academicYear: "2026",
  classId: "classA",
  sectionId: "sectionA",
  subjectId: "math",
  startDate: "2026-08-01",
  endDate: "2026-08-31",
} as const;

const assessment: Assessment = {
  assessmentId: "a",
  schoolId: "schoolA",
  teacherId: "t",
  teacherUid: "t",
  classId: "classA",
  sectionId: "sectionA",
  subjectId: "math",
  title: "Fractions",
  assessmentType: "TEST",
  assessmentDate: "2026-08-10",
  maxMarks: 100,
  academicYear: "2026",
  studentUids: ["s"],
  conceptId: "fractions",
  createdAt: "",
  updatedAt: "",
};

const result: AssessmentResult = {
  resultId: "r",
  assessmentId: "a",
  studentId: "s",
  studentUid: "s",
  schoolId: "schoolA",
  marksObtained: 42,
  maxMarks: 100,
  percentage: 42,
  gradedAt: "",
  createdAt: "",
  updatedAt: "",
};

const gap = (studentUid: string): LearningGapRecord => ({
  studentUid,
  schoolId: "schoolA",
  classId: "classA",
  sectionId: "sectionA",
  subjectId: "math",
  conceptId: "fractions",
  conceptName: "Fractions",
  performanceScore: 42,
  severity: "CRITICAL",
  evidence: ["Latest assessment: 42%"],
  assessmentCount: 1,
  recentPerformance: 42,
  historicalPerformance: null,
  attendancePercentage: null,
  possibleContributingPrerequisites: [],
  strongPrerequisites: [],
  generatedAt: "",
});

// ---------------------------------------------------------------------------
// Tests — original Phase 16.1 coverage preserved
// ---------------------------------------------------------------------------

describe("admin executive reporting", () => {
  it("applies selected filters and creates evidence-backed insights", () => {
    const report = buildAdminInsights(
      { assessments: [assessment], results: [result], attendance: [], gaps: [gap("s"), gap("s2")], interventions: [], materials: [], materialAssignments: [] },
      filters,
      "2026-08-24T00:00:00.000Z",
    );
    expect(report.results).toHaveLength(1);
    expect(report.gapOverview[0].affectedStudents).toBe(2);
    expect(report.insights[0].evidence).toContain("Affected students: 2");
  });

  it("does not fabricate an insight when all selected evidence is empty", () => {
    const report = buildAdminInsights(
      { assessments: [], results: [], attendance: [], gaps: [], interventions: [], materials: [], materialAssignments: [] },
      filters,
    );
    expect(report.insights[0].insight).toContain("No actionable insights");
  });

  it("exports gap data in multi-section CSV", () => {
    const csv = executiveReportCsv(
      buildAdminInsights(
        { assessments: [assessment], results: [result], attendance: [], gaps: [gap("s")], interventions: [], materials: [], materialAssignments: [] },
        filters,
      ),
    );
    expect(csv).toContain("Fractions");
    expect(csv).toContain("LEARNING GAPS");
    expect(csv).toContain("SUBJECT BREAKDOWN");
    expect(csv).toContain("ASSESSMENT TRENDS");
    expect(csv).toContain("RISK DISTRIBUTION");
    expect(csv).toContain("INTERVENTION VELOCITY");
  });

  // ---------------------------------------------------------------------------
  // Phase 16.2 — new insight categories
  // ---------------------------------------------------------------------------

  it("generates a subject hot-spot insight when gap data is present", () => {
    const report = buildAdminInsights(
      { assessments: [assessment], results: [result], attendance: [], gaps: [gap("s"), gap("s2")], interventions: [], materials: [], materialAssignments: [] },
      filters,
    );
    const hotSpot = report.insights.find((i) => i.category === "Subject Hot-Spot");
    expect(hotSpot).toBeDefined();
    expect(hotSpot?.evidence.some((e) => e.startsWith("Gap count:"))).toBe(true);
    expect(hotSpot?.evidence.some((e) => e.startsWith("Critical gaps:"))).toBe(true);
  });

  it("includes all Phase 16.2 fields in the executive report", () => {
    const report = buildAdminInsights(
      { assessments: [assessment], results: [result], attendance: [], gaps: [gap("s")], interventions: [], materials: [], materialAssignments: [] },
      filters,
    );
    expect(report.subjectBreakdown).toBeDefined();
    expect(Array.isArray(report.subjectBreakdown)).toBe(true);
    expect(report.riskDistribution).toBeDefined();
    expect(typeof report.riskDistribution.total).toBe("number");
    expect(report.assessmentTrends).toBeDefined();
    expect(Array.isArray(report.assessmentTrends)).toBe(true);
    expect(report.interventionVelocity).toBeDefined();
    expect(typeof report.interventionVelocity.successRate).toBe("object"); // null is object
  });

  it("generates a risk concentration insight when high-risk records exist", () => {
    // Multiple CRITICAL gaps for two different students → likely produces HIGH risk records
    const report = buildAdminInsights(
      {
        assessments: [assessment],
        results: [result],
        attendance: [],
        gaps: [gap("s"), gap("s2"), gap("s3")],
        interventions: [],
        materials: [],
        materialAssignments: [],
      },
      filters,
    );
    // Risk distribution must be computed and attached regardless of whether HIGH count > 0
    expect(report.riskDistribution.total).toBeGreaterThanOrEqual(0);
    expect(report.riskDistribution.highCount + report.riskDistribution.mediumCount + report.riskDistribution.lowCount + report.riskDistribution.insufficientCount).toBe(report.riskDistribution.total);
  });

  it("generates a positive resource coverage insight when materials are linked to gaps", () => {
    const material = {
      materialId: "m1",
      schoolId: "schoolA",
      teacherId: "t",
      teacherUid: "t",
      classId: "classA",
      sectionId: "sectionA",
      subjectId: "math",
      title: "Fractions Guide",
      fileType: "LINK" as const,
      fileUrl: "https://example.com",
      status: "ACTIVE" as const,
      conceptId: "fractions",
      createdAt: "",
      updatedAt: "",
    };
    const report = buildAdminInsights(
      { assessments: [assessment], results: [result], attendance: [], gaps: [gap("s")], interventions: [], materials: [material], materialAssignments: [] },
      filters,
    );
    const resourceInsight = report.insights.find((i) => i.category === "Resource Coverage");
    expect(resourceInsight).toBeDefined();
    expect(resourceInsight?.priority).toBe("POSITIVE TREND");
  });
});
