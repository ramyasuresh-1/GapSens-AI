import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Card } from "../../components/ui/Card";
import { EmptyState } from "../../components/feedback/EmptyState";
import { ErrorState } from "../../components/feedback/ErrorState";
import { LoadingPage } from "../../components/feedback/LoadingPage";
import { PageHeader } from "../../components/common/PageHeader";
import { useAuth } from "../../hooks/AuthContext";
import { isFirebaseConfigured } from "../../config/firebase";
import { listLearningGapsForTeacher } from "../../services/ai/aiLearningService";
import { predictRiskForStudentSubject } from "../../services/ai/riskAnalysisService";
import { listInterventionsForTeacher, type InterventionRecord } from "../../services/ai/interventionTracking";
import { progressFromAssessmentEvidence } from "../../services/ai/interventionProgress";
import { recommendLearningMaterials } from "../../services/ai/resourceRecommendation";
import { buildAttentionRows, filterControlCenterRows, type AttentionRow, type ControlCenterFilters } from "../../services/ai/learningControlCenter";
import { listAssessmentsForTeacher, listMaterialsForTeacher } from "../../services/firestore/academicService";
import { listResultsForAssessment } from "../../services/firestore/academicService";
import { listStudentsForSection, listTeacherAuthorizedSections, listTeacherClasses, listTeacherScopes, listTeacherSubjects } from "../../services/firestore/organizationService";
import type { Assessment, AssessmentResult, ClassEntity, LearningMaterial, Section, Subject } from "../../types";

const initialFilters: ControlCenterFilters = { search: "", classId: "", sectionId: "", subjectId: "", conceptId: "", severity: "", interventionStatus: "", reassessmentStatus: "" };
const riskColor = { HIGH: "text-rose-300", MEDIUM: "text-amber-300", LOW: "text-emerald-300", INSUFFICIENT_DATA: "text-slate-400" } as const;

export function TeacherLearningControlCenterPage() {
  const { profile } = useAuth();
  const [rows, setRows] = useState<AttentionRow[]>([]);
  const [interventions, setInterventions] = useState<InterventionRecord[]>([]);
  const [materials, setMaterials] = useState<LearningMaterial[]>([]);
  const [assessments, setAssessments] = useState<Assessment[]>([]);
  const [results, setResults] = useState<AssessmentResult[]>([]);
  const [classes, setClasses] = useState<ClassEntity[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [studentNames, setStudentNames] = useState<Record<string, string>>({});
  const [filters, setFilters] = useState<ControlCenterFilters>(initialFilters);
  const [selectedStudentUid, setSelectedStudentUid] = useState("");
  const [loading, setLoading] = useState(isFirebaseConfigured);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!profile || !isFirebaseConfigured) return;

    void (async () => {
      try {
        // Phase 1: scope/organisation queries. Each is independently guarded so a
        // permissions failure on one collection does not block the others.
        // Failure here means the teacher has no (or incomplete) scope documents —
        // the correct result is an empty dropdown, not a blocking error banner.
        const [nextClasses, nextSections, nextSubjects, scopes] = await Promise.all([
          listTeacherClasses(profile.schoolId, profile.uid).catch((reason: unknown) => {
            console.warn("[ControlCenter] listTeacherClasses failed:", reason instanceof Error ? reason.message : reason);
            return [] as ClassEntity[];
          }),
          listTeacherAuthorizedSections(profile.schoolId, profile.uid).catch((reason: unknown) => {
            console.warn("[ControlCenter] listTeacherAuthorizedSections failed:", reason instanceof Error ? reason.message : reason);
            return [] as Section[];
          }),
          listTeacherSubjects(profile.schoolId, profile.uid).catch((reason: unknown) => {
            console.warn("[ControlCenter] listTeacherSubjects failed:", reason instanceof Error ? reason.message : reason);
            return [] as Subject[];
          }),
          listTeacherScopes(profile.schoolId, profile.uid).catch((reason: unknown) => {
            console.warn("[ControlCenter] listTeacherScopes failed:", reason instanceof Error ? reason.message : reason);
            return [] as { classId: string; sectionId: string }[];
          }),
        ] as const);

        setClasses(nextClasses);
        setSections(nextSections);
        setSubjects(nextSubjects);

        // Load roster from scopes (needed for student names)
        const sectionKeys = [...new Set(scopes.map((scope) => `${scope.classId}|${scope.sectionId}`))];
        const rosterSets = await Promise.all(
          sectionKeys.map((key) => {
            const [classId, sectionId] = key.split("|");
            return listStudentsForSection(profile.schoolId, classId, sectionId).catch((reason: unknown) => {
              console.warn("[ControlCenter] listStudentsForSection failed:", reason instanceof Error ? reason.message : reason);
              return [];
            });
          }),
        );
        const nextStudents = rosterSets.flat();
        setStudentNames(
          Object.fromEntries(nextStudents.flatMap((student) => student.uid ? [[student.uid, student.name]] : [])),
        );

        // Phase 2: AI-input data — each query is independently guarded
        const [gaps, nextInterventions, nextMaterials, nextAssessments] = await Promise.all([
          listLearningGapsForTeacher(profile.schoolId, profile.uid).catch((reason: unknown) => {
            console.warn("[ControlCenter] listLearningGapsForTeacher failed:", reason instanceof Error ? reason.message : reason);
            return [];
          }),
          listInterventionsForTeacher(profile.schoolId, profile.uid).catch((reason: unknown) => {
            console.warn("[ControlCenter] listInterventionsForTeacher failed:", reason instanceof Error ? reason.message : reason);
            return [];
          }),
          listMaterialsForTeacher(profile.schoolId, profile.uid).catch((reason: unknown) => {
            console.warn("[ControlCenter] listMaterialsForTeacher failed:", reason instanceof Error ? reason.message : reason);
            return [];
          }),
          listAssessmentsForTeacher(profile.schoolId, profile.uid).catch((reason: unknown) => {
            console.warn("[ControlCenter] listAssessmentsForTeacher failed:", reason instanceof Error ? reason.message : reason);
            return [];
          }),
        ]);

        // Load results for each assessment independently
        const resultSets = await Promise.all(
          nextAssessments.map((assessment) =>
            listResultsForAssessment(profile.schoolId, assessment.assessmentId).catch((reason: unknown) => {
              console.warn("[ControlCenter] listResultsForAssessment failed:", reason instanceof Error ? reason.message : reason);
              return [];
            }),
          ),
        );

        // Compute risk predictions from available gaps
        const risks = [
          ...new Map(
            gaps.map((gap) => [
              `${gap.studentUid}|${gap.classId}|${gap.sectionId}|${gap.subjectId}`,
              predictRiskForStudentSubject(gaps, {
                studentUid: gap.studentUid,
                schoolId: profile.schoolId,
                classId: gap.classId,
                sectionId: gap.sectionId,
                subjectId: gap.subjectId,
              }),
            ]),
          ).values(),
        ];

        setRows(buildAttentionRows(gaps, risks, nextInterventions));
        setInterventions(nextInterventions);
        setMaterials(nextMaterials);
        setAssessments(nextAssessments);
        setResults(resultSets.flat());
      } catch (reason: unknown) {
        // Only reaches here if something unexpected throws outside a guarded query.
        // Individual query failures are caught above and produce empty arrays.
        setError(reason instanceof Error ? reason.message : "Learning Control Center could not be loaded.");
      } finally {
        setLoading(false);
      }
    })();
  }, [profile]);

  if (loading) return <LoadingPage />;
  const filteredRows = filterControlCenterRows(rows, filters, studentNames);
  const selectedRows = filteredRows.filter((row) => row.studentUid === selectedStudentUid);
  const activeInterventions = interventions.filter((item) => !["COMPLETED", "REASSESSED"].includes(item.status));
  const reassessmentRows = interventions.filter((item) => item.reassessmentRequired && item.status === "COMPLETED");
  const recommendedMaterials = [...new Map(filteredRows.flatMap((row) => recommendLearningMaterials(row.gap, materials)).map((item) => [item.material.materialId, item])).values()].slice(0, 6);
  const className = new Map(classes.map((item) => [item.classId, item.className]));
  const sectionName = new Map(sections.map((item) => [item.sectionId, item.sectionName]));
  const subjectName = new Map(subjects.map((item) => [item.subjectId, item.subjectName]));
  const selectedProgress = selectedRows.flatMap((row) => { const intervention = row.intervention; if (!intervention) return []; const progress = progressFromAssessmentEvidence(intervention, assessments, results, row.gap); return [{ intervention, progress }]; });
  const updateFilter = (key: keyof ControlCenterFilters, value: string) => setFilters((current) => ({ ...current, [key]: value }));
  return <><PageHeader eyebrow="Teacher workspace" title="Learning Control Center" description="Monitor learning needs, interventions, resources, and progress across your authorized students." />{error && <ErrorState>{error}</ErrorState>}<Card className="mt-6 border-cyan-400/20"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-sm text-cyan-300">GapSens AI command center</p><p className="mt-1 text-white">See what is happening, why it may be happening, and what to do next.</p></div><Link to="/teacher/ai" className="rounded border border-cyan-400/50 px-3 py-2 text-sm text-cyan-300">Ask GapSens AI</Link></div></Card><div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{[["Students needing attention", new Set(rows.map((row) => row.studentUid)).size, "/teacher/learning-gaps"], ["Active learning gaps", rows.length, "/teacher/learning-gaps"], ["Active interventions", activeInterventions.length, "/teacher/interventions"], ["Ready for reassessment", reassessmentRows.length, "/teacher/intervention-progress"]].map(([label, value, href]) => <Link key={label} to={href as string}><Card className="h-full hover:border-cyan-400/40"><p className="text-sm text-slate-400">{label}</p><p className="mt-2 text-3xl font-semibold text-white">{value || "No data"}</p></Card></Link>)}</div><Card className="mt-6"><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><input aria-label="Search students or concepts" placeholder="Search students or concepts..." value={filters.search} onChange={(event) => updateFilter("search", event.target.value)} className="rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white" /><select aria-label="Class" value={filters.classId} onChange={(event) => updateFilter("classId", event.target.value)} className="rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"><option value="">All classes</option>{classes.map((item) => <option key={item.classId} value={item.classId}>{item.className}</option>)}</select><select aria-label="Section" value={filters.sectionId} onChange={(event) => updateFilter("sectionId", event.target.value)} className="rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"><option value="">All sections</option>{sections.filter((item) => !filters.classId || item.classId === filters.classId).map((item) => <option key={item.sectionId} value={item.sectionId}>{item.sectionName}</option>)}</select><select aria-label="Subject" value={filters.subjectId} onChange={(event) => updateFilter("subjectId", event.target.value)} className="rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"><option value="">All subjects</option>{subjects.filter((item) => !filters.classId || item.classId === filters.classId).map((item) => <option key={item.subjectId} value={item.subjectId}>{item.subjectName}</option>)}</select><select aria-label="Severity" value={filters.severity} onChange={(event) => updateFilter("severity", event.target.value)} className="rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"><option value="">All severities</option><option value="CRITICAL">Critical</option><option value="AT_RISK">At risk</option><option value="DEVELOPING">Developing</option></select><select aria-label="Intervention status" value={filters.interventionStatus} onChange={(event) => updateFilter("interventionStatus", event.target.value)} className="rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"><option value="">Any intervention</option>{["ASSIGNED", "IN_PROGRESS", "COMPLETED", "REASSESSED"].map((status) => <option key={status} value={status}>{status}</option>)}</select><select aria-label="Reassessment status" value={filters.reassessmentStatus} onChange={(event) => updateFilter("reassessmentStatus", event.target.value)} className="rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"><option value="">Any reassessment</option><option value="READY">Ready</option><option value="AWAITING">Awaiting</option></select></div></Card><div className="mt-6 grid gap-6 lg:grid-cols-[1.2fr_0.8fr]"><Card><div className="flex items-center justify-between gap-3"><h2 className="text-lg font-semibold text-white">Students Needing Attention</h2><span className="text-sm text-slate-500">{filteredRows.length} evidence rows</span></div>{filteredRows.length === 0 ? <div className="mt-5"><EmptyState title={rows.length ? "No students match these filters." : "All authorized students are currently on track based on the available learning evidence."} /></div> : <div className="mt-4 space-y-3">{filteredRows.map((row) => <button type="button" key={`${row.studentUid}-${row.gap.conceptId}`} onClick={() => setSelectedStudentUid(row.studentUid)} className={`w-full rounded-lg border p-4 text-left ${selectedStudentUid === row.studentUid ? "border-cyan-400/60 bg-cyan-400/5" : "border-slate-800 hover:border-slate-600"}`}><div className="flex flex-wrap justify-between gap-3"><div><p className="font-semibold text-white">{studentNames[row.studentUid] ?? row.studentUid}</p><p className="mt-1 text-xs text-slate-500">{className.get(row.classId) ?? row.classId} · {sectionName.get(row.sectionId) ?? row.sectionId} · {subjectName.get(row.subjectId) ?? row.subjectId}</p></div><div className="text-right"><p className={`text-sm font-semibold ${riskColor[row.risk?.riskLevel ?? "INSUFFICIENT_DATA"]}`}>{row.risk?.riskLevel ?? "No data"}</p><p className="text-xs text-slate-400">{row.gap.severity} · {row.gap.performanceScore}%</p></div></div><div className="mt-3 flex flex-wrap justify-between gap-2 text-sm"><span className="text-slate-300">Learning area: {row.gap.conceptName}</span><span className="text-cyan-300">{row.intervention ? `Intervention ${row.intervention.status}` : "No active intervention"}</span></div><p className="mt-2 text-xs text-slate-500">Next action: {row.gap.possibleContributingPrerequisites[0] ? `Review ${row.gap.possibleContributingPrerequisites[0].conceptName}` : `Review ${row.gap.conceptName} evidence`}</p></button>)}</div>}</Card><Card>{!selectedStudentUid ? <EmptyState title="Select a student to inspect the learning context." /> : selectedRows.length === 0 ? <EmptyState title="No matching evidence for this student." /> : <><p className="text-sm text-slate-400">Student drill-down</p><h2 className="mt-1 text-xl font-semibold text-white">{studentNames[selectedStudentUid] ?? selectedStudentUid}</h2><p className="mt-1 text-sm text-slate-500">{className.get(selectedRows[0].classId) ?? selectedRows[0].classId} · {sectionName.get(selectedRows[0].sectionId) ?? selectedRows[0].sectionId}</p><div className="mt-5 space-y-4">{selectedRows.map((row) => <div key={row.gap.conceptId} className="rounded border border-slate-800 p-3"><p className="font-semibold text-white">{row.gap.conceptName} · {row.gap.performanceScore}%</p><p className="mt-1 text-sm text-rose-200">{row.gap.severity}</p>{row.gap.possibleContributingPrerequisites.length > 0 && <p className="mt-2 text-sm text-amber-200">Possible prerequisite: {row.gap.possibleContributingPrerequisites.map((item) => `${item.conceptName} (${item.performanceScore}%)`).join(", ")}</p>}<div className="mt-3 flex flex-wrap gap-2"><Link to="/teacher/learning-gaps" className="text-xs text-cyan-300">View gap</Link><Link to="/teacher/risk-analysis" className="text-xs text-cyan-300">View risk</Link><Link to="/teacher/knowledge-graph" className="text-xs text-cyan-300">Knowledge graph</Link></div></div>)}</div>{selectedProgress.length > 0 && <p className="mt-4 text-sm text-slate-400">Progress: {selectedProgress[0].progress.status === "AWAITING_REASSESSMENT" ? "Awaiting reassessment" : selectedProgress[0].progress.outcome}</p>}<Link to="/teacher/ai" className="mt-5 inline-block rounded border border-cyan-400/40 px-3 py-2 text-sm text-cyan-300">Ask about this student</Link></>}</Card></div><div className="mt-6 grid gap-6 lg:grid-cols-3"><Card><h2 className="text-lg font-semibold text-white">Learning Gaps</h2>{filteredRows.length === 0 ? <p className="mt-3 text-sm text-slate-500">No learning gaps have been identified from the available learning evidence.</p> : <div className="mt-4 space-y-3">{[...new Map(filteredRows.map((row) => [row.gap.conceptId, row])).values()].slice(0, 5).map((row) => <div key={row.gap.conceptId} className="rounded border border-slate-800 p-3"><p className="font-semibold text-white">{row.gap.conceptName}</p><p className="mt-1 text-sm text-slate-400">{row.gap.severity} · {new Set(filteredRows.filter((item) => item.gap.conceptId === row.gap.conceptId).map((item) => item.studentUid)).size} affected students</p><p className="mt-1 text-xs text-amber-200">Possible prerequisite: {row.gap.possibleContributingPrerequisites[0]?.conceptName ?? "None identified"}</p></div>)}</div>}</Card><Card><h2 className="text-lg font-semibold text-white">Active Interventions</h2>{activeInterventions.length === 0 ? <p className="mt-3 text-sm text-slate-500">No active interventions.</p> : <div className="mt-4 space-y-3">{activeInterventions.slice(0, 5).map((item) => <div key={item.id} className="rounded border border-slate-800 p-3"><p className="font-semibold text-white">{item.title}</p><p className="mt-1 text-sm text-slate-400">{studentNames[item.studentUid] ?? item.studentUid} · {item.status}</p><Link to="/teacher/intervention-progress" className="mt-2 inline-block text-xs text-cyan-300">Track progress</Link></div>)}</div>}</Card><Card><h2 className="text-lg font-semibold text-white">Recommended Resources</h2>{recommendedMaterials.length === 0 ? <p className="mt-3 text-sm text-slate-500">No matching learning resources are currently available.</p> : <div className="mt-4 space-y-3">{recommendedMaterials.map(({ material, reason }) => <div key={material.materialId} className="rounded border border-slate-800 p-3"><p className="font-semibold text-white">{material.title}</p><p className="mt-1 text-xs text-slate-400">{material.difficulty ?? "Difficulty not specified"} · {material.estimatedMinutes ? `${material.estimatedMinutes} min` : "Time not specified"}</p><p className="mt-2 text-xs text-slate-300">{reason}</p><Link to="/teacher/materials" className="mt-2 inline-block text-xs text-cyan-300">View material</Link></div>)}</div>}</Card></div><Card className="mt-6"><h2 className="text-lg font-semibold text-white">Reassessment</h2>{reassessmentRows.length === 0 ? <p className="mt-3 text-sm text-slate-500">No students are currently ready for reassessment.</p> : <div className="mt-4 grid gap-3 md:grid-cols-2">{reassessmentRows.map((item) => <div key={item.id} className="rounded border border-slate-800 p-3"><p className="font-semibold text-white">{studentNames[item.studentUid] ?? item.studentUid}</p><p className="mt-1 text-sm text-cyan-300">Ready for reassessment</p><p className="mt-1 text-xs text-slate-400">{item.title}</p><Link to="/teacher/intervention-progress" className="mt-2 inline-block text-xs text-cyan-300">Review progress</Link></div>)}</div>}</Card></>;
}
