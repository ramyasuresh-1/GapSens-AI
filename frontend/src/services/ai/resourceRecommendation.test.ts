import { describe, expect, it } from "vitest";
import { recommendLearningMaterials, searchLearningMaterials } from "./resourceRecommendation";
import type { LearningGapRecord } from "./learningGapEngine";
import type { LearningMaterial } from "../../types";

const gap: LearningGapRecord = { studentUid: "studentA", schoolId: "schoolA", classId: "classA", sectionId: "sectionA", subjectId: "math", conceptId: "fractions", conceptName: "Fractions", performanceScore: 42, severity: "CRITICAL", evidence: ["Latest assessment: 42%"], assessmentCount: 1, recentPerformance: 42, historicalPerformance: null, attendancePercentage: null, possibleContributingPrerequisites: [{ conceptId: "division", conceptName: "Division", performanceScore: 45, severity: "AT_RISK" }], strongPrerequisites: [], generatedAt: "" };
const material = (id: string, values: Partial<LearningMaterial> = {}): LearningMaterial => ({ materialId: id, schoolId: "schoolA", teacherId: "teacherA", teacherUid: "teacherA", classId: "classA", sectionId: "sectionA", subjectId: "math", title: id, description: "Practice resource", fileType: "LINK", fileUrl: "https://example.test/resource", status: "ACTIVE", createdAt: "", updatedAt: "", ...values });

describe("resource recommendation", () => {
  it("matches prerequisite materials before target materials and explains why", () => { const results = recommendLearningMaterials(gap, [material("Fractions Practice", { conceptId: "fractions" }), material("Division Refresher", { prerequisiteConceptId: "division", difficulty: "FOUNDATION" })]); expect(results[0].material.title).toBe("Division Refresher"); expect(results[0].reason).toContain("possible prerequisite"); });
  it("filters by authorized school, scope, status, and search text", () => { const results = searchLearningMaterials([material("Fractions Basics"), material("Other School", { schoolId: "schoolB" }), material("Draft", { status: "INACTIVE" }), material("Division", { conceptName: "Division" })], "fractions"); expect(results.map((item) => item.title)).toEqual(["Fractions Basics"]); });
  it("returns no fabricated resource when no match exists", () => expect(recommendLearningMaterials(gap, [material("History", { subjectId: "history" })])).toEqual([]));
});