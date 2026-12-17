import { describe, expect, it } from "vitest";
import { analyzeLearningGaps, classifyLearningGap, type LearningDataPoint } from "./learningGapEngine";

const point = (percentage: number, conceptId = "fractions", date = "2026-08-01", studentUid = "studentA"): LearningDataPoint => ({
  assessment: { assessmentId: `${conceptId}-${date}`, schoolId: "schoolA", classId: "classA", sectionId: "sectionA", subjectId: "math", title: conceptId, conceptId, conceptName: conceptId[0].toUpperCase() + conceptId.slice(1), assessmentDate: date, maxMarks: 100 },
  result: { studentUid, marksObtained: percentage, maxMarks: 100, percentage },
});

describe("learning gap classification", () => {
  it.each([[82, "STRONG"], [70, "DEVELOPING"], [42, "AT_RISK"], [20, "CRITICAL"]] as const)("classifies %s as %s", (score, severity) => expect(classifyLearningGap(score)).toBe(severity));

  it("normalizes multiple assessments with recent and historical evidence", () => {
    const [gap] = analyzeLearningGaps([point(48, "fractions", "2026-08-01"), point(42, "fractions", "2026-08-03"), point(51, "fractions", "2026-08-05")], [], undefined, "2026-08-23T00:00:00.000Z");
    expect(gap).toMatchObject({ performanceScore: 51, recentPerformance: 51, historicalPerformance: 45, assessmentCount: 3, severity: "AT_RISK" });
    expect(gap.evidence).toContain("3 of 3 assessments below 75%");
  });

  it("ignores missing marks and returns no gaps without evidence", () => {
    expect(analyzeLearningGaps([{ ...point(Number.NaN), result: { ...point(0).result, percentage: Number.NaN } }])).toEqual([]);
    expect(analyzeLearningGaps([])).toEqual([]);
  });

  it("reports attendance as supporting evidence only", () => {
    const data = point(82);
    const [gap] = analyzeLearningGaps([{ ...data, attendance: [{ studentUid: "studentA", status: "PRESENT" }, { studentUid: "studentA", status: "ABSENT" }] }]);
    expect(gap.attendancePercentage).toBe(50);
    expect(gap.evidence).toContain("Attendance on record: 50%");
  });

  it("identifies weak and strong prerequisites without claiming causation", () => {
    const results = analyzeLearningGaps([point(42, "fractions"), point(45, "division"), point(82, "multiplication")], [
      { id: "fractions", subjectId: "math", name: "Fractions", prerequisiteConceptIds: ["division", "multiplication"] },
      { id: "division", subjectId: "math", name: "Division", prerequisiteConceptIds: [] },
    ]);
    expect(results[0].possibleContributingPrerequisites).toMatchObject([{ conceptId: "division" }]);
    expect(results[0].strongPrerequisites).toMatchObject([{ conceptId: "multiplication" }]);
  });

  it("keeps students isolated in independent analysis groups", () => {
    const results = analyzeLearningGaps([point(20, "fractions", "2026-08-01", "studentA"), point(82, "fractions", "2026-08-01", "studentB")]);
    expect(results).toHaveLength(2);
    expect(results.find((item) => item.studentUid === "studentA")?.severity).toBe("CRITICAL");
    expect(results.find((item) => item.studentUid === "studentB")?.severity).toBe("STRONG");
  });

  it("uses persisted question evidence without requiring it for legacy results", () => {
    const [gap] = analyzeLearningGaps([{ ...point(50), result: { ...point(50).result, questionResults: [{ questionNumber: "10", conceptId: "fractions", conceptName: "Fractions", evidence: "Q10: 0/5", misconception: "Incorrect addition strategy" }] } }]);
    expect(gap.questionEvidence).toEqual(["Q10: 0/5"]);
    expect(gap.misconceptions).toEqual(["Incorrect addition strategy"]);
    expect(analyzeLearningGaps([point(50)])).toHaveLength(1);
  });

  it("uses the latest question-level concept score instead of an older aggregate", () => {
    const [gap] = analyzeLearningGaps([
      { ...point(22, "fractions", "2026-08-01"), result: { ...point(22).result, percentage: 22 } },
      {
        assessment: { ...point(50, "fractions", "2026-08-28").assessment },
        result: {
          studentUid: "studentA", marksObtained: 25, maxMarks: 50, percentage: 50,
          questionResults: [
            { questionNumber: "5", conceptId: "fractions", conceptName: "Fractions", conceptMappingStatus: "MAPPED", marksObtained: 0, maxMarks: 5, correctness: "WRONG", evidence: "Q5: 0/5" },
            { questionNumber: "9", conceptId: "fractions", conceptName: "Fractions", conceptMappingStatus: "MAPPED", marksObtained: 5, maxMarks: 5, correctness: "CORRECT", evidence: "Q9: 5/5" },
          ],
        },
      },
    ]);
    expect(gap.performanceScore).toBe(50);
    expect(gap.latestAssessmentId).toBe("fractions-2026-08-28");
    expect(gap.questionEvidence).toEqual(["Q5: 0/5", "Q9: 5/5"]);
  });
});