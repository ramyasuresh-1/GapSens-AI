import { useEffect, useState } from "react";
import { Card } from "../../components/ui/Card";
import { EmptyState } from "../../components/feedback/EmptyState";
import { ErrorState } from "../../components/feedback/ErrorState";
import { LoadingPage } from "../../components/feedback/LoadingPage";
import { PageHeader } from "../../components/common/PageHeader";
import { useAuth } from "../../hooks/AuthContext";
import { isFirebaseConfigured } from "../../config/firebase";
import { listLearningGapsForTeacher } from "../../services/ai/aiLearningService";
import { predictRiskForStudentSubject } from "../../services/ai/riskAnalysisService";
import { listStudentsForSection, listTeacherAuthorizedSections, listTeacherClasses, listTeacherScopes, listTeacherSubjects } from "../../services/firestore/organizationService";
import type { ClassEntity, Section, Student, Subject } from "../../types";
import type { LearningGapRecord } from "../../services/ai/learningGapEngine";
import type { RiskPrediction } from "../../services/ai/riskPrediction";

const riskColor: Record<RiskPrediction["riskLevel"], string> = { LOW: "text-emerald-300", MEDIUM: "text-amber-300", HIGH: "text-rose-300", INSUFFICIENT_DATA: "text-slate-300" };

export function TeacherRiskAnalysisPage() {
  const { profile } = useAuth();
  const [gaps, setGaps] = useState<LearningGapRecord[]>([]);
  const [classes, setClasses] = useState<ClassEntity[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [selection, setSelection] = useState({ classId: "", sectionId: "", subjectId: "", studentUid: "" });
  const [loading, setLoading] = useState(isFirebaseConfigured);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!profile || !isFirebaseConfigured) return;
    void Promise.all([listLearningGapsForTeacher(profile.schoolId, profile.uid), listTeacherClasses(profile.schoolId, profile.uid), listTeacherAuthorizedSections(profile.schoolId, profile.uid), listTeacherSubjects(profile.schoolId, profile.uid), listTeacherScopes(profile.schoolId, profile.uid)])
      .then(async ([nextGaps, nextClasses, nextSections, nextSubjects, scopes]) => {
        setGaps(nextGaps); setClasses(nextClasses); setSections(nextSections); setSubjects(nextSubjects);
        const roster = await Promise.all([...new Set(scopes.map((scope) => `${scope.classId}|${scope.sectionId}`))].map((key) => { const [classId, sectionId] = key.split("|"); return listStudentsForSection(profile.schoolId, classId, sectionId); }));
        setStudents(roster.flat());
        setSelection((current) => ({ ...current, classId: current.classId || nextClasses[0]?.classId || "", sectionId: current.sectionId || nextSections[0]?.sectionId || "", subjectId: current.subjectId || nextSubjects[0]?.subjectId || "" }));
      })
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Risk analysis could not be loaded."))
      .finally(() => setLoading(false));
  }, [profile]);

  if (loading) return <LoadingPage />;
  const authorizedStudents = students.filter((student) => student.classId === selection.classId && student.sectionId === selection.sectionId && student.uid);
  const identity = profile && selection.studentUid && selection.subjectId ? { studentUid: selection.studentUid, schoolId: profile.schoolId, classId: selection.classId, sectionId: selection.sectionId, subjectId: selection.subjectId } : null;
  const prediction = identity ? predictRiskForStudentSubject(gaps, identity) : null;
  const selectedGaps = identity ? gaps.filter((gap) => gap.studentUid === identity.studentUid && gap.subjectId === identity.subjectId && gap.classId === identity.classId && gap.sectionId === identity.sectionId) : [];
  const overview = profile && selection.classId && selection.sectionId && selection.subjectId ? authorizedStudents.map((student) => predictRiskForStudentSubject(gaps, { studentUid: student.uid!, schoolId: profile.schoolId, classId: selection.classId, sectionId: selection.sectionId, subjectId: selection.subjectId })) : [];
  const update = (key: keyof typeof selection, value: string) => setSelection((current) => ({ ...current, [key]: value, ...(key === "classId" ? { sectionId: "", studentUid: "" } : {}), ...(key === "sectionId" ? { studentUid: "" } : {}) }));
  return <><PageHeader eyebrow="Teacher workspace" title="Risk analysis" description="A transparent prediction built from authorized learning-gap evidence." />{!isFirebaseConfigured && <ErrorState>Firebase is not configured.</ErrorState>}{error && <ErrorState>{error}</ErrorState>}<Card className="mt-8"><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><select aria-label="Class" value={selection.classId} onChange={(event) => update("classId", event.target.value)} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"><option value="">Class</option>{classes.map((item) => <option key={item.classId} value={item.classId}>{item.className}</option>)}</select><select aria-label="Section" value={selection.sectionId} onChange={(event) => update("sectionId", event.target.value)} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"><option value="">Section</option>{sections.filter((item) => !selection.classId || item.classId === selection.classId).map((item) => <option key={item.sectionId} value={item.sectionId}>{item.sectionName}</option>)}</select><select aria-label="Subject" value={selection.subjectId} onChange={(event) => update("subjectId", event.target.value)} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"><option value="">Subject</option>{subjects.filter((item) => !selection.classId || item.classId === selection.classId).map((item) => <option key={item.subjectId} value={item.subjectId}>{item.subjectName}</option>)}</select><select aria-label="Student" value={selection.studentUid} onChange={(event) => update("studentUid", event.target.value)} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"><option value="">Student</option>{authorizedStudents.map((student) => <option key={student.uid} value={student.uid}>{student.name}</option>)}</select></div></Card>{overview.length > 0 && <div className="mt-6 grid gap-3 sm:grid-cols-4">{(["HIGH", "MEDIUM", "LOW", "INSUFFICIENT_DATA"] as const).map((level) => <Card key={level}><p className="text-sm text-slate-400">{level === "INSUFFICIENT_DATA" ? "Insufficient data" : level}</p><p className={`mt-2 text-2xl font-semibold ${riskColor[level]}`}>{overview.filter((item) => item.riskLevel === level).length}</p><p className="mt-1 text-xs text-slate-500">authorized students</p></Card>)}</div>}{!prediction ? <div className="mt-8"><EmptyState title="Select a class, section, subject, and student.">Only teacher-authorized academic values are available.</EmptyState></div> : <div className="mt-6 space-y-6"><Card><div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-sm text-slate-400">{students.find((student) => student.uid === prediction.studentUid)?.name ?? "Student"}</p><h2 className="mt-1 text-2xl font-semibold text-white">Predicted learning risk</h2></div><div className="text-right"><p className={`text-3xl font-semibold ${riskColor[prediction.riskLevel]}`}>{prediction.riskScore === null ? "Unavailable" : `${prediction.riskScore}%`}</p><p className={`text-sm font-semibold ${riskColor[prediction.riskLevel]}`}>{prediction.riskLevel}</p></div></div>{prediction.riskLevel === "INSUFFICIENT_DATA" ? <div className="mt-6 rounded-lg border border-slate-800 p-4 text-sm text-slate-300">{prediction.explanation.join(" ")}</div> : <><p className="mt-5 text-sm text-slate-400">Model: RuleBasedRiskPredictor. The prediction is a transparent prototype, not a trained ML model.</p><div className="mt-5 grid gap-2">{prediction.shapValues.map((item) => <div key={item.feature} className="rounded border border-slate-800 p-3"><div className="flex justify-between gap-3 text-sm"><span className="text-slate-200">{item.feature}</span><span className={item.shapValue >= 0 ? "text-rose-300" : "text-emerald-300"}>{item.shapValue >= 0 ? "+" : ""}{item.shapValue}</span></div><div className="mt-2 h-2 rounded bg-slate-800"><div className={`h-2 rounded ${item.shapValue >= 0 ? "bg-rose-400" : "bg-emerald-400"}`} style={{ width: `${Math.min(Math.abs(item.shapValue), 100)}%` }} /></div><p className="mt-1 text-xs text-slate-500">Value {item.featureValue} · {item.direction} · rank {item.rank}</p></div>)}</div><p className="mt-4 text-xs text-slate-500">Exact additive attribution for this rule model: base value {prediction.baseValue} plus contributions. Positive values increase predicted risk; negative values reduce it.</p></>}</Card>{selectedGaps.length === 0 ? <EmptyState title="No learning-gap evidence available for this selection." /> : <Card><h2 className="text-lg font-semibold text-white">Risk context</h2><div className="mt-4 space-y-3">{selectedGaps.filter((gap) => gap.severity !== "STRONG").slice(0, 3).map((gap) => <div key={gap.conceptId} className="flex flex-wrap justify-between gap-2 rounded border border-slate-800 p-3"><span className="text-white">{gap.conceptName}</span><span className="text-amber-300">{gap.performanceScore}% · {gap.severity}</span></div>)}</div></Card>}</div>}</>;
}