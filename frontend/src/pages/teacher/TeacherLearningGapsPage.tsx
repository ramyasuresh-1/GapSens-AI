import { useEffect, useState } from "react";
import { Card } from "../../components/ui/Card";
import { EmptyState } from "../../components/feedback/EmptyState";
import { ErrorState } from "../../components/feedback/ErrorState";
import { LoadingPage } from "../../components/feedback/LoadingPage";
import { PageHeader } from "../../components/common/PageHeader";
import { useAuth } from "../../hooks/AuthContext";
import { isFirebaseConfigured } from "../../config/firebase";
import { listLearningGapsForTeacher } from "../../services/ai/aiLearningService";
import { listStudentsForSection, listTeacherAuthorizedSections, listTeacherClasses, listTeacherSubjects } from "../../services/firestore/organizationService";
import type { ClassEntity, Section, Student, Subject } from "../../types";
import type { LearningGapRecord } from "../../services/ai/learningGapEngine";

const severityClass: Record<LearningGapRecord["severity"], string> = { STRONG: "text-emerald-300", DEVELOPING: "text-cyan-300", AT_RISK: "text-amber-300", CRITICAL: "text-rose-300" };

export function TeacherLearningGapsPage() {
  const { profile } = useAuth();
  const [gaps, setGaps] = useState<LearningGapRecord[]>([]);
  const [classes, setClasses] = useState<ClassEntity[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [filters, setFilters] = useState({ classId: "", sectionId: "", subjectId: "" });
  const [loading, setLoading] = useState(isFirebaseConfigured);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!profile || !isFirebaseConfigured) return;
    void Promise.all([listLearningGapsForTeacher(profile.schoolId, profile.uid), listTeacherClasses(profile.schoolId, profile.uid), listTeacherAuthorizedSections(profile.schoolId, profile.uid), listTeacherSubjects(profile.schoolId, profile.uid)])
      .then(async ([nextGaps, nextClasses, nextSections, nextSubjects]) => {
        setGaps(nextGaps); setClasses(nextClasses); setSections(nextSections); setSubjects(nextSubjects);
        const roster = await Promise.all([...new Set(nextGaps.map((gap) => `${gap.classId}|${gap.sectionId}`))].map((key) => { const [classId, sectionId] = key.split("|"); return listStudentsForSection(profile.schoolId, classId, sectionId); }));
        setStudents(roster.flat());
      })
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Learning gaps could not be loaded."))
      .finally(() => setLoading(false));
  }, [profile]);

  if (loading) return <LoadingPage />;
  const filtered = gaps.filter((gap) => (!filters.classId || gap.classId === filters.classId) && (!filters.sectionId || gap.sectionId === filters.sectionId) && (!filters.subjectId || gap.subjectId === filters.subjectId));
  const studentName = new Map(students.filter((student) => student.uid).map((student) => [student.uid!, student.name]));
  const className = new Map(classes.map((item) => [item.classId, item.className]));
  const sectionName = new Map(sections.map((item) => [item.sectionId, item.sectionName]));
  const subjectName = new Map(subjects.map((item) => [item.subjectId, item.subjectName]));
  const grouped = [...new Set(filtered.map((gap) => gap.studentUid))].map((studentUid) => ({ studentUid, gaps: filtered.filter((gap) => gap.studentUid === studentUid) }));
  return <><PageHeader eyebrow="Teacher workspace" title="Learning gaps" description="Explainable signals from authorized assessment data." />{!isFirebaseConfigured && <ErrorState>Firebase is not configured.</ErrorState>}{error && <ErrorState>{error}</ErrorState>}<Card className="mt-8"><div className="grid gap-3 sm:grid-cols-3"><select aria-label="Class" value={filters.classId} onChange={(event) => setFilters({ ...filters, classId: event.target.value, sectionId: "" })} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"><option value="">All authorized classes</option>{classes.map((item) => <option key={item.classId} value={item.classId}>{item.className}</option>)}</select><select aria-label="Section" value={filters.sectionId} onChange={(event) => setFilters({ ...filters, sectionId: event.target.value })} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"><option value="">All authorized sections</option>{sections.filter((item) => !filters.classId || item.classId === filters.classId).map((item) => <option key={item.sectionId} value={item.sectionId}>{item.sectionName}</option>)}</select><select aria-label="Subject" value={filters.subjectId} onChange={(event) => setFilters({ ...filters, subjectId: event.target.value })} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"><option value="">All authorized subjects</option>{subjects.map((item) => <option key={item.subjectId} value={item.subjectId}>{item.subjectName}</option>)}</select></div></Card>{grouped.length === 0 ? <div className="mt-8"><EmptyState title="No learning-gap evidence yet.">Record assessment results to generate an explainable analysis.</EmptyState></div> : <div className="mt-6 space-y-6">{grouped.map(({ studentUid, gaps: studentGaps }) => <Card key={studentUid}><div className="flex flex-wrap items-baseline justify-between gap-2"><div><h2 className="text-lg font-semibold text-white">{studentName.get(studentUid) ?? "Student"}</h2><p className="text-sm text-slate-400">{className.get(studentGaps[0].classId) ?? studentGaps[0].classId} / {sectionName.get(studentGaps[0].sectionId) ?? studentGaps[0].sectionId}</p></div><span className="text-sm text-slate-500">{studentGaps.length} concept{studentGaps.length === 1 ? "" : "s"} analyzed</span></div><div className="mt-5 grid gap-3 md:grid-cols-2">{studentGaps.map((gap) => <div key={`${gap.subjectId}-${gap.conceptId}`} className="rounded-lg border border-slate-800 p-4"><div className="flex justify-between gap-3"><div><p className="text-sm text-slate-400">{subjectName.get(gap.subjectId) ?? gap.subjectId}</p><h3 className="font-semibold text-white">{gap.conceptName}</h3><p className="mt-1 text-xs text-slate-500">Latest: {gap.latestAssessmentTitle ?? "Assessment result"} · {gap.latestAssessmentDate ?? ""}</p></div><div className={`text-right font-semibold ${severityClass[gap.severity]}`}><p>{gap.recentPerformance ?? gap.performanceScore}%</p><p className="text-xs">{gap.severity}</p></div></div>{gap.historicalPerformance !== null && <p className="mt-3 text-sm text-slate-300">Previous average: {gap.historicalPerformance}% · Change: {(gap.recentPerformance! - gap.historicalPerformance).toFixed(2)} points</p>}<p className="mt-4 text-xs uppercase tracking-wide text-slate-500">Detected because</p><ul className="mt-2 space-y-1 text-sm text-slate-300">{gap.evidence.map((item) => <li key={item}>- {item}</li>)}</ul>{gap.possibleContributingPrerequisites.length > 0 && <p className="mt-3 text-sm text-amber-200">Possible contributing prerequisite: {gap.possibleContributingPrerequisites.map((item) => item.conceptName).join(", ")}</p>}{gap.strongPrerequisites.length > 0 && <p className="mt-2 text-sm text-emerald-200">Strong prerequisite: {gap.strongPrerequisites.map((item) => item.conceptName).join(", ")}</p>}</div>)}</div></Card>)}</div>}</>;
}