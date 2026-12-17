import { describe, expect, it } from "vitest";
import { canTransitionIntervention, interventionIdFor } from "./interventionTracking";
import { analyzeInterventionProgress, progressFromAssessmentEvidence } from "./interventionProgress";
import type { InterventionRecord } from "./interventionTracking";

describe("intervention lifecycle and progress", () => {
  it("allows only sequential lifecycle transitions", () => {
    expect(canTransitionIntervention("RECOMMENDED", "ASSIGNED")).toBe(true);
    expect(canTransitionIntervention("ASSIGNED", "IN_PROGRESS")).toBe(true);
    expect(canTransitionIntervention("IN_PROGRESS", "COMPLETED")).toBe(true);
    expect(canTransitionIntervention("COMPLETED", "REASSESSED")).toBe(true);
    expect(canTransitionIntervention("RECOMMENDED", "COMPLETED")).toBe(false);
    expect(canTransitionIntervention("REASSESSED", "ASSIGNED")).toBe(false);
  });

  it("provides deterministic duplicate identity", () => expect(interventionIdFor("studentA/fractions/REVIEW")).toBe(interventionIdFor("studentA/fractions/REVIEW")));

  it.each([[42, 72, "IMPROVED"], [60, 65, "PARTIALLY_IMPROVED"], [60, 60, "UNCHANGED"], [60, 55, "WORSENED"]] as const)("calculates %s to %s as %s", (baseline, reassessment, outcome) => expect(analyzeInterventionProgress({ baselinePercentage: baseline, reassessmentPercentage: reassessment }).outcome).toBe(outcome));
  it("resolves only with strong reassessment evidence", () => expect(analyzeInterventionProgress({ baselinePercentage: 42, reassessmentPercentage: 76, reassessmentSeverity: "STRONG" }).outcome).toBe("RESOLVED"));
  it("does not invent improvement without reassessment or baseline", () => {
    expect(analyzeInterventionProgress({ baselinePercentage: 42, reassessmentPercentage: null }).status).toBe("AWAITING_REASSESSMENT");
    expect(analyzeInterventionProgress({ baselinePercentage: null, reassessmentPercentage: 72 }).outcome).toBe("INSUFFICIENT_DATA");
  });
  it("calculates percentage-point change from actual linked assessment evidence", () => {
    const intervention = { id: "i", schoolId: "schoolA", studentUid: "studentA", classId: "classA", sectionId: "sectionA", subjectId: "math", conceptId: "fractions", interventionType: "TARGETED_PRACTICE", title: "Practice", description: "", reason: "", evidence: [], priority: "HIGH", status: "REASSESSED", assignedBy: "teacherA", assignedAt: "", reassessmentRequired: true, reassessmentId: "after", createdAt: "", updatedAt: "" } as InterventionRecord;
    const assessments = [{ assessmentId: "before", schoolId: "schoolA", classId: "classA", sectionId: "sectionA", subjectId: "math", conceptId: "fractions", assessmentDate: "2026-08-20" }, { assessmentId: "after", schoolId: "schoolA", classId: "classA", sectionId: "sectionA", subjectId: "math", conceptId: "fractions", assessmentDate: "2026-08-25" }] as never[];
    const results = [{ resultId: "r1", assessmentId: "before", studentUid: "studentA", percentage: 42 }, { resultId: "r2", assessmentId: "after", studentUid: "studentA", percentage: 72 }] as never[];
    expect(progressFromAssessmentEvidence(intervention, assessments, results).improvementPoints).toBe(30);
  });
});