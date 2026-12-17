import { useEffect, useState } from "react";

import { EmptyState } from "../../components/feedback/EmptyState";
import { ErrorState } from "../../components/feedback/ErrorState";
import { LoadingPage } from "../../components/feedback/LoadingPage";
import { PageHeader } from "../../components/common/PageHeader";
import { Card } from "../../components/ui/Card";
import { useAuth } from "../../hooks/AuthContext";
import { isFirebaseConfigured } from "../../config/firebase";
import { getAttendanceBySchool } from "../../services/firestore/attendanceService";
import { summarizeAttendance } from "../../services/firestore/attendanceAnalytics";
import {
  listClasses,
  listSections,
  listStudents,
} from "../../services/firestore/organizationService";
import type {
  Attendance,
  AttendanceStatus,
  ClassEntity,
  Section,
  Student,
} from "../../types";

const today = new Date().toISOString().slice(0, 10);
type DateMode = "TODAY" | "DATE" | "RANGE";

export function AdminAttendancePage() {
  const { profile } = useAuth();
  const [classes, setClasses] = useState<ClassEntity[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [records, setRecords] = useState<Attendance[]>([]);
  const [dateMode, setDateMode] = useState<DateMode>("TODAY");
  const [dates, setDates] = useState({ start: today, end: today });
  const [classId, setClassId] = useState("");
  const [sectionId, setSectionId] = useState("");
  const [status, setStatus] = useState<AttendanceStatus | "ALL">("ALL");
  const [selectedStudentUid, setSelectedStudentUid] = useState<string | null>(
    null,
  );
  const [loading, setLoading] = useState(isFirebaseConfigured);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!profile || !isFirebaseConfigured) return;
    void Promise.all([
      listClasses(profile.schoolId),
      listSections(profile.schoolId),
      listStudents(profile.schoolId),
    ])
      .then(([nextClasses, nextSections, nextStudents]) => {
        setClasses(nextClasses);
        setSections(nextSections);
        setStudents(nextStudents);
      })
      .catch((reason: unknown) =>
        setError(
          reason instanceof Error
            ? reason.message
            : "School data could not be loaded.",
        ),
      )
      .finally(() => setLoading(false));
  }, [profile]);

  const startDate = dateMode === "TODAY" ? today : dates.start;
  const endDate = dateMode === "RANGE" ? dates.end : startDate;
  useEffect(() => {
    if (
      !profile ||
      !isFirebaseConfigured ||
      !startDate ||
      !endDate ||
      startDate > endDate
    ) {
      void Promise.resolve().then(() => setRecords([]));
      return;
    }
    void getAttendanceBySchool(
      profile.schoolId,
      startDate,
      endDate,
      classId || undefined,
      sectionId || undefined,
    )
      .then(setRecords)
      .catch((reason: unknown) =>
        setError(
          reason instanceof Error
            ? reason.message
            : "Attendance report could not be loaded.",
        ),
      );
  }, [profile, startDate, endDate, classId, sectionId]);

  if (loading) return <LoadingPage />;
  const visibleSections = sections.filter(
    (section) => !classId || section.classId === classId,
  );
  const filteredRecords =
    status === "ALL"
      ? records
      : records.filter((record) => record.status === status);
  const summary = summarizeAttendance(filteredRecords);
  const studentsInScope = students.filter(
    (student) =>
      (!classId || student.classId === classId) &&
      (!sectionId || student.sectionId === sectionId),
  );
  const classRows = classes
    .filter((item) => !classId || item.classId === classId)
    .map((item) => ({
      item,
      totalStudents: studentsInScope.filter(
        (student) => student.classId === item.classId,
      ).length,
      summary: summarizeAttendance(
        filteredRecords.filter((record) => record.classId === item.classId),
      ),
    }));
  const sectionRows = visibleSections
    .filter((item) => !sectionId || item.sectionId === sectionId)
    .map((item) => ({
      item,
      totalStudents: studentsInScope.filter(
        (student) => student.sectionId === item.sectionId,
      ).length,
      summary: summarizeAttendance(
        filteredRecords.filter((record) => record.sectionId === item.sectionId),
      ),
    }));
  const studentByUid = new Map(
    students.map((student) => [student.uid, student]),
  );
  const selectedStudent = selectedStudentUid
    ? studentByUid.get(selectedStudentUid)
    : undefined;
  const selectedStudentRecords = selectedStudentUid
    ? filteredRecords
        .filter((record) => record.studentUid === selectedStudentUid)
        .sort((left, right) => right.date.localeCompare(left.date))
    : [];
  const selectedStudentSummary = summarizeAttendance(selectedStudentRecords);
  const studentRows = studentsInScope
    .map((student) => ({
      student,
      summary: summarizeAttendance(
        filteredRecords.filter((record) => record.studentUid === student.uid),
      ),
    }));

  const exportCsv = () => {
    const escape = (value: string) => `"${value.replace(/"/g, '""')}"`;
    const header = [
      "Student",
      "Permanent ID",
      "Registration",
      "Class",
      "Section",
      "Date",
      "Status",
      "Remarks",
    ];
    const rows = filteredRecords.map((record) => {
      const student = studentByUid.get(record.studentUid);
      const classItem = classes.find((item) => item.classId === record.classId);
      const sectionItem = sections.find(
        (item) => item.sectionId === record.sectionId,
      );
      return [
        student?.name ?? record.studentUid,
        student?.studentId ?? "",
        student?.registrationNumber ?? "",
        classItem?.className ?? record.classId,
        sectionItem?.sectionName ?? record.sectionId,
        record.date,
        record.status,
        record.remarks ?? "",
      ];
    });
    const blob = new Blob(
      [[header, ...rows].map((row) => row.map(escape).join(",")).join("\n")],
      { type: "text/csv;charset=utf-8" },
    );
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `attendance-${startDate}-${endDate}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <PageHeader
        eyebrow="Administration"
        title="Attendance monitoring"
        description="Review school attendance using authorized school data."
      />
      {!isFirebaseConfigured && (
        <ErrorState>
          Firebase is not configured. Add environment values to load attendance.
        </ErrorState>
      )}
      {error && <ErrorState>{error}</ErrorState>}
      <Card className="mt-8">
        <div className="grid gap-3 md:grid-cols-4">
          <select
            aria-label="Date mode"
            value={dateMode}
            onChange={(event) => {
              const nextMode = event.target.value as DateMode;
              setDateMode(nextMode);
              if (nextMode === "TODAY") setDates({ start: today, end: today });
            }}
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
          >
            <option value="TODAY">Today</option>
            <option value="DATE">Specific date</option>
            <option value="RANGE">Date range</option>
          </select>
          <input
            aria-label="Report start date"
            type="date"
            value={dateMode === "TODAY" ? today : dates.start}
            disabled={dateMode === "TODAY"}
            onChange={(event) =>
              setDates({ ...dates, start: event.target.value })
            }
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
          />
          {dateMode === "RANGE" && (
            <input
              aria-label="Report end date"
              type="date"
              value={dates.end}
              onChange={(event) =>
                setDates({ ...dates, end: event.target.value })
              }
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
            />
          )}
          <select
            aria-label="Class filter"
            value={classId}
            onChange={(event) => {
              setClassId(event.target.value);
              setSectionId("");
            }}
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
          >
            <option value="">All classes</option>
            {classes.map((item) => (
              <option key={item.classId} value={item.classId}>
                {item.className}
              </option>
            ))}
          </select>
          <select
            aria-label="Section filter"
            value={sectionId}
            onChange={(event) => setSectionId(event.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
          >
            <option value="">All sections</option>
            {visibleSections.map((item) => (
              <option key={item.sectionId} value={item.sectionId}>
                {item.sectionName}
              </option>
            ))}
          </select>
          <select
            aria-label="Status filter"
            value={status}
            onChange={(event) =>
              setStatus(event.target.value as AttendanceStatus | "ALL")
            }
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
          >
            <option value="ALL">All statuses</option>
            <option value="PRESENT">PRESENT</option>
            <option value="ABSENT">ABSENT</option>
            <option value="LATE">LATE</option>
          </select>
        </div>
      </Card>
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <Card>
          <p className="text-sm text-slate-400">Total Students</p>
          <p className="mt-2 text-3xl font-semibold text-white">
            {studentsInScope.length}
          </p>
        </Card>
        <Card>
          <p className="text-sm text-slate-400">Present</p>
          <p className="mt-2 text-3xl font-semibold text-emerald-300">
            {summary.present}{" "}
            <span className="text-sm">({summary.presentPercentage}%)</span>
          </p>
        </Card>
        <Card>
          <p className="text-sm text-slate-400">Absent</p>
          <p className="mt-2 text-3xl font-semibold text-rose-300">
            {summary.absent}{" "}
            <span className="text-sm">({summary.absentPercentage}%)</span>
          </p>
        </Card>
        <Card>
          <p className="text-sm text-slate-400">Late</p>
          <p className="mt-2 text-3xl font-semibold text-amber-300">
            {summary.late}{" "}
            <span className="text-sm">({summary.latePercentage}%)</span>
          </p>
        </Card>
        <Card>
          <p className="text-sm text-slate-400">Attendance %</p>
          <p className="mt-2 text-3xl font-semibold text-cyan-300">
            {summary.percentage}%
          </p>
        </Card>
      </div>
      <Card className="mt-6">
        <h2 className="text-lg font-semibold text-white">
          Class-wise attendance
        </h2>
        {classRows.length === 0 ? (
          <div className="mt-4">
            <EmptyState title="No classes found." />
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-slate-500">
                <tr>
                  <th className="pb-2">Class</th>
                  <th className="pb-2">Students</th>
                  <th className="pb-2">Records</th>
                  <th className="pb-2">Present</th>
                  <th className="pb-2">Absent</th>
                  <th className="pb-2">Late</th>
                  <th className="pb-2">Attendance %</th>
                </tr>
              </thead>
              <tbody>
                {classRows.map(({ item, totalStudents, summary: row }) => (
                  <tr key={item.classId} className="border-t border-slate-800">
                    <td className="py-3 text-white">{item.className}</td>
                    <td className="py-3">{totalStudents}</td>
                    <td className="py-3">{row.total}</td>
                    <td className="py-3">{row.present}</td>
                    <td className="py-3">{row.absent}</td>
                    <td className="py-3">{row.late}</td>
                    <td className="py-3 text-cyan-300">{row.percentage}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <Card className="mt-6">
        <h2 className="text-lg font-semibold text-white">
          Section-wise attendance
        </h2>
        {sectionRows.length === 0 ? (
          <div className="mt-4">
            <EmptyState title="No sections found." />
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-slate-500">
                <tr>
                  <th className="pb-2">Section</th>
                  <th className="pb-2">Students</th>
                  <th className="pb-2">Records</th>
                  <th className="pb-2">Present</th>
                  <th className="pb-2">Absent</th>
                  <th className="pb-2">Late</th>
                  <th className="pb-2">Attendance %</th>
                </tr>
              </thead>
              <tbody>
                {sectionRows.map(({ item, totalStudents, summary: row }) => (
                  <tr
                    key={item.sectionId}
                    className="border-t border-slate-800"
                  >
                    <td className="py-3 text-white">{item.sectionName}</td>
                    <td className="py-3">{totalStudents}</td>
                    <td className="py-3">{row.total}</td>
                    <td className="py-3">{row.present}</td>
                    <td className="py-3">{row.absent}</td>
                    <td className="py-3">{row.late}</td>
                    <td className="py-3 text-cyan-300">{row.percentage}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <Card className="mt-6">
        <h2 className="text-lg font-semibold text-white">Student attendance summary</h2>
        {studentRows.length === 0 ? <div className="mt-4"><EmptyState title="No students found for this scope." /></div> : <div className="mt-4 overflow-x-auto"><table className="w-full text-left text-sm"><thead className="text-slate-500"><tr><th className="pb-2">Student</th><th className="pb-2">Permanent ID</th><th className="pb-2">Present</th><th className="pb-2">Absent</th><th className="pb-2">Late</th><th className="pb-2">Attendance %</th></tr></thead><tbody>{studentRows.map(({ student, summary: row }) => <tr key={student.studentId} className="border-t border-slate-800"><td className="py-3 text-white">{student.name}</td><td className="py-3">{student.studentId}</td><td className="py-3">{row.present}</td><td className="py-3">{row.absent}</td><td className="py-3">{row.late}</td><td className="py-3 text-cyan-300">{row.percentage}%</td></tr>)}</tbody></table></div>}
      </Card>
      <Card className="mt-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-white">
            Student attendance report
          </h2>
          <button type="button" onClick={exportCsv} disabled={filteredRecords.length === 0} className="rounded-lg border border-cyan-400/40 px-3 py-2 text-sm text-cyan-300 disabled:cursor-not-allowed disabled:opacity-50">Download CSV</button>
        </div>
        {filteredRecords.length === 0 ? (
          <div className="mt-4">
            <EmptyState title="No attendance records for these filters." />
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-slate-500">
                <tr>
                  <th className="pb-2">Student</th>
                  <th className="pb-2">Permanent ID</th>
                  <th className="pb-2">Registration</th>
                  <th className="pb-2">Class</th>
                  <th className="pb-2">Section</th>
                  <th className="pb-2">Date</th>
                  <th className="pb-2">Status</th>
                  <th className="pb-2">Remarks</th>
                </tr>
              </thead>
              <tbody>
                {filteredRecords.map((record) => {
                  const student = studentByUid.get(record.studentUid);
                  const classItem = classes.find(
                    (item) => item.classId === record.classId,
                  );
                  const sectionItem = sections.find(
                    (item) => item.sectionId === record.sectionId,
                  );
                  return (
                    <tr
                      key={record.attendanceId}
                      className="border-t border-slate-800"
                    >
                      <td className="py-3 text-white">
                        <button type="button" onClick={() => setSelectedStudentUid(record.studentUid)} className="text-left hover:text-cyan-300">{student?.name ?? record.studentUid}</button>
                      </td>
                      <td className="py-3">{student?.studentId ?? "-"}</td>
                      <td className="py-3">
                        {student?.registrationNumber ?? "-"}
                      </td>
                      <td className="py-3">
                        {classItem?.className ?? record.classId}
                      </td>
                      <td className="py-3">
                        {sectionItem?.sectionName ?? record.sectionId}
                      </td>
                      <td className="py-3">{record.date}</td>
                      <td className="py-3 text-cyan-300">{record.status}</td>
                      <td className="py-3">{record.remarks || "-"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <Card className="mt-6">
        <h2 className="text-lg font-semibold text-white">Student attendance details</h2>
        {!selectedStudent ? <div className="mt-4"><EmptyState title="Select a student from the report." /></div> : <><div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4"><div><p className="text-sm text-slate-400">Student</p><p className="mt-1 text-white">{selectedStudent.name}</p></div><div><p className="text-sm text-slate-400">Permanent ID</p><p className="mt-1 text-white">{selectedStudent.studentId}</p></div><div><p className="text-sm text-slate-400">Registration</p><p className="mt-1 text-white">{selectedStudent.registrationNumber || "-"}</p></div><div><p className="text-sm text-slate-400">Class / Section</p><p className="mt-1 text-white">{classes.find((item) => item.classId === selectedStudent.classId)?.className ?? selectedStudent.classId} / {sections.find((item) => item.sectionId === selectedStudent.sectionId)?.sectionName ?? selectedStudent.sectionId}</p></div></div><div className="mt-4 grid gap-3 sm:grid-cols-5"><div><p className="text-sm text-slate-400">Records</p><p className="mt-1 text-xl text-white">{selectedStudentSummary.total}</p></div><div><p className="text-sm text-slate-400">Present</p><p className="mt-1 text-xl text-emerald-300">{selectedStudentSummary.present}</p></div><div><p className="text-sm text-slate-400">Absent</p><p className="mt-1 text-xl text-rose-300">{selectedStudentSummary.absent}</p></div><div><p className="text-sm text-slate-400">Late</p><p className="mt-1 text-xl text-amber-300">{selectedStudentSummary.late}</p></div><div><p className="text-sm text-slate-400">Attendance %</p><p className="mt-1 text-xl text-cyan-300">{selectedStudentSummary.percentage}%</p></div></div>{selectedStudentRecords.length === 0 ? <div className="mt-4"><EmptyState title="No records for this selection." /></div> : <div className="mt-4 overflow-x-auto"><table className="w-full text-left text-sm"><thead className="text-slate-500"><tr><th className="pb-2">Date</th><th className="pb-2">Class</th><th className="pb-2">Section</th><th className="pb-2">Status</th><th className="pb-2">Remarks</th></tr></thead><tbody>{selectedStudentRecords.map((record) => <tr key={record.attendanceId} className="border-t border-slate-800"><td className="py-3 text-white">{record.date}</td><td className="py-3">{classes.find((item) => item.classId === record.classId)?.className ?? record.classId}</td><td className="py-3">{sections.find((item) => item.sectionId === record.sectionId)?.sectionName ?? record.sectionId}</td><td className="py-3 text-cyan-300">{record.status}</td><td className="py-3">{record.remarks || "-"}</td></tr>)}</tbody></table></div>}</>}
      </Card>
    </>
  );
}
