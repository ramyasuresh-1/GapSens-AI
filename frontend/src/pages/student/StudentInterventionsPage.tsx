import { useEffect, useState } from "react";
import { Card } from "../../components/ui/Card";
import { EmptyState } from "../../components/feedback/EmptyState";
import { ErrorState } from "../../components/feedback/ErrorState";
import { LoadingPage } from "../../components/feedback/LoadingPage";
import { PageHeader } from "../../components/common/PageHeader";
import { useAuth } from "../../hooks/AuthContext";
import { isFirebaseConfigured } from "../../config/firebase";
import { listLearningGapsForStudent } from "../../services/ai/aiLearningService";
import { generatePlanForStudentSubject } from "../../services/ai/interventionAnalysisService";
import { listStudentByUid, listStudentSubjects } from "../../services/firestore/organizationService";
import type { LearningGapRecord } from "../../services/ai/learningGapEngine";
import type { Student, StudentSubject } from "../../types";
import { listInterventionsForStudent, transitionIntervention, type InterventionRecord } from "../../services/ai/interventionTracking";

export function StudentInterventionsPage() {
  const { profile } = useAuth();
  const [student, setStudent] = useState<Student | null>(null);
  const [links, setLinks] = useState<StudentSubject[]>([]);
  const [gaps, setGaps] = useState<LearningGapRecord[]>([]);
  const [loading, setLoading] = useState(isFirebaseConfigured);
  const [error, setError] = useState("");
  const [interventions, setInterventions] = useState<InterventionRecord[]>([]);
  useEffect(() => {
    if (!profile || !isFirebaseConfigured) return;
    void listStudentByUid(profile.schoolId, profile.uid).then(async (students) => {
      const current = students.find((item) => item.uid === profile.uid);
      if (!current) return;
      const [studentLinks, studentGaps, studentInterventions] = await Promise.all([listStudentSubjects(current.studentId, profile.schoolId, profile.uid), listLearningGapsForStudent(profile.schoolId, profile.uid), listInterventionsForStudent(profile.schoolId, profile.uid)]);
      setStudent(current); setLinks(studentLinks); setGaps(studentGaps); setInterventions(studentInterventions);
    }).catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Your learning plan could not be loaded.")).finally(() => setLoading(false));
  }, [profile]);
  if (loading) return <LoadingPage />;
  const subjects = [...new Set(links.map((link) => link.subjectId))];
  const plans = profile && student ? subjects.map((subjectId) => generatePlanForStudentSubject(gaps, { studentUid: profile.uid, schoolId: profile.schoolId, classId: student.classId, sectionId: student.sectionId, subjectId })).flatMap((plan) => plan.recommendations) : [];
  const execute = async (record: InterventionRecord, status: "IN_PROGRESS" | "COMPLETED") => { if (!profile) return; try { await transitionIntervention(record.id, status, profile.uid); setInterventions((current) => current.map((item) => item.id === record.id ? { ...item, status } : item)); } catch (reason) { setError(reason instanceof Error ? reason.message : "Intervention status could not be updated."); } };
  return <><PageHeader eyebrow="Student workspace" title="My learning plan" description="Supportive next steps based on your assessed progress." />{!isFirebaseConfigured && <ErrorState>Firebase is not configured.</ErrorState>}{error && <ErrorState>{error}</ErrorState>}{interventions.length > 0 && <Card className="mt-8"><h2 className="text-lg font-semibold text-white">Assigned interventions</h2><div className="mt-4 space-y-3">{interventions.map((record) => <div key={record.id} className="rounded-lg border border-slate-800 p-4"><div className="flex flex-wrap justify-between gap-3"><span className="font-semibold text-white">{record.title}</span><span className="text-sm text-cyan-300">{record.status}</span></div><p className="mt-2 text-sm text-slate-300">{record.description}</p>{record.status === "ASSIGNED" && <button type="button" onClick={() => void execute(record, "IN_PROGRESS")} className="mt-3 rounded border border-cyan-400/50 px-3 py-2 text-sm text-cyan-300">Start intervention</button>}{record.status === "IN_PROGRESS" && <button type="button" onClick={() => void execute(record, "COMPLETED")} className="mt-3 rounded border border-emerald-400/50 px-3 py-2 text-sm text-emerald-300">Mark complete</button>}</div>)}</div></Card>}{!student ? <div className="mt-8"><EmptyState title="Student profile not found." /></div> : plans.length === 0 && interventions.length === 0 ? <div className="mt-8"><EmptyState title={gaps.length ? "Your current assessed concepts are on track." : "Not enough learning data yet."}>Recommendations will appear when there is enough evidence from your own assessment results.</EmptyState></div> : plans.length > 0 && <div className="mt-6 space-y-3">{plans.map((item) => <Card key={item.id}><p className="text-xs uppercase tracking-wide text-slate-500">Step {item.recommendedSequence}</p><h2 className="mt-1 text-lg font-semibold text-white">{item.title.replace("fundamentals", "skills")}</h2><p className="mt-2 text-sm text-slate-300">{item.description}</p>{item.type === "REASSESSMENT" && <p className="mt-3 text-xs text-slate-500">A new assessment can help measure your progress after practice.</p>}</Card>)}</div>}</>;
}