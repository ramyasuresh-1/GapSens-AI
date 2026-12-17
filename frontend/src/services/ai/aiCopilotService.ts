import type { Assessment, AssessmentResult, LearningMaterial } from "../../types";
import type { LearningGapRecord } from "./learningGapEngine";
import type { InterventionRecord } from "./interventionTracking";
import type { RiskPrediction } from "./riskPrediction";
import { recommendLearningMaterials } from "./resourceRecommendation";

export type CopilotRole = "TEACHER" | "STUDENT";
export type CopilotIntent = "OVERVIEW" | "ATTENDANCE" | "ACADEMICS" | "GAPS" | "RISK" | "ROOT_CAUSE" | "INTERVENTION" | "PROGRESS" | "MATERIALS" | "UNKNOWN";
export type CopilotAction = { label: string; href: string };

export type CopilotContext = {
  role: CopilotRole;
  schoolId: string;
  userUid: string;
  studentUid?: string;
  studentNames?: Record<string, string>;
  gaps: LearningGapRecord[];
  risks: RiskPrediction[];
  interventions: InterventionRecord[];
  assessments: Assessment[];
  results: AssessmentResult[];
  materials: LearningMaterial[];
};

export type CopilotResponse = {
  intent: CopilotIntent;
  title: string;
  insight: string;
  evidence: string[];
  interpretation: string;
  recommendation: string[];
  actions: CopilotAction[];
  verified: boolean;
};

export function detectCopilotIntent(question: string): CopilotIntent {
  const text = question.toLowerCase();
  if (/material|resource|worksheet|learning material/.test(text)) return "MATERIALS";
  if (/improv|progress|reassess|before|after/.test(text)) return "PROGRESS";
  if (/intervention|what should i do|prioriti[sz]e|active/.test(text)) return "INTERVENTION";
  if (/risk|attention|high risk|contribut/.test(text)) return "RISK";
  if (/why|prerequisite|cause|struggl/.test(text)) return "ROOT_CAUSE";
  if (/gap|weak|concept|struggling/.test(text)) return "GAPS";
  if (/attend|absent|absence/.test(text)) return "ATTENDANCE";
  if (/assess|mark|score|perform|class/.test(text)) return "ACADEMICS";
  if (/who|overview|today|students/.test(text)) return "OVERVIEW";
  return "UNKNOWN";
}

const studentMention = (question: string, context: CopilotContext): string | null => {
  const match = context.gaps.find((gap) => question.toLowerCase().includes(gap.studentUid.toLowerCase()));
  if (match) return match.studentUid;
  const named = Object.entries(context.studentNames ?? {}).find(([, name]) => question.toLowerCase().includes(name.toLowerCase()));
  return named?.[0] ?? context.studentUid ?? null;
};

function responseBase(intent: CopilotIntent, insight: string, evidence: string[], interpretation: string, recommendation: string[], actions: CopilotAction[] = []): CopilotResponse {
  return { intent, title: intent === "UNKNOWN" ? "GapSens could not classify that question" : `AI ${intent.toLowerCase().replace("_", " ")}`, insight, evidence, interpretation, recommendation, actions, verified: true };
}

export function answerCopilotQuestion(question: string, context: CopilotContext): CopilotResponse {
  const intent = detectCopilotIntent(question);
  const allGaps = context.gaps.filter((gap) => gap.schoolId === context.schoolId && (context.role === "STUDENT" ? gap.studentUid === context.userUid : true));
  const allRisks = context.risks.filter((risk) => risk.schoolId === context.schoolId && (context.role === "STUDENT" ? risk.studentUid === context.userUid : true));
  const allInterventions = context.interventions.filter((item) => item.schoolId === context.schoolId && (context.role === "STUDENT" ? item.studentUid === context.userUid : true));
  if (context.role === "STUDENT" && /another student|other student|teacher-only|school-wide|class average|other user/.test(question.toLowerCase())) return { ...responseBase("UNKNOWN", "You don't have access to that information.", [], "Student assistant data is limited to your own authorized records.", ["Ask about your own learning gaps, plan, or progress."]), verified: false };
  if (intent === "UNKNOWN") return { ...responseBase(intent, "There isn't enough available data to answer that question safely.", [], "GapSens only answers from verified academic, gap, risk, intervention, progress, and material records.", ["Try asking about learning gaps, risk, interventions, progress, attendance, or materials."]), verified: false };
  if (intent === "OVERVIEW" || intent === "ACADEMICS") {
    if (context.role === "STUDENT" && allGaps.length === 0) return responseBase(intent, "I don't have enough assessment data to analyze performance yet.", [], "No verified learning-gap records are available for your account.", ["Complete an assessment when one is available."], [{ label: "Open academics", href: "/student/academic" }]);
    const average = allGaps.length ? Number((allGaps.reduce((sum, gap) => sum + gap.performanceScore, 0) / allGaps.length).toFixed(2)) : null;
    return responseBase(intent, context.role === "STUDENT" ? `Your available concept performance averages ${average}%.` : `${new Set(allGaps.map((gap) => gap.studentUid)).size} authorized students have learning evidence.`, allGaps.slice(0, 5).map((gap) => `${gap.conceptName}: ${gap.performanceScore}% (${gap.severity})`), "This summary uses existing assessment-derived learning-gap records.", [context.role === "STUDENT" ? "Review your learning focus and assigned plan." : "Open learning gaps to inspect individual evidence."], [{ label: "View learning gaps", href: context.role === "STUDENT" ? "/student/learning-gaps" : "/teacher/learning-gaps" }]);
  }
  if (intent === "GAPS" || intent === "ROOT_CAUSE") {
    const uid = studentMention(question, context);
    const gaps = allGaps.filter((gap) => !uid || gap.studentUid === uid).filter((gap) => gap.severity !== "STRONG");
    const gap = gaps[0];
    if (!gap) return { ...responseBase(intent, allGaps.length === 0 ? "There isn't enough available data to make this assessment." : context.role === "STUDENT" ? "No learning gaps have been detected from your available evidence." : "No learning gaps have been detected from the available authorized evidence.", [], allGaps.length === 0 ? "No verified learning-gap records are available." : "Strong concepts and missing evidence are not presented as weaknesses.", ["Continue monitoring new assessment evidence."], [{ label: "View learning gaps", href: context.role === "STUDENT" ? "/student/learning-gaps" : "/teacher/learning-gaps" }]), verified: allGaps.length > 0 };
    const prerequisites = gap.possibleContributingPrerequisites.map((item) => `${item.conceptName}: ${item.performanceScore}%`);
    return responseBase(intent, `${gap.conceptName} currently needs attention at ${gap.performanceScore}%.`, [...gap.evidence, ...prerequisites], intent === "ROOT_CAUSE" && prerequisites.length ? `${prerequisites[0].split(":")[0]} is identified as a possible contributing prerequisite, not a confirmed cause.` : "This is an observed learning-gap result from the existing analysis engine.", context.role === "STUDENT" ? [`Review ${prerequisites[0]?.split(":")[0] ?? gap.conceptName} before more advanced practice.`] : [`Inspect ${gap.conceptName}'s knowledge graph and prerequisite evidence.`], [{ label: "View learning gap", href: context.role === "STUDENT" ? "/student/learning-gaps" : "/teacher/learning-gaps" }, { label: "Open knowledge graph", href: "/teacher/knowledge-graph" }]);
  }
  if (intent === "RISK") {
    const uid = studentMention(question, context);
    const risk = allRisks.filter((item) => !uid || item.studentUid === uid)[0];
    if (!risk || risk.riskLevel === "INSUFFICIENT_DATA") return responseBase(intent, "There isn't enough available data to make a risk assessment yet.", risk?.explanation ?? [], "Risk is withheld when assessment evidence is insufficient.", ["Collect additional assessment evidence."], [{ label: "Open risk analysis", href: "/teacher/risk-analysis" }]);
    return responseBase(intent, `${uid ? "This student" : "Authorized student evidence"} is currently classified as ${risk.riskLevel}${risk.riskScore === null ? "" : ` (${risk.riskScore}%)`}.`, risk.shapValues.slice(0, 4).map((item) => `${item.feature}: ${item.shapValue >= 0 ? "+" : ""}${item.shapValue} (${item.direction})`), "This prediction is based on the existing RuleBasedRiskPredictor and its additive feature attribution.", ["Review the contributing evidence before choosing an intervention."], [{ label: "View risk analysis", href: "/teacher/risk-analysis" }]);
  }
  if (intent === "INTERVENTION") {
    const uid = studentMention(question, context);
    const items = allInterventions.filter((item) => !uid || item.studentUid === uid);
    if (!items.length) return responseBase(intent, context.role === "STUDENT" ? "No active intervention is available for your account." : "No assigned intervention is available for that authorized student.", [], "Recommendations are not treated as assigned work until a teacher assigns one.", ["Review the personalized intervention recommendations."], [{ label: "Open interventions", href: context.role === "STUDENT" ? "/student/interventions" : "/teacher/interventions" }]);
    return responseBase(intent, `The next recorded intervention is ${items[0].title}.`, items.slice(0, 4).map((item) => `${item.status}: ${item.title}`), "The intervention status comes from the stored execution lifecycle.", [items[0].status === "ASSIGNED" ? "Start the assigned intervention when ready." : "Continue the current intervention sequence."], [{ label: "Open learning plan", href: context.role === "STUDENT" ? "/student/interventions" : "/teacher/interventions" }]);
  }
  if (intent === "PROGRESS") {
    const items = allInterventions.filter((item) => item.status === "REASSESSED");
    return items.length ? responseBase(intent, "A reassessed intervention has recorded progress evidence.", items.map((item) => `${item.title}: reassessment ${item.reassessmentId}`), "Progress is reported only after an actual reassessment is linked.", ["Review the before-and-after comparison."], [{ label: "View progress", href: context.role === "STUDENT" ? "/student/progress" : "/teacher/intervention-progress" }]) : responseBase(intent, "No reassessment evidence is available yet.", allInterventions.slice(0, 4).map((item) => `${item.title}: ${item.status}`), "Without a linked reassessment, GapSens does not claim improvement.", ["Await a reassessment before judging effectiveness."], [{ label: "View progress", href: context.role === "STUDENT" ? "/student/progress" : "/teacher/intervention-progress" }]);
  }
  const gap = allGaps.filter((item) => item.severity !== "STRONG")[0] ?? null;
  const recommendation = recommendLearningMaterials(gap, context.materials)[0];
  return recommendation ? responseBase(intent, `Recommended material: ${recommendation.material.title}.`, [recommendation.reason, `${recommendation.material.title} (${recommendation.material.materialType ?? recommendation.material.fileType})`], "This resource is matched to an authorized learning gap and available prerequisite evidence.", ["Review the material before assigning or opening it."], [{ label: "View material", href: context.role === "STUDENT" ? "/student/materials" : "/teacher/materials" }]) : responseBase(intent, "No suitable learning material is currently available for this learning need.", [], "GapSens will not fabricate a resource recommendation.", ["Ask a teacher to add an authorized learning material."], [{ label: "Open materials", href: context.role === "STUDENT" ? "/student/materials" : "/teacher/materials" }]);
}