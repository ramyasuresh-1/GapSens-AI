import { useEffect, useState } from "react";

import { EmptyState } from "../../components/feedback/EmptyState";
import { ErrorState } from "../../components/feedback/ErrorState";
import { LoadingPage } from "../../components/feedback/LoadingPage";
import { PageHeader } from "../../components/common/PageHeader";
import { Card } from "../../components/ui/Card";
import { useAuth } from "../../hooks/AuthContext";
import { isFirebaseConfigured } from "../../config/firebase";
import { getAttendanceByStudent } from "../../services/firestore/attendanceService";
import { summarizeAttendance } from "../../services/firestore/attendanceAnalytics";
import { getSchool, getStudentClass, getStudentSection, listStudentByUid } from "../../services/firestore/organizationService";
import type { Attendance, ClassEntity, School, Section, Student } from "../../types";

export function StudentAttendancePage() {
  const { profile } = useAuth();
  const [student, setStudent] = useState<Student | null>(null);
  const [school, setSchool] = useState<School | null>(null);
  const [classItem, setClassItem] = useState<ClassEntity | null>(null);
  const [section, setSection] = useState<Section | null>(null);
  const [records, setRecords] = useState<Attendance[]>([]);
  const [loading, setLoading] = useState(isFirebaseConfigured);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!profile || !isFirebaseConfigured) return;
    void listStudentByUid(profile.schoolId, profile.uid)
      .then(async (students) => {
        const current = students.find((item) => item.uid === profile.uid);
        if (!current) return;
        const [schoolData, classData, sectionData, attendance] = await Promise.all([
          getSchool(profile.schoolId),
          getStudentClass(profile.schoolId, current.classId),
          getStudentSection(profile.schoolId, current.sectionId),
          getAttendanceByStudent(profile.schoolId, profile.uid),
        ]);
        setStudent(current); setSchool(schoolData); setClassItem(classData); setSection(sectionData); setRecords(attendance.sort((left, right) => right.date.localeCompare(left.date)));
      })
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Attendance could not be loaded."))
      .finally(() => setLoading(false));
  }, [profile]);

  if (loading) return <LoadingPage />;
  const summary = summarizeAttendance(records);

  return <><PageHeader eyebrow="Student workspace" title="Attendance" description="View your attendance history and summary." />{!isFirebaseConfigured && <ErrorState>Firebase is not configured. Add environment values to load attendance.</ErrorState>}{error && <ErrorState>{error}</ErrorState>}{!student && isFirebaseConfigured ? <div className="mt-8"><EmptyState title="Student profile not found." /></div> : <><div className="mt-8 grid gap-4 sm:grid-cols-2"><Card><p className="text-sm text-slate-400">Student</p><p className="mt-2 text-xl font-semibold text-white">{student?.name}</p><p className="mt-4 text-sm text-slate-400">Permanent Student ID</p><p className="mt-1 text-white">{student?.studentId}</p><p className="mt-4 text-sm text-slate-400">Registration number</p><p className="mt-1 text-white">{student?.registrationNumber || "Not assigned"}</p></Card><Card><p className="text-sm text-slate-400">School</p><p className="mt-2 text-xl font-semibold text-white">{school?.schoolName ?? "Not assigned"}</p><p className="mt-4 text-sm text-slate-400">Class / Section</p><p className="mt-1 text-white">{classItem?.className ?? "-"} / {section?.sectionName ?? "-"}</p></Card></div><Card className="mt-6"><h2 className="text-lg font-semibold text-white">Attendance summary</h2><div className="mt-4 grid gap-3 sm:grid-cols-4"><div><p className="text-sm text-slate-400">Total</p><p className="mt-1 text-2xl font-semibold text-white">{summary.total}</p></div><div><p className="text-sm text-slate-400">Present</p><p className="mt-1 text-2xl font-semibold text-emerald-300">{summary.present}</p></div><div><p className="text-sm text-slate-400">Absent</p><p className="mt-1 text-2xl font-semibold text-rose-300">{summary.absent}</p></div><div><p className="text-sm text-slate-400">Late</p><p className="mt-1 text-2xl font-semibold text-amber-300">{summary.late}</p></div></div><p className="mt-4 text-sm text-slate-400">Attendance percentage: <span className="font-semibold text-cyan-300">{summary.percentage}%</span></p></Card><Card className="mt-6"><h2 className="text-lg font-semibold text-white">Attendance history</h2>{records.length === 0 ? <div className="mt-4"><EmptyState title="No attendance records yet." /></div> : <div className="mt-4 overflow-x-auto"><table className="w-full text-left text-sm"><thead className="text-slate-500"><tr><th className="pb-2">Date</th><th className="pb-2">Class</th><th className="pb-2">Section</th><th className="pb-2">Status</th><th className="pb-2">Remarks</th></tr></thead><tbody>{records.map((record) => <tr key={record.attendanceId} className="border-t border-slate-800"><td className="py-3 text-white">{record.date}</td><td className="py-3 text-slate-300">{classItem?.className ?? record.classId}</td><td className="py-3 text-slate-300">{section?.sectionName ?? record.sectionId}</td><td className="py-3 text-cyan-300">{record.status}</td><td className="py-3 text-slate-300">{record.remarks || "-"}</td></tr>)}</tbody></table></div>}</Card></>}</>;
}