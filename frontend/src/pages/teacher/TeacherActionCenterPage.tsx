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
import { listLearningGapsForTeacher } from "../../services/ai/aiLearningService";
import { buildAttentionRows } from "../../services/ai/learningControlCenter";
import { listInterventionsForTeacher } from "../../services/ai/interventionTracking";
import { progressFromAssessmentEvidence } from "../../services/ai/interventionProgress";
import { predictRiskForStudentSubject } from "../../services/ai/riskAnalysisService";
import { listMaterialsForTeacherManaged } from "../../services/firestore/materialService";
import { listAssessmentsForTeacher, listResultsForAssessment } from "../../services/firestore/academicService";
import { listStudentsForSection } from "../../services/firestore/organizationService";
import { buildTeacherActionSummary, summarizeProgress, type ProgressSummary } from "../../services/ai/actionCenterService";
import { computeTeacherAlerts, type GapSensAlert } from "../../services/ai/alertService";
import type { InterventionProgress } from "../../services/ai/interventionProgress";
import type { LearningGapRecord } from "../../services/ai/learningGapEngine";
import type { InterventionRecord } from "../../services/ai/interventionTracking";
import type { LearningMaterial } from "../../types";
import type { AttentionRow } from "../../services/ai/learningControlCenter";
import type { ResourceRecommendation } from "../../services/ai/resourceRecommendation";

// ---------------------------------------------------------------------------
// Severity meta
// ---------------------------------------------------------------------------

const severityStyle: Record<GapSensAlert["severity"], { bar: string; badge: "neutral" | "warning" | "success"; text: string }> = {
  CRITICAL: { bar: "bg-rose-500", badge: "warning", text: "text-rose-300" },
  HIGH:     { bar: "bg-amber-400", badge: "warning", text: "text-amber-300" },
  MEDIUM:   { bar: "bg-cyan-500",  badge: "neutral",  text: "text-cyan-300" },
  LOW:      { bar: "bg-slate-500", badge: "neutral",  text: "text-slate-300" },
  INFO:     { bar: "bg-emerald-500", badge: "success", text: "text-emerald-300" },
};

// ---------------------------------------------------------------------------
// AlertCard sub-component
// ---------------------------------------------------------------------------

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
        Take action →
      </Link>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Page state type
// ---------------------------------------------------------------------------

type PageData = {
  rows: AttentionRow[];
  interventions: InterventionRecord[];
  gaps: LearningGapRecord[];
  materials: LearningMaterial[];
  progressMap: Map<string, InterventionProgress>;
  summary: ReturnType<typeof buildTeacherActionSummary>;
  progressSummary: ProgressSummary;
  alerts: GapSensAlert[];
};

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export function TeacherActionCenterPage() {
  const { profile } = useAuth();
  const [data, setData] = useState<PageData | null>(null);
  const [loading, setLoading] = useState(isFirebaseConfigured);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!profile || !isFirebaseConfigured) return;
    const { schoolId, uid: teacherUid } = profile;

    void (async () => {
      // ── Sequential instrumented load — NO Promise.all ─────────────────
      console.log("[ActionCenter] START load", { teacherUid, schoolId });

      // 1. listAssessmentsForTeacher
      console.log("[ActionCenter] START listAssessmentsForTeacher", { collection: "teacherScopes+assessments", teacherUid, schoolId });
      let assessments: Awaited<ReturnType<typeof listAssessmentsForTeacher>>;
      try {
        assessments = await listAssessmentsForTeacher(schoolId, teacherUid);
        console.log("[ActionCenter] SUCCESS listAssessmentsForTeacher", { count: assessments.length, ids: assessments.map((a) => a.assessmentId) });
      } catch (e) {
        const err = e as { code?: string; message?: string };
        console.error("[ActionCenter] FAILURE listAssessmentsForTeacher", { code: err.code, message: err.message, teacherUid, schoolId, collection: "teacherScopes/teacherSubjectScopes/assessments" });
        setError(err.message ?? "Action center could not be loaded.");
        setLoading(false);
        return;
      }

      // 2. listResultsForAssessment (per assessment)
      let results: Awaited<ReturnType<typeof listResultsForAssessment>> = [];
      for (const a of assessments) {
        console.log("[ActionCenter] START listResultsForAssessment", { collection: "assessmentResults", assessmentId: a.assessmentId, schoolId, teacherUid });
        try {
          const r = await listResultsForAssessment(schoolId, a.assessmentId);
          console.log("[ActionCenter] SUCCESS listResultsForAssessment", { assessmentId: a.assessmentId, count: r.length });
          results = results.concat(r);
        } catch (e) {
          const err = e as { code?: string; message?: string };
          console.error("[ActionCenter] FAILURE listResultsForAssessment", { code: err.code, message: err.message, teacherUid, schoolId, collection: "assessmentResults", assessmentId: a.assessmentId, query: `WHERE schoolId==${schoolId} AND assessmentId==${a.assessmentId}` });
        }
      }

      // 3. listLearningGapsForTeacher (reuses assessments + results already fetched via its own internal calls)
      let gaps: Awaited<ReturnType<typeof listLearningGapsForTeacher>> = [];
      console.log("[ActionCenter] START listLearningGapsForTeacher", { teacherUid, schoolId });
      try {
        gaps = await listLearningGapsForTeacher(schoolId, teacherUid);
        console.log("[ActionCenter] SUCCESS listLearningGapsForTeacher", { count: gaps.length });
      } catch (e) {
        const err = e as { code?: string; message?: string };
        console.error("[ActionCenter] FAILURE listLearningGapsForTeacher", { code: err.code, message: err.message, teacherUid, schoolId });
      }

      // 4. listInterventionsForTeacher
      let interventions: Awaited<ReturnType<typeof listInterventionsForTeacher>> = [];
      console.log("[ActionCenter] START listInterventionsForTeacher", { collection: "interventions", teacherUid, schoolId, query: `WHERE schoolId==${schoolId} AND assignedBy==${teacherUid}` });
      try {
        interventions = await listInterventionsForTeacher(schoolId, teacherUid);
        console.log("[ActionCenter] SUCCESS listInterventionsForTeacher", { count: interventions.length });
      } catch (e) {
        const err = e as { code?: string; message?: string };
        console.error("[ActionCenter] FAILURE listInterventionsForTeacher", { code: err.code, message: err.message, teacherUid, schoolId, collection: "interventions", query: `WHERE schoolId==${schoolId} AND assignedBy==${teacherUid}` });
      }

      // 5. listMaterialsForTeacherManaged
      let materials: Awaited<ReturnType<typeof listMaterialsForTeacherManaged>> = [];
      console.log("[ActionCenter] START listMaterialsForTeacherManaged", { collection: "learningMaterials", teacherUid, schoolId, query: `WHERE schoolId==${schoolId} AND teacherUid==${teacherUid}` });
      try {
        materials = await listMaterialsForTeacherManaged(schoolId, teacherUid);
        console.log("[ActionCenter] SUCCESS listMaterialsForTeacherManaged", { count: materials.length });
      } catch (e) {
        const err = e as { code?: string; message?: string };
        console.error("[ActionCenter] FAILURE listMaterialsForTeacherManaged", { code: err.code, message: err.message, teacherUid, schoolId, collection: "learningMaterials", query: `WHERE schoolId==${schoolId} AND teacherUid==${teacherUid}` });
      }

      // 6. Risk predictions (pure computation — no Firestore)
      const identities = [
        ...new Map(
          gaps.map((g) => [
            `${g.studentUid}|${g.classId}|${g.sectionId}|${g.subjectId}`,
            { studentUid: g.studentUid, schoolId: g.schoolId, classId: g.classId, sectionId: g.sectionId, subjectId: g.subjectId },
          ]),
        ).values(),
      ];
      const risks = identities.map((id) => predictRiskForStudentSubject(gaps, id));
      const rows = buildAttentionRows(gaps, risks, interventions);

      // 7. Progress map (pure computation)
      const progressMap = new Map<string, InterventionProgress>();
      for (const iv of interventions) {
        if (iv.status === "REASSESSED") {
          progressMap.set(iv.id, progressFromAssessmentEvidence(iv, assessments, results));
        }
      }

      // 8. listStudentsForSection (per unique section in gaps)
      const sectionKeys = [...new Set(gaps.map((g) => `${g.classId}|${g.sectionId}`))];
      for (const key of sectionKeys) {
        const [classId, sectionId] = key.split("|");
        console.log("[ActionCenter] START listStudentsForSection", { collection: "students", schoolId, classId, sectionId, teacherUid, query: `WHERE schoolId==${schoolId} AND classId==${classId} AND sectionId==${sectionId}` });
        try {
          const roster = await listStudentsForSection(schoolId, classId, sectionId);
          console.log("[ActionCenter] SUCCESS listStudentsForSection", { classId, sectionId, count: roster.length });
        } catch (e) {
          const err = e as { code?: string; message?: string };
          console.error("[ActionCenter] FAILURE listStudentsForSection", { code: err.code, message: err.message, teacherUid, schoolId, classId, sectionId, collection: "students", query: `WHERE schoolId==${schoolId} AND classId==${classId} AND sectionId==${sectionId}` });
        }
      }

      // 9. Finalize
      const summary = buildTeacherActionSummary(rows, interventions, gaps, materials);
      const progressSummary = summarizeProgress(progressMap);
      const alerts = computeTeacherAlerts(rows, interventions, progressMap);

      console.log("[ActionCenter] load complete", { rows: rows.length, interventions: interventions.length, gaps: gaps.length, materials: materials.length, alerts: alerts.length });

      setData({ rows, interventions, gaps, materials, progressMap, summary, progressSummary, alerts });
      setLoading(false);
    })();
  }, [profile]);

  if (loading) return <LoadingPage />;

  if (!data) {
    return (
      <>
        <PageHeader eyebrow="Teacher" title="Action Center" description="What needs attention today?" />
        {error && <ErrorState>{error}</ErrorState>}
        <div className="mt-8">
          <EmptyState title="No data is available yet." />
        </div>
      </>
    );
  }

  const { summary, progressSummary, alerts } = data;
  const priorityAlerts = alerts.filter((a) => a.severity === "CRITICAL" || a.severity === "HIGH");
  const otherAlerts = alerts.filter((a) => a.severity !== "CRITICAL" && a.severity !== "HIGH");
  const hasProgressData =
    progressSummary.improved +
    progressSummary.partiallyImproved +
    progressSummary.unchanged +
    progressSummary.worsened > 0;

  return (
    <>
      <PageHeader
        eyebrow="Teacher"
        title="Action Center"
        description="What needs attention today? Prioritised from your authorised teaching scope."
        actions={
          <Link
            to="/teacher/learning-control-center"
            className="rounded border border-cyan-400/50 px-3 py-2 text-sm text-cyan-300"
          >
            Full Control Center
          </Link>
        }
      />

      {/* Summary strip */}
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <p className="text-sm text-slate-400">Students needing attention</p>
          <p className="mt-2 text-3xl font-semibold text-white">
            {summary.studentsNeedingAttention > 0 ? summary.studentsNeedingAttention : "No data"}
          </p>
        </Card>
        <Card>
          <p className="text-sm text-slate-400">High-risk student-subjects</p>
          <p className={`mt-2 text-3xl font-semibold ${summary.highRiskCount > 0 ? "text-rose-300" : "text-white"}`}>
            {summary.highRiskCount > 0 ? summary.highRiskCount : "None"}
          </p>
          <p className="mt-1 text-xs text-slate-600">May indicate — not diagnostic</p>
        </Card>
        <Card>
          <p className="text-sm text-slate-400">Active interventions</p>
          <p className="mt-2 text-3xl font-semibold text-white">
            {summary.activeInterventions.length > 0 ? summary.activeInterventions.length : "None"}
          </p>
        </Card>
        <Card>
          <p className="text-sm text-slate-400">Ready for reassessment</p>
          <p className={`mt-2 text-3xl font-semibold ${summary.readyForReassessment.length > 0 ? "text-emerald-300" : "text-white"}`}>
            {summary.readyForReassessment.length > 0 ? summary.readyForReassessment.length : "None"}
          </p>
        </Card>
      </div>

      {/* Priority alerts */}
      <section className="mt-8" aria-label="Priority Alerts">
        <h2 className="text-base font-semibold text-white">Priority Alerts</h2>
        <p className="mt-0.5 text-xs text-slate-500">
          Generated from your authorised learning-gap, risk, and intervention data.
        </p>
        {priorityAlerts.length === 0 ? (
          <div className="mt-4">
            <EmptyState title="No high-priority alerts for your current scope." />
          </div>
        ) : (
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {priorityAlerts.map((alert) => (
              <AlertCard key={alert.id} alert={alert} />
            ))}
          </div>
        )}
      </section>

      {/* Top learning concern + recommended materials */}
      {summary.topGap && (
        <Card className="mt-6">
          <h2 className="text-base font-semibold text-white">Top Learning Concern</h2>
          <p className="mt-1 text-xs text-slate-500">
            Concept with the lowest aggregate performance score across your authorised scope.
          </p>
          <div className="mt-4 rounded border border-rose-400/20 bg-rose-950/10 p-4">
            <p className="font-semibold text-white">{summary.topGap.conceptName}</p>
            <p className="mt-1 text-sm text-slate-400">
              {summary.topGap.subjectId} · {summary.topGap.classId}/{summary.topGap.sectionId} · Score: {summary.topGap.performanceScore}% · {summary.topGap.severity}
            </p>
            {summary.topGap.possibleContributingPrerequisites[0] && (
              <p className="mt-1 text-xs text-amber-200">
                Possible prerequisite: {summary.topGap.possibleContributingPrerequisites[0].conceptName}
              </p>
            )}
          </div>
          {summary.recommendedMaterials.length > 0 && (
            <div className="mt-4">
              <p className="text-xs uppercase tracking-widest text-slate-500">Suggested resources</p>
              <div className="mt-3 space-y-2">
                {summary.recommendedMaterials.map((rec: ResourceRecommendation) => (
                  <div
                    key={rec.material.materialId}
                    className="flex items-start justify-between gap-3 rounded border border-slate-800 p-3"
                  >
                    <div>
                      <p className="text-sm font-medium text-white">{rec.material.title}</p>
                      <p className="mt-0.5 text-xs text-slate-500">{rec.matchReasons[0]}</p>
                    </div>
                    <span className="shrink-0 text-xs text-slate-400">{rec.material.fileType}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
          <div className="mt-4 flex gap-3">
            <Link to="/teacher/learning-gaps" className="text-sm text-cyan-300 hover:underline">
              View learning gaps →
            </Link>
            <Link to="/teacher/materials" className="text-sm text-cyan-300 hover:underline">
              View materials →
            </Link>
          </div>
        </Card>
      )}

      {/* Reassessment queue */}
      {summary.readyForReassessment.length > 0 && (
        <Card className="mt-6">
          <h2 className="text-base font-semibold text-white">Reassessment Queue</h2>
          <p className="mt-1 text-xs text-slate-500">
            Interventions that are complete and require a linked reassessment.
          </p>
          <div className="mt-4 space-y-2">
            {summary.readyForReassessment.slice(0, 8).map((iv: InterventionRecord) => (
              <div
                key={iv.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded border border-emerald-400/20 p-3"
              >
                <div>
                  <p className="text-sm font-medium text-white">{iv.title}</p>
                  <p className="mt-0.5 text-xs text-slate-400">{iv.subjectId} · {iv.conceptId}</p>
                </div>
                <Badge tone="success">Ready</Badge>
              </div>
            ))}
          </div>
          <Link
            to="/teacher/intervention-progress"
            className="mt-4 inline-block text-sm text-cyan-300 hover:underline"
          >
            View intervention progress →
          </Link>
        </Card>
      )}

      {/* Reassessment outcome summary */}
      {hasProgressData && (
        <Card className="mt-6">
          <h2 className="text-base font-semibold text-white">Reassessment Outcomes</h2>
          <p className="mt-1 text-xs text-slate-500">
            Observed score changes after reassessment. These suggest possible improvement but do not establish causation.
          </p>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 text-sm">
            {([
              ["Improved", progressSummary.improved, "text-emerald-300"],
              ["Partial", progressSummary.partiallyImproved, "text-cyan-300"],
              ["Unchanged", progressSummary.unchanged, "text-slate-300"],
              ["Worsened", progressSummary.worsened, "text-rose-300"],
            ] as [string, number, string][]).map(([label, count, color]) => (
              <div key={label} className="rounded border border-slate-800 p-3">
                <p className="text-xs text-slate-500">{label}</p>
                <p className={`mt-1 text-2xl font-semibold ${color}`}>{count}</p>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Other alerts */}
      {otherAlerts.length > 0 && (
        <section className="mt-6" aria-label="Other Notifications">
          <h2 className="text-base font-semibold text-white">Other Notifications</h2>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {otherAlerts.map((alert) => (
              <AlertCard key={alert.id} alert={alert} />
            ))}
          </div>
        </section>
      )}

      {/* Quick navigation */}
      <div className="mt-6 flex flex-wrap gap-3">
        {([
          ["Learning Gaps", "/teacher/learning-gaps"],
          ["Risk Analysis", "/teacher/risk-analysis"],
          ["Interventions", "/teacher/interventions"],
          ["Progress", "/teacher/intervention-progress"],
          ["Materials", "/teacher/materials"],
          ["AI Copilot", "/teacher/ai"],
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
