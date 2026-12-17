import { useEffect, useState } from "react";
import { Card } from "../../components/ui/Card";
import { EmptyState } from "../../components/feedback/EmptyState";
import { ErrorState } from "../../components/feedback/ErrorState";
import { LoadingPage } from "../../components/feedback/LoadingPage";
import { PageHeader } from "../../components/common/PageHeader";
import { useAuth } from "../../hooks/AuthContext";
import { isFirebaseConfigured } from "../../config/firebase";
import { answerCopilotQuestion, type CopilotResponse } from "../../services/ai/aiCopilotService";
import { listLearningGapsForTeacher } from "../../services/ai/aiLearningService";
import { predictRiskForStudentSubject } from "../../services/ai/riskAnalysisService";
import { listInterventionsForTeacher } from "../../services/ai/interventionTracking";
import { listAssessmentsForTeacher, listResultsForAssessment } from "../../services/firestore/academicService";
import { listMaterialsForTeacher } from "../../services/firestore/academicService";
import type { Assessment, AssessmentResult, LearningMaterial } from "../../types";
import { listStudentsForSection, listTeacherScopes } from "../../services/firestore/organizationService";

const prompts = ["Which students need my attention today?", "Why is studentA at high risk?", "Which prerequisite concepts should I teach first?", "What intervention should I prioritize?", "Did studentA improve?", "Which material could help with this gap?"];

export function TeacherAICopilotPage() {
  const { profile } = useAuth();
  const [question, setQuestion] = useState("");
  const [response, setResponse] = useState<CopilotResponse | null>(null);
  const [gaps, setGaps] = useState<Awaited<ReturnType<typeof listLearningGapsForTeacher>>>([]);
  const [risks, setRisks] = useState<Awaited<ReturnType<typeof predictRiskForStudentSubject>>[]>([]);
  const [interventions, setInterventions] = useState<Awaited<ReturnType<typeof listInterventionsForTeacher>>>([]);
  const [assessments, setAssessments] = useState<Assessment[]>([]);
  const [results, setResults] = useState<AssessmentResult[]>([]);
  const [materials, setMaterials] = useState<LearningMaterial[]>([]);
  const [studentNames, setStudentNames] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(isFirebaseConfigured);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!profile || !isFirebaseConfigured) return;
    void Promise.all([listLearningGapsForTeacher(profile.schoolId, profile.uid), listInterventionsForTeacher(profile.schoolId, profile.uid), listAssessmentsForTeacher(profile.schoolId, profile.uid), listMaterialsForTeacher(profile.schoolId, profile.uid), listTeacherScopes(profile.schoolId, profile.uid)]).then(async ([nextGaps, nextInterventions, nextAssessments, nextMaterials, scopes]) => {
      const resultSets = await Promise.all(nextAssessments.map((assessment) => listResultsForAssessment(profile.schoolId, assessment.assessmentId)));
      const nextResults = resultSets.flat();
      const identities = [...new Map(nextGaps.map((gap) => [`${gap.studentUid}|${gap.classId}|${gap.sectionId}|${gap.subjectId}`, { studentUid: gap.studentUid, schoolId: gap.schoolId, classId: gap.classId, sectionId: gap.sectionId, subjectId: gap.subjectId }])).values()];
      setGaps(nextGaps); setInterventions(nextInterventions); setAssessments(nextAssessments); setResults(nextResults); setMaterials(nextMaterials); setRisks(identities.map((identity) => predictRiskForStudentSubject(nextGaps, identity)));
      const roster = await Promise.all([...new Set(scopes.map((scope) => `${scope.classId}|${scope.sectionId}`))].map((key) => { const [classId, sectionId] = key.split("|"); return listStudentsForSection(profile.schoolId, classId, sectionId); }));
      setStudentNames(Object.fromEntries(roster.flat().flatMap((student) => student.uid ? [[student.uid, student.name]] : [])));
    }).catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "AI Copilot context could not be loaded.")).finally(() => setLoading(false));
  }, [profile]);

  if (loading) return <LoadingPage />;
  const context = profile ? { role: "TEACHER" as const, schoolId: profile.schoolId, userUid: profile.uid, studentNames, gaps, risks, interventions, assessments, results, materials } : null;
  const ask = (value = question) => { if (!context || !value.trim()) return; setQuestion(value); setResponse(answerCopilotQuestion(value, context)); };
  return <><PageHeader eyebrow="Teacher workspace" title="AI Copilot" description="Ask GapSens about your authorized students and their learning evidence." />{error && <ErrorState>{error}</ErrorState>}<Card className="mt-8 border-cyan-400/20"><div className="flex items-start justify-between gap-4"><div><p className="text-sm uppercase tracking-widest text-cyan-300">GapSens AI</p><h2 className="mt-2 text-xl font-semibold text-white">Your classroom intelligence assistant</h2></div><span className="rounded-full border border-cyan-400/30 px-3 py-1 text-xs text-cyan-200">Verified context</span></div><div className="mt-6 flex gap-3"><input aria-label="Ask a question" value={question} onChange={(event) => setQuestion(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") ask(); }} placeholder="Ask about your students..." className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-3 text-sm text-white" /><button type="button" onClick={() => ask()} className="rounded-lg bg-cyan-300 px-4 py-3 text-sm font-semibold text-slate-950">Send</button></div><div className="mt-5 flex flex-wrap gap-2">{prompts.map((prompt) => <button key={prompt} type="button" onClick={() => ask(prompt)} className="rounded-full border border-slate-700 px-3 py-2 text-xs text-slate-300 hover:border-cyan-400/60 hover:text-white">{prompt}</button>)}</div></Card>{!response ? <div className="mt-8"><EmptyState title="Start with a classroom question.">Responses are built from existing authorized GapSens analysis.</EmptyState></div> : <Card className="mt-6"><p className="text-xs uppercase tracking-widest text-cyan-300">{response.title}</p><h2 className="mt-2 text-xl font-semibold text-white">{response.insight}</h2><section className="mt-6"><p className="text-sm font-semibold text-white">Evidence</p>{response.evidence.length ? <ul className="mt-2 space-y-1 text-sm text-slate-300">{response.evidence.map((item) => <li key={item}>- {item}</li>)}</ul> : <p className="mt-2 text-sm text-slate-500">No verified evidence available.</p>}</section><section className="mt-6 rounded-lg border border-slate-800 p-4"><p className="text-sm font-semibold text-white">AI interpretation</p><p className="mt-2 text-sm leading-6 text-slate-300">{response.interpretation}</p></section><section className="mt-6"><p className="text-sm font-semibold text-white">Suggested action</p><ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-slate-300">{response.recommendation.map((item) => <li key={item}>{item}</li>)}</ol></section>{response.actions.length > 0 && <div className="mt-6 flex flex-wrap gap-2">{response.actions.map((action) => <a key={action.href} href={action.href} className="rounded border border-cyan-400/40 px-3 py-2 text-sm text-cyan-300">{action.label}</a>)}</div>}<p className="mt-6 text-xs text-slate-600">Answers are limited to this teacher's authorized school, classes, sections, subjects, and students.</p></Card>}</>;
}