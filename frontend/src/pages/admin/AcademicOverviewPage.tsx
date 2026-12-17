import { useEffect, useState } from "react";

import { Card } from "../../components/ui/Card";
import { EmptyState } from "../../components/feedback/EmptyState";
import { ErrorState } from "../../components/feedback/ErrorState";
import { LoadingPage } from "../../components/feedback/LoadingPage";
import { PageHeader } from "../../components/common/PageHeader";
import { useAuth } from "../../hooks/AuthContext";
import { isFirebaseConfigured } from "../../config/firebase";
import { listAssessmentsForSchool, listResultsForSchool } from "../../services/firestore/academicService";
import { getSchool, listClasses, listSections, listStudents, listSubjects, listTeachers } from "../../services/firestore/organizationService";
import { academicTrends, groupByClass, groupBySection, groupByStudent, groupBySubject, summarizeResults, type AcademicInsightRow, type InsightRecord } from "../../services/firestore/academicAnalytics";
import { academicCsv, formatAcademicPercentage } from "../../services/firestore/academicReporting";
import type { Assessment, AssessmentResult, ClassEntity, School, Section, Student, Subject, Teacher } from "../../types";

type Filters = { academicYear: string; classId: string; sectionId: string; subjectId: string; teacherUid: string; assessmentId: string };
type ReportRow = { assessment: Assessment; result: AssessmentResult; student?: Student; classItem?: ClassEntity; section?: Section; subject?: Subject; teacher?: Teacher };
const emptyFilters: Filters = { academicYear: "", classId: "", sectionId: "", subjectId: "", teacherUid: "", assessmentId: "" };

const displayPercent = (value: number | null | undefined): string => value === null || value === undefined || !Number.isFinite(value) ? "-" : `${value}%`;

function Table({ headers, rows }: { headers: string[]; rows: Array<Array<string | number>> }) {
  return rows.length === 0 ? <div className="mt-4"><EmptyState title="No records match these filters." /></div> : <div className="mt-4 overflow-x-auto"><table className="w-full text-left text-sm"><thead className="text-slate-500"><tr>{headers.map((header) => <th key={header} className="pb-2 pr-4">{header}</th>)}</tr></thead><tbody>{rows.map((row, index) => <tr key={`${row[0]}-${index}`} className="border-t border-slate-800">{row.map((value, cellIndex) => <td key={cellIndex} className={`${cellIndex === 0 ? "text-white" : "text-slate-300"} py-3 pr-4`}>{value}</td>)}</tr>)}</tbody></table></div>;
}

function insightRecords(rows: ReportRow[], group: (row: ReportRow) => { key: string; label: string }, includeDate = false): Array<InsightRecord & { date?: string }> {
  return rows.map((row) => ({ ...group(row), studentUid: row.result.studentUid, assessmentId: row.assessment.assessmentId, result: row.result, ...(includeDate ? { date: row.assessment.assessmentDate } : {}) }));
}

function InsightTable({ rows, columns }: { rows: AcademicInsightRow[]; columns: string[] }) {
  return <Table headers={columns} rows={rows.map((row) => [row.label, row.students, row.assessments, displayPercent(row.averagePercentage), ...(row.highestPercentage !== undefined ? [displayPercent(row.highestPercentage), displayPercent(row.lowestPercentage)] : [])])} />;
}

export function AcademicOverviewPage() {
  const { profile } = useAuth();
  const [assessments, setAssessments] = useState<Assessment[]>([]);
  const [results, setResults] = useState<AssessmentResult[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [classes, setClasses] = useState<ClassEntity[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [school, setSchool] = useState<School | null>(null);
  const [filters, setFilters] = useState<Filters>(emptyFilters);
  const [selectedStudentUid, setSelectedStudentUid] = useState("");
  const [loading, setLoading] = useState(isFirebaseConfigured);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!profile || !isFirebaseConfigured) return;
    void Promise.all([getSchool(profile.schoolId), listAssessmentsForSchool(profile.schoolId), listResultsForSchool(profile.schoolId), listStudents(profile.schoolId), listClasses(profile.schoolId), listSections(profile.schoolId), listSubjects(profile.schoolId), listTeachers(profile.schoolId)])
      .then(([nextSchool, nextAssessments, nextResults, nextStudents, nextClasses, nextSections, nextSubjects, nextTeachers]) => { setSchool(nextSchool); setAssessments(nextAssessments); setResults(nextResults); setStudents(nextStudents); setClasses(nextClasses); setSections(nextSections); setSubjects(nextSubjects); setTeachers(nextTeachers); })
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Academic overview could not be loaded."))
      .finally(() => setLoading(false));
  }, [profile]);

  if (loading) return <LoadingPage />;
  const classById = new Map(classes.map((item) => [item.classId, item]));
  const sectionById = new Map(sections.map((item) => [item.sectionId, item]));
  const subjectById = new Map(subjects.map((item) => [item.subjectId, item]));
  const teacherByUid = new Map(teachers.map((teacher) => [teacher.uid, teacher]));
  const assessmentById = new Map(assessments.map((assessment) => [assessment.assessmentId, assessment]));
  const studentByUid = new Map(students.filter((student) => student.uid).map((student) => [student.uid!, student]));
  const filteredAssessments = assessments.filter((assessment) => (!filters.academicYear || assessment.academicYear === filters.academicYear) && (!filters.classId || assessment.classId === filters.classId) && (!filters.sectionId || assessment.sectionId === filters.sectionId) && (!filters.subjectId || assessment.subjectId === filters.subjectId) && (!filters.teacherUid || assessment.teacherUid === filters.teacherUid) && (!filters.assessmentId || assessment.assessmentId === filters.assessmentId));
  const assessmentIds = new Set(filteredAssessments.map((assessment) => assessment.assessmentId));
  const reportRows: ReportRow[] = results.filter((result) => assessmentIds.has(result.assessmentId)).flatMap((result) => { const assessment = assessmentById.get(result.assessmentId); return assessment ? [{ assessment, result, student: studentByUid.get(result.studentUid), classItem: classById.get(assessment.classId), section: sectionById.get(assessment.sectionId), subject: subjectById.get(assessment.subjectId), teacher: teacherByUid.get(assessment.teacherUid) }] : []; });
  const summary = summarizeResults(reportRows.map((row) => row.result));
  const subjectInsights = groupBySubject(insightRecords(reportRows, (row) => ({ key: row.assessment.subjectId, label: row.subject?.subjectName ?? row.assessment.subjectId })));
  const classInsights = groupByClass(insightRecords(reportRows, (row) => ({ key: row.assessment.classId, label: row.classItem?.className ?? row.assessment.classId })));
  const sectionInsights = groupBySection(insightRecords(reportRows, (row) => ({ key: row.assessment.sectionId, label: `${row.classItem?.className ?? row.assessment.classId} / ${row.section?.sectionName ?? row.assessment.sectionId}` })));
  const studentInsights = groupByStudent(insightRecords(reportRows, (row) => ({ key: row.result.studentUid, label: row.student?.name ?? row.result.studentUid })));
  const trends = academicTrends(insightRecords(reportRows, () => ({ key: "all", label: "all" }), true));
  const selectedStudent = students.find((student) => student.uid === selectedStudentUid);
  const studentRows = selectedStudent ? reportRows.filter((row) => row.result.studentUid === selectedStudent.uid) : [];
  const studentSubjects = [...new Set(studentRows.map((row) => row.assessment.subjectId))];
  const visibleSections = sections.filter((section) => !filters.classId || section.classId === filters.classId);
  const visibleStudents = students.filter((student) => (!filters.classId || student.classId === filters.classId) && (!filters.sectionId || student.sectionId === filters.sectionId));
  const updateFilter = (key: keyof Filters, value: string) => setFilters((current) => ({ ...current, [key]: value, ...(key === "classId" ? { sectionId: "" } : {}) }));
  const downloadCsv = () => { const header = ["Student", "Permanent student ID", "Registration number", "Class", "Section", "Subject", "Teacher", "Academic year", "Assessment", "Marks obtained", "Maximum marks", "Percentage"]; const rows = reportRows.map(({ assessment, result, student, classItem, section, subject, teacher }) => [student?.name ?? result.studentUid, student?.studentId ?? result.studentId, student?.registrationNumber ?? "", classItem?.className ?? assessment.classId, section?.sectionName ?? assessment.sectionId, subject?.subjectName ?? assessment.subjectId, teacher?.name ?? assessment.teacherUid, assessment.academicYear, assessment.title, result.marksObtained, result.maxMarks, formatAcademicPercentage(result.marksObtained, result.maxMarks)]); const blob = new Blob([academicCsv(header, rows)], { type: "text/csv;charset=utf-8" }); const url = URL.createObjectURL(blob); const link = document.createElement("a"); link.href = url; link.download = "academic-report.csv"; link.click(); URL.revokeObjectURL(url); };
  const years = [...new Set(assessments.map((assessment) => assessment.academicYear))].sort();

  return <><PageHeader eyebrow="Administration" title="Academic monitoring" description="School-scoped academic insights and read-only student profiles." />{!isFirebaseConfigured && <ErrorState>Firebase is not configured. Add environment values to load academic data.</ErrorState>}{error && <ErrorState>{error}</ErrorState>}<Card className="mt-8"><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{(["academicYear", "classId", "sectionId", "subjectId", "teacherUid", "assessmentId"] as const).map((key) => <select key={key} aria-label={key} value={filters[key]} onChange={(event) => updateFilter(key, event.target.value)} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"><option value="">{key === "academicYear" ? "All academic years" : key === "classId" ? "All classes" : key === "sectionId" ? "All sections" : key === "subjectId" ? "All subjects" : key === "teacherUid" ? "All teachers" : "All assessments"}</option>{key === "academicYear" && years.map((value) => <option key={value} value={value}>{value}</option>)}{key === "classId" && classes.map((item) => <option key={item.classId} value={item.classId}>{item.className}</option>)}{key === "sectionId" && visibleSections.map((item) => <option key={item.sectionId} value={item.sectionId}>{item.sectionName}</option>)}{key === "subjectId" && subjects.map((item) => <option key={item.subjectId} value={item.subjectId}>{item.subjectName}</option>)}{key === "teacherUid" && teachers.map((item) => <option key={item.uid} value={item.uid}>{item.name}</option>)}{key === "assessmentId" && assessments.map((item) => <option key={item.assessmentId} value={item.assessmentId}>{item.title}</option>)}</select>)}</div></Card><div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4"><Card><p className="text-sm text-slate-400">Overall percentage</p><p className="mt-2 text-3xl font-semibold text-cyan-300">{summary.totalMaximumMarks > 0 ? `${summary.overallPercentage}%` : "-"}</p></Card><Card><p className="text-sm text-slate-400">Total assessments</p><p className="mt-2 text-3xl font-semibold text-white">{filteredAssessments.length}</p></Card><Card><p className="text-sm text-slate-400">Students with records</p><p className="mt-2 text-3xl font-semibold text-white">{studentInsights.length}</p></Card><Card><p className="text-sm text-slate-400">Subjects with records</p><p className="mt-2 text-3xl font-semibold text-white">{subjectInsights.length}</p></Card></div><Card className="mt-6"><h2 className="text-lg font-semibold text-white">Subject performance</h2><InsightTable rows={subjectInsights} columns={["Subject", "Students", "Assessments", "Average %", "Highest %", "Lowest %"]} /></Card><Card className="mt-6"><h2 className="text-lg font-semibold text-white">Class performance</h2><InsightTable rows={classInsights} columns={["Class", "Students", "Assessments", "Average %"]} /></Card><Card className="mt-6"><h2 className="text-lg font-semibold text-white">Section performance</h2><InsightTable rows={sectionInsights} columns={["Class / Section", "Students", "Assessments", "Average %"]} /></Card><Card className="mt-6"><h2 className="text-lg font-semibold text-white">Student performance</h2><Table headers={["Student", "Permanent ID", "Class", "Section", "Assessments", "Average %"]} rows={studentInsights.map((row) => { const student = studentByUid.get(row.key); return [row.label, student?.studentId ?? "-", classById.get(student?.classId ?? "")?.className ?? "-", sectionById.get(student?.sectionId ?? "")?.sectionName ?? "-", row.assessments, displayPercent(row.averagePercentage)]; })} /></Card><Card className="mt-6"><h2 className="text-lg font-semibold text-white">Academic trends</h2>{trends.length < 2 ? <div className="mt-4"><EmptyState title="Not enough data for an academic trend." /></div> : <Table headers={["Assessment date period", "Average %"]} rows={trends.map((trend) => [trend.period, `${trend.averagePercentage}%`])} />}</Card><Card className="mt-6"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-semibold text-white">Student academic profile</h2><button type="button" onClick={downloadCsv} disabled={reportRows.length === 0} className="rounded-lg border border-cyan-400/40 px-3 py-2 text-sm text-cyan-300 disabled:cursor-not-allowed disabled:opacity-50">Download CSV</button></div><select aria-label="Student" value={selectedStudentUid} onChange={(event) => setSelectedStudentUid(event.target.value)} className="mt-4 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"><option value="">Select a student</option>{visibleStudents.map((student) => <option key={student.studentId} value={student.uid ?? ""}>{student.name} - {student.studentId}</option>)}</select>{selectedStudent ? <><div className="mt-4 grid gap-3 text-sm sm:grid-cols-3"><div><span className="text-slate-500">Student</span><p className="text-white">{selectedStudent.name}</p></div><div><span className="text-slate-500">Permanent ID</span><p className="text-white">{selectedStudent.studentId}</p></div><div><span className="text-slate-500">Registration</span><p className="text-white">{selectedStudent.registrationNumber || "-"}</p></div><div><span className="text-slate-500">School</span><p className="text-white">{school?.schoolName ?? profile?.schoolId ?? "-"}</p></div><div><span className="text-slate-500">Class / Section</span><p className="text-white">{classById.get(selectedStudent.classId)?.className ?? selectedStudent.classId} / {sectionById.get(selectedStudent.sectionId)?.sectionName ?? selectedStudent.sectionId}</p></div><div><span className="text-slate-500">Academic year</span><p className="text-white">{studentRows[0]?.assessment.academicYear ?? classById.get(selectedStudent.classId)?.academicYear ?? "-"}</p></div><div><span className="text-slate-500">Subjects</span><p className="text-white">{studentSubjects.map((subjectId) => subjectById.get(subjectId)?.subjectName ?? subjectId).join(", ") || "-"}</p></div><div><span className="text-slate-500">Total marks</span><p className="text-white">{summarizeResults(studentRows.map((row) => row.result)).totalMarks} / {summarizeResults(studentRows.map((row) => row.result)).totalMaximumMarks}</p></div><div><span className="text-slate-500">Overall percentage</span><p className="text-cyan-300">{summarizeResults(studentRows.map((row) => row.result)).totalMaximumMarks > 0 ? `${summarizeResults(studentRows.map((row) => row.result)).overallPercentage}%` : "-"}</p></div></div><Table headers={["Subject", "Teacher", "Assessment", "Marks", "Maximum", "Percentage"]} rows={studentRows.map(({ assessment, result, subject, teacher }) => [subject?.subjectName ?? assessment.subjectId, teacher?.name ?? assessment.teacherUid, assessment.title, result.marksObtained, result.maxMarks, formatAcademicPercentage(result.marksObtained, result.maxMarks)])} /></> : <div className="mt-4"><EmptyState title="Select a student to inspect the academic profile." /></div>}</Card></>;
}
