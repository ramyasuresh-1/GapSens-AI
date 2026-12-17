import { describe, expect, it } from "vitest";
import { summarizeAttendance } from "./attendanceAnalytics";
import type { Attendance } from "../../types";

const record = (status: Attendance["status"]): Attendance => ({ attendanceId: status, schoolId: "school", classId: "class", sectionId: "section", teacherUid: "teacher", studentUid: status, date: "2026-08-22", status, createdAt: "", updatedAt: "" });

describe("attendance summaries", () => {
  it("counts statuses and calculates the present percentage", () => {
    expect(summarizeAttendance([record("PRESENT"), record("PRESENT"), record("ABSENT"), record("LATE")])).toEqual({ total: 4, present: 2, absent: 1, late: 1, percentage: 50, presentPercentage: 50, absentPercentage: 25, latePercentage: 25 });
  });

  it("returns zero for an empty report", () => {
    expect(summarizeAttendance([])).toEqual({ total: 0, present: 0, absent: 0, late: 0, percentage: 0, presentPercentage: 0, absentPercentage: 0, latePercentage: 0 });
  });

  it("counts the current form statuses independently of attendance history", () => {
    const current = [record("PRESENT"), record("ABSENT"), record("PRESENT"), record("LATE")];
    expect(summarizeAttendance(current)).toMatchObject({ total: 4, present: 2, absent: 1, late: 1, percentage: 50 });
    current[0].status = "ABSENT";
    expect(summarizeAttendance(current)).toMatchObject({ total: 4, present: 1, absent: 2, late: 1, percentage: 25 });
  });
});