import { useEffect, useState } from "react";
import { Card } from "../../components/ui/Card";
import { EmptyState } from "../../components/feedback/EmptyState";
import { ErrorState } from "../../components/feedback/ErrorState";
import { LoadingPage } from "../../components/feedback/LoadingPage";
import { PageHeader } from "../../components/common/PageHeader";
import { useAuth } from "../../hooks/AuthContext";
import { isFirebaseConfigured } from "../../config/firebase";
import { getAssessment, listResultsForStudent } from "../../services/firestore/academicService";
import { listInterventionsForStudent, type InterventionRecord } from "../../services/ai/interventionTracking";
import { progressFromAssessmentEvidence, type InterventionProgress } from "../../services/ai/interventionProgress";
import type { Assessment } from "../../types";

type Row = { intervention: InterventionRecord; progress: InterventionProgress };

export function StudentProgressPage() {
  const { profile } = useAuth();
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(isFirebaseConfigured);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!profile || !isFirebaseConfigured) return;
    void Promise.all([listInterventionsForStudent(profile.schoolId, profile.uid), listResultsForStudent(profile.schoolId, profile.uid)]).then(async ([interventions, results]) => {
      const assessments = (await Promise.all(results.map((result) => getAssessment(result.assessmentId)))).filter((assessment): assessment is Assessment => Boolean(assessment));
      setRows(interventions.map((intervention) => ({ intervention, progress: progressFromAssessmentEvidence(intervention, assessments, results) })));
    }).catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Your progress could not be loaded.")).finally(() => setLoading(false));
  }, [profile]);
  if (loading) return <LoadingPage />;
  return <><PageHeader eyebrow="Student workspace" title="My progress" description="Review progress measured by your actual reassessment results." />{error && <ErrorState>{error}</ErrorState>}{rows.length === 0 ? <div className="mt-8"><EmptyState title="No intervention progress yet.">Completed interventions and linked reassessments will appear here.</EmptyState></div> : <div className="mt-8 space-y-4">{rows.map(({ intervention, progress }) => <Card key={intervention.id}><div className="flex flex-wrap justify-between gap-3"><h2 className="text-lg font-semibold text-white">{intervention.title}</h2><span className="text-sm text-cyan-300">{progress.status === "AWAITING_REASSESSMENT" ? "AWAITING REASSESSMENT" : progress.outcome}</span></div>{progress.baselinePercentage !== null && progress.reassessmentPercentage !== null ? <p className="mt-4 text-sm text-slate-300">Before {progress.baselinePercentage}% · After {progress.reassessmentPercentage}% · {progress.improvementPoints! >= 0 ? "+" : ""}{progress.improvementPoints} percentage points</p> : <p className="mt-4 text-sm text-slate-400">{progress.status === "INSUFFICIENT_DATA" ? "Not enough data to determine intervention effectiveness." : "A new assessment will help measure your progress."}</p>}</Card>)}</div>}</>;
}
