import { useEffect, useState } from "react";
import { Card } from "../../components/ui/Card";
import { EmptyState } from "../../components/feedback/EmptyState";
import { ErrorState } from "../../components/feedback/ErrorState";
import { LoadingPage } from "../../components/feedback/LoadingPage";
import { PageHeader } from "../../components/common/PageHeader";
import { useAuth } from "../../hooks/AuthContext";
import { isFirebaseConfigured } from "../../config/firebase";
import { listLearningGapsForStudent } from "../../services/ai/aiLearningService";

export function StudentLearningGapsPage() {
  const { profile } = useAuth();
  const [gaps, setGaps] = useState<Awaited<ReturnType<typeof listLearningGapsForStudent>>>([]);
  const [loading, setLoading] = useState(isFirebaseConfigured);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!profile || !isFirebaseConfigured) return;
    void listLearningGapsForStudent(profile.schoolId, profile.uid)
      .then(setGaps)
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Your learning progress could not be loaded."))
      .finally(() => setLoading(false));
  }, [profile]);

  if (loading) return <LoadingPage />;
  const focusGaps = gaps.filter((gap) => gap.severity !== "STRONG");
  return <>
    <PageHeader eyebrow="Student workspace" title="My learning focus" description="Review topics where a little more practice may help." />
    {!isFirebaseConfigured && <ErrorState>Firebase is not configured.</ErrorState>}
    {error && <ErrorState>{error}</ErrorState>}
    {focusGaps.length === 0 ? <div className="mt-8"><EmptyState title={gaps.length ? "Your current assessed concepts are on track." : "No learning focus identified yet."}>Completed assessment results will appear here as supportive practice suggestions.</EmptyState></div> : <div className="mt-8 space-y-4">{focusGaps.map((gap) => <Card key={`${gap.subjectId}-${gap.conceptId}`}><p className="text-sm text-slate-400">{gap.subjectId}</p><h2 className="mt-1 text-lg font-semibold text-white">You may need more practice with {gap.conceptName}.</h2><p className="mt-3 text-sm text-slate-300">Based on {gap.assessmentCount} assessment{gap.assessmentCount === 1 ? "" : "s"}, your recent performance was {gap.recentPerformance}%.</p></Card>)}</div>}
  </>;
}
