import { describe, expect, it } from "vitest";
import {
  buildAdminActionSummary,
  buildStudentActionSummary,
  buildTeacherActionSummary,
  summarizeProgress,
} from "./actionCenterService";
import type { AttentionRow } from "./learningControlCenter";
import type { InterventionRecord } from "./interventionTracking";
import type { LearningGapRecord } from "./learningGapEngine";
import type { RiskPrediction } from "./riskPrediction";
import type { LearningPath } from "./learningPath";
import type { LearningMaterial, MaterialAssignment } from "../../types";
import type { InterventionProgress } from "./interventionProgress";
import type { ExecutiveReport } from "./adminExecutiveReporting";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const makeGap = (
  studentUid: string,
  severity: LearningGapRecord["severity"] = "CRITICAL",
  performanceScore = 35,
): LearningGapRecord => ({
  studentUid,
  schoolId: "schoolA",
  classId: "classA",
  sectionId: "sectionA",
  subjectId: "math",
  conceptId: "fractions",
  conceptName: "Fractions",
  performanceScore,
  severity,
  evidence: ["Latest assessment: 35%"],
  assessmentCount: 2,
  recentPerformance: performanceScore,
  historicalPerformance: 40,
  attendancePercentage: null,
  possibleContributingPrerequisites: [],
  strongPrerequisites: [],
  generatedAt: "",
});

const makeRow = (
  studentUid: string,
  riskLevel: RiskPrediction["riskLevel"] = "HIGH",
  severity: LearningGapRecord["severity"] = "CRITICAL",
): AttentionRow => ({
  studentUid,
  classId: "classA",
  sectionId: "sectionA",
  subjectId: "math",
  gap: makeGap(studentUid, severity),
  risk: {
    studentUid,
    schoolId: "schoolA",
    classId: "classA",
    sectionId: "sectionA",
    subjectId: "math",
    riskScore: riskLevel === "HIGH" ? 80 : 30,
    baseValue: 50,
    riskLevel,
    features: {
      assessmentAverage: 35, recentAverage: 35, historicalAverage: 40,
      criticalGapCount: 1, atRiskGapCount: 0, weakPrerequisiteCount: 0,
      attendancePercentage: null, assessmentConsistency: null, completedAssessmentCount: 2,
    },
    shapValues: [],
    explanation: [],
    generatedAt: "",
  },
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
  description: "",
  reason: "Low score",
  evidence: [],
  priority: "HIGH",
  status,
  assignedBy: "teacherA",
  assignedAt: "",
  reassessmentRequired,
  createdAt: "",
  updatedAt: "",
});

const makeMaterial = (): LearningMaterial => ({
  materialId: "m1",
  schoolId: "schoolA",
  teacherId: "t",
  teacherUid: "t",
  classId: "classA",
  sectionId: "sectionA",
  subjectId: "math",
  title: "Fractions Guide",
  fileType: "LINK",
  fileUrl: "https://example.com",
  status: "ACTIVE",
  conceptId: "fractions",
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

const emptyReport: ExecutiveReport = {
  filters: { academicYear: "", classId: "", sectionId: "", subjectId: "", startDate: "", endDate: "" },
  assessments: [], results: [], attendance: [], gaps: [], interventions: [],
  materials: [], materialAssignments: [],
  classOverview: [], gapOverview: [],
  resources: { available: 0, published: 0, linkedToGaps: 0, assigned: 0, completed: 0 },
  subjectBreakdown: [],
  riskDistribution: { highCount: 0, mediumCount: 0, lowCount: 0, insufficientCount: 0, total: 0 },
  assessmentTrends: [],
  interventionVelocity: { assigned: 0, inProgress: 0, completed: 0, reassessed: 0, successRate: null },
  insights: [],
  generatedAt: "2026-08-24T00:00:00.000Z",
};

// ---------------------------------------------------------------------------
// buildTeacherActionSummary
// ---------------------------------------------------------------------------

describe("buildTeacherActionSummary", () => {
  it("populates urgentRows only with HIGH risk rows", () => {
    const rows = [makeRow("s1", "HIGH"), makeRow("s2", "MEDIUM"), makeRow("s3", "HIGH")];
    const summary = buildTeacherActionSummary(rows, [], [], []);
    expect(summary.urgentRows).toHaveLength(2);
    expect(summary.highRiskCount).toBe(2);
  });

  it("counts unique students needing attention across multiple gaps", () => {
    const rows = [
      makeRow("s1", "HIGH", "CRITICAL"),
      makeRow("s1", "HIGH", "AT_RISK"), // same student
      makeRow("s2", "MEDIUM", "AT_RISK"),
    ];
    const summary = buildTeacherActionSummary(rows, [], [], []);
    expect(summary.studentsNeedingAttention).toBe(2);
  });

  it("identifies readyForReassessment correctly", () => {
    const interventions = [
      makeIntervention("i1", "COMPLETED", true),
      makeIntervention("i2", "COMPLETED", false), // not required
      makeIntervention("i3", "IN_PROGRESS", true), // not complete
    ];
    const summary = buildTeacherActionSummary([], interventions, [], []);
    expect(summary.readyForReassessment).toHaveLength(1);
    expect(summary.readyForReassessment[0].id).toBe("i1");
  });

  it("counts activeInterventions as ASSIGNED + IN_PROGRESS only", () => {
    const interventions = [
      makeIntervention("i1", "ASSIGNED"),
      makeIntervention("i2", "IN_PROGRESS"),
      makeIntervention("i3", "COMPLETED"),
      makeIntervention("i4", "REASSESSED"),
    ];
    const summary = buildTeacherActionSummary([], interventions, [], []);
    expect(summary.activeInterventions).toHaveLength(2);
  });

  it("selects topGap as the gap with the lowest performanceScore", () => {
    const gaps = [
      makeGap("s1", "CRITICAL", 35),
      makeGap("s2", "CRITICAL", 20),
      makeGap("s3", "AT_RISK", 55),
    ];
    const summary = buildTeacherActionSummary([], [], gaps, []);
    expect(summary.topGap?.performanceScore).toBe(20);
  });

  it("returns null topGap when all gaps are STRONG", () => {
    const summary = buildTeacherActionSummary([], [], [makeGap("s1", "STRONG", 82)], []);
    expect(summary.topGap).toBeNull();
  });

  it("recommends materials for the top gap concept", () => {
    const gaps = [makeGap("s1", "CRITICAL", 35)];
    const summary = buildTeacherActionSummary([], [], gaps, [makeMaterial()]);
    expect(summary.recommendedMaterials.length).toBeGreaterThan(0);
  });

  it("returns all-zero summary when no data is provided", () => {
    const summary = buildTeacherActionSummary([], [], [], []);
    expect(summary.urgentRows).toHaveLength(0);
    expect(summary.topGap).toBeNull();
    expect(summary.highRiskCount).toBe(0);
    expect(summary.studentsNeedingAttention).toBe(0);
    expect(summary.criticalConceptCount).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// buildStudentActionSummary
// ---------------------------------------------------------------------------

describe("buildStudentActionSummary", () => {
  it("surfaces the learning path focus step", () => {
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
        reason: "Your evidence suggests this.",
      },
      recommendations: [],
    };
    const summary = buildStudentActionSummary(path, [], []);
    expect(summary.todayFocus?.conceptId).toBe("fractions");
    expect(summary.pathStatus).toBe("AVAILABLE");
  });

  it("classifies interventionTasks as ASSIGNED and IN_PROGRESS", () => {
    const interventions = [
      makeIntervention("i1", "ASSIGNED"),
      makeIntervention("i2", "IN_PROGRESS"),
      makeIntervention("i3", "COMPLETED"),
    ];
    const summary = buildStudentActionSummary(emptyPath, interventions, []);
    expect(summary.interventionTasks).toHaveLength(2);
  });

  it("identifies reassessmentReady interventions", () => {
    const summary = buildStudentActionSummary(
      emptyPath,
      [makeIntervention("i1", "COMPLETED", true)],
      [],
    );
    expect(summary.reassessmentReady).toHaveLength(1);
  });

  it("counts only COMPLETED material assignments", () => {
    const assignments: MaterialAssignment[] = [
      { materialAssignmentId: "a1", materialId: "m1", schoolId: "s", studentUid: "u", classId: "c", sectionId: "s2", subjectId: "m", assignedBy: "t", assignedAt: "", status: "COMPLETED", createdAt: "", updatedAt: "" },
      { materialAssignmentId: "a2", materialId: "m2", schoolId: "s", studentUid: "u", classId: "c", sectionId: "s2", subjectId: "m", assignedBy: "t", assignedAt: "", status: "ASSIGNED", createdAt: "", updatedAt: "" },
    ];
    const summary = buildStudentActionSummary(emptyPath, [], assignments);
    expect(summary.completedMaterials).toBe(1);
  });

  it("passes through path stats (completedActivities, activeInterventions, reassessmentStatus)", () => {
    const path: LearningPath = {
      ...emptyPath,
      status: "ON_TRACK",
      completedActivities: 3,
      activeInterventions: 2,
      completedMaterials: 5,
      reassessmentStatus: "AWAITING",
    };
    const summary = buildStudentActionSummary(path, [], []);
    expect(summary.completedActivities).toBe(3);
    expect(summary.activeInterventions).toBe(2);
    expect(summary.reassessmentStatus).toBe("AWAITING");
  });
});

// ---------------------------------------------------------------------------
// buildAdminActionSummary
// ---------------------------------------------------------------------------

describe("buildAdminActionSummary", () => {
  it("surfaces only HIGH PRIORITY and NEEDS ATTENTION insights", () => {
    const report: ExecutiveReport = {
      ...emptyReport,
      insights: [
        { category: "Gap", insight: "A", evidence: [], context: "", action: "", href: "/", priority: "HIGH PRIORITY" },
        { category: "Risk", insight: "B", evidence: [], context: "", action: "", href: "/", priority: "NEEDS ATTENTION" },
        { category: "Trend", insight: "C", evidence: [], context: "", action: "", href: "/", priority: "MONITORING" },
      ],
    };
    expect(buildAdminActionSummary(report).highPriorityInsights).toHaveLength(2);
  });

  it("sorts classesNeedingAttention by gapCount descending and excludes zero-gap classes", () => {
    const report: ExecutiveReport = {
      ...emptyReport,
      classOverview: [
        { classId: "c1", sectionId: "s1", assessmentCount: 5, academicPercentage: 60, attendancePercentage: 80, gapCount: 3, activeInterventions: 1 },
        { classId: "c2", sectionId: "s1", assessmentCount: 5, academicPercentage: 55, attendancePercentage: 75, gapCount: 8, activeInterventions: 3 },
        { classId: "c3", sectionId: "s1", assessmentCount: 5, academicPercentage: 90, attendancePercentage: 95, gapCount: 0, activeInterventions: 0 },
      ],
    };
    const summary = buildAdminActionSummary(report);
    expect(summary.classesNeedingAttention).toHaveLength(2);
    expect(summary.classesNeedingAttention[0].classId).toBe("c2");
  });

  it("identifies hotSpotSubjects by criticalGapCount > 0, sorted desc", () => {
    const report: ExecutiveReport = {
      ...emptyReport,
      subjectBreakdown: [
        { subjectId: "math", assessmentCount: 10, academicAverage: 55, gapCount: 8, criticalGapCount: 5, activeInterventions: 3, reassessmentCount: 1 },
        { subjectId: "science", assessmentCount: 10, academicAverage: 70, gapCount: 2, criticalGapCount: 0, activeInterventions: 1, reassessmentCount: 0 },
      ],
    };
    const summary = buildAdminActionSummary(report);
    expect(summary.hotSpotSubjects).toHaveLength(1);
    expect(summary.hotSpotSubjects[0].subjectId).toBe("math");
  });

  it("computes activeInterventionCount as ASSIGNED + IN_PROGRESS", () => {
    const report: ExecutiveReport = {
      ...emptyReport,
      interventionVelocity: { assigned: 3, inProgress: 2, completed: 1, reassessed: 1, successRate: 14.29 },
    };
    expect(buildAdminActionSummary(report).activeInterventionCount).toBe(5);
  });

  it("flags resourceCoverageConcern when gaps exist but fewer than half materials are linked", () => {
    const report: ExecutiveReport = {
      ...emptyReport,
      gaps: [makeGap("s1")],
      resources: { available: 10, published: 8, linkedToGaps: 2, assigned: 5, completed: 1 },
    };
    // 2 linked < ceil(10/2) = 5 → concern = true
    expect(buildAdminActionSummary(report).resourceCoverageConcern).toBe(true);
  });

  it("does not flag resourceCoverageConcern when there are no gaps", () => {
    expect(buildAdminActionSummary(emptyReport).resourceCoverageConcern).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// summarizeProgress
// ---------------------------------------------------------------------------

describe("summarizeProgress", () => {
  it("correctly buckets all six outcome types", () => {
    const map = new Map<string, InterventionProgress>([
      ["i1", { status: "ANALYZED", baselinePercentage: 40, reassessmentPercentage: 75, improvementPoints: 35, outcome: "IMPROVED" }],
      ["i2", { status: "ANALYZED", baselinePercentage: 40, reassessmentPercentage: 85, improvementPoints: 45, outcome: "RESOLVED" }],
      ["i3", { status: "ANALYZED", baselinePercentage: 50, reassessmentPercentage: 55, improvementPoints: 5, outcome: "PARTIALLY_IMPROVED" }],
      ["i4", { status: "ANALYZED", baselinePercentage: 50, reassessmentPercentage: 50, improvementPoints: 0, outcome: "UNCHANGED" }],
      ["i5", { status: "ANALYZED", baselinePercentage: 50, reassessmentPercentage: 40, improvementPoints: -10, outcome: "WORSENED" }],
      ["i6", { status: "AWAITING_REASSESSMENT", baselinePercentage: 45, reassessmentPercentage: null, improvementPoints: null, outcome: "INSUFFICIENT_DATA" }],
    ]);
    const summary = summarizeProgress(map);
    expect(summary.improved).toBe(2); // IMPROVED + RESOLVED
    expect(summary.partiallyImproved).toBe(1);
    expect(summary.unchanged).toBe(1);
    expect(summary.worsened).toBe(1);
    expect(summary.awaitingReassessment).toBe(1);
  });

  it("returns all-zero summary for an empty map", () => {
    const summary = summarizeProgress(new Map());
    expect(summary.improved).toBe(0);
    expect(summary.partiallyImproved).toBe(0);
    expect(summary.unchanged).toBe(0);
    expect(summary.worsened).toBe(0);
    expect(summary.awaitingReassessment).toBe(0);
  });
});
