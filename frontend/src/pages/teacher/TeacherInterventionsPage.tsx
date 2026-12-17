import { assignIntervention, listInterventionsForTeacher, type InterventionRecord } from "../../services/ai/interventionTracking";
import { useEffect, useState } from "react";
import { Card } from "../../components/ui/Card";
import { EmptyState } from "../../components/feedback/EmptyState";
import { ErrorState } from "../../components/feedback/ErrorState";
import { LoadingPage } from "../../components/feedback/LoadingPage";
import { PageHeader } from "../../components/common/PageHeader";
import { useAuth } from "../../hooks/AuthContext";
import { isFirebaseConfigured } from "../../config/firebase";
import { listLearningGapsForTeacher } from "../../services/ai/aiLearningService";
import { generatePlanForStudentSubject } from "../../services/ai/interventionAnalysisService";
import { listMaterialsForTeacherManaged } from "../../services/firestore/materialService";
import { listAssessmentsForTeacher, listResultsForAssessment } from "../../services/firestore/academicService";
import type { InterventionPlan } from "../../services/ai/interventionEngine";
import type { LearningGapRecord } from "../../services/ai/learningGapEngine";
import { listStudentsForSection, listTeacherAuthorizedSections, listTeacherClasses, listTeacherScopes, listTeacherSubjects } from "../../services/firestore/organizationService";
import type { Assessment, AssessmentQuestionResult, AssessmentResult, ClassEntity, LearningMaterial, Section, Student, Subject } from "../../types";

type EvidenceIntervention = {
  conceptId: string;
  conceptName: string;
  wrongCount: number;
  totalVerified: number;
  marksObtained: number;
  maxMarks: number;
  percentage: number;
  priority: "HIGH" | "MEDIUM" | "LOW";
  questions: AssessmentQuestionResult[];
  materials: LearningMaterial[];
};

function buildEvidenceInterventions(assessment: Assessment | undefined, result: AssessmentResult | undefined, materials: LearningMaterial[]): EvidenceIntervention[] {
  if (!assessment || !result?.questionResults?.length) return [];
  const groups = new Map<string, { conceptName: string; questions: AssessmentQuestionResult[] }>();
  for (const question of result.questionResults) {
    if (!question.conceptId || question.conceptMappingStatus === "UNMAPPED" || !["CORRECT", "WRONG"].includes(question.correctness ?? "")) continue;
    const current = groups.get(question.conceptId) ?? { conceptName: question.conceptName ?? question.conceptId, questions: [] };
    current.questions.push(question);
    groups.set(question.conceptId, current);
  }
  return [...groups.entries()].map(([conceptId, group]) => {
    const marksObtained = group.questions.reduce((sum, question) => sum + (question.marksObtained ?? 0), 0);
    const maxMarks = group.questions.reduce((sum, question) => sum + (question.maxMarks ?? 0), 0);
    const percentage = maxMarks > 0 ? Number(((marksObtained / maxMarks) * 100).toFixed(2)) : 0;
    const wrongCount = group.questions.filter((question) => question.correctness === "WRONG").length;
    return {
      conceptId,
      conceptName: group.conceptName,
      wrongCount,
      totalVerified: group.questions.length,
      marksObtained,
      maxMarks,
      percentage,
      priority: (percentage <= 40 ? "HIGH" : percentage < 60 ? "MEDIUM" : "LOW") as EvidenceIntervention["priority"],
      questions: group.questions,
      materials: materials.filter((material) => material.status === "ACTIVE" && material.conceptId === conceptId && material.subjectId === assessment.subjectId && (!material.classId || material.classId === assessment.classId) && (!material.sectionId || material.sectionId === assessment.sectionId)),
    };
  }).filter((item) => item.wrongCount > 0).sort((left, right) => right.wrongCount - left.wrongCount || left.percentage - right.percentage);
}

function EvidenceBasedInterventionView({ student, assessment, result, interventions, onAssign }: { student?: Student; assessment?: Assessment; result?: AssessmentResult; interventions: EvidenceIntervention[]; onAssign: (intervention: EvidenceIntervention) => void }) {
  const unmappedCount = result?.questionResults?.filter((question) => !question.conceptId || question.conceptMappingStatus === "UNMAPPED").length ?? 0;
  return <div className="mt-6 space-y-6"><Card><p className="text-sm text-slate-400">Student</p><h2 className="mt-1 text-xl font-semibold text-white">{student?.name ?? "Student"}</h2><p className="mt-4 text-sm text-slate-400">Assessment</p><p className="mt-1 text-white">{assessment?.title ?? "Assessment"}</p><p className="mt-4 text-sm text-slate-400">Overall score</p><p className="mt-1 text-cyan-300">{result ? `${result.marksObtained} / ${result.maxMarks} (${result.percentage}%)` : "No result"}</p></Card>{interventions.length === 0 ? <EmptyState title="No evidence-based intervention is available yet.">{unmappedCount > 0 ? `${unmappedCount} question${unmappedCount === 1 ? " is" : "s are"} preserved, but could not be mapped to a concept. Add question-to-concept mapping to the assessment before generating an intervention.` : "Only verified CORRECT and WRONG question evidence with a mapped concept is used."}</EmptyState> : <div className="space-y-4">{interventions.map((intervention) => <Card key={intervention.conceptId}><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-xl font-semibold text-white">{intervention.conceptName}</h2><p className="mt-1 text-sm text-slate-400">{intervention.priority} priority</p></div><span className="text-sm text-cyan-300">{intervention.percentage}%</span></div><p className="mt-4 text-sm text-slate-400">Evidence</p><ul className="mt-2 space-y-1 text-sm text-slate-300">{intervention.questions.map((question) => <li key={question.questionNumber}>Q{question.questionNumber}{question.questionText ? ` — ${question.questionText}` : ""} — Student answer: {question.extractedAnswer ?? "Not detected"} — {question.correctness}</li>)}</ul><p className="mt-4 text-sm text-slate-400">Learning gap</p><p className="mt-1 text-sm text-slate-300">{intervention.wrongCount} of {intervention.totalVerified} verified {intervention.wrongCount === 1 ? "question is" : "questions are"} incorrect. Marks: {intervention.marksObtained} / {intervention.maxMarks}.</p><p className="mt-4 text-sm text-slate-400">Recommended material</p>{intervention.materials.length ? intervention.materials.map((material) => <p key={material.materialId} className="mt-1 text-sm text-cyan-300">{material.title}</p>) : <p className="mt-1 text-sm text-slate-500">No active material is mapped to this concept.</p>}<p className="mt-4 text-sm text-slate-400">Recommended action</p><p className="mt-1 text-sm text-slate-300">Review the mapped material and complete targeted {intervention.conceptName} practice, then reassess.</p><button type="button" onClick={() => onAssign(intervention)} className="mt-4 rounded border border-cyan-400/50 px-3 py-2 text-sm text-cyan-300">Assign intervention</button></Card>)}</div>}</div>;
}

export function TeacherInterventionsPage() {
  const { profile } = useAuth();
  const [gaps, setGaps] = useState<LearningGapRecord[]>([]);
  const [classes, setClasses] = useState<ClassEntity[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [selection, setSelection] = useState({ classId: "", sectionId: "", subjectId: "", studentUid: "" });
  const [loading, setLoading] = useState(isFirebaseConfigured);
  const [error, setError] = useState("");
  const [assigned, setAssigned] = useState<InterventionRecord[]>([]);
  const [materials, setMaterials] = useState<Awaited<ReturnType<typeof listMaterialsForTeacherManaged>>>([]);
  const [assessmentResults, setAssessmentResults] = useState<AssessmentResult[]>([]);
  const [assessments, setAssessments] = useState<Assessment[]>([]);

  useEffect(() => {
    if (!profile || !isFirebaseConfigured) return;
    void Promise.all([listLearningGapsForTeacher(profile.schoolId, profile.uid).catch(() => []), listAssessmentsForTeacher(profile.schoolId, profile.uid), listTeacherClasses(profile.schoolId, profile.uid), listTeacherAuthorizedSections(profile.schoolId, profile.uid), listTeacherSubjects(profile.schoolId, profile.uid), listTeacherScopes(profile.schoolId, profile.uid), listMaterialsForTeacherManaged(profile.schoolId, profile.uid).catch(() => [])])
      .then(async ([nextGaps, nextAssessments, nextClasses, nextSections, nextSubjects, scopes, nextMaterials]) => {
        setGaps(nextGaps); setClasses(nextClasses); setSections(nextSections); setSubjects(nextSubjects);
        setMaterials(nextMaterials);
        setAssessments(nextAssessments);
        const resultSets = await Promise.all(nextAssessments.map((assessment) => listResultsForAssessment(profile.schoolId, assessment.assessmentId).catch(() => [] as AssessmentResult[])));
        setAssessmentResults(resultSets.flat());
        const roster = await Promise.all([...new Set(scopes.map((scope) => `${scope.classId}|${scope.sectionId}`))].map((key) => { const [classId, sectionId] = key.split("|"); return listStudentsForSection(profile.schoolId, classId, sectionId); }));
        setStudents(roster.flat());
        setSelection((current) => ({ ...current, classId: current.classId || nextClasses[0]?.classId || "", sectionId: current.sectionId || nextSections[0]?.sectionId || "", subjectId: current.subjectId || nextSubjects[0]?.subjectId || "" }));
      })
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Interventions could not be loaded."))
      .finally(() => setLoading(false));
  }, [profile]);
  useEffect(() => { 
    if (!profile || !isFirebaseConfigured) return; 
    void listInterventionsForTeacher(profile.schoolId, profile.uid)
      .then(setAssigned)
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Assigned interventions could not be loaded.")); 
  }, [profile]);

  if (loading) return <LoadingPage />;
  const authorizedStudents = students.filter((student) => student.classId === selection.classId && student.sectionId === selection.sectionId && student.uid);
  const identity = profile && selection.studentUid && selection.subjectId ? { studentUid: selection.studentUid, schoolId: profile.schoolId, classId: selection.classId, sectionId: selection.sectionId, subjectId: selection.subjectId } : null;
  const plan: InterventionPlan | null = identity ? generatePlanForStudentSubject(gaps, identity, materials) : null;
  const selectedStudent = students.find((student) => student.uid === selection.studentUid);
  const assign = async (recommendation: NonNullable<InterventionPlan["recommendations"]>[number]) => { if (!profile) return; try { const record = await assignIntervention(recommendation, profile.uid); setAssigned((current) => [...current, record]); } catch (reason) { setError(reason instanceof Error ? reason.message : "Intervention could not be assigned."); } };
  const update = (key: keyof typeof selection, value: string) => setSelection((current) => ({ ...current, [key]: value, ...(key === "classId" ? { sectionId: "", studentUid: "" } : {}), ...(key === "sectionId" ? { studentUid: "" } : {}) }));
  const evidenceRows = assessmentResults.filter((result) => result.studentUid === selection.studentUid).map((result) => ({ result, assessment: assessments.find((assessment) => assessment.assessmentId === result.assessmentId) })).filter((item): item is { result: AssessmentResult; assessment: Assessment } => Boolean(item.assessment && item.assessment.classId === selection.classId && item.assessment.sectionId === selection.sectionId && item.assessment.subjectId === selection.subjectId)).sort((left, right) => right.assessment.assessmentDate.localeCompare(left.assessment.assessmentDate));
  const latestEvidence = evidenceRows.find((item) => item.result.questionResults?.length) ?? evidenceRows[0];
  const evidenceInterventions = buildEvidenceInterventions(latestEvidence?.assessment, latestEvidence?.result, materials);
  if (selection.studentUid && selection.subjectId) return <><PageHeader eyebrow="Teacher workspace" title="Interventions" description="Evidence-based next steps for an observed learning problem." />{!isFirebaseConfigured && <ErrorState>Firebase is not configured.</ErrorState>}{error && <ErrorState>{error}</ErrorState>}<Card className="mt-8"><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><select aria-label="Class" value={selection.classId} onChange={(event) => update("classId", event.target.value)} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"><option value="">Class</option>{classes.map((item) => <option key={item.classId} value={item.classId}>{item.className}</option>)}</select><select aria-label="Section" value={selection.sectionId} onChange={(event) => update("sectionId", event.target.value)} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"><option value="">Section</option>{sections.filter((item) => !selection.classId || item.classId === selection.classId).map((item) => <option key={item.sectionId} value={item.sectionId}>{item.sectionName}</option>)}</select><select aria-label="Subject" value={selection.subjectId} onChange={(event) => update("subjectId", event.target.value)} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"><option value="">Subject</option>{subjects.filter((item) => !selection.classId || item.classId === selection.classId).map((item) => <option key={item.subjectId} value={item.subjectId}>{item.subjectName}</option>)}</select><select aria-label="Student" value={selection.studentUid} onChange={(event) => update("studentUid", event.target.value)} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"><option value="">Student</option>{authorizedStudents.map((student) => <option key={student.uid} value={student.uid}>{student.name}</option>)}</select></div></Card><EvidenceBasedInterventionView student={selectedStudent} assessment={latestEvidence?.assessment} result={latestEvidence?.result} interventions={evidenceInterventions} onAssign={(intervention) => { const recommendation = plan?.recommendations.find((item) => item.conceptId === intervention.conceptId); if (recommendation) void assign(recommendation); }} /></>;
  return <><PageHeader eyebrow="Teacher workspace" title="Interventions" description="Evidence-based next steps for an observed learning problem." />{!isFirebaseConfigured && <ErrorState>Firebase is not configured.</ErrorState>}{error && <ErrorState>{error}</ErrorState>}<Card className="mt-8"><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><select aria-label="Class" value={selection.classId} onChange={(event) => update("classId", event.target.value)} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"><option value="">Class</option>{classes.map((item) => <option key={item.classId} value={item.classId}>{item.className}</option>)}</select><select aria-label="Section" value={selection.sectionId} onChange={(event) => update("sectionId", event.target.value)} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"><option value="">Section</option>{sections.filter((item) => !selection.classId || item.classId === selection.classId).map((item) => <option key={item.sectionId} value={item.sectionId}>{item.sectionName}</option>)}</select><select aria-label="Subject" value={selection.subjectId} onChange={(event) => update("subjectId", event.target.value)} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"><option value="">Subject</option>{subjects.filter((item) => !selection.classId || item.classId === selection.classId).map((item) => <option key={item.subjectId} value={item.subjectId}>{item.subjectName}</option>)}</select><select aria-label="Student" value={selection.studentUid} onChange={(event) => update("studentUid", event.target.value)} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"><option value="">Student</option>{authorizedStudents.map((student) => <option key={student.uid} value={student.uid}>{student.name}</option>)}</select></div></Card>{!plan ? <div className="mt-8"><EmptyState title="Select a class, section, subject, and student.">Only teacher-authorized values are available.</EmptyState></div> : <div className="mt-6 space-y-6"><Card><p className="text-sm text-slate-400">Student</p><h2 className="mt-1 text-xl font-semibold text-white">{selectedStudent?.name ?? "Student"}</h2><p className="mt-4 text-sm text-slate-400">Recommendation status</p><p className="mt-1 text-cyan-300">{plan.status}</p>{plan.status === "INSUFFICIENT_DATA" && <p className="mt-4 text-sm text-slate-300">{plan.message}</p>}</Card>{plan.recommendations.length === 0 && plan.status === "RECOMMENDED" ? <EmptyState title="No intervention is recommended for this currently strong concept." /> : <div className="space-y-3">{plan.recommendations.map((item) => { const record = assigned.find((candidate) => candidate.id === item.id); return <Card key={item.id}><div className="flex flex-wrap justify-between gap-3"><div><p className="text-xs uppercase tracking-wide text-slate-500">Step {item.recommendedSequence} · {item.type}</p><h2 className="mt-1 text-lg font-semibold text-white">{item.title}</h2></div><span className={`text-sm font-semibold ${item.priority === "HIGH" ? "text-rose-300" : item.priority === "MEDIUM" ? "text-amber-300" : "text-emerald-300"}`}>{record?.status ?? `${item.priority} priority`}</span></div><p className="mt-3 text-sm text-slate-300">{item.description}</p><p className="mt-4 text-sm text-slate-400">Why</p><p className="mt-1 text-sm text-slate-300">{item.reason}</p>{item.latestAssessmentId && <p className="mt-3 text-xs text-slate-500">Latest assessment: {item.latestAssessmentId}{item.questionNumbers?.length ? ` · Questions: ${item.questionNumbers.join(", ")}` : ""}</p>}<ul className="mt-3 space-y-1 text-xs text-slate-500">{item.evidence.map((evidence) => <li key={evidence}>- {evidence}</li>)}</ul>{item.recommendedMaterials?.length ? <div className="mt-4"><p className="text-sm text-slate-400">Recommended material</p>{item.recommendedMaterials.map((material) => <p key={material.materialId} className="mt-1 text-sm text-cyan-300">{material.title}</p>)}</div> : null}{record ? <p className="mt-3 text-xs text-cyan-300">Assigned and awaiting student execution.</p> : <button type="button" onClick={() => void assign(item)} className="mt-4 rounded border border-cyan-400/50 px-3 py-2 text-sm text-cyan-300">Assign intervention</button>}</Card>; })}</div>}</div>}</>;
}