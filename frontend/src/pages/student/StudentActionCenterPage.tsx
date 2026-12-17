import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Card } from "../../components/ui/Card";
import { Badge } from "../../components/ui/Badge";
import { EmptyState } from "../../components/feedback/EmptyState";
import { ErrorState } from "../../components/feedback/ErrorState";
import { LoadingPage } from "../../components/feedback/LoadingPage";
import { PageHeader } from "../../components/common/PageHeader";
import { useAuth } from "../../hooks/AuthContext";
import { isFirebaseConfigured } from "../../config/firebase";
import { listLearningGapsForStudent } from "../../services/ai/aiLearningService";
import { listInterventionsForStudent } from "../../services/ai/interventionTracking";
import { buildLearningPath } from "../../services/ai/learningPath";
import { listMaterialAssignmentsForStudent, listMaterialsForStudentLibrary } from "../../services/firestore/materialService";
import { listStudentByUid, listStudentSubjects } from "../../services/firestore/organizationService";
import { buildStudentActionSummary } from "../../services/ai/actionCenterService";
import { computeStudentAlerts, type GapSensAlert } from "../../services/ai/alertService";
import type { InterventionRecord } from "../../services/ai/interventionTracking";
import { listAssessmentsForStudentOfflineAware, listResultsForStudentOfflineAware } from "../../services/firestore/academicService";
import { StudentAnswerAnalysis } from "../../components/academic/StudentAnswerAnalysis";
import type { Assessment, AssessmentResult, LearningMaterial } from "../../types";

// ---------------------------------------------------------------------------
// Severity meta
// ---------------------------------------------------------------------------

const severityStyle: Record<GapSensAlert["severity"], { bar: string; badge: "neutral" | "warning" | "success"; text: string }> = {
  CRITICAL: { bar: "bg-rose-500",   badge: "warning", text: "text-rose-300" },
  HIGH:     { bar: "bg-amber-400",  badge: "warning", text: "text-amber-300" },
  MEDIUM:   { bar: "bg-cyan-500",   badge: "neutral",  text: "text-cyan-300" },
  LOW:      { bar: "bg-slate-500",  badge: "neutral",  text: "text-slate-300" },
  INFO:     { bar: "bg-emerald-500", badge: "success", text: "text-emerald-300" },
};

function AlertCard({ alert }: { alert: GapSensAlert }) {
  const s = severityStyle[alert.severity];
  return (
    <Card className="flex flex-col">
      <div className={`-mx-5 -mt-5 h-1 rounded-t-xl ${s.bar}`} />
      <div className="mt-4 flex flex-wrap items-start justify-between gap-2">
        <p className="text-xs uppercase tracking-widest text-slate-400">
          {alert.category.replace(/_/g, " ")}
        </p>
        <Badge tone={s.badge}>
          <span className={s.text}>{alert.severity}</span>
        </Badge>
      </div>
      <p className="mt-2 text-sm font-semibold text-white">{alert.title}</p>
      <p className="mt-1 text-sm text-slate-300">{alert.message}</p>
      {alert.evidence.length > 0 && (
        <ul className="mt-3 space-y-1">
          {alert.evidence.slice(0, 3).map((e) => (
            <li key={e} className="flex items-start gap-1.5 text-xs text-slate-400">
              <span className="mt-0.5 shrink-0 text-cyan-400">›</span>
              {e}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-xs italic text-slate-600">{alert.context}</p>
      <Link to={alert.href} className="mt-auto pt-4 text-xs text-cyan-300 hover:underline">
        Go there →
      </Link>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export function StudentActionCenterPage() {
  const { profile } = useAuth();

  type PageData = {
    summary: ReturnType<typeof buildStudentActionSummary>;
    alerts: GapSensAlert[];
    latestEvidence: { assessment: Assessment; result: AssessmentResult } | null;
  };

  const [data, setData] = useState<PageData | null>(null);
  const [materials, setMaterials] = useState<LearningMaterial[]>([]);
  const [loading, setLoading] = useState(isFirebaseConfigured);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!profile || !isFirebaseConfigured) return;
    const { schoolId, uid: studentUid } = profile;

    void (async () => {
      try {
        const students = await listStudentByUid(schoolId, studentUid);
        const student = students[0];

        // No student profile yet — show insufficient data gracefully
        if (!student) {
          const emptyPath = {
            status: "INSUFFICIENT_DATA" as const,
            focus: null,
            currentGoal: null,
            steps: [],
            recommendations: [],
            completedActivities: 0,
            activeInterventions: 0,
            completedMaterials: 0,
            reassessmentStatus: "NONE" as const,
          };
          setData({
            summary: buildStudentActionSummary(emptyPath, [], []),
            alerts: [],
            latestEvidence: null,
          });
          return;
        }

        const [gaps, interventions, materialAssignments, studentSubjects, resultRecords] = await Promise.all([
          listLearningGapsForStudent(schoolId, studentUid),
          listInterventionsForStudent(schoolId, studentUid),
          listMaterialAssignmentsForStudent(schoolId, studentUid),
          listStudentSubjects(student.studentId, schoolId, studentUid),
          listResultsForStudentOfflineAware(schoolId, studentUid),
        ]);
        const assessmentsById = new Map((await listAssessmentsForStudentOfflineAware(schoolId, studentUid)).map((assessment) => [assessment.assessmentId, assessment]));
        const latestEvidence = resultRecords.map((result) => ({ result, assessment: assessmentsById.get(result.assessmentId) })).filter((item): item is { result: AssessmentResult; assessment: Assessment } => Boolean(item.assessment)).sort((left, right) => right.result.updatedAt.localeCompare(left.result.updatedAt))[0] ?? null;

        const materialSets = await Promise.all(
          studentSubjects.map((ss) =>
            listMaterialsForStudentLibrary(schoolId, ss.classId, ss.sectionId, ss.subjectId),
          ),
        );
        const materials = materialSets.flat();
        setMaterials(materials);

        const path = buildLearningPath(gaps, materials, materialAssignments, interventions);
        const summary = buildStudentActionSummary(path, interventions, materialAssignments);
        const alerts = computeStudentAlerts(path, interventions, materialAssignments);

        setData({ summary, alerts, latestEvidence });
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : "Action center could not be loaded.");
      } finally {
        setLoading(false);
      }
    })();
  }, [profile]);

  if (loading) return <LoadingPage />;

  if (!data) {
    return (
      <>
        <PageHeader eyebrow="Student" title="Action Center" description="What should I do today?" />
        {error && <ErrorState>{error}</ErrorState>}
        <div className="mt-8">
          <EmptyState title="No data is available yet." />
        </div>
      </>
    );
  }

  const { summary, alerts, latestEvidence } = data;
  const urgentAlerts = alerts.filter((a) => a.severity === "HIGH" || a.severity === "CRITICAL");
  const otherAlerts = alerts.filter((a) => a.severity !== "HIGH" && a.severity !== "CRITICAL");

  return (
    <>
      <PageHeader
        eyebrow="Student"
        title="Action Center"
        description="What should I do today?"
        actions={
          <Link
            to="/student/learning-path"
            className="rounded border border-cyan-400/50 px-3 py-2 text-sm text-cyan-300"
          >
            My Learning Path
          </Link>
        }
      />

      {/* Today's learning focus */}
      {summary.todayFocus ? (
        <Card className="mt-6 border-cyan-400/30">
          <p className="text-xs uppercase tracking-widest text-cyan-300">Today's Learning Focus</p>
          <h2 className="mt-2 text-xl font-semibold text-white">{summary.todayFocus.title}</h2>
          <p className="mt-1 text-sm text-slate-400">{summary.todayFocus.conceptName}</p>
          <p className="mt-3 text-sm leading-6 text-slate-300">{summary.todayFocus.reason}</p>
          {summary.todayFocus.estimatedMinutes && (
            <p className="mt-2 text-xs text-slate-500">
              Estimated: {summary.todayFocus.estimatedMinutes} min
            </p>
          )}
          <p className="mt-3 text-xs italic text-slate-600">
            Based on your current learning-gap evidence. This is a suggested focus, not a requirement.
          </p>
          <Link
            to="/student/learning-path"
            className="mt-4 inline-block text-sm text-cyan-300 hover:underline"
          >
            View full learning path →
          </Link>
        </Card>
      ) : summary.pathStatus === "ON_TRACK" ? (
        <Card className="mt-6 border-emerald-400/30">
          <p className="text-xs uppercase tracking-widest text-emerald-300">Learning Status</p>
          <h2 className="mt-2 text-xl font-semibold text-white">You're currently on track.</h2>
          <p className="mt-2 text-sm text-slate-400">
            No active learning gaps have been identified in your recent assessment evidence.
          </p>
        </Card>
      ) : (
        <Card className="mt-6">
          <p className="text-xs uppercase tracking-widest text-slate-400">Learning Status</p>
          <p className="mt-2 text-sm text-slate-400">
            No personalised activity is available yet. More assessment evidence is needed.
          </p>
        </Card>
      )}

      {/* Progress strip */}
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <p className="text-sm text-slate-400">Completed activities</p>
          <p className="mt-2 text-2xl font-semibold text-white">
            {summary.completedActivities > 0 ? summary.completedActivities : "None yet"}
          </p>
        </Card>
        <Card>
          <p className="text-sm text-slate-400">Active interventions</p>
          <p className={`mt-2 text-2xl font-semibold ${summary.activeInterventions > 0 ? "text-amber-300" : "text-white"}`}>
            {summary.activeInterventions > 0 ? summary.activeInterventions : "None"}
          </p>
        </Card>
        <Card>
          <p className="text-sm text-slate-400">Materials completed</p>
          <p className={`mt-2 text-2xl font-semibold ${summary.completedMaterials > 0 ? "text-emerald-300" : "text-white"}`}>
            {summary.completedMaterials > 0 ? summary.completedMaterials : "None"}
          </p>
        </Card>
        <Card>
          <p className="text-sm text-slate-400">Reassessment</p>
          <p className={`mt-2 text-2xl font-semibold ${summary.reassessmentStatus === "AWAITING" ? "text-cyan-300" : "text-white"}`}>
            {summary.reassessmentStatus === "AVAILABLE"
              ? "Available"
              : summary.reassessmentStatus === "AWAITING"
                ? "Awaiting"
                : "None"}
          </p>
        </Card>
      </div>

      {/* Intervention tasks */}
      {summary.interventionTasks.length > 0 && (
        <Card className="mt-6">
          <h2 className="text-base font-semibold text-white">Intervention Tasks</h2>
          <p className="mt-1 text-xs text-slate-500">
            Tasks assigned by your teacher based on your learning-gap evidence.
          </p>
          <div className="mt-4 space-y-2">
            {summary.interventionTasks.map((iv: InterventionRecord) => (
              <div
                key={iv.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-800 p-3"
              >
                <div>
                  <p className="text-sm font-medium text-white">{iv.title}</p>
                  <p className="mt-0.5 text-xs text-slate-400">{iv.reason}</p>
                </div>
                <Badge tone={iv.status === "ASSIGNED" ? "warning" : "neutral"}>
                  {iv.status === "ASSIGNED" ? "New" : "In progress"}
                </Badge>
              </div>
            ))}
          </div>
          <Link
            to="/student/interventions"
            className="mt-4 inline-block text-sm text-cyan-300 hover:underline"
          >
            View all interventions →
          </Link>
        </Card>
      )}

      {/* Reassessment reminder */}
      {summary.reassessmentReady.length > 0 && (
        <Card className="mt-6 border-emerald-400/20">
          <h2 className="text-base font-semibold text-white">Reassessment Ready</h2>
          <p className="mt-2 text-sm text-slate-300">
            You have completed {summary.reassessmentReady.length} intervention{summary.reassessmentReady.length === 1 ? "" : "s"} that require{summary.reassessmentReady.length === 1 ? "s" : ""} a reassessment.
            Your teacher will assign the reassessment.
          </p>
          <p className="mt-2 text-xs italic text-slate-600">
            A reassessment measures your progress after the intervention. It does not assume improvement in advance.
          </p>
          <Link
            to="/student/progress"
            className="mt-3 inline-block text-sm text-cyan-300 hover:underline"
          >
            View progress →
          </Link>
        </Card>
      )}

      {/* Top material recommendation */}
      {summary.topRecommendation && (
        <Card className="mt-6">
          <h2 className="text-base font-semibold text-white">Recommended Material</h2>
          <p className="mt-1 text-xs text-slate-500">
            Suggested based on your current learning gaps and available materials.
          </p>
          <div className="mt-4 rounded border border-cyan-400/20 bg-cyan-950/20 p-4">
            <p className="font-medium text-white">{summary.topRecommendation.material.title}</p>
            <p className="mt-1 text-xs text-slate-400">{summary.topRecommendation.matchReasons[0]}</p>
            {summary.topRecommendation.material.estimatedMinutes && (
              <p className="mt-1 text-xs text-slate-500">
                Estimated: {summary.topRecommendation.material.estimatedMinutes} min
              </p>
            )}
          </div>
          <Link
            to="/student/materials"
            className="mt-3 inline-block text-sm text-cyan-300 hover:underline"
          >
            View all materials →
          </Link>
        </Card>
      )}

      {latestEvidence && (
        <StudentAnswerAnalysis
          assessment={latestEvidence.assessment}
          result={latestEvidence.result}
          materials={materials}
          compact
        />
      )}

      {/* Priority alerts */}
      {urgentAlerts.length > 0 && (
        <section className="mt-8" aria-label="Priority Alerts">
          <h2 className="text-base font-semibold text-white">Priority Alerts</h2>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {urgentAlerts.map((alert) => (
              <AlertCard key={alert.id} alert={alert} />
            ))}
          </div>
        </section>
      )}

      {/* Other alerts */}
      {otherAlerts.length > 0 && (
        <section className="mt-6" aria-label="Notifications">
          <h2 className="text-base font-semibold text-white">Notifications</h2>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {otherAlerts.map((alert) => (
              <AlertCard key={alert.id} alert={alert} />
            ))}
          </div>
        </section>
      )}

      {/* No alerts state */}
      {alerts.length === 0 && (
        <div className="mt-8">
          <EmptyState title="No notifications for your current learning data." />
        </div>
      )}

      {/* Navigation */}
      <div className="mt-6 flex flex-wrap gap-3">
        {([
          ["Materials", "/student/materials"],
          ["Academic", "/student/academic"],
          ["AI Assistant", "/student/ai"],
        ] as [string, string][]).map(([label, href]) => (
          <Link
            key={href}
            to={href}
            className="rounded border border-slate-700 px-3 py-2 text-sm text-slate-300 hover:border-cyan-400/40 hover:text-white"
          >
            {label}
          </Link>
        ))}
      </div>
    </>
  );
}
