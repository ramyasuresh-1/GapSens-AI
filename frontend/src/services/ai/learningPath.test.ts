import { describe, expect, it } from "vitest";
import { buildLearningPath } from "./learningPath";
import type { LearningGapRecord } from "./learningGapEngine";
import type { InterventionRecord } from "./interventionTracking";
import type { LearningMaterial, MaterialAssignment } from "../../types";

const gap = (conceptId: string, score: number, prerequisite: LearningGapRecord["possibleContributingPrerequisites"] = []): LearningGapRecord => ({ studentUid: "studentA", schoolId: "schoolA", classId: "classA", sectionId: "sectionA", subjectId: "math", conceptId, conceptName: conceptId, performanceScore: score, severity: score < 40 ? "CRITICAL" : score < 60 ? "AT_RISK" : score < 75 ? "DEVELOPING" : "STRONG", evidence: [`Latest assessment: ${score}%`], assessmentCount: 2, recentPerformance: score, historicalPerformance: score, attendancePercentage: null, possibleContributingPrerequisites: prerequisite, strongPrerequisites: [], generatedAt: "" });
const material = (id: string, values: Partial<LearningMaterial> = {}): LearningMaterial => ({ materialId: id, schoolId: "schoolA", teacherId: "teacherA", teacherUid: "teacherA", classId: "classA", sectionId: "sectionA", subjectId: "math", title: id, description: "", fileType: "LINK", fileUrl: "https://example.test", status: "ACTIVE", createdAt: "", updatedAt: "", ...values });

describe("personalized learning path", () => {
  it("orders prerequisite, target, intervention, and reassessment from actual evidence", () => {
    const intervention = { id: "i", schoolId: "schoolA", studentUid: "studentA", classId: "classA", sectionId: "sectionA", subjectId: "math", conceptId: "fractions", interventionType: "TARGETED_PRACTICE", title: "Practice Fractions", description: "", reason: "", evidence: [], priority: "HIGH", status: "ASSIGNED", assignedBy: "teacherA", assignedAt: "", reassessmentRequired: true, createdAt: "", updatedAt: "" } as InterventionRecord;
    const path = buildLearningPath([gap("fractions", 42, [{ conceptId: "division", conceptName: "Division", performanceScore: 45, severity: "AT_RISK" }])], [material("Division Refresher", { prerequisiteConceptId: "division", difficulty: "FOUNDATION" }), material("Fractions Practice", { conceptId: "fractions" })], [], [intervention]);
    expect(path.status).toBe("AVAILABLE");
    expect(path.steps.map((step) => step.conceptId)).toEqual(["division", "fractions", "fractions", "fractions"]);
    expect(path.steps[0].title).toBe("Division Refresher");
    expect(path.steps.at(-1)?.status).toBe("UPCOMING");
  });
  it("does not fabricate a path or progress without gaps", () => { const path = buildLearningPath([], [], [], []); expect(path.status).toBe("INSUFFICIENT_DATA"); expect(path.focus).toBeNull(); expect(path.completedActivities).toBe(0); });
  it("reports on-track when only strong concepts are available", () => { expect(buildLearningPath([gap("multiplication", 82)], [], [], []).status).toBe("ON_TRACK"); });
  it("uses real material assignment status for the target step", () => { const assigned = { materialAssignmentId: "a", materialId: "Fractions Practice", schoolId: "schoolA", studentUid: "studentA", classId: "classA", sectionId: "sectionA", subjectId: "math", assignedBy: "teacherA", assignedAt: "", status: "COMPLETED", createdAt: "", updatedAt: "" } as MaterialAssignment; const path = buildLearningPath([gap("fractions", 42)], [material("Fractions Practice", { conceptId: "fractions" })], [assigned], []); expect(path.completedMaterials).toBe(1); expect(path.steps[0].status).toBe("COMPLETED"); });
});