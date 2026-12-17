import { Card } from "../ui/Card";
import type { Assessment, AssessmentQuestionResult, AssessmentResult, LearningMaterial } from "../../types";
import { useI18n } from "../../i18n";

type StudentAnswerAnalysisProps = {
  assessment: Assessment;
  result: AssessmentResult;
  materials: LearningMaterial[];
  compact?: boolean;
};

const statusStyle = {
  CORRECT: "text-emerald-300",
  WRONG: "text-rose-300",
  UNVERIFIED: "text-amber-300",
} as const;

function relevantMaterials(question: AssessmentQuestionResult, assessment: Assessment, materials: LearningMaterial[]) {
  if (!question.conceptId || question.conceptMappingStatus === "UNMAPPED") return [];
  return materials.filter((material) =>
    material.status === "ACTIVE" &&
    material.schoolId === assessment.schoolId &&
    material.classId === assessment.classId &&
    material.sectionId === assessment.sectionId &&
    material.subjectId === assessment.subjectId &&
    material.conceptId === question.conceptId,
  );
}

function AnswerField({ label, value }: { label: string; value?: string | number | null }) {
  if (value === undefined || value === null || value === "") return null;
  return <div><dt className="text-xs uppercase tracking-wide text-slate-500">{label}</dt><dd className="mt-1 text-sm text-slate-300">{value}</dd></div>;
}

export function StudentAnswerAnalysis({ assessment, result, materials, compact = false }: StudentAnswerAnalysisProps) {
  const { t } = useI18n();
  const questions = result.questionResults ?? [];
  if (questions.length === 0) return null;
  const visibleQuestions = compact ? questions.slice(0, 3) : questions;
  return (
    <section className="mt-6" aria-label={`Answer analysis for ${assessment.title}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-white">{t("student.analysis.title")}</h2>
          <p className="mt-1 text-sm text-slate-400">{assessment.title}</p>
        </div>
        <span className="text-sm text-slate-400">{result.marksObtained} / {result.maxMarks}</span>
      </div>
      <div className="mt-4 space-y-4">
        {visibleQuestions.map((question) => {
          const assessmentQuestion = assessment.questions?.find((item) => item.questionNumber === question.questionNumber);
          const correctness = question.correctness ?? (question.isCorrect === true ? "CORRECT" : question.isCorrect === false ? "WRONG" : "UNVERIFIED");
          const conceptId = question.conceptId ?? assessmentQuestion?.conceptId ?? null;
          const conceptName = question.conceptName ?? assessmentQuestion?.conceptName ?? null;
          const mapped = Boolean(conceptId) && question.conceptMappingStatus !== "UNMAPPED";
          const matches = relevantMaterials({ ...question, conceptId, conceptName }, assessment, materials);
          return (
            <Card key={`${assessment.assessmentId}-${question.questionNumber}`} className="border-slate-800">
              <div className="flex flex-wrap justify-between gap-2">
                <h3 className="font-semibold text-white">Question {question.questionNumber}</h3>
                <span className={`text-sm font-semibold ${statusStyle[correctness]}`}>{correctness}</span>
              </div>
              <dl className="mt-4 grid gap-3 sm:grid-cols-2">
                <AnswerField label={t("common.question")} value={question.questionText ?? assessmentQuestion?.questionText} />
                <AnswerField label={t("student.analysis.myAnswer")} value={question.extractedAnswer} />
                {correctness !== "UNVERIFIED" && <AnswerField label={t("student.analysis.correctAnswer")} value={question.expectedAnswer ?? assessmentQuestion?.expectedAnswer} />}
                <AnswerField label={t("common.marks")} value={question.marksObtained !== null && question.marksObtained !== undefined && question.maxMarks !== null && question.maxMarks !== undefined ? `${question.marksObtained} / ${question.maxMarks}` : undefined} />
                <AnswerField label={t("common.concept")} value={mapped ? conceptName ?? conceptId : question.conceptMappingStatus === "UNMAPPED" ? t("student.analysis.noMapping") : undefined} />
                <AnswerField label={t("common.evidence")} value={question.evidenceSource ?? question.evidence} />
              </dl>
              {correctness === "WRONG" && (question.misconception || question.expectedAnswer || question.conceptName || matches.length > 0) && (
                <div className="mt-4 space-y-3 border-t border-slate-800 pt-4">
                  {question.misconception && <div><p className="text-xs uppercase tracking-wide text-slate-500">{t("student.analysis.whatWentWrong")}</p><p className="mt-1 text-sm text-slate-300">{question.misconception}</p></div>}
                  {conceptName && <div><p className="text-xs uppercase tracking-wide text-slate-500">{t("student.analysis.keyPoints")}</p><p className="mt-1 text-sm text-slate-300">{conceptName}</p></div>}
                  {matches.length > 0 && <div><p className="text-xs uppercase tracking-wide text-slate-500">{t("student.analysis.learnFrom")}</p><div className="mt-2 space-y-2">{matches.map((material) => <a key={material.materialId} href={material.fileUrl ?? material.resourceUrl} target="_blank" rel="noreferrer" className="block text-sm text-cyan-300 hover:underline">{material.title}</a>)}</div></div>}
                  {matches.length > 0 && <div><p className="text-xs uppercase tracking-wide text-slate-500">{t("student.analysis.practiceNext")}</p><p className="mt-1 text-sm text-slate-300">{conceptName ?? ""}</p></div>}
                </div>
              )}
              {correctness === "CORRECT" && question.expectedAnswer && <p className="mt-4 border-t border-slate-800 pt-4 text-sm text-emerald-300">{t("student.analysis.matchesKey")}</p>}
            </Card>
          );
        })}
      </div>
    </section>
  );
}