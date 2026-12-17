import { useEffect, useState } from "react";
import { Card } from "../../components/ui/Card";
import { useSearchParams } from "react-router-dom";
import { EmptyState } from "../../components/feedback/EmptyState";
import { ErrorState } from "../../components/feedback/ErrorState";
import { LoadingPage } from "../../components/feedback/LoadingPage";
import { PageHeader } from "../../components/common/PageHeader";
import { useAuth } from "../../hooks/AuthContext";
import { isFirebaseConfigured } from "../../config/firebase";
import { listLearningGapsForTeacher, prerequisiteModel } from "../../services/ai/aiLearningService";
import { listMaterialsForTeacherManaged } from "../../services/firestore/materialService";
import { conceptsFromAssessmentEvidence, createKnowledgeGraph, type KnowledgeGraphObservation } from "../../services/ai/knowledgeGraph";
import { listAssessmentsForTeacher, listResultsForAssessment } from "../../services/firestore/academicService";
import { listStudentsForSection, listTeacherAuthorizedSections, listTeacherClasses, listTeacherScopes, listTeacherSubjects } from "../../services/firestore/organizationService";
import type { Assessment, AssessmentResult, ClassEntity, Section, Student, Subject } from "../../types";
import { classifyLearningGap, type LearningGapRecord } from "../../services/ai/learningGapEngine";

const nodeClass: Record<string, string> = { STRONG: "border-emerald-400/50 bg-emerald-400/10", DEVELOPING: "border-cyan-400/50 bg-cyan-400/10", AT_RISK: "border-amber-400/50 bg-amber-400/10", CRITICAL: "border-rose-400/50 bg-rose-400/10", NO_DATA: "border-slate-700 bg-slate-950" };

export function TeacherKnowledgeGraphPage() {
  const { profile } = useAuth();
  const [searchParams] = useSearchParams();
  const [gaps, setGaps] = useState<LearningGapRecord[]>([]);
  const [classes, setClasses] = useState<ClassEntity[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [assessments, setAssessments] = useState<Assessment[]>([]);
  const [results, setResults] = useState<AssessmentResult[]>([]);
  const [materials, setMaterials] = useState<Array<{ subjectId: string; conceptId?: string; conceptName?: string }>>([]);
  const [selection, setSelection] = useState({ classId: "", sectionId: "", subjectId: "", studentUid: "" });
  const [selectedConcept, setSelectedConcept] = useState("");
  const [selectedAssessmentId, setSelectedAssessmentId] = useState("");
  const [loading, setLoading] = useState(isFirebaseConfigured);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!profile || !isFirebaseConfigured) return;
    void Promise.all([listLearningGapsForTeacher(profile.schoolId, profile.uid), listAssessmentsForTeacher(profile.schoolId, profile.uid), listTeacherClasses(profile.schoolId, profile.uid), listTeacherAuthorizedSections(profile.schoolId, profile.uid), listTeacherSubjects(profile.schoolId, profile.uid), listTeacherScopes(profile.schoolId, profile.uid), listMaterialsForTeacherManaged(profile.schoolId, profile.uid).catch(() => [])])
      .then(async ([nextGaps, nextAssessments, nextClasses, nextSections, nextSubjects, scopes, nextMaterials]) => {
        setGaps(nextGaps); setClasses(nextClasses); setSections(nextSections); setSubjects(nextSubjects);
        setMaterials(nextMaterials);
        setAssessments(nextAssessments);
        const resultSets = await Promise.all(nextAssessments.map((assessment) => listResultsForAssessment(profile.schoolId, assessment.assessmentId).catch(() => [] as AssessmentResult[])));
        setResults(resultSets.flat());
        const keys = [...new Set(scopes.map((scope) => `${scope.classId}|${scope.sectionId}`))];
        const roster = await Promise.all(keys.map((key) => { const [classId, sectionId] = key.split("|"); return listStudentsForSection(profile.schoolId, classId, sectionId); }));
        setStudents(roster.flat());
        const requestedStudentUid = searchParams.get("studentUid") ?? "";
        const requestedStudent = roster.flat().find((student) => student.uid === requestedStudentUid);
        const requestedAssessment = nextAssessments.find((assessment) => assessment.assessmentId === searchParams.get("assessmentId"));
        setSelection((current) => ({ ...current, classId: current.classId || requestedAssessment?.classId || requestedStudent?.classId || nextClasses[0]?.classId || "", sectionId: current.sectionId || requestedAssessment?.sectionId || requestedStudent?.sectionId || nextSections[0]?.sectionId || "", subjectId: current.subjectId || requestedAssessment?.subjectId || nextSubjects[0]?.subjectId || "", studentUid: current.studentUid || requestedStudentUid }));
        setSelectedAssessmentId(requestedAssessment?.assessmentId ?? "");
      })
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Knowledge graph could not be loaded."))
      .finally(() => setLoading(false));
  }, [profile, searchParams]);

  if (loading) return <LoadingPage />;
  const authorizedStudents = students.filter((student) => student.classId === selection.classId && student.sectionId === selection.sectionId && student.uid);
  const subjectGaps = gaps.filter((gap) => gap.studentUid === selection.studentUid && gap.subjectId === selection.subjectId && gap.classId === selection.classId && gap.sectionId === selection.sectionId);
  const subjectAssessments = assessments.filter((assessment) => assessment.classId === selection.classId && assessment.sectionId === selection.sectionId && assessment.subjectId === selection.subjectId);
  const scopedAssessments = subjectAssessments.filter((assessment) => assessment.studentUids.includes(selection.studentUid) && results.some((result) => result.assessmentId === assessment.assessmentId && result.studentUid === selection.studentUid)).sort((left, right) => right.assessmentDate.localeCompare(left.assessmentDate));
  const latestAssessmentId = scopedAssessments[0]?.assessmentId ?? searchParams.get("assessmentId") ?? subjectGaps.find((gap) => gap.latestAssessmentId)?.latestAssessmentId ?? "";
  const activeAssessmentId = scopedAssessments.some((assessment) => assessment.assessmentId === selectedAssessmentId) ? selectedAssessmentId : latestAssessmentId;
  const activeAssessment = assessments.find((assessment) => assessment.assessmentId === activeAssessmentId);
  const activeResult = results.find((result) => result.assessmentId === activeAssessmentId && result.studentUid === selection.studentUid);
  const activeConceptGaps: LearningGapRecord[] = activeResult?.conceptScores
    ? Object.entries(activeResult.conceptScores).flatMap(([conceptId, score]) => {
      const historical = subjectGaps.find((gap) => gap.conceptId === conceptId);
      if (!historical) return [];
      return [{ ...historical, performanceScore: score.percentage, recentPerformance: score.percentage, severity: classifyLearningGap(score.percentage), latestAssessmentId: activeAssessmentId, ...(activeAssessment?.title ? { latestAssessmentTitle: activeAssessment.title } : {}), ...(activeAssessment?.assessmentDate ? { latestAssessmentDate: activeAssessment.assessmentDate } : {}) }];
    })
    : activeAssessment?.conceptId && activeResult
      ? subjectGaps.filter((gap) => gap.conceptId === activeAssessment.conceptId).map((gap) => ({ ...gap, performanceScore: activeResult.percentage, recentPerformance: activeResult.percentage, severity: classifyLearningGap(activeResult.percentage), latestAssessmentId: activeAssessmentId, latestAssessmentTitle: activeAssessment.title, latestAssessmentDate: activeAssessment.assessmentDate }))
      : subjectGaps;
  const evidenceConcepts = activeResult?.questionResults ?? [];
  const concepts = conceptsFromAssessmentEvidence(selection.subjectId, subjectAssessments, evidenceConcepts, activeResult?.conceptScores, materials, prerequisiteModel);
  for (const gap of activeConceptGaps) {
    if (!concepts.some((concept) => concept.id === gap.conceptId)) concepts.push({ id: gap.conceptId, subjectId: selection.subjectId, name: gap.conceptName, prerequisiteConceptIds: prerequisiteModel.find((concept) => concept.id === gap.conceptId)?.prerequisiteConceptIds ?? [] });
  }
  const observationTotals = new Map<string, { marksObtained: number; maxMarks: number; performanceScore: number; evidence: string[] }>();
  for (const [conceptId, score] of Object.entries(activeResult?.conceptScores ?? {})) {
    if (!conceptId || !Number.isFinite(score.percentage)) continue;
    observationTotals.set(score.conceptId || conceptId, { marksObtained: score.marksObtained, maxMarks: score.maxMarks, performanceScore: score.percentage, evidence: [] });
  }
  for (const question of activeResult?.questionResults ?? []) {
    if (!question.conceptId) continue;
    const current = observationTotals.get(question.conceptId) ?? { marksObtained: 0, maxMarks: 0, performanceScore: 0, evidence: [] };
    if (!activeResult?.conceptScores && question.marksObtained !== null && question.marksObtained !== undefined && question.maxMarks !== null && question.maxMarks !== undefined) {
      current.marksObtained += question.marksObtained;
      current.maxMarks += question.maxMarks;
      current.performanceScore = current.maxMarks > 0 ? Number(((current.marksObtained / current.maxMarks) * 100).toFixed(2)) : 0;
    }
    if (question.evidence) current.evidence.push(question.evidence);
    observationTotals.set(question.conceptId, current);
  }
  const observations: KnowledgeGraphObservation[] = [...observationTotals.entries()].map(([conceptId, observation]) => ({ ...observation, conceptId, assessmentCount: 1 }));
  const graph = createKnowledgeGraph(selection.subjectId, concepts, activeConceptGaps, observations);
  const selected = graph.nodes.find((node) => node.conceptId === selectedConcept) ?? graph.nodes.find((node) => node.severity === "CRITICAL" || node.severity === "AT_RISK");
  const selectedGap = activeConceptGaps.find((gap) => gap.conceptId === selected?.conceptId);
  const prerequisite = selectedGap?.possibleContributingPrerequisites[0] ?? selectedGap?.strongPrerequisites[0];
  const update = (key: keyof typeof selection, value: string) => { setSelectedAssessmentId(""); setSelection((current) => ({ ...current, [key]: value, ...(key === "classId" ? { sectionId: "", studentUid: "" } : {}), ...(key === "sectionId" ? { studentUid: "" } : {}) })); };
  return <><PageHeader eyebrow="Teacher workspace" title="Knowledge graph" description="Follow prerequisite relationships behind an observed learning gap." />{!isFirebaseConfigured && <ErrorState>Firebase is not configured.</ErrorState>}{error && <ErrorState>{error}</ErrorState>}<Card className="mt-8"><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><select aria-label="Class" value={selection.classId} onChange={(event) => update("classId", event.target.value)} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"><option value="">Class</option>{classes.map((item) => <option key={item.classId} value={item.classId}>{item.className}</option>)}</select><select aria-label="Section" value={selection.sectionId} onChange={(event) => update("sectionId", event.target.value)} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"><option value="">Section</option>{sections.filter((item) => !selection.classId || item.classId === selection.classId).map((item) => <option key={item.sectionId} value={item.sectionId}>{item.sectionName}</option>)}</select><select aria-label="Subject" value={selection.subjectId} onChange={(event) => update("subjectId", event.target.value)} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"><option value="">Subject</option>{subjects.filter((item) => !selection.classId || item.classId === selection.classId).map((item) => <option key={item.subjectId} value={item.subjectId}>{item.subjectName}</option>)}</select><select aria-label="Student" value={selection.studentUid} onChange={(event) => { update("studentUid", event.target.value); setSelectedConcept(""); setSelectedAssessmentId(""); }} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"><option value="">Student</option>{authorizedStudents.map((student) => <option key={student.uid} value={student.uid}>{student.name}</option>)}</select></div></Card>{!selection.studentUid || !selection.subjectId ? <div className="mt-8"><EmptyState title="Select a class, section, subject, and student.">Only values within the teacher's authorized scopes are available.</EmptyState></div> : graph.nodes.length === 0 ? <div className="mt-8"><EmptyState title="No concept structure is configured for this subject.">Add concept metadata to assessments or configure prerequisite concepts for this subject.</EmptyState></div> : <><Card className="mt-6 border-cyan-400/20"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs uppercase tracking-widest text-cyan-300">Latest assessment</p><h2 className="mt-1 text-lg font-semibold text-white">{activeAssessment?.title ?? selectedGap?.latestAssessmentTitle ?? "Assessment evidence"}</h2><p className="mt-1 text-sm text-slate-400">{activeAssessment?.assessmentDate ?? selectedGap?.latestAssessmentDate ?? ""}</p><p className="mt-1 text-sm text-white">Overall score: {activeResult?.percentage ?? "No result"}%</p></div><select aria-label="Assessment" value={activeAssessmentId} onChange={(event) => setSelectedAssessmentId(event.target.value)} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white">{scopedAssessments.map((assessment) => <option key={assessment.assessmentId} value={assessment.assessmentId}>{assessment.title} · {assessment.assessmentDate}</option>)}</select></div></Card><div className="mt-6 grid gap-6 lg:grid-cols-[1.2fr_0.8fr]"><Card><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-semibold text-white">Concept pathway</h2><span className="text-sm text-slate-500">{graph.edges.length} prerequisite relationship{graph.edges.length === 1 ? "" : "s"}</span></div><div className="mt-6 grid gap-3">{graph.nodes.map((node, index) => <div key={node.conceptId}><button type="button" onClick={() => setSelectedConcept(node.conceptId)} className={`w-full rounded-lg border p-4 text-left ${nodeClass[node.severity]} ${selected?.conceptId === node.conceptId ? "ring-2 ring-cyan-300" : ""}`}><div className="flex items-center justify-between gap-3"><span className="font-semibold text-white">{node.name}</span><span className="text-sm text-slate-300">{node.performanceScore === null ? "No data" : `${node.performanceScore}% · ${node.severity}`}</span></div><p className="mt-1 text-xs text-slate-400">{node.assessmentCount ? `${node.assessmentCount} assessment${node.assessmentCount === 1 ? "" : "s"} analyzed` : "No learning performance data available."}</p></button>{index < graph.nodes.length - 1 && <div className="py-1 text-center text-slate-600">↓</div>}</div>)}</div></Card><Card>{!selected ? <EmptyState title="Select a concept to inspect it." /> : <><p className="text-sm text-slate-400">Selected concept</p><h2 className="mt-1 text-xl font-semibold text-white">{selected.name}</h2><div className="mt-4 grid grid-cols-2 gap-3 text-sm"><div><p className="text-slate-500">Latest assessment</p><p className="mt-1 text-cyan-300">{selectedGap?.recentPerformance ?? selected.performanceScore}%</p></div><div><p className="text-slate-500">Previous average</p><p className="mt-1 text-white">{selectedGap?.historicalPerformance === null || selectedGap?.historicalPerformance === undefined ? "No prior data" : `${selectedGap.historicalPerformance}%`}</p></div></div><p className="mt-4 text-sm text-slate-400">Status</p><p className="mt-1 font-semibold text-white">{selected.severity}</p>{selectedGap && selectedGap.historicalPerformance !== null && <p className="mt-2 text-sm text-slate-300">Latest vs previous: {(selectedGap.recentPerformance! - selectedGap.historicalPerformance).toFixed(2)} percentage points</p>}<p className="mt-4 text-sm text-slate-400">Evidence</p><ul className="mt-2 space-y-1 text-sm text-slate-300">{selected.evidence.map((item) => <li key={item}>- {item}</li>)}</ul>{prerequisite && <div className="mt-5 border-t border-slate-800 pt-4"><p className="text-sm text-slate-400">Prerequisite</p><p className="mt-1 text-white">{prerequisite.conceptName} · {prerequisite.performanceScore}% · {prerequisite.severity}</p><p className="mt-2 text-sm text-slate-300">The prerequisite relationship is surfaced as a possible contributing factor because it is present in the configured knowledge graph.</p></div>}</>}</Card></div></>}</>;
}