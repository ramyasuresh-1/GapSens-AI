import { useEffect, useState } from "react";
import { Card } from "../../components/ui/Card";
import { EmptyState } from "../../components/feedback/EmptyState";
import { ErrorState } from "../../components/feedback/ErrorState";
import { LoadingPage } from "../../components/feedback/LoadingPage";
import { PageHeader } from "../../components/common/PageHeader";
import { useAuth } from "../../hooks/AuthContext";
import { isFirebaseConfigured } from "../../config/firebase";
import { listLearningGapsForStudent } from "../../services/ai/aiLearningService";
import { buildLearningPath } from "../../services/ai/learningPath";
import { listMaterialsForStudentLibrary, listMaterialAssignmentsForStudent } from "../../services/firestore/materialService";
import { listInterventionsForStudent } from "../../services/ai/interventionTracking";
import { listStudentByUid, listStudentSubjects } from "../../services/firestore/organizationService";

const statusStyle = { COMPLETED: "text-emerald-300", CURRENT: "text-cyan-300", UPCOMING: "text-slate-300", BLOCKED: "text-rose-300" } as const;

export function StudentLearningPathPage() {
  const { profile } = useAuth();
  const [path, setPath] = useState<ReturnType<typeof buildLearningPath> | null>(null);
  const [loading, setLoading] = useState(isFirebaseConfigured);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!profile || !isFirebaseConfigured) return;
    void listStudentByUid(profile.schoolId, profile.uid).then(async (students) => {
      const student = students.find((item) => item.uid === profile.uid);
      if (!student) return;
      const links = await listStudentSubjects(student.studentId, profile.schoolId, profile.uid);
      const [gaps, interventions, assignments] = await Promise.all([listLearningGapsForStudent(profile.schoolId, profile.uid), listInterventionsForStudent(profile.schoolId, profile.uid), listMaterialAssignmentsForStudent(profile.schoolId, profile.uid)]);
      const materials = (await Promise.all([...new Set(links.map((link) => link.subjectId))].map((subjectId) => listMaterialsForStudentLibrary(profile.schoolId, student.classId, student.sectionId, subjectId)))).flat();
      setPath(buildLearningPath(gaps, materials, assignments, interventions));
    }).catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Your learning path could not be loaded.")).finally(() => setLoading(false));
  }, [profile]);

  if (loading) return <LoadingPage />;
  return <><PageHeader eyebrow="Student workspace" title="My Learning Path" description="Your personalized path based on your learning progress." />{error && <ErrorState>{error}</ErrorState>}{!path || path.status === "INSUFFICIENT_DATA" ? <div className="mt-8"><EmptyState title="Your learning path is ready.">No personalized activity is currently available.</EmptyState></div> : path.status === "ON_TRACK" ? <div className="mt-8"><EmptyState title="You're currently on track.">No personalized learning gap has been identified from the available learning evidence.</EmptyState></div> : <div className="mt-8 space-y-6"><Card className="border-cyan-400/30 bg-cyan-950/20"><p className="text-sm uppercase tracking-widest text-cyan-300">Today's Learning Focus</p><h2 className="mt-3 text-2xl font-semibold text-white">{path.focus?.title}</h2><p className="mt-3 text-sm text-slate-300">{path.focus?.reason}</p><div className="mt-5 flex flex-wrap gap-4 text-sm text-slate-400"><span>Concept: {path.focus?.conceptName}</span><span>Difficulty: {path.focus?.difficulty ?? "Not specified"}</span><span>Time: {path.focus?.estimatedMinutes ? `${path.focus.estimatedMinutes} min` : "Not specified"}</span></div>{path.focus?.material?.fileUrl && <a href={path.focus.material.fileUrl} target="_blank" rel="noreferrer" className="mt-5 inline-block rounded bg-cyan-300 px-4 py-2 text-sm font-semibold text-slate-950">Start Learning</a>}</Card><Card><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-sm text-slate-400">Current Learning Goal</p><h2 className="mt-1 text-xl font-semibold text-white">{path.currentGoal?.objective}</h2></div>{path.currentGoal?.material && <span className="text-sm text-cyan-300">{path.currentGoal.material.title}</span>}</div></Card><Card><div className="flex items-center justify-between"><h2 className="text-lg font-semibold text-white">Learning path</h2><span className="text-sm text-slate-500">{path.steps.filter((step) => step.status === "COMPLETED").length} completed activities</span></div><div className="mt-6 space-y-4">{path.steps.map((step, index) => <div key={step.id}><div className="flex gap-4"><div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-slate-700 text-xs text-slate-400">{String(index + 1).padStart(2, "0")}</div><div className="min-w-0 flex-1 rounded-lg border border-slate-800 p-4"><div className="flex flex-wrap justify-between gap-3"><div><h3 className="font-semibold text-white">{step.title}</h3><p className="mt-1 text-sm text-slate-400">{step.conceptName}</p></div><span className={`text-sm font-semibold ${statusStyle[step.status]}`}>{step.status}</span></div><p className="mt-3 text-sm text-slate-300">{step.reason}</p><p className="mt-2 text-xs text-slate-500">{step.estimatedMinutes ? `${step.estimatedMinutes} min` : "Time not specified"} · {step.difficulty ?? "Difficulty not specified"}</p>{step.material?.fileUrl && step.status !== "COMPLETED" && <a href={step.material.fileUrl} target="_blank" rel="noreferrer" className="mt-3 inline-block text-sm text-cyan-300">Continue learning</a>}</div></div>{index < path.steps.length - 1 && <div className="ml-4 h-4 border-l border-dashed border-slate-700" />}</div>)}</div></Card><Card><h2 className="text-lg font-semibold text-white">My progress</h2><div className="mt-4 grid gap-4 sm:grid-cols-3"><div><p className="text-sm text-slate-400">Completed activities</p><p className="mt-1 text-2xl text-white">{path.completedActivities}</p></div><div><p className="text-sm text-slate-400">Active interventions</p><p className="mt-1 text-2xl text-white">{path.activeInterventions}</p></div><div><p className="text-sm text-slate-400">Completed materials</p><p className="mt-1 text-2xl text-white">{path.completedMaterials}</p></div></div><p className="mt-4 text-sm text-slate-400">Reassessment: {path.reassessmentStatus === "AWAITING" ? "No reassessment is currently scheduled." : path.reassessmentStatus === "AVAILABLE" ? "Ready for reassessment." : "No reassessment is currently scheduled."}</p></Card><details className="rounded-xl border border-slate-800 bg-slate-900/60 p-5"><summary className="cursor-pointer font-semibold text-white">Why GapSens recommended this path</summary><p className="mt-3 text-sm leading-6 text-slate-300">Your current learning evidence indicates that reviewing a prerequisite concept may support your current target concept. This is a possible learning need, not a confirmed cause.</p></details><Card><h2 className="text-lg font-semibold text-white">What comes next?</h2><p className="mt-2 text-sm text-slate-300">{path.steps.find((step) => step.status === "UPCOMING")?.title ?? "Continue your current learning activity."}</p><a href="/student/ai" className="mt-4 inline-block rounded border border-cyan-400/40 px-3 py-2 text-sm text-cyan-300">Ask Learning Assistant</a></Card></div>}</>;
}
