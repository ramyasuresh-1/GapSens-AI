import { useEffect, useState } from "react";

import { PageHeader } from "../../components/common/PageHeader";
import { EmptyState } from "../../components/feedback/EmptyState";
import { ErrorState } from "../../components/feedback/ErrorState";
import { LoadingPage } from "../../components/feedback/LoadingPage";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { useAuth } from "../../hooks/AuthContext";
import { isFirebaseConfigured } from "../../config/firebase";
import { getAttendanceByDate, getAttendanceByDateRange, createAttendance, type AttendanceInput } from "../../services/firestore/attendanceService";
import { summarizeAttendance } from "../../services/firestore/attendanceAnalytics";
import { listStudentsForSection, listTeacherAuthorizedSections, listTeacherClasses } from "../../services/firestore/organizationService";
import type { Attendance, AttendanceStatus, ClassEntity, Section, Student } from "../../types";

const today = new Date().toISOString().slice(0, 10);

export function TeacherAttendancePage() {
  const { profile } = useAuth();
  const [classes, setClasses] = useState<ClassEntity[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [statuses, setStatuses] = useState<Record<string, AttendanceStatus>>({});
  const [remarks, setRemarks] = useState<Record<string, string>>({});
  const [reportRecords, setReportRecords] = useState<Attendance[]>([]);
  const [statusFilter, setStatusFilter] = useState<AttendanceStatus | "ALL">("ALL");
  const [form, setForm] = useState({ classId: "", sectionId: "", date: today });
  const [reportRange, setReportRange] = useState({ startDate: today, endDate: today });
  const [loading, setLoading] = useState(isFirebaseConfigured);
  const [rosterLoading, setRosterLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!profile || !isFirebaseConfigured) return;
    void Promise.all([listTeacherClasses(profile.schoolId, profile.uid), listTeacherAuthorizedSections(profile.schoolId, profile.uid)])
      .then(([nextClasses, nextSections]) => {
        const nextClassId = nextClasses.length === 1 ? nextClasses[0].classId : "";
        const nextSection = nextSections.filter((section) => section.classId === nextClassId);
        setClasses(nextClasses); setSections(nextSections); setForm((current) => ({ ...current, classId: current.classId || nextClassId, sectionId: current.sectionId || (nextSection.length === 1 ? nextSection[0].sectionId : "") }));
      })
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Authorized attendance scopes could not be loaded."))
      .finally(() => setLoading(false));
  }, [profile]);

  useEffect(() => {
    if (!profile || !form.classId || !form.sectionId) return;
    void (async () => {
      setRosterLoading(true); setError("");
      try {
        const nextStudents = await listStudentsForSection(profile.schoolId, form.classId, form.sectionId);
        setStudents(nextStudents); setStatuses(Object.fromEntries(nextStudents.filter((student) => student.uid).map((student) => [student.uid, "PRESENT" as AttendanceStatus]))); setRemarks({});
      } catch (reason) { setError(reason instanceof Error ? reason.message : "Students could not be loaded."); }
      finally { setRosterLoading(false); }
    })();
  }, [profile, form.classId, form.sectionId]);

  useEffect(() => {
    if (!profile || !form.classId || !form.sectionId || !form.date) return;
    void getAttendanceByDate(profile.schoolId, profile.uid, form.date, form.classId, form.sectionId)
      .then((records) => { setStatuses((current) => ({ ...current, ...Object.fromEntries(records.map((record) => [record.studentUid, record.status])) })); setRemarks((current) => ({ ...current, ...Object.fromEntries(records.map((record) => [record.studentUid, record.remarks ?? ""])) })); })
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Attendance could not be loaded."));
  }, [profile, form.classId, form.sectionId, form.date]);

  useEffect(() => {
    if (!profile || !form.classId || !form.sectionId || !reportRange.startDate || !reportRange.endDate || reportRange.startDate > reportRange.endDate) {
      void Promise.resolve().then(() => setReportRecords([]));
      return;
    }
    void getAttendanceByDateRange(profile.schoolId, profile.uid, reportRange.startDate, reportRange.endDate, form.classId, form.sectionId)
      .then(setReportRecords)
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Attendance report could not be loaded."));
  }, [profile, form.classId, form.sectionId, reportRange.startDate, reportRange.endDate]);

  const save = async () => {
    if (!profile || !form.classId || !form.sectionId || !form.date) return;
    setSaving(true); setError(""); setMessage("");
    try {
      await Promise.all(students.filter((student) => student.uid).map((student) => createAttendance({ ...form, schoolId: profile.schoolId, teacherUid: profile.uid, studentUid: student.uid!, status: statuses[student.uid!] ?? "PRESENT", remarks: remarks[student.uid!] ?? "" } satisfies AttendanceInput, profile.uid)));
      const records = await getAttendanceByDate(profile.schoolId, profile.uid, form.date, form.classId, form.sectionId);
      setStatuses((current) => ({ ...current, ...Object.fromEntries(records.map((record) => [record.studentUid, record.status])) }));
      setRemarks((current) => ({ ...current, ...Object.fromEntries(records.map((record) => [record.studentUid, record.remarks ?? ""])) }));
      setReportRecords((current) => [
        ...current.filter((record) => !(record.date === form.date && record.classId === form.classId && record.sectionId === form.sectionId)),
        ...records,
      ]);
      setMessage("Attendance saved successfully.");
    } catch (reason) {
      const text = reason instanceof Error ? reason.message : "Attendance could not be saved.";
      setError(text.includes("permission-denied") ? "You are not authorized to save attendance for this scope." : text);
    } finally { setSaving(false); }
  };

  if (loading) return <LoadingPage />;
  const visibleSections = sections.filter((section) => section.classId === form.classId);
  const filteredRecords = statusFilter === "ALL" ? reportRecords : reportRecords.filter((record) => record.status === statusFilter);
  const currentAttendanceRecords: Attendance[] = students.filter((student) => student.uid).map((student) => ({
    attendanceId: student.uid!,
    schoolId: student.schoolId,
    classId: student.classId,
    sectionId: student.sectionId,
    teacherUid: profile?.uid ?? "",
    studentUid: student.uid!,
    date: form.date,
    status: statuses[student.uid!] ?? "PRESENT",
    remarks: remarks[student.uid!] ?? "",
    createdAt: "",
    updatedAt: "",
  }));
  const summary = summarizeAttendance(currentAttendanceRecords);
  return <><PageHeader eyebrow="Teacher workspace" title="Attendance" description="Record attendance for an authorized class and section." />{!isFirebaseConfigured && <ErrorState>Firebase is not configured. Add environment values to load attendance.</ErrorState>}{error && <div className="mt-4"><ErrorState>{error}</ErrorState></div>}{message && <div className="mt-4 rounded-lg border border-emerald-400/30 bg-emerald-400/10 p-4 text-sm text-emerald-200" role="status">{message}</div>}<Card className="mt-8"><div className="grid gap-3 md:grid-cols-3"><select required aria-label="Class" value={form.classId} onChange={(event) => setForm({ ...form, classId: event.target.value, sectionId: "" })} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"><option value="">Class</option>{classes.map((item) => <option key={item.classId} value={item.classId}>{item.className}</option>)}</select><select required aria-label="Section" value={form.sectionId} onChange={(event) => setForm({ ...form, sectionId: event.target.value })} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"><option value="">Section</option>{visibleSections.map((item) => <option key={item.sectionId} value={item.sectionId}>{item.sectionName}</option>)}</select><input required aria-label="Date" type="date" value={form.date} onChange={(event) => setForm({ ...form, date: event.target.value })} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white" /></div></Card><Card className="mt-4"><div className="grid gap-3 md:grid-cols-2"><input aria-label="Report start date" type="date" value={reportRange.startDate} onChange={(event) => setReportRange({ ...reportRange, startDate: event.target.value })} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white" /><input aria-label="Report end date" type="date" value={reportRange.endDate} onChange={(event) => setReportRange({ ...reportRange, endDate: event.target.value })} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white" /></div></Card>{!form.classId || !form.sectionId ? <div className="mt-6"><EmptyState title="Choose an attendance scope." >Select a class and section to load students.</EmptyState></div> : rosterLoading ? <div className="mt-6"><LoadingPage /></div> : students.length === 0 ? <div className="mt-6"><EmptyState title="No students found." >This authorized section has no students.</EmptyState></div> : <Card className="mt-6"><div className="divide-y divide-slate-800">{students.map((student) => student.uid ? <div key={student.uid} className="flex flex-wrap items-center justify-between gap-3 py-4"><div><p className="font-semibold text-white">{student.name}</p><p className="text-sm text-slate-500">{student.studentId} {student.registrationNumber && `· ${student.registrationNumber}`}</p></div><><select aria-label={`Attendance status for ${student.name}`} value={statuses[student.uid] ?? "PRESENT"} onChange={(event) => setStatuses({ ...statuses, [student.uid!]: event.target.value as AttendanceStatus })} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"><option value="PRESENT">PRESENT</option><option value="ABSENT">ABSENT</option><option value="LATE">LATE</option></select><input aria-label={`Remarks for ${student.name}`} value={remarks[student.uid] ?? ""} onChange={(event) => setRemarks({ ...remarks, [student.uid!]: event.target.value })} placeholder="Remarks" className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white" /></></div> : null)}</div><Button type="button" className="mt-6" disabled={saving} onClick={() => void save()}>{saving ? "Saving..." : "Save Attendance"}</Button></Card>}<Card className="mt-6"><h2 className="text-lg font-semibold text-white">Attendance summary</h2><div className="mt-4 grid gap-3 sm:grid-cols-4"><div><p className="text-sm text-slate-400">Total students</p><p className="mt-1 text-2xl font-semibold text-white">{students.length}</p></div><div><p className="text-sm text-slate-400">Present</p><p className="mt-1 text-2xl font-semibold text-emerald-300">{summary.present}</p></div><div><p className="text-sm text-slate-400">Absent</p><p className="mt-1 text-2xl font-semibold text-rose-300">{summary.absent}</p></div><div><p className="text-sm text-slate-400">Late</p><p className="mt-1 text-2xl font-semibold text-amber-300">{summary.late}</p></div></div><p className="mt-4 text-sm text-slate-400">Attendance percentage: <span className="font-semibold text-cyan-300">{summary.percentage}%</span></p></Card><Card className="mt-6"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-semibold text-white">Attendance history</h2><select aria-label="Filter attendance by status" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as AttendanceStatus | "ALL")} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"><option value="ALL">All statuses</option><option value="PRESENT">PRESENT</option><option value="ABSENT">ABSENT</option><option value="LATE">LATE</option></select></div>{filteredRecords.length === 0 ? <div className="mt-4"><EmptyState title="No attendance history for this selection." /></div> : <div className="mt-4 overflow-x-auto"><table className="w-full text-left text-sm"><thead className="text-slate-500"><tr><th className="pb-2">Date</th><th className="pb-2">Student</th><th className="pb-2">Student ID</th><th className="pb-2">Registration number</th><th className="pb-2">Status</th><th className="pb-2">Remarks</th></tr></thead><tbody>{filteredRecords.map((record) => { const student = students.find((item) => item.uid === record.studentUid); return <tr key={record.attendanceId} className="border-t border-slate-800"><td className="py-3 text-white">{record.date}</td><td className="py-3 text-slate-300">{student?.name ?? record.studentUid}</td><td className="py-3 text-slate-300">{student?.studentId ?? "-"}</td><td className="py-3 text-slate-300">{student?.registrationNumber ?? "-"}</td><td className="py-3 text-cyan-300">{record.status}</td><td className="py-3 text-slate-300">{record.remarks || "-"}</td></tr>; })}</tbody></table></div>}</Card></>;
}