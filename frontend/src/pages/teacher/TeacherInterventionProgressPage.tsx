import { useEffect, useState } from "react";
import { Card } from "../../components/ui/Card";
import { EmptyState } from "../../components/feedback/EmptyState";
import { ErrorState } from "../../components/feedback/ErrorState";
import { LoadingPage } from "../../components/feedback/LoadingPage";
import { PageHeader } from "../../components/common/PageHeader";
import { useAuth } from "../../hooks/AuthContext";
import { isFirebaseConfigured } from "../../config/firebase";
import { listLearningGapsForTeacher } from "../../services/ai/aiLearningService";
import { listAssessmentsForTeacher, listResultsForAssessment } from "../../services/firestore/academicService";
import { listInterventionsForTeacher, type InterventionRecord } from "../../services/ai/interventionTracking";
import { progressFromAssessmentEvidence, type InterventionProgress } from "../../services/ai/interventionProgress";
import { listStudentsForSection, listTeacherAuthorizedSections, listTeacherClasses, listTeacherScopes, listTeacherSubjects } from "../../services/firestore/organizationService";
import type { ClassEntity, Section, Student, Subject } from "../../types";

type Row = { intervention: InterventionRecord; progress: InterventionProgress };

export function TeacherInterventionProgressPage() {
  const { profile } = useAuth();
  const [rows, setRows] = useState<Row[]>([]);
  const [classes, setClasses] = useState<ClassEntity[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [selection, setSelection] = useState({ classId: "", sectionId: "", subjectId: "", studentUid: "" });
  const [loading, setLoading] = useState(isFirebaseConfigured);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!profile || !isFirebaseConfigured) return;
    void Promise.all([listInterventionsForTeacher(profile.schoolId, profile.uid), listAssessmentsForTeacher(profile.schoolId, profile.uid), listLearningGapsForTeacher(profile.schoolId, profile.uid), listTeacherClasses(profile.schoolId, profile.uid), listTeacherAuthorizedSections(profile.schoolId, profile.uid), listTeacherSubjects(profile.schoolId, profile.uid), listTeacherScopes(profile.schoolId, profile.uid)])
      .then(async ([interventions, assessments, gaps, nextClasses, nextSections, nextSubjects, scopes]) => {
        const resultSets = await Promise.all(assessments.map((assessment) => listResultsForAssessment(profile.schoolId, assessment.assessmentId)));
        const results = resultSets.flat();
        setRows(interventions.map((intervention) => ({ intervention, progress: progressFromAssessmentEvidence(intervention, assessments, results, gaps.find((gap) => gap.studentUid === intervention.studentUid && gap.subjectId === intervention.subjectId && gap.conceptId === intervention.conceptId)) })));
        setClasses(nextClasses); setSections(nextSections); setSubjects(nextSubjects);
        const roster = await Promise.all([...new Set(scopes.map((scope) => `${scope.classId}|${scope.sectionId}`))].map((key) => { const [classId, sectionId] = key.split("|"); return listStudentsForSection(profile.schoolId, classId, sectionId); }));
        setStudents(roster.flat());
      }).catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Intervention progress could not be loaded.")).finally(() => setLoading(false));
  }, [profile]);

  if (loading) return <LoadingPage />;
  const filtered = rows.filter(({ intervention }) => (!selection.classId || intervention.classId === selection.classId) && (!selection.sectionId || intervention.sectionId === selection.sectionId) && (!selection.subjectId || intervention.subjectId === selection.subjectId) && (!selection.studentUid || intervention.studentUid === selection.studentUid));
  const studentName = new Map(students.filter((student) => student.uid).map((student) => [student.uid!, student.name]));
  const update = (key: keyof typeof selection, value: string) => setSelection((current) => ({ ...current, [key]: value, ...(key === "classId" ? { sectionId: "", studentUid: "" } : {}), ...(key === "sectionId" ? { studentUid: "" } : {}) }));
  return <><PageHeader eyebrow="Teacher workspace" title="Intervention progress" description="Compare actual reassessment evidence with the intervention baseline." />{error && <ErrorState>{error}</ErrorState>}<Card className="mt-8"><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><select aria-label="Class" value={selection.classId} onChange={(event) => update("classId", event.target.value)} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"><option value="">Class</option>{classes.map((item) => <option key={item.classId} value={item.classId}>{item.className}</option>)}</select><select aria-label="Section" value={selection.sectionId} onChange={(event) => update("sectionId", event.target.value)} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"><option value="">Section</option>{sections.filter((item) => !selection.classId || item.classId === selection.classId).map((item) => <option key={item.sectionId} value={item.sectionId}>{item.sectionName}</option>)}</select><select aria-label="Subject" value={selection.subjectId} onChange={(event) => update("subjectId", event.target.value)} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"><option value="">Subject</option>{subjects.filter((item) => !selection.classId || item.classId === selection.classId).map((item) => <option key={item.subjectId} value={item.subjectId}>{item.subjectName}</option>)}</select><select aria-label="Student" value={selection.studentUid} onChange={(event) => update("studentUid", event.target.value)} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"><option value="">Student</option>{students.filter((student) => (!selection.classId || student.classId === selection.classId) && (!selection.sectionId || student.sectionId === selection.sectionId) && student.uid).map((student) => <option key={student.uid} value={student.uid}>{student.name}</option>)}</select></div></Card>{filtered.length === 0 ? <div className="mt-8"><EmptyState title="No intervention progress records yet." /></div> : <div className="mt-6 space-y-4">{filtered.map(({ intervention, progress }) => <Card key={intervention.id}><div className="flex flex-wrap justify-between gap-3"><div><p className="text-sm text-slate-400">{studentName.get(intervention.studentUid) ?? "Student"}</p><h2 className="mt-1 text-lg font-semibold text-white">{intervention.title}</h2></div><span className="text-sm text-cyan-300">{intervention.status}</span></div><p className="mt-4 text-sm text-slate-300">{progress.status === "AWAITING_REASSESSMENT" ? "AWAITING REASSESSMENT" : progress.status === "INSUFFICIENT_DATA" ? "Not enough data to determine intervention effectiveness." : `${progress.outcome} · ${progress.improvementPoints! >= 0 ? "+" : ""}${progress.improvementPoints} percentage points`}</p>{progress.baselinePercentage === null && <p className="mt-2 text-xs text-slate-500">Baseline data unavailable.</p>}{progress.baselinePercentage !== null && progress.reassessmentPercentage !== null && <p className="mt-2 text-sm text-slate-400">Before {progress.baselinePercentage}% · After {progress.reassessmentPercentage}%</p>}</Card>)}</div>}</>;
}
