import { describe, expect, it } from "vitest";
import { attendanceIdFor } from "./attendanceService";

describe("attendance identity", () => {
  it("uses every logical attendance key component", () => {
    const base = { schoolId: "schoolA", date: "2026-08-22", classId: "classA", sectionId: "sectionA", studentUid: "studentA" };
    expect(attendanceIdFor(base)).toBe(attendanceIdFor({ ...base }));
    expect(attendanceIdFor(base)).not.toBe(attendanceIdFor({ ...base, studentUid: "studentB" }));
    expect(attendanceIdFor(base)).not.toBe(attendanceIdFor({ ...base, date: "2026-08-23" }));
  });
});
