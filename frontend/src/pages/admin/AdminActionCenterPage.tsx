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
import { loadAdminSchoolSnapshot } from "../../services/ai/adminSchoolIntelligenceService";
import { buildAdminInsights } from "../../services/ai/adminExecutiveReporting";
import { buildAdminActionSummary } from "../../services/ai/actionCenterService";
import { computeAdminAlerts, type GapSensAlert } from "../../services/ai/alertService";
import type { SchoolIntelligenceFilters } from "../../services/ai/adminSchoolIntelligence";
import type { AdminInsight } from "../../services/ai/adminExecutiveReporting";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const emptyFilters: SchoolIntelligenceFilters = {
  academicYear: "",
  classId: "",
  sectionId: "",
  subjectId: "",
  startDate: "",
  endDate: "",
};

const severityStyle: Record<
  GapSensAlert["severity"],
  { bar: string; badge: "neutral" | "warning" | "success"; text: string }
> = {
  CRITICAL: { bar: "bg-rose-500",    badge: "warning", text: "text-rose-300" },
  HIGH:     { bar: "bg-amber-400",   badge: "warning", text: "text-amber-300" },
  MEDIUM:   { bar: "bg-cyan-500",    badge: "neutral",  text: "text-cyan-300" },
  LOW:      { bar: "bg-slate-500",   badge: "neutral",  text: "text-slate-300" },
  INFO:     { bar: "bg-emerald-500", badge: "success",  text: "text-emerald-300" },
};

// ---------------------------------------------------------------------------
// AlertCard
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
          {alert.evidence.slice(0, 4).map((e) => (
            <li key={e} className="flex items-start gap-1.5 text-xs text-slate-400">
              <span className="mt-0.5 shrink-0 text-cyan-400">›</span>
              {e}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-xs italic text-slate-600">{alert.context}</p>
      <Link to={alert.href} className="mt-auto pt-4 text-xs text-cyan-300 hover:underline">
        View details →
      </Link>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export function AdminActionCenterPage() {
  const { profile } = useAuth();

  type PageData = {
    summary: ReturnType<typeof buildAdminActionSummary>;
    alerts: GapSensAlert[];
  };

  const [data, setData] = useState<PageData | null>(null);
  const [loading, setLoading] = useState(isFirebaseConfigured);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!profile || !isFirebaseConfigured) return;
    void loadAdminSchoolSnapshot(profile.schoolId)
      .then((snapshot) => {
        // Reuse existing buildAdminInsights — no second AI engine
        const report = buildAdminInsights(snapshot, emptyFilters);
        const summary = buildAdminActionSummary(report);
        const alerts = computeAdminAlerts(report);
        setData({ summary, alerts });
      })
      .catch((reason: unknown) =>
        setError(
          reason instanceof Error ? reason.message : "Action center could not be loaded.",
        ),
      )
      .finally(() => setLoading(false));
  }, [profile]);

  if (loading) return <LoadingPage />;

  if (!data) {
    return (
      <>
        <PageHeader
          eyebrow="Administration"
          title="Action Center"
          description="What requires school attention?"
        />
        {error && <ErrorState>{error}</ErrorState>}
        <div className="mt-8">
          <EmptyState title="No school data is available yet." />
        </div>
      </>
    );
  }

  const { summary, alerts } = data;

  const criticalAlerts = alerts.filter(
    (a) => a.severity === "CRITICAL" || a.severity === "HIGH",
  );
  const otherAlerts = alerts.filter(
    (a) => a.severity !== "CRITICAL" && a.severity !== "HIGH",
  );

  const hasData =
    summary.highPriorityInsights.length > 0 ||
    summary.classesNeedingAttention.length > 0 ||
    summary.riskDistribution.total > 0 ||
    summary.activeInterventionCount > 0;

  return (
    <>
      <PageHeader
        eyebrow="Administration"
        title="Action Center"
        description="What requires school attention? From your authorised school data."
        actions={
          <div className="flex flex-wrap gap-2">
            <Link
              to="/admin/school-intelligence"
              className="rounded border border-slate-700 px-3 py-2 text-sm text-slate-300"
            >
              School Intelligence
            </Link>
            <Link
              to="/admin/reports/executive"
              className="rounded border border-cyan-400/50 px-3 py-2 text-sm text-cyan-300"
            >
              Executive Report
            </Link>
          </div>
        }
      />

      {!hasData ? (
        <div className="mt-8">
          <EmptyState title="No actionable school data is available for the current scope." />
        </div>
      ) : (
        <>
          {/* Summary strip */}
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <p className="text-sm text-slate-400">Priority insights</p>
              <p className={`mt-2 text-3xl font-semibold ${summary.highPriorityInsights.length > 0 ? "text-amber-300" : "text-white"}`}>
                {summary.highPriorityInsights.length > 0 ? summary.highPriorityInsights.length : "None"}
              </p>
            </Card>
            <Card>
              <p className="text-sm text-slate-400">Classes needing attention</p>
              <p className={`mt-2 text-3xl font-semibold ${summary.classesNeedingAttention.length > 0 ? "text-amber-300" : "text-white"}`}>
                {summary.classesNeedingAttention.length > 0 ? summary.classesNeedingAttention.length : "None"}
              </p>
            </Card>
            <Card>
              <p className="text-sm text-slate-400">Active interventions</p>
              <p className="mt-2 text-3xl font-semibold text-white">
                {summary.activeInterventionCount > 0 ? summary.activeInterventionCount : "None"}
              </p>
            </Card>
            <Card>
              <p className="text-sm text-slate-400">High-risk records</p>
              <p className={`mt-2 text-3xl font-semibold ${summary.riskDistribution.highCount > 0 ? "text-rose-300" : "text-white"}`}>
                {summary.riskDistribution.highCount > 0 ? summary.riskDistribution.highCount : "None"}
              </p>
              <p className="mt-1 text-xs text-slate-600">May indicate — not diagnostic</p>
            </Card>
          </div>

          {/* Priority alerts */}
          <section className="mt-8" aria-label="Priority Alerts">
            <h2 className="text-base font-semibold text-white">Priority Alerts</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Generated from school-level risk, gap, and intervention evidence.
              Alerts do not establish causation.
            </p>
            {criticalAlerts.length === 0 ? (
              <div className="mt-4">
                <EmptyState title="No high-priority alerts for current school data." />
              </div>
            ) : (
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                {criticalAlerts.map((alert) => (
                  <AlertCard key={alert.id} alert={alert} />
                ))}
              </div>
            )}
          </section>

          {/* Classes needing attention */}
          {summary.classesNeedingAttention.length > 0 && (
            <Card className="mt-6">
              <h2 className="text-base font-semibold text-white">Classes Requiring Attention</h2>
              <p className="mt-1 text-xs text-slate-500">
                Sorted by learning gap count. Individual student records are not exposed.
              </p>
              <div className="mt-4 space-y-2">
                {summary.classesNeedingAttention.slice(0, 8).map((cls) => (
                  <div
                    key={`${cls.classId}-${cls.sectionId}`}
                    className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-800 p-3"
                  >
                    <div>
                      <p className="text-sm font-medium text-white">
                        {cls.classId} / {cls.sectionId}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-400">
                        Academic:{" "}
                        {cls.academicPercentage !== null ? `${cls.academicPercentage}%` : "No data"} ·
                        Attendance:{" "}
                        {cls.attendancePercentage !== null
                          ? `${cls.attendancePercentage}%`
                          : "No data"} ·
                        Active interventions: {cls.activeInterventions}
                      </p>
                    </div>
                    <span
                      className={`text-sm font-semibold ${
                        cls.gapCount >= 5 ? "text-rose-300" : "text-amber-300"
                      }`}
                    >
                      {cls.gapCount} gap{cls.gapCount === 1 ? "" : "s"}
                    </span>
                  </div>
                ))}
              </div>
              <Link
                to="/admin/school-intelligence"
                className="mt-4 inline-block text-sm text-cyan-300 hover:underline"
              >
                View school intelligence →
              </Link>
            </Card>
          )}

          {/* Subject hot-spots */}
          {summary.hotSpotSubjects.length > 0 && (
            <Card className="mt-6">
              <h2 className="text-base font-semibold text-white">Subject Hot-Spots</h2>
              <p className="mt-1 text-xs text-slate-500">
                Subjects with critical gaps, sorted by critical gap count.
              </p>
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-800 text-left text-xs uppercase tracking-widest text-slate-500">
                      <th className="pb-2 pr-4 font-normal">Subject</th>
                      <th className="pb-2 pr-4 text-right font-normal">Critical</th>
                      <th className="pb-2 pr-4 text-right font-normal">Total Gaps</th>
                      <th className="pb-2 text-right font-normal">Avg %</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {summary.hotSpotSubjects.map((s) => (
                      <tr key={s.subjectId} className="text-slate-300">
                        <td className="py-2.5 pr-4 font-medium text-white">{s.subjectId}</td>
                        <td className="py-2.5 pr-4 text-right text-rose-300">
                          {s.criticalGapCount}
                        </td>
                        <td className="py-2.5 pr-4 text-right">{s.gapCount}</td>
                        <td className="py-2.5 text-right">
                          {s.academicAverage !== null ? `${s.academicAverage}%` : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          {/* Risk distribution */}
          {summary.riskDistribution.total > 0 && (
            <Card className="mt-6">
              <h2 className="text-base font-semibold text-white">Risk Distribution</h2>
              <p className="mt-1 text-xs text-slate-500">
                Rule-based prediction per student-subject scope. May indicate areas needing
                attention — not diagnostic conclusions.
              </p>
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {(
                  [
                    ["HIGH", summary.riskDistribution.highCount, "text-rose-300 border-rose-400/20 bg-rose-950/20"],
                    ["MEDIUM", summary.riskDistribution.mediumCount, "text-amber-300 border-amber-400/20 bg-amber-950/20"],
                    ["LOW", summary.riskDistribution.lowCount, "text-emerald-300 border-emerald-400/20 bg-emerald-950/20"],
                    ["INSUFFICIENT DATA", summary.riskDistribution.insufficientCount, "text-slate-300 border-slate-700"],
                  ] as [string, number, string][]
                ).map(([label, count, style]) => (
                  <div key={label} className={`rounded border p-3 ${style}`}>
                    <p className="text-xs uppercase tracking-widest opacity-80">{label}</p>
                    <p className="mt-2 text-2xl font-semibold">{count}</p>
                  </div>
                ))}
              </div>
              <Link
                to="/teacher/risk-analysis"
                className="mt-4 inline-block text-sm text-cyan-300 hover:underline"
              >
                View detailed risk analysis →
              </Link>
            </Card>
          )}

          {/* Intervention status */}
          {(summary.activeInterventionCount > 0 ||
            summary.interventionVelocity.reassessed > 0) && (
            <Card className="mt-6">
              <h2 className="text-base font-semibold text-white">Intervention Status</h2>
              <p className="mt-1 text-xs text-slate-500">
                Lifecycle counts. Reassessment rate does not confirm academic improvement.
              </p>
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {(
                  [
                    ["Assigned", summary.interventionVelocity.assigned],
                    ["In Progress", summary.interventionVelocity.inProgress],
                    ["Completed", summary.interventionVelocity.completed],
                    ["Reassessed", summary.interventionVelocity.reassessed],
                  ] as [string, number][]
                ).map(([label, count]) => (
                  <div key={label} className="rounded border border-slate-800 p-3">
                    <p className="text-xs text-slate-500">{label}</p>
                    <p className="mt-1 text-2xl font-semibold text-white">{count}</p>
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

          {/* Resource coverage concern */}
          {summary.resourceCoverageConcern && (
            <Card className="mt-6 border-amber-400/20">
              <h2 className="text-base font-semibold text-white">Resource Coverage</h2>
              <p className="mt-2 text-sm text-slate-300">
                Learning gaps are present but fewer than half of available materials are linked
                to identified gaps. Consider reviewing material coverage for affected subjects.
              </p>
              <p className="mt-2 text-xs italic text-slate-600">
                Material-gap linkage is based on matching concept and subject IDs.
              </p>
              <Link
                to="/teacher/materials"
                className="mt-3 inline-block text-sm text-cyan-300 hover:underline"
              >
                View materials →
              </Link>
            </Card>
          )}

          {/* Recommended actions from priority insights */}
          {summary.highPriorityInsights.length > 0 && (
            <Card className="mt-6">
              <h2 className="text-base font-semibold text-white">Recommended Actions</h2>
              <p className="mt-1 text-xs text-slate-500">
                Derived from available evidence. Each action links to existing functionality.
              </p>
              <div className="mt-4 space-y-2">
                {summary.highPriorityInsights.map((insight: AdminInsight) => (
                  <div
                    key={`action-${insight.category}`}
                    className="flex items-start gap-3 rounded border border-slate-800 p-3"
                  >
                    <span className="mt-0.5 shrink-0 text-amber-400">›</span>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-white">{insight.category}</p>
                      <p className="mt-0.5 text-sm text-slate-400">{insight.action}</p>
                      <Link
                        to={insight.href}
                        className="mt-1 inline-block text-xs text-cyan-300 hover:underline"
                      >
                        View →
                      </Link>
                    </div>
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

          {/* Navigation */}
          <div className="mt-6 flex flex-wrap gap-3">
            {(
              [
                ["School Intelligence", "/admin/school-intelligence"],
                ["AI Insights", "/admin/ai-insights"],
                ["Executive Report", "/admin/reports/executive"],
                ["Academic", "/admin/academic"],
                ["Attendance", "/admin/attendance"],
              ] as [string, string][]
            ).map(([label, href]) => (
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
      )}
    </>
  );
}
