import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";

import { Card } from "../../components/ui/Card";
import { Button } from "../../components/ui/Button";
import { EmptyState } from "../../components/feedback/EmptyState";
import { ErrorState } from "../../components/feedback/ErrorState";
import { LoadingSpinner } from "../../components/feedback/LoadingSpinner";
import { PageHeader } from "../../components/common/PageHeader";
import { MarkSheetReviewModal } from "../../components/academic/MarkSheetReviewModal";
import { useAuth } from "../../hooks/AuthContext";
import { isFirebaseConfigured } from "../../config/firebase";
import {
  listTeacherAuthorizedSectionsOfflineAware,
  listTeacherClassesOfflineAware,
  listTeacherSubjectsOfflineAware,
  listStudentsForSectionOfflineAware,
} from "../../services/firestore/organizationService";
import {
  createAcademicAssignment,
  createAssessment,
  createAssessmentResult,
  createAssessmentResultOfflineAware,
  createLearningMaterial,
  createQuiz,
  listAssessmentsForTeacher,
  listAssessmentsForTeacherOfflineAware,
  listResultsForAssessment,
  listResultsForAssessmentOfflineAware,
  updateAssessmentQuestions,
} from "../../services/firestore/academicService";
import type {
  Assessment,
  AssessmentQuestion,
  AssessmentResult,
  ClassEntity,
  Section,
  Student,
  Subject,
} from "../../types";
import { useI18n } from "../../i18n";

const today = new Date().toISOString().slice(0, 10);

function parseQuestionMappings(value: string): AssessmentQuestion[] {
  return value.split("\n").map((line, index) => {
    const [questionNumber, conceptId, conceptName, maxMarks] = line.split("|").map((item) => item.trim());
    return { questionId: `${questionNumber || index + 1}`, questionNumber: questionNumber || `${index + 1}`, conceptId: conceptId || "", conceptName: conceptName || conceptId || "", maxMarks: Number(maxMarks) };
  }).filter((question) => question.questionNumber && question.conceptId && question.conceptName && Number.isFinite(question.maxMarks) && question.maxMarks > 0);
}

function remapSavedQuestionResults(result: AssessmentResult, questions: AssessmentQuestion[]): AssessmentResult["questionResults"] {
  const byNumber = new Map(questions.map((question) => [question.questionNumber, question]));
  return result.questionResults?.map((saved) => {
    const mapping = byNumber.get(saved.questionNumber);
    if (!mapping) return saved;
    const hasAnswerKey = Boolean(mapping.expectedAnswer?.trim() && saved.extractedAnswer?.trim());
    const isCorrect = hasAnswerKey ? saved.extractedAnswer!.trim().toLowerCase() === mapping.expectedAnswer!.trim().toLowerCase() : saved.isCorrect ?? null;
    return { ...saved, conceptId: mapping.conceptId, conceptName: mapping.conceptName, conceptMappingStatus: "MAPPED", maxMarks: mapping.maxMarks, ...(mapping.expectedAnswer ? { expectedAnswer: mapping.expectedAnswer } : {}), isCorrect, correctness: isCorrect === true ? "CORRECT" : isCorrect === false ? "WRONG" : "UNVERIFIED" };
  });
}

function conceptScoresFromResults(results: AssessmentResult["questionResults"]): AssessmentResult["conceptScores"] {
  const totals = new Map<string, { conceptId: string; conceptName: string; marksObtained: number; maxMarks: number; correctQuestions: number; totalQuestions: number }>();
  for (const result of results ?? []) {
    if (!result.conceptId || result.conceptMappingStatus === "UNMAPPED" || result.marksObtained === null || result.marksObtained === undefined || result.maxMarks === null || result.maxMarks === undefined) continue;
    const current = totals.get(result.conceptId) ?? { conceptId: result.conceptId, conceptName: result.conceptName ?? result.conceptId, marksObtained: 0, maxMarks: 0, correctQuestions: 0, totalQuestions: 0 };
    totals.set(result.conceptId, { ...current, marksObtained: current.marksObtained + result.marksObtained, maxMarks: current.maxMarks + result.maxMarks, correctQuestions: current.correctQuestions + (result.correctness === "CORRECT" ? 1 : 0), totalQuestions: current.totalQuestions + 1 });
  }
  return Object.fromEntries([...totals.entries()].map(([id, score]) => [id, { ...score, percentage: score.maxMarks > 0 ? Number(((score.marksObtained / score.maxMarks) * 100).toFixed(2)) : 0 }]));
}

export function TeacherAcademicPage() {
  const { profile, user } = useAuth();
  const { t } = useI18n();
  const [classes, setClasses] = useState<ClassEntity[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [assessments, setAssessments] = useState<Assessment[]>([]);
  const [results, setResults] = useState<AssessmentResult[]>([]);
  const [selectedAssessment, setSelectedAssessment] = useState("");
  const [form, setForm] = useState({
    classId: "",
    sectionId: "",
    subjectId: "",
    title: "",
    conceptId: "",
    conceptName: "",
    assessmentType: "TEST" as Assessment["assessmentType"],
    assessmentDate: today,
    maxMarks: "100",
    academicYear: "",
  });
  const [questionDefinitions, setQuestionDefinitions] = useState("");
  const [resultForm, setResultForm] = useState({
    studentUid: "",
    marksObtained: "",
    remarks: "",
  });
  const [resourceForm, setResourceForm] = useState({
    title: "",
    description: "",
    dueDate: today,
    fileType: "",
    fileUrl: "",
  });
  const [loading, setLoading] = useState(isFirebaseConfigured);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [markModalOpen, setMarkModalOpen] = useState(false);

  useEffect(() => {
    if (!profile || !isFirebaseConfigured) return;
    void (async () => {
      try {
        // Phase 1: scope/org queries — these use teacherClassScopes/teacherSubjectScopes/teacherScopes
        // rules which only check teacherUid == auth.uid, so they succeed if any scope docs exist
        const [nextClasses, nextSections, nextSubjects] = await Promise.all([
          listTeacherClassesOfflineAware(profile.schoolId, profile.uid),
          listTeacherAuthorizedSectionsOfflineAware(profile.schoolId, profile.uid),
          listTeacherSubjectsOfflineAware(profile.schoolId, profile.uid),
        ]);
        setClasses(nextClasses);
        setSections(nextSections);
        setSubjects(nextSubjects);
        setForm((current) => ({
          ...current,
          classId: current.classId || nextClasses[0]?.classId || "",
          sectionId: current.sectionId || nextSections[0]?.sectionId || "",
          subjectId: current.subjectId || nextSubjects[0]?.subjectId || "",
        }));

        // Phase 2: assessment list — requires ownsTeacherAcademicScope per document
        // If no scopes exist yet, returns [] gracefully; if scope mismatch on old data, warn and continue
        const nextAssessments = await listAssessmentsForTeacherOfflineAware(
          profile.schoolId,
          profile.uid,
        ).catch((reason: unknown) => {
          console.warn(
            "[TeacherAcademic] assessments query failed:",
            reason instanceof Error ? reason.message : reason,
          );
          return [];
        });
        setAssessments(nextAssessments);
      } catch (reason: unknown) {
        setError(
          reason instanceof Error
            ? reason.message
            : "Academic data could not be loaded.",
        );
      } finally {
        setLoading(false);
      }
    })();
  }, [profile]);

  useEffect(() => {
    if (!profile || !form.classId || !form.sectionId) return;
    void listStudentsForSectionOfflineAware(profile.schoolId, profile.uid, form.classId, form.sectionId)
      .then(setStudents)
      .catch((reason: unknown) => {
        console.warn(
          "[TeacherAcademic] students query failed:",
          reason instanceof Error ? reason.message : reason,
        );
        setStudents([]);
      });
  }, [profile, form.classId, form.sectionId]);

  useEffect(() => {
    if (!profile || !selectedAssessment) {
      setResults([]);
      return;
    }
    void listResultsForAssessmentOfflineAware(profile.schoolId, profile.uid, selectedAssessment)
      .then(setResults)
      .catch((reason: unknown) => {
        console.warn(
          "[TeacherAcademic] results query failed:",
          reason instanceof Error ? reason.message : reason,
        );
        setResults([]);
      });
  }, [profile, selectedAssessment]);

  useEffect(() => {
    const assessment = assessments.find((item) => item.assessmentId === selectedAssessment);
    if (!assessment) return;
    setQuestionDefinitions((assessment.questions ?? []).map((question) => `${question.questionNumber} | ${question.conceptId} | ${question.conceptName} | ${question.maxMarks}`).join("\n"));
  }, [assessments, selectedAssessment]);

  const submitAssessment = async (event: FormEvent) => {
    event.preventDefault();
    if (!profile || !user) return;
    setSaving(true);
    setError("");
    try {
      if (
        !sections.some(
          (section) =>
            section.classId === form.classId &&
            section.sectionId === form.sectionId,
        ) ||
        !subjects.some(
          (subject) =>
            subject.classId === form.classId &&
            subject.subjectId === form.subjectId,
        )
      )
        throw new Error("The selected academic scope is not authorized.");
      const created = await createAssessment(
        {
          ...form,
          schoolId: profile.schoolId,
          teacherId: profile.uid,
          teacherUid: profile.uid,
          maxMarks: Number(form.maxMarks),
          studentUids: students
            .map((student) => student.uid)
            .filter((uid): uid is string => Boolean(uid)),
          questions: parseQuestionMappings(questionDefinitions),
        },
        user.uid,
      );
      const persistedAssessments = await listAssessmentsForTeacher(
        profile.schoolId,
        profile.uid,
      );
      setAssessments(persistedAssessments);
      setSelectedAssessment(created.assessmentId);
      setQuestionDefinitions("");
      setForm((current) => ({ ...current, title: "" }));
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Assessment could not be created.",
      );
    } finally {
      setSaving(false);
    }
  };

  const saveQuestionMappings = async () => {
    if (!profile || !user || !selectedAssessment) return;
    const assessment = assessments.find((item) => item.assessmentId === selectedAssessment);
    if (!assessment) return;
    setSaving(true);
    setError("");
    try {
      const questions = parseQuestionMappings(questionDefinitions);
      await updateAssessmentQuestions(assessment, questions, user.uid);
      for (const result of results.filter((item) => item.questionResults?.length)) {
        const questionResults = remapSavedQuestionResults(result, questions);
        if (!questionResults?.length) continue;
        const marksObtained = questionResults.reduce((sum, question) => sum + (question.marksObtained ?? 0), 0);
        await createAssessmentResult({ assessmentId: result.assessmentId, studentId: result.studentId, studentUid: result.studentUid, schoolId: result.schoolId, marksObtained, maxMarks: assessment.maxMarks, remarks: result.remarks, questionResults, conceptScores: conceptScoresFromResults(questionResults) }, user.uid);
      }
      const refreshedAssessments = await listAssessmentsForTeacher(profile.schoolId, profile.uid);
      setAssessments(refreshedAssessments);
      setResults(await listResultsForAssessment(profile.schoolId, assessment.assessmentId));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Question mappings could not be saved.");
    } finally {
      setSaving(false);
    }
  };

  const submitResult = async (event: FormEvent) => {
    event.preventDefault();
    if (!profile || !user || !selectedAssessment) return;
    const assessment = assessments.find(
      (item) => item.assessmentId === selectedAssessment,
    );
    const student = students.find((item) => item.uid === resultForm.studentUid);
    if (!assessment || !student) return;
    setSaving(true);
    setError("");
    setStatusMessage("");
    try {
      const { result, offline } = await createAssessmentResultOfflineAware(
        {
          assessmentId: assessment.assessmentId,
          studentId: student.studentId,
          studentUid: student.uid ?? "",
          schoolId: profile.schoolId,
          marksObtained: Number(resultForm.marksObtained),
          maxMarks: assessment.maxMarks,
          remarks: resultForm.remarks,
        },
        user.uid,
      );
      setResults((current) => [result, ...current.filter((item) => item.resultId !== result.resultId)]);
      if (offline) setStatusMessage("Saved offline - will sync when connection is restored.");
      setResultForm({ studentUid: "", marksObtained: "", remarks: "" });
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Result could not be saved.",
      );
    } finally {
      setSaving(false);
    }
  };

  const submitResource = async (kind: "assignment" | "quiz" | "material") => {
    if (
      !profile ||
      !user ||
      !form.classId ||
      !form.sectionId ||
      !form.subjectId ||
      !resourceForm.title
    )
      return;
    setSaving(true);
    setError("");
    try {
      const base = {
        schoolId: profile.schoolId,
        teacherId: profile.uid,
        teacherUid: profile.uid,
        classId: form.classId,
        sectionId: form.sectionId,
        subjectId: form.subjectId,
      };
      if (kind === "assignment")
        await createAcademicAssignment(
          {
            ...base,
            title: resourceForm.title,
            description: resourceForm.description,
            assignedDate: today,
            dueDate: resourceForm.dueDate,
            status: "PUBLISHED",
          },
          user.uid,
        );
      if (kind === "quiz")
        await createQuiz(
          { ...base, title: resourceForm.title, quizDate: today },
          user.uid,
        );
      if (kind === "material")
        await createLearningMaterial(
          {
            ...base,
            title: resourceForm.title,
            description: resourceForm.description,
            fileType: resourceForm.fileType,
            fileUrl: resourceForm.fileUrl,
            status: "ACTIVE",
          },
          user.uid,
        );
      setResourceForm({
        title: "",
        description: "",
        dueDate: today,
        fileType: "",
        fileUrl: "",
      });
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Academic resource could not be created.",
      );
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingSpinner />;
  return (
    <>
      <PageHeader
        eyebrow="Academic foundation"
        title="Assessments and results"
        description="Create structured assessments and record historical student results within your authorized teaching scopes."
      />
      {statusMessage && <p className="mb-4 rounded border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-sm text-amber-200" role="status">{t("offline.savedMarks")}</p>}
      {error && (
        <div className="mt-4">
          <ErrorState>{error}</ErrorState>
        </div>
      )}
      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <Card>
          <h2 className="text-lg font-semibold text-white">
            Create assessment
          </h2>
          <form onSubmit={submitAssessment} className="mt-4 space-y-3">
            <select
              required
              value={form.classId}
              onChange={(event) =>
                setForm({ ...form, classId: event.target.value })
              }
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
            >
              <option value="">Class</option>
              {classes.map((item) => (
                <option key={item.classId} value={item.classId}>
                  {item.className}
                </option>
              ))}
            </select>
            <select
              required
              value={form.sectionId}
              onChange={(event) =>
                setForm({ ...form, sectionId: event.target.value })
              }
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
            >
              <option value="">Section</option>
              {sections
                .filter(
                  (item) => !form.classId || item.classId === form.classId,
                )
                .map((item) => (
                  <option key={item.sectionId} value={item.sectionId}>
                    {item.sectionName}
                  </option>
                ))}
            </select>
            <select
              required
              value={form.subjectId}
              onChange={(event) =>
                setForm({ ...form, subjectId: event.target.value })
              }
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
            >
              <option value="">Subject</option>
              {subjects
                .filter(
                  (item) => !form.classId || item.classId === form.classId,
                )
                .map((item) => (
                  <option key={item.subjectId} value={item.subjectId}>
                    {item.subjectName}
                  </option>
                ))}
            </select>
            <input
              required
              placeholder="Assessment title"
              value={form.title}
              onChange={(event) =>
                setForm({ ...form, title: event.target.value })
              }
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
            />
            <input placeholder="Concept ID (optional, e.g. fractions)" value={form.conceptId} onChange={(event) => setForm({ ...form, conceptId: event.target.value })} className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white" />
            <input placeholder="Concept name (optional, e.g. Fractions)" value={form.conceptName} onChange={(event) => setForm({ ...form, conceptName: event.target.value })} className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white" />
            <textarea placeholder="Question mapping (one per line: question number | concept ID | concept name | max marks)" value={questionDefinitions} onChange={(event) => setQuestionDefinitions(event.target.value)} className="min-h-20 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white" />
            {selectedAssessment && <Button type="button" disabled={saving || !isFirebaseConfigured} onClick={() => void saveQuestionMappings()}>{saving ? "Saving mappings..." : "Save question mappings"}</Button>}
            <select
              value={form.assessmentType}
              onChange={(event) =>
                setForm({
                  ...form,
                  assessmentType: event.target
                    .value as Assessment["assessmentType"],
                })
              }
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
            >
              <option value="TEST">Test</option>
              <option value="QUIZ">Quiz</option>
              <option value="ASSIGNMENT">Assignment</option>
            </select>
            <input
              required
              type="number"
              min="1"
              max={assessments.find((item) => item.assessmentId === selectedAssessment)?.maxMarks}
              placeholder="Maximum marks"
              value={form.maxMarks}
              onChange={(event) =>
                setForm({ ...form, maxMarks: event.target.value })
              }
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
            />
            <input
              required
              type="date"
              value={form.assessmentDate}
              onChange={(event) =>
                setForm({ ...form, assessmentDate: event.target.value })
              }
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
            />
            <input
              required
              placeholder="Academic year"
              value={form.academicYear}
              onChange={(event) =>
                setForm({ ...form, academicYear: event.target.value })
              }
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
            />
            <Button disabled={saving || !isFirebaseConfigured}>
              {saving ? "Saving..." : "Create assessment"}
            </Button>
          </form>
        </Card>
        <Card>
          <h2 className="text-lg font-semibold text-white">
            Assessment history
          </h2>
          {assessments.length === 0 ? (
            <div className="mt-4">
              <EmptyState title="No assessments yet." />
            </div>
          ) : (
            <div className="mt-4 space-y-2">
              {assessments.map((assessment) => (
                <button
                  type="button"
                  key={assessment.assessmentId}
                  onClick={() => setSelectedAssessment(assessment.assessmentId)}
                  className={`block w-full rounded-lg border p-3 text-left ${selectedAssessment === assessment.assessmentId ? "border-cyan-300" : "border-slate-800"}`}
                >
                  <span className="font-semibold text-white">
                    {assessment.title}
                  </span>
                  <span className="ml-2 text-sm text-slate-400">
                    {assessment.assessmentType} · {assessment.assessmentDate}
                  </span>
                </button>
              ))}
            </div>
          )}
        </Card>
      </div>
      <Card className="mt-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-white">Record marks</h2>
          {selectedAssessment && (
            <button
              type="button"
              onClick={() => setMarkModalOpen(true)}
              className="rounded border border-cyan-400/50 px-3 py-1.5 text-sm text-cyan-300 hover:border-cyan-400/80"
            >
              Upload / Enter Marks
            </button>
          )}
        </div>
        {!selectedAssessment ? (
          <div className="mt-4">
            <EmptyState title="Select an assessment first." />
          </div>
        ) : (
          <form
            onSubmit={submitResult}
            className="mt-4 grid gap-3 md:grid-cols-4"
          >
            <select
              required
              value={resultForm.studentUid}
              onChange={(event) =>
                setResultForm({ ...resultForm, studentUid: event.target.value })
              }
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
            >
              <option value="">Student</option>
              {students.map((student) => (
                <option key={student.uid} value={student.uid}>
                  {student.name}
                </option>
              ))}
            </select>
            <input
              required
              type="number"
              min="0"
              max={assessments.find((item) => item.assessmentId === selectedAssessment)?.maxMarks}
              placeholder="Marks"
              value={resultForm.marksObtained}
              onChange={(event) =>
                setResultForm({
                  ...resultForm,
                  marksObtained: event.target.value,
                })
              }
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
            />
            <input
              placeholder="Remarks"
              value={resultForm.remarks}
              onChange={(event) =>
                setResultForm({ ...resultForm, remarks: event.target.value })
              }
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
            />
            <Button disabled={saving}>Save marks</Button>
          </form>
        )}
        {results.length > 0 && (
          <div className="mt-6 grid gap-2 sm:grid-cols-3">
            {results.map((result) => (
              <div
                key={result.resultId}
                className="rounded-lg border border-slate-800 p-3 text-sm text-slate-300"
              >
                {result.studentUid}:{" "}
                <strong className="text-white">{result.percentage}%</strong>
                  <Link
                    to={`/teacher/knowledge-graph?studentUid=${encodeURIComponent(result.studentUid)}&assessmentId=${encodeURIComponent(result.assessmentId)}`}
                    className="ml-3 text-xs text-cyan-300 hover:underline"
                  >
                    Analyse Learning
                  </Link>
              </div>
            ))}
          </div>
        )}
      </Card>
      <Card className="mt-6">
        <h2 className="text-lg font-semibold text-white">
          Assignments, quizzes and materials
        </h2>
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          <input
            placeholder="Title"
            value={resourceForm.title}
            onChange={(event) =>
              setResourceForm({ ...resourceForm, title: event.target.value })
            }
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
          />
          <input
            placeholder="Description"
            value={resourceForm.description}
            onChange={(event) =>
              setResourceForm({
                ...resourceForm,
                description: event.target.value,
              })
            }
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
          />
          <input
            type="date"
            value={resourceForm.dueDate}
            onChange={(event) =>
              setResourceForm({ ...resourceForm, dueDate: event.target.value })
            }
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
          />
          <input
            placeholder="Material file type"
            value={resourceForm.fileType}
            onChange={(event) =>
              setResourceForm({ ...resourceForm, fileType: event.target.value })
            }
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
          />
          <input
            placeholder="Material file URL/reference"
            value={resourceForm.fileUrl}
            onChange={(event) =>
              setResourceForm({ ...resourceForm, fileUrl: event.target.value })
            }
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white md:col-span-2"
          />
        </div>
        <div className="mt-4 flex flex-wrap gap-3">
          <Button
            type="button"
            onClick={() => void submitResource("assignment")}
            disabled={saving}
          >
            Create assignment
          </Button>
          <Button
            type="button"
            onClick={() => void submitResource("quiz")}
            disabled={saving}
          >
            Create quiz
          </Button>
          <Button
            type="button"
            onClick={() => void submitResource("material")}
            disabled={saving}
          >
            Add material
          </Button>
        </div>
      </Card>
      {markModalOpen && (() => {
        const assessment = assessments.find((a) => a.assessmentId === selectedAssessment);
        if (!assessment || !user) return null;
        return (
          <MarkSheetReviewModal
            assessment={assessment}
            roster={students}
            teacherUid={user.uid}
            onClose={() => setMarkModalOpen(false)}
            onSaved={(count) => {
              setMarkModalOpen(false);
              // Refresh results for the current assessment
              if (profile && selectedAssessment) {
                void listResultsForAssessmentOfflineAware(profile.schoolId, profile.uid, selectedAssessment)
                  .then(setResults)
                  .catch(() => undefined);
              }
              if (count > 0) setError("");
            }}
          />
        );
      })()}
    </>
  );
}
