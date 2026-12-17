import { describe, expect, it } from "vitest";
import {
  computeAdminAlerts,
  computeStudentAlerts,
  computeTeacherAlerts,
} from "./alertService";
import type { AttentionRow } from "./learningControlCenter";
import type { InterventionRecord } from "./interventionTracking";
import type { LearningGapRecord } from "./learningGapEngine";
import type { RiskPrediction } from "./riskPrediction";
import type { LearningPath } from "./learningPath";
import type { MaterialAssignment } from "../../types";
import type { InterventionProgress } from "./interventionProgress";
import type { ExecutiveReport } from "./adminExecutiveReporting";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const makeGap = (
  studentUid: string,
  conceptId: string,
  severity: LearningGapRecord["severity"] = "CRITICAL",
): LearningGapRecord => ({
  studentUid,
  schoolId: "schoolA",
  classId: "classA",
  sectionId: "sectionA",
  subjectId: "math",
  conceptId,
  conceptName: conceptId,
  performanceScore: severity === "STRONG" ? 82 : 35,
  severity,
  evidence: ["Latest assessment: 35%"],
  assessmentCount: 2,
  recentPerformance: 35,
  historicalPerformance: 40,
  attendancePercentage: null,
  possibleContributingPrerequisites: [],
  strongPrerequisites: [],
  generatedAt: "",
});

const makeRisk = (
  studentUid: string,
  riskLevel: RiskPrediction["riskLevel"] = "HIGH",
): RiskPrediction => ({
  studentUid,
  schoolId: "schoolA",
  classId: "classA",
  sectionId: "sectionA",
  subjectId: "math",
  riskScore: riskLevel === "HIGH" ? 80 : 30,
  baseValue: 50,
  riskLevel,
  features: {
    assessmentAverage: 35,
    recentAverage: 35,
    historicalAverage: 40,
    criticalGapCount: 1,
    atRiskGapCount: 0,
    weakPrerequisiteCount: 0,
    attendancePercentage: null,
    assessmentConsistency: null,
    completedAssessmentCount: 2,
  },
  shapValues: [],
  explanation: ["Critical gaps increase predicted risk."],
  generatedAt: "",
});

const makeRow = (
  studentUid: string,
  severity: LearningGapRecord["severity"] = "CRITICAL",
  riskLevel: RiskPrediction["riskLevel"] = "HIGH",
  conceptId = "fractions",
): AttentionRow => ({
  studentUid,
  classId: "classA",
  sectionId: "sectionA",
  subjectId: "math",
  gap: makeGap(studentUid, conceptId, severity),
  risk: makeRisk(studentUid, riskLevel),
});

const makeIntervention = (
  id: string,
  status: InterventionRecord["status"],
  reassessmentRequired = false,
): InterventionRecord => ({
  id,
  schoolId: "schoolA",
  studentUid: "studentA",
  classId: "classA",
  sectionId: "sectionA",
  subjectId: "math",
  conceptId: "fractions",
  interventionType: "TARGETED_PRACTICE",
  title: `Intervention ${id}`,
  description: "Practice",
  reason: "Low score on fractions",
  evidence: [],
  priority: "HIGH",
  status,
  assignedBy: "teacherA",
  assignedAt: "",
  reassessmentRequired,
  createdAt: "",
  updatedAt: "",
});

const emptyPath: LearningPath = {
  status: "INSUFFICIENT_DATA",
  focus: null,
  currentGoal: null,
  steps: [],
  recommendations: [],
  completedActivities: 0,
  activeInterventions: 0,
  completedMaterials: 0,
  reassessmentStatus: "NONE",
};

const makeMaterialAssignment = (
  status: MaterialAssignment["status"],
): MaterialAssignment => ({
  materialAssignmentId: "ma1",
  materialId: "m1",
  schoolId: "schoolA",
  studentUid: "studentA",
  classId: "classA",
  sectionId: "sectionA",
  subjectId: "math",
  assignedBy: "teacherA",
  assignedAt: "",
  status,
  createdAt: "",
  updatedAt: "",
});

const emptyReport: ExecutiveReport = {
  filters: { academicYear: "", classId: "", sectionId: "", subjectId: "", startDate: "", endDate: "" },
  assessments: [],
  results: [],
  attendance: [],
  gaps: [],
  interventions: [],
  materials: [],
  materialAssignments: [],
  classOverview: [],
  gapOverview: [],
  resources: { available: 0, published: 0, linkedToGaps: 0, assigned: 0, completed: 0 },
  subjectBreakdown: [],
  riskDistribution: { highCount: 0, mediumCount: 0, lowCount: 0, insufficientCount: 0, total: 0 },
  assessmentTrends: [],
  interventionVelocity: { assigned: 0, inProgress: 0, completed: 0, reassessed: 0, successRate: null },
  insights: [],
  generatedAt: "2026-08-24T00:00:00.000Z",
};

// ---------------------------------------------------------------------------
// computeTeacherAlerts
// ---------------------------------------------------------------------------

describe("computeTeacherAlerts", () => {
  it("generates a HIGH_RISK_STUDENT alert for each unique high-risk student-subject", () => {
    const rows = [
      makeRow("s1", "CRITICAL", "HIGH"),
      makeRow("s2", "CRITICAL", "HIGH"),
    ];
    const alerts = computeTeacherAlerts(rows, [], new Map(), "2026-08-24T00:00:00.000Z");
    const riskAlerts = alerts.filter((a) => a.category === "HIGH_RISK_STUDENT");
    expect(riskAlerts).toHaveLength(2);
    expect(riskAlerts[0].severity).toBe("HIGH");
    expect(riskAlerts[0].href).toBe("/teacher/risk-analysis");
  });

  it("does not produce HIGH_RISK_STUDENT alert when no HIGH risk rows exist", () => {
    const rows = [makeRow("s1", "CRITICAL", "MEDIUM")];
    const alerts = computeTeacherAlerts(rows, [], new Map(), "2026-08-24T00:00:00.000Z");
    expect(alerts.filter((a) => a.category === "HIGH_RISK_STUDENT")).toHaveLength(0);
  });

  it("deduplicates LEARNING_GAP alerts per concept×class×section (not per student)", () => {
    const rows = [
      makeRow("s1", "CRITICAL", "HIGH", "fractions"),
      makeRow("s2", "CRITICAL", "MEDIUM", "fractions"),
      makeRow("s3", "CRITICAL", "LOW", "fractions"),
    ];
    const alerts = computeTeacherAlerts(rows, [], new Map(), "2026-08-24T00:00:00.000Z");
    const gapAlerts = alerts.filter((a) => a.category === "LEARNING_GAP");
    expect(gapAlerts).toHaveLength(1);
    expect(gapAlerts[0].severity).toBe("CRITICAL");
    expect(gapAlerts[0].evidence.some((e) => e.includes("3"))).toBe(true);
  });

  it("generates an INTERVENTION_DUE alert for ASSIGNED interventions", () => {
    const interventions = [makeIntervention("i1", "ASSIGNED"), makeIntervention("i2", "ASSIGNED")];
    const alerts = computeTeacherAlerts([], interventions, new Map(), "2026-08-24T00:00:00.000Z");
    const due = alerts.filter((a) => a.category === "INTERVENTION_DUE");
    expect(due).toHaveLength(1);
    expect(due[0].evidence.some((e) => e.includes("2"))).toBe(true);
  });

  it("generates a REASSESSMENT_READY alert when completed reassessment-required interventions exist", () => {
    const alerts = computeTeacherAlerts(
      [],
      [makeIntervention("i1", "COMPLETED", true)],
      new Map(),
      "2026-08-24T00:00:00.000Z",
    );
    const ready = alerts.filter((a) => a.category === "REASSESSMENT_READY");
    expect(ready).toHaveLength(1);
    expect(ready[0].href).toBe("/teacher/intervention-progress");
  });

  it("generates a PROGRESS_UPDATE INFO alert when improvement is recorded", () => {
    const progress: InterventionProgress = {
      status: "ANALYZED",
      baselinePercentage: 40,
      reassessmentPercentage: 75,
      improvementPoints: 35,
      outcome: "IMPROVED",
    };
    const alerts = computeTeacherAlerts(
      [],
      [],
      new Map([["i1", progress]]),
      "2026-08-24T00:00:00.000Z",
    );
    const update = alerts.filter((a) => a.category === "PROGRESS_UPDATE");
    expect(update).toHaveLength(1);
    expect(update[0].severity).toBe("INFO");
  });

  it("returns empty array when there is no actionable data", () => {
    expect(computeTeacherAlerts([], [], new Map(), "2026-08-24T00:00:00.000Z")).toHaveLength(0);
  });

  it("does not generate INTERVENTION_DUE when all interventions are COMPLETED or REASSESSED", () => {
    const interventions = [
      makeIntervention("i1", "COMPLETED"),
      makeIntervention("i2", "REASSESSED"),
    ];
    const alerts = computeTeacherAlerts([], interventions, new Map(), "2026-08-24T00:00:00.000Z");
    expect(alerts.filter((a) => a.category === "INTERVENTION_DUE")).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// computeStudentAlerts
// ---------------------------------------------------------------------------

describe("computeStudentAlerts", () => {
  it("generates a LEARNING_PLAN_REMINDER when path has an active focus step", () => {
    const path: LearningPath = {
      ...emptyPath,
      status: "AVAILABLE",
      focus: {
        id: "step-fractions",
        title: "Fractions foundations",
        conceptId: "fractions",
        conceptName: "Fractions",
        status: "CURRENT",
        estimatedMinutes: 20,
        difficulty: "CORE",
        reason: "Your fractions evidence suggests this is the next step.",
      },
      recommendations: [],
    };
    const alerts = computeStudentAlerts(path, [], [], "2026-08-24T00:00:00.000Z");
    const reminder = alerts.filter((a) => a.category === "LEARNING_PLAN_REMINDER");
    expect(reminder).toHaveLength(1);
    expect(reminder[0].href).toBe("/student/learning-path");
  });

  it("generates HIGH severity INTERVENTION_DUE for newly ASSIGNED interventions", () => {
    const alerts = computeStudentAlerts(
      emptyPath,
      [makeIntervention("i1", "ASSIGNED")],
      [],
      "2026-08-24T00:00:00.000Z",
    );
    const assigned = alerts.filter(
      (a) => a.category === "INTERVENTION_DUE" && a.id.includes("assigned"),
    );
    expect(assigned).toHaveLength(1);
    expect(assigned[0].severity).toBe("HIGH");
  });

  it("generates MEDIUM severity INTERVENTION_DUE for IN_PROGRESS interventions", () => {
    const alerts = computeStudentAlerts(
      emptyPath,
      [makeIntervention("i1", "IN_PROGRESS")],
      [],
      "2026-08-24T00:00:00.000Z",
    );
    const inProgress = alerts.filter(
      (a) => a.category === "INTERVENTION_DUE" && a.id.includes("in-progress"),
    );
    expect(inProgress).toHaveLength(1);
    expect(inProgress[0].severity).toBe("MEDIUM");
  });

  it("generates a REASSESSMENT_READY alert when a completed reassessment-required intervention exists", () => {
    const alerts = computeStudentAlerts(
      emptyPath,
      [makeIntervention("i1", "COMPLETED", true)],
      [],
      "2026-08-24T00:00:00.000Z",
    );
    const ready = alerts.filter((a) => a.category === "REASSESSMENT_READY");
    expect(ready).toHaveLength(1);
    expect(ready[0].href).toBe("/student/progress");
  });

  it("generates a PROGRESS_UPDATE alert for completed material assignments", () => {
    const alerts = computeStudentAlerts(
      emptyPath,
      [],
      [makeMaterialAssignment("COMPLETED"), makeMaterialAssignment("COMPLETED")],
      "2026-08-24T00:00:00.000Z",
    );
    const progress = alerts.filter((a) => a.category === "PROGRESS_UPDATE");
    expect(progress).toHaveLength(1);
    expect(progress[0].evidence.some((e) => e.includes("2"))).toBe(true);
  });

  it("returns empty array when student has no active learning data", () => {
    expect(
      computeStudentAlerts(emptyPath, [], [], "2026-08-24T00:00:00.000Z"),
    ).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// computeAdminAlerts
// ---------------------------------------------------------------------------

describe("computeAdminAlerts", () => {
  it("generates SCHOOL_RISK alert when high-risk records exist", () => {
    const report: ExecutiveReport = {
      ...emptyReport,
      riskDistribution: { highCount: 4, mediumCount: 2, lowCount: 1, insufficientCount: 0, total: 7 },
    };
    const alerts = computeAdminAlerts(report, "2026-08-24T00:00:00.000Z");
    const risk = alerts.filter((a) => a.category === "SCHOOL_RISK");
    expect(risk).toHaveLength(1);
    expect(risk[0].evidence.some((e) => e.startsWith("HIGH:"))).toBe(true);
  });

  it("sets SCHOOL_RISK severity to HIGH when >= 30% are high-risk", () => {
    const report: ExecutiveReport = {
      ...emptyReport,
      riskDistribution: { highCount: 3, mediumCount: 1, lowCount: 1, insufficientCount: 0, total: 5 },
    };
    const alerts = computeAdminAlerts(report, "2026-08-24T00:00:00.000Z");
    expect(alerts.find((a) => a.category === "SCHOOL_RISK")?.severity).toBe("HIGH");
  });

  it("generates CLASS_ATTENTION alert for classes with gaps, severity HIGH when >= 5 gaps", () => {
    const report: ExecutiveReport = {
      ...emptyReport,
      classOverview: [
        {
          classId: "classA",
          sectionId: "sectionA",
          assessmentCount: 10,
          academicPercentage: 55,
          attendancePercentage: 80,
          gapCount: 6,
          activeInterventions: 2,
        },
      ],
    };
    const alerts = computeAdminAlerts(report, "2026-08-24T00:00:00.000Z");
    const cls = alerts.filter((a) => a.category === "CLASS_ATTENTION");
    expect(cls).toHaveLength(1);
    expect(cls[0].severity).toBe("HIGH");
  });

  it("generates LEARNING_TREND alert for subject hot-spots with critical gaps", () => {
    const report: ExecutiveReport = {
      ...emptyReport,
      subjectBreakdown: [
        {
          subjectId: "math",
          assessmentCount: 5,
          academicAverage: 45,
          gapCount: 8,
          criticalGapCount: 5,
          activeInterventions: 3,
          reassessmentCount: 1,
        },
      ],
    };
    const alerts = computeAdminAlerts(report, "2026-08-24T00:00:00.000Z");
    const trend = alerts.filter(
      (a) => a.category === "LEARNING_TREND" && a.id.includes("subject-hotspot"),
    );
    expect(trend).toHaveLength(1);
    expect(trend[0].severity).toBe("HIGH");
  });

  it("generates INTERVENTION_OUTCOME INFO alert when reassessments are recorded", () => {
    const report: ExecutiveReport = {
      ...emptyReport,
      interventionVelocity: {
        assigned: 2,
        inProgress: 1,
        completed: 1,
        reassessed: 3,
        successRate: 42.86,
      },
    };
    const alerts = computeAdminAlerts(report, "2026-08-24T00:00:00.000Z");
    const outcome = alerts.filter((a) => a.category === "INTERVENTION_OUTCOME");
    expect(outcome).toHaveLength(1);
    expect(outcome[0].severity).toBe("INFO");
  });

  it("escalates HIGH PRIORITY insights as LEARNING_TREND HIGH alerts", () => {
    const report: ExecutiveReport = {
      ...emptyReport,
      insights: [
        {
          category: "Learning Gap",
          insight: "Fractions appears in 5 records.",
          evidence: ["Affected: 5"],
          context: "Based on assessment evidence.",
          action: "Review coverage.",
          href: "/admin/school-intelligence",
          priority: "HIGH PRIORITY",
        },
      ],
    };
    const alerts = computeAdminAlerts(report, "2026-08-24T00:00:00.000Z");
    const escalated = alerts.filter(
      (a) => a.category === "LEARNING_TREND" && a.id.includes("insight"),
    );
    expect(escalated).toHaveLength(1);
    expect(escalated[0].severity).toBe("HIGH");
  });

  it("returns empty array when the report has no actionable data", () => {
    expect(computeAdminAlerts(emptyReport, "2026-08-24T00:00:00.000Z")).toHaveLength(0);
  });
});
