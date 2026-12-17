import { useEffect, useState } from "react";
import { Card } from "../../components/ui/Card";
import { EmptyState } from "../../components/feedback/EmptyState";
import { ErrorState } from "../../components/feedback/ErrorState";
import { LoadingPage } from "../../components/feedback/LoadingPage";
import { PageHeader } from "../../components/common/PageHeader";
import { useAuth } from "../../hooks/AuthContext";
import { isFirebaseConfigured } from "../../config/firebase";
import { answerCopilotQuestion, type CopilotResponse } from "../../services/ai/aiCopilotService";
import { listLearningGapsForStudent } from "../../services/ai/aiLearningService";
import { predictRiskForStudentSubject } from "../../services/ai/riskAnalysisService";
import { listInterventionsForStudent } from "../../services/ai/interventionTracking";
import { listStudentByUid, listStudentSubjects } from "../../services/firestore/organizationService";
import { listMaterialsForStudent } from "../../services/firestore/academicService";
import type { Assessment, AssessmentResult, LearningMaterial } from "../../types";

const prompts = ["What should I practice today?", "Why am I struggling with Fractions?", "What should I revise first?", "What should I complete before my reassessment?", "How am I improving?"];

export function StudentAIAssistantPage() {
  const { profile } = useAuth();
  const [question, setQuestion] = useState("");
  const [response, setResponse] = useState<CopilotResponse | null>(null);
  const [gaps, setGaps] = useState<Awaited<ReturnType<typeof listLearningGapsForStudent>>>([]);
  const [interventions, setInterventions] = useState<Awaited<ReturnType<typeof listInterventionsForStudent>>>([]);
  const [materials, setMaterials] = useState<LearningMaterial[]>([]);
  const [student, setStudent] = useState<{ classId: string; sectionId: string } | null>(null);
  const [loading, setLoading] = useState(isFirebaseConfigured);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!profile || !isFirebaseConfigured) return;
    void listStudentByUid(profile.schoolId, profile.uid).then(async (students) => {
      const current = students.find((item) => item.uid === profile.uid);
      if (!current) return;
      const [nextLinks, nextGaps, nextInterventions] = await Promise.all([listStudentSubjects(current.studentId, profile.schoolId, profile.uid), listLearningGapsForStudent(profile.schoolId, profile.uid), listInterventionsForStudent(profile.schoolId, profile.uid)]);
      const nextMaterials = await Promise.all([...new Set(nextLinks.map((link) => link.subjectId))].map((subjectId) => listMaterialsForStudent(profile.schoolId, current.classId, current.sectionId, subjectId)));
      setStudent(current); setGaps(nextGaps); setInterventions(nextInterventions); setMaterials(nextMaterials.flat());
    }).catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Learning Assistant context could not be loaded.")).finally(() => setLoading(false));
  }, [profile]);

  if (loading) return <LoadingPage />;
  const context = profile && student ? { role: "STUDENT" as const, schoolId: profile.schoolId, userUid: profile.uid, studentUid: profile.uid, gaps, risks: gaps.length ? [...new Map(gaps.map((gap) => [`${gap.subjectId}`, predictRiskForStudentSubject(gaps, { studentUid: profile.uid, schoolId: profile.schoolId, classId: student.classId, sectionId: student.sectionId, subjectId: gap.subjectId })])).values()] : [], interventions, assessments: [] as Assessment[], results: [] as AssessmentResult[], materials } : null;
  const ask = (value = question) => { if (!context || !value.trim()) return; setQuestion(value); setResponse(answerCopilotQuestion(value, context)); };
  return <><PageHeader eyebrow="Student workspace" title="Your GapSens Learning Assistant" description="Ask about your learning, gaps, progress, and next steps." />{error && <ErrorState>{error}</ErrorState>}<Card className="mt-8 border-cyan-400/20"><p className="text-sm text-cyan-300">Personal learning support</p><h2 className="mt-2 text-xl font-semibold text-white">What would you like to understand?</h2><div className="mt-6 flex gap-3"><input aria-label="Ask about your learning" value={question} onChange={(event) => setQuestion(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") ask(); }} placeholder="Ask about your learning..." className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-3 text-sm text-white" /><button type="button" onClick={() => ask()} className="rounded-lg bg-cyan-300 px-4 py-3 text-sm font-semibold text-slate-950">Ask</button></div><div className="mt-5 flex flex-wrap gap-2">{prompts.map((prompt) => <button key={prompt} type="button" onClick={() => ask(prompt)} className="rounded-full border border-slate-700 px-3 py-2 text-xs text-slate-300">{prompt}</button>)}</div></Card>{!response ? <div className="mt-8"><EmptyState title="Your assistant is ready.">It uses only your own authorized GapSens records.</EmptyState></div> : <Card className="mt-6"><p className="text-xs uppercase tracking-widest text-cyan-300">{response.title}</p><h2 className="mt-2 text-xl font-semibold text-white">{response.insight}</h2>{response.evidence.length > 0 && <section className="mt-6"><p className="text-sm font-semibold text-white">Your verified evidence</p><ul className="mt-2 space-y-1 text-sm text-slate-300">{response.evidence.map((item) => <li key={item}>- {item}</li>)}</ul></section>}<section className="mt-6 rounded-lg border border-slate-800 p-4"><p className="text-sm font-semibold text-white">A helpful next step</p><p className="mt-2 text-sm leading-6 text-slate-300">{response.recommendation.join(" ")}</p></section>{response.actions.length > 0 && <div className="mt-6 flex flex-wrap gap-2">{response.actions.filter((action) => !action.label.toLowerCase().includes("risk")).map((action) => <a key={action.href} href={action.href} className="rounded border border-cyan-400/40 px-3 py-2 text-sm text-cyan-300">{action.label}</a>)}</div>}<p className="mt-6 text-xs text-slate-600">This assistant is supportive guidance based on your own available evidence.</p></Card>}</>;
}