import { describe, expect, it } from "vitest";
import { academicTrends, groupByClass, groupBySection, groupByStudent, groupBySubject, summarizeResults, type InsightRecord } from "./academicAnalytics";
import { academicCsv, formatAcademicPercentage } from "./academicReporting";
import type { AssessmentResult } from "../../types";

const result = (marksObtained: number, maxMarks: number): AssessmentResult => ({ resultId: `${marksObtained}`, assessmentId: "assessment", studentId: "student", studentUid: "student", schoolId: "school", marksObtained, maxMarks, percentage: maxMarks > 0 ? marksObtained / maxMarks * 100 : 0, gradedAt: "", createdAt: "", updatedAt: "" });
const records: InsightRecord[] = [
  { key: "math", label: "Math", studentUid: "studentA", assessmentId: "assessmentA", result: { ...result(40, 50), resultId: "a", studentUid: "studentA", assessmentId: "assessmentA" } },
  { key: "math", label: "Math", studentUid: "studentB", assessmentId: "assessmentB", result: { ...result(80, 100), resultId: "b", studentUid: "studentB", assessmentId: "assessmentB" } },
  { key: "classA", label: "Class A", studentUid: "studentA", assessmentId: "assessmentA", result: { ...result(40, 50), resultId: "c", studentUid: "studentA", assessmentId: "assessmentA" } },
];

describe("academic result summaries", () => {
  it("calculates weighted overall percentage", () => {
    expect(summarizeResults([result(40, 50), result(30, 50)])).toEqual({ totalAssessments: 2, totalMarks: 70, totalMaximumMarks: 100, overallPercentage: 70 });
  });

  it("handles zero maximum marks", () => {
    expect(summarizeResults([result(10, 0)])).toEqual({ totalAssessments: 1, totalMarks: 10, totalMaximumMarks: 0, overallPercentage: 0 });
  });

  it("does not display a percentage for invalid maximum marks", () => {
    expect(formatAcademicPercentage(10, 0)).toBe("-");
    expect(formatAcademicPercentage(37, 50)).toBe("74.00%");
  });

  it("escapes academic CSV values", () => {
    expect(academicCsv(["Student", "Marks"], [["Ada, Jones", 74]])).toBe('"Student","Marks"\n"Ada, Jones","74"');
  });

  it("groups filtered records by academic dimensions", () => {
    expect(groupBySubject(records)[0]).toMatchObject({ label: "Math", students: 2, assessments: 2, averagePercentage: 80, highestPercentage: 80, lowestPercentage: 80 });
    expect(groupByClass(records.map((record) => ({ ...record, key: "classA", label: "Class A" })))[0]).toMatchObject({ label: "Class A", students: 2, assessments: 2 });
    expect(groupBySection(records.map((record) => ({ ...record, key: "sectionA", label: "Class A / Section A" })))[0]).toMatchObject({ label: "Class A / Section A", students: 2 });
    expect(groupByStudent(records.map((record) => ({ ...record, key: record.studentUid, label: record.studentUid })))[0]).toMatchObject({ label: "studentA", students: 1 });
  });

  it("requires multiple dated periods for a trend", () => {
    expect(academicTrends([{ ...records[0], date: "2026-08-01" }])).toHaveLength(1);
    expect(academicTrends([{ ...records[0], date: "2026-08-01" }, { ...records[1], date: "2026-08-02" }])).toHaveLength(2);
  });
});