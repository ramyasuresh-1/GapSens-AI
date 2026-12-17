import type { Attendance } from "../../types";

export interface AttendanceSummary {
  total: number;
  present: number;
  absent: number;
  late: number;
  percentage: number;
  presentPercentage: number;
  absentPercentage: number;
  latePercentage: number;
}

export function summarizeAttendance(records: Attendance[]): AttendanceSummary {
  const present = records.filter((record) => record.status === "PRESENT").length;
  const absent = records.filter((record) => record.status === "ABSENT").length;
  const late = records.filter((record) => record.status === "LATE").length;
  const percentage = records.length === 0 ? 0 : Math.round((present / records.length) * 100);
  return { total: records.length, present, absent, late, percentage, presentPercentage: percentage, absentPercentage: records.length === 0 ? 0 : Math.round((absent / records.length) * 100), latePercentage: records.length === 0 ? 0 : Math.round((late / records.length) * 100) };
}