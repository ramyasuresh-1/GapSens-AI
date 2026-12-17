import { Link } from "react-router-dom";
import { Card } from "../components/ui/Card";
import { PageHeader } from "../components/common/PageHeader";

export function HomePage() {
  return (
    <main className="mx-auto max-w-6xl px-6 py-16">
      <PageHeader
        eyebrow="GapSens AI"
        title="AI-powered personalized learning intelligence."
        description="GapSens detects learning gaps, predicts risk, assigns targeted interventions, and guides every student toward their personalized learning path — from assessment to progress."
        actions={
          <Link to="/login" className="rounded-lg bg-cyan-400 px-4 py-2 font-semibold text-slate-950">
            Sign in
          </Link>
        }
      />
      <div className="mt-10 grid gap-4 sm:grid-cols-3">
        {[
          ["Learning Gap Detection", "AI engine identifies gaps from real assessment evidence and prerequisite relationships."],
          ["Risk Prediction + SHAP", "Rule-based risk predictor with transparent SHAP-style feature attributions."],
          ["Personalized Intervention", "Targeted interventions, material recommendations, and adaptive learning paths."],
        ].map(([title, description]) => (
          <Card key={title}>
            <p className="font-semibold text-white">{title}</p>
            <p className="mt-2 text-sm text-slate-400">{description}</p>
          </Card>
        ))}
      </div>
    </main>
  );
}
