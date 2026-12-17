/**
 * MarkSheetReviewModal.tsx — Phase 20.4
 *
 * Provides three mark-entry workflows for a selected assessment:
 *   1. Bulk Upload  — teacher uploads a mark-sheet image/PDF, OCR extracts rows
 *   2. Individual   — teacher selects one student, uploads their paper
 *   3. Manual       — teacher types marks row by row (existing workflow, unchanged)
 *
 * ANTI-HARDCODING:
 *   - No marks, student names, or confidence values are hardcoded.
 *   - OCR extraction is delegated to ocrService.extractTextFromFile().
 *     When the provider is not configured it shows an honest message.
 *   - All final saves go through the existing createAssessmentResult() service.
 *
 * AUTHORIZATION:
 *   - The modal only operates on a specific Assessment already scoped to the teacher.
 *   - createAssessmentResult() enforces teacherUid, schoolId, and studentUid roster checks.
 *   - Students shown are from the authorized roster passed in as a prop.
 */

import { useRef, useState } from "react";
import { Card } from "../ui/Card";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { ErrorState } from "../feedback/ErrorState";
import { LoadingSpinner } from "../feedback/LoadingSpinner";
import {
  buildReviewRows,
  buildSingleStudentReviewRow,
  extractTextFromFile,
  OcrNotConfiguredError,
  readyToSaveRows,
  allRowsReviewed,
  validateMark,
  type OcrQuestionMark,
  type ReviewRow,
} from "../../services/ai/ocrService";
import { createAssessmentResult } from "../../services/firestore/academicService";
import { useAuth } from "../../hooks/AuthContext";
import { auth } from "../../config/firebase";
import type { Assessment, AssessmentQuestion, AssessmentQuestionResult, AssessmentResult, Student } from "../../types";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type Workflow = "choose" | "bulk" | "individual" | "manual";

type BulkPhase =
  | "upload"       // waiting for file selection
  | "processing"   // OCR running
  | "review"       // table visible, teacher editing
  | "saving"       // writing to Firestore
  | "done";        // all saves complete

type IndividualPhase =
  | "select"       // teacher picks student + uploads file
  | "processing"
  | "review"
  | "saving"
  | "done";

// ---------------------------------------------------------------------------
// Status badge helper
// ---------------------------------------------------------------------------

function StatusBadge({ status }: { status: ReviewRow["status"] }) {
  const map: Record<ReviewRow["status"], { tone: "neutral" | "warning" | "success"; label: string }> = {
    MATCHED:      { tone: "success", label: "Matched" },
    NEEDS_REVIEW: { tone: "warning", label: "Needs review" },
    AMBIGUOUS:    { tone: "warning", label: "Ambiguous" },
    UNMATCHED:    { tone: "neutral", label: "Unmatched" },
  };
  const m = map[status];
  return <Badge tone={m.tone}>{m.label}</Badge>;
}

function questionResultsFromQuestions(questionMarks: OcrQuestionMark[], questions: AssessmentQuestion[]): AssessmentQuestionResult[] {
  const byNumber = new Map(questions.map((question) => [question.questionNumber, question]));
  return questionMarks.flatMap((mark) => {
    const question = byNumber.get(mark.questionNumber);
    const hasVerifiedAnswer = Boolean(question?.expectedAnswer?.trim() && mark.extractedAnswer?.trim());
    const isCorrect = hasVerifiedAnswer
      ? mark.extractedAnswer!.trim().toLowerCase() === question!.expectedAnswer!.trim().toLowerCase()
      : null;
    const result: AssessmentQuestionResult = {
      questionNumber: mark.questionNumber,
      questionText: mark.questionText ?? question?.questionText,
      conceptId: question?.conceptId || null,
      conceptName: question?.conceptName || null,
      conceptMappingStatus: question?.conceptId ? "MAPPED" : "UNMAPPED",
      ...(mark.extractedAnswer !== null ? { extractedAnswer: mark.extractedAnswer } : {}),
      ...(question?.expectedAnswer ? { expectedAnswer: question.expectedAnswer } : {}),
      ...(mark.marksObtained !== null ? { marksObtained: mark.marksObtained } : {}),
      maxMarks: mark.maxMarks ?? question?.maxMarks ?? null,
      ...(mark.confidence !== null ? { confidence: mark.confidence } : {}),
      isCorrect,
      correctness: isCorrect === true ? "CORRECT" : isCorrect === false ? "WRONG" : "UNVERIFIED",
      evidenceSource: hasVerifiedAnswer ? "Assessment answer key" : "Student answer sheet",
      ...(mark.marksObtained !== null && mark.maxMarks !== null ? { evidence: `Q${mark.questionNumber}: ${mark.marksObtained}/${mark.maxMarks}` } : {}),
    };
    return [result];
  });
}

function questionResultMarkError(result: AssessmentQuestionResult): string | null {
  if (result.marksObtained === null || result.marksObtained === undefined || result.maxMarks === null || result.maxMarks === undefined) return null;
  return validateMark(result.marksObtained, result.maxMarks);
}

function conceptScoresFromResults(results: AssessmentQuestionResult[]): AssessmentResult["conceptScores"] {
  const totals = new Map<string, { conceptId: string; conceptName: string; marksObtained: number; maxMarks: number; correctQuestions: number; totalQuestions: number }>();
  for (const result of results) {
    if (!result.conceptId || result.conceptMappingStatus === "UNMAPPED" || result.marksObtained === null || result.marksObtained === undefined || result.maxMarks === null || result.maxMarks === undefined) continue;
    const current = totals.get(result.conceptId) ?? { conceptId: result.conceptId, conceptName: result.conceptName ?? result.conceptId, marksObtained: 0, maxMarks: 0, correctQuestions: 0, totalQuestions: 0 };
    totals.set(result.conceptId, { ...current, marksObtained: current.marksObtained + result.marksObtained, maxMarks: current.maxMarks + result.maxMarks, correctQuestions: current.correctQuestions + (result.correctness === "CORRECT" ? 1 : 0), totalQuestions: current.totalQuestions + 1 });
  }
  return Object.fromEntries([...totals.entries()].map(([conceptId, total]) => [conceptId, { ...total, percentage: total.maxMarks > 0 ? Number(((total.marksObtained / total.maxMarks) * 100).toFixed(2)) : 0 }]));
}

// ---------------------------------------------------------------------------
// MarkSheetReviewModal
// ---------------------------------------------------------------------------

export function MarkSheetReviewModal({
  assessment,
  roster,
  teacherUid,
  onClose,
  onSaved,
}: {
  assessment: Assessment;
  /** Authorized students for this assessment's class+section. */
  roster: Student[];
  teacherUid: string;
  onClose: () => void;
  /** Called after results are successfully saved so the parent can refresh. */
  onSaved: (savedCount: number) => void;
}) {
  const [workflow, setWorkflow] = useState<Workflow>("choose");
  const [error, setError] = useState("");

  // ── Bulk state ──────────────────────────────────────────────────────────
  const [bulkPhase, setBulkPhase] = useState<BulkPhase>("upload");
  const [bulkRows, setBulkRows] = useState<ReviewRow[]>([]);
  const bulkFileRef = useRef<HTMLInputElement>(null);

  // ── Individual state ───────────────────────────────────────────────────
  const [indPhase, setIndPhase] = useState<IndividualPhase>("select");
  const [indStudentUid, setIndStudentUid] = useState("");
  const [indRow, setIndRow] = useState<ReviewRow | null>(null);
  const [indConceptScores, setIndConceptScores] = useState<AssessmentResult["conceptScores"]>();
  const [indQuestionResults, setIndQuestionResults] = useState<AssessmentResult["questionResults"]>();
  const indFileRef = useRef<HTMLInputElement>(null);

  // ── Manual state ───────────────────────────────────────────────────────
  const [manualForms, setManualForms] = useState<
    Array<{ studentUid: string; marks: string; remarks: string }>
  >([{ studentUid: "", marks: "", remarks: "" }]);
  const [manualSaving, setManualSaving] = useState(false);

  const { user } = useAuth();

  // Provides the current user's Firebase ID token to the OCR backend.
  // The backend uses it to verify the caller is an authenticated teacher.
  const getIdToken = async (): Promise<string> => {
    if (!user || !auth?.currentUser) return "";
    return auth.currentUser.getIdToken();
  };

  const cls = "rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white";

  // ── Helpers ────────────────────────────────────────────────────────────

  const selectedAssessment = assessment;
  const maxMarks = selectedAssessment.maxMarks;

  const saveRows = async (rows: ReviewRow[], conceptScores?: AssessmentResult["conceptScores"], questionResults?: AssessmentResult["questionResults"]): Promise<number> => {
    const ready = readyToSaveRows(rows);
    let saved = 0;
    for (const row of ready) {
      const student = row.matchedStudent!;
      if (row.confirmedMark === null || !student.uid) continue;
      const resultInput = {
          assessmentId: selectedAssessment.assessmentId,
          studentId: student.studentId,
          studentUid: student.uid,
          schoolId: selectedAssessment.schoolId,
          marksObtained: row.confirmedMark,
          maxMarks: selectedAssessment.maxMarks,
          remarks: undefined,
          ...(conceptScores ? { conceptScores } : {}),
          ...(questionResults?.length ? { questionResults } : {}),
        };
      await createAssessmentResult(resultInput, teacherUid);
      saved++;
    }
    return saved;
  };

  // ── Bulk workflow ──────────────────────────────────────────────────────

  const handleBulkFile = async (file: File) => {
    setError("");
    setBulkPhase("processing");
    try {
      const raw = await extractTextFromFile(file, getIdToken, "bulk");
      const rows = buildReviewRows(raw, roster, maxMarks);
      if (rows.length === 0) {
        throw new Error("No student marks could be confidently detected. Please upload a clearer image or use manual entry.");
      }
      setBulkRows(rows);
      setBulkPhase("review");
    } catch (reason) {
      if (reason instanceof OcrNotConfiguredError) {
        setError(reason.message);
        setBulkPhase("upload");
      } else {
        setError(reason instanceof Error ? reason.message : "OCR extraction failed.");
        setBulkPhase("upload");
      }
    }
  };

  const updateBulkRow = (
    rowIndex: number,
    field: "confirmedMark" | "matchedStudent" | "status",
    value: unknown,
  ) => {
    setBulkRows((prev) =>
      prev.map((r) => {
        if (r.rowIndex !== rowIndex) return r;
        const updated = { ...r, [field]: value };
        if (field === "confirmedMark") {
          const mark = typeof value === "number" ? value : null;
          updated.validationError = validateMark(mark, maxMarks);
          updated.confirmedMark = updated.validationError ? null : mark;
        }
        return updated;
      }),
    );
  };

  const saveBulkRows = async () => {
    setError("");
    setBulkPhase("saving");
    try {
      const count = await saveRows(bulkRows);
      onSaved(count);
      setBulkPhase("done");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save results.");
      setBulkPhase("review");
    }
  };

  // ── Individual workflow ────────────────────────────────────────────────

  const handleIndFile = async (file: File) => {
    const student = roster.find((s) => s.uid === indStudentUid);
    if (!student) { setError("Select a student first."); return; }
    setError("");
    setIndPhase("processing");
    try {
      const raw = await extractTextFromFile(file, getIdToken, "individual");
      const questionResults = raw.questionMarks?.length ? questionResultsFromQuestions(raw.questionMarks, selectedAssessment.questions ?? []) : undefined;
      const scores = questionResults?.length ? conceptScoresFromResults(questionResults) : undefined;
      const questionTotal = scores ? Object.values(scores).reduce((sum, score) => sum + score.marksObtained, 0) : null;
      const questionMaximum = scores ? Object.values(scores).reduce((sum, score) => sum + score.maxMarks, 0) : null;
      const rawMarks = raw.rows[0]?.rawMarks ?? (questionTotal !== null ? `${questionTotal}/${questionMaximum}` : "");
      const confidence = raw.rows[0]?.confidence ?? null;
      const row = buildSingleStudentReviewRow(student, rawMarks, confidence, maxMarks);
      setIndConceptScores(scores);
      setIndQuestionResults(questionResults);
      setIndRow(row);
      setIndPhase("review");
    } catch (reason) {
      if (reason instanceof OcrNotConfiguredError) {
        setError(reason.message);
        setIndPhase("select");
      } else {
        setError(reason instanceof Error ? reason.message : "OCR extraction failed.");
        setIndPhase("select");
      }
    }
  };

  const saveIndRow = async () => {
    if (!indRow) return;
    setError("");
    setIndPhase("saving");
    try {
      const questionResults = indQuestionResults ?? [];
      const evidenceError = questionResults.map(questionResultMarkError).find(Boolean);
      if (evidenceError) throw new Error(evidenceError);
      const questionMarks = questionResults.reduce<number | null>((total, result) => {
        if (result.marksObtained === null || result.marksObtained === undefined) return total;
        return (total ?? 0) + result.marksObtained;
      }, null);
      const reviewedRow = questionMarks === null ? indRow : { ...indRow, confirmedMark: questionMarks, validationError: validateMark(questionMarks, maxMarks) };
      if (reviewedRow.validationError) throw new Error(reviewedRow.validationError);
      const count = await saveRows([reviewedRow], questionResults.length ? conceptScoresFromResults(questionResults) : indConceptScores, questionResults);
      onSaved(count);
      setIndPhase("done");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save result.");
      setIndPhase("review");
    }
  };

  const updateIndQuestionResult = (index: number, values: Partial<AssessmentQuestionResult>) => {
    setIndQuestionResults((current) => current?.map((result, resultIndex) => resultIndex === index ? { ...result, ...values } : result));
  };

  // ── Manual workflow ────────────────────────────────────────────────────

  const saveManual = async () => {
    setError("");
    setManualSaving(true);
    let saved = 0;
    try {
      for (const row of manualForms) {
        if (!row.studentUid || !row.marks) continue;
        const student = roster.find((s) => s.uid === row.studentUid);
        if (!student?.uid) continue;
        const marks = Number(row.marks);
        const err = validateMark(marks, maxMarks);
        if (err) { setError(err); setManualSaving(false); return; }
        await createAssessmentResult(
          {
            assessmentId: selectedAssessment.assessmentId,
            studentId: student.studentId,
            studentUid: student.uid,
            schoolId: selectedAssessment.schoolId,
            marksObtained: marks,
            maxMarks: selectedAssessment.maxMarks,
            remarks: row.remarks || undefined,
          },
          teacherUid,
        );
        saved++;
      }
      onSaved(saved);
      setManualForms([{ studentUid: "", marks: "", remarks: "" }]);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save results.");
    } finally {
      setManualSaving(false);
    }
  };

  // ── Render ──────────────────────────────────────────────────────────────

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center bg-slate-950/80 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Mark entry"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <Card className="w-full max-w-3xl max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs uppercase tracking-widest text-slate-400">Record marks</p>
            <h2 className="mt-1 text-lg font-semibold text-white">{selectedAssessment.title}</h2>
            <p className="mt-0.5 text-sm text-slate-400">
              Max marks: {selectedAssessment.maxMarks} · {selectedAssessment.assessmentDate}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="shrink-0 rounded border border-slate-700 px-2.5 py-1 text-xs text-slate-400 hover:text-white"
          >
            Close
          </button>
        </div>

        {error && <div className="mt-4"><ErrorState>{error}</ErrorState></div>}

        {/* ── Workflow selector ── */}
        {workflow === "choose" && (
          <div className="mt-6 grid gap-3 sm:grid-cols-3">
            <button
              type="button"
              onClick={() => { setWorkflow("bulk"); setError(""); setBulkPhase("upload"); }}
              className="rounded-lg border border-slate-700 p-4 text-left hover:border-cyan-400/50"
            >
              <p className="font-semibold text-white">Upload Mark Sheet</p>
              <p className="mt-1 text-xs text-slate-400">
                Upload a photo or scan of a full class mark sheet. OCR extracts all rows for your review.
              </p>
            </button>
            <button
              type="button"
              onClick={() => { setWorkflow("individual"); setError(""); setIndPhase("select"); }}
              className="rounded-lg border border-slate-700 p-4 text-left hover:border-cyan-400/50"
            >
              <p className="font-semibold text-white">Upload Individual Mark</p>
              <p className="mt-1 text-xs text-slate-400">
                Select a student, upload their answer sheet, and review the extracted mark.
              </p>
            </button>
            <button
              type="button"
              onClick={() => { setWorkflow("manual"); setError(""); }}
              className="rounded-lg border border-slate-700 p-4 text-left hover:border-cyan-400/50"
            >
              <p className="font-semibold text-white">Enter Manually</p>
              <p className="mt-1 text-xs text-slate-400">
                Type marks directly. Useful when OCR is not configured or for small classes.
              </p>
            </button>
          </div>
        )}

        {/* ══════════════════════════════════════════
            BULK WORKFLOW
        ══════════════════════════════════════════ */}
        {workflow === "bulk" && (
          <div className="mt-6 space-y-4">
            <div className="flex items-center gap-3">
              <button type="button" onClick={() => setWorkflow("choose")} className="text-xs text-cyan-300 hover:underline">← Back</button>
              <p className="text-base font-semibold text-white">Upload Mark Sheet</p>
            </div>

            {/* Upload */}
            {bulkPhase === "upload" && (
              <div>
                <p className="text-sm text-slate-400">
                  Upload a photo or scanned PDF of the mark sheet. OCR will extract student names,
                  roll numbers, and marks for your review before saving.
                </p>
                <p className="mt-2 text-xs text-slate-500">
                  Accepted: JPEG, PNG, PDF (max 10 MB).
                </p>
                <div className="mt-4">
                  <input
                    ref={bulkFileRef}
                    type="file"
                    accept="image/jpeg,image/png,application/pdf"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleBulkFile(f);
                      e.target.value = "";
                    }}
                  />
                  <Button type="button" onClick={() => bulkFileRef.current?.click()}>
                    Choose file
                  </Button>
                </div>
              </div>
            )}

            {/* Processing */}
            {bulkPhase === "processing" && (
              <div className="flex items-center gap-3 py-8">
                <LoadingSpinner />
                <p className="text-sm text-slate-300">Extracting marks from image…</p>
              </div>
            )}

            {/* Review table */}
            {(bulkPhase === "review" || bulkPhase === "saving") && (
              <div>
                <p className="text-sm text-slate-400">
                  Review the extracted marks below. Edit any incorrect values before saving.
                  Rows marked <strong className="text-amber-300">Needs review</strong> or{" "}
                  <strong className="text-amber-300">Ambiguous</strong> must be resolved.
                  Rows marked <strong className="text-slate-400">Unmatched</strong> will not be saved.
                </p>
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-slate-800 text-left text-xs uppercase tracking-widest text-slate-500">
                        <th className="pb-2 pr-3 font-normal">Student</th>
                        <th className="pb-2 pr-3 font-normal">Roll</th>
                        <th className="pb-2 pr-3 font-normal text-right">Extracted</th>
                        <th className="pb-2 pr-3 font-normal text-right">Confidence</th>
                        <th className="pb-2 pr-3 font-normal">Status</th>
                        <th className="pb-2 font-normal text-right">Confirmed marks</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60">
                      {bulkRows.map((row) => (
                        <tr key={row.rowIndex} className="text-slate-300">
                          <td className="py-2.5 pr-3">
                            {row.matchedStudent ? (
                              <span className="font-medium text-white">{row.matchedStudent.name}</span>
                            ) : row.candidates.length > 0 ? (
                              /* Ambiguous — let teacher pick */
                              <select
                                aria-label="Select matched student"
                                className={cls + " py-1 text-xs"}
                                value=""
                                onChange={(e) => {
                                  const s = roster.find((r) => r.uid === e.target.value);
                                  if (s) updateBulkRow(row.rowIndex, "matchedStudent", s);
                                  updateBulkRow(row.rowIndex, "status", "MATCHED");
                                }}
                              >
                                <option value="">— select student —</option>
                                {row.candidates.map((c) => (
                                  <option key={c.uid} value={c.uid}>{c.name}</option>
                                ))}
                              </select>
                            ) : (
                              <span className="text-slate-500 italic">{row.rawName || "—"}</span>
                            )}
                          </td>
                          <td className="py-2.5 pr-3 text-slate-400">{row.rawRollNumber || "—"}</td>
                          <td className="py-2.5 pr-3 text-right">
                            {row.extractedMark !== null ? row.extractedMark : <span className="text-slate-500">—</span>}
                          </td>
                          <td className="py-2.5 pr-3 text-right text-slate-400">
                            {row.confidence !== null ? `${Math.round(row.confidence * 100)}%` : "—"}
                          </td>
                          <td className="py-2.5 pr-3">
                            <StatusBadge status={row.status} />
                          </td>
                          <td className="py-2.5 text-right">
                            {row.status === "UNMATCHED" ? (
                              <span className="text-xs text-slate-500 italic">Will not save</span>
                            ) : (
                              <div className="flex flex-col items-end gap-1">
                                <input
                                  type="number"
                                  min="0"
                                  max={maxMarks}
                                  aria-label={`Confirmed marks for row ${row.rowIndex}`}
                                  value={row.confirmedMark ?? ""}
                                  onChange={(e) =>
                                    updateBulkRow(
                                      row.rowIndex,
                                      "confirmedMark",
                                      e.target.value === "" ? null : Number(e.target.value),
                                    )
                                  }
                                  className="w-20 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-right text-sm text-white focus:outline-none focus:ring-1 focus:ring-cyan-400/50"
                                />
                                {row.validationError && (
                                  <p className="text-xs text-rose-300">{row.validationError}</p>
                                )}
                              </div>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Save summary */}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                  <p className="text-xs text-slate-500">
                    {readyToSaveRows(bulkRows).length} of {bulkRows.length} row{bulkRows.length === 1 ? "" : "s"} ready to save.
                    {!allRowsReviewed(bulkRows) && (
                      <span className="ml-2 text-amber-300">Resolve ambiguous rows before saving.</span>
                    )}
                  </p>
                  <Button
                    type="button"
                    onClick={() => void saveBulkRows()}
                    disabled={
                      bulkPhase === "saving" ||
                      !allRowsReviewed(bulkRows) ||
                      readyToSaveRows(bulkRows).length === 0
                    }
                  >
                    {bulkPhase === "saving" ? "Saving…" : "Save Results"}
                  </Button>
                </div>
                <p className="mt-2 text-xs text-slate-600 italic">
                  Results are not saved until you click Save Results. Each saved result is
                  written through the existing authorized assessment service.
                </p>
              </div>
            )}

            {/* Done */}
            {bulkPhase === "done" && (
              <div className="py-6 text-center">
                <p className="text-lg font-semibold text-emerald-300">Results saved.</p>
                <p className="mt-2 text-sm text-slate-400">
                  The learning-gap and risk engines will use the new results automatically.
                </p>
                <div className="mt-4 flex justify-center gap-3">
                  <Button type="button" onClick={() => { setBulkPhase("upload"); setBulkRows([]); }}>
                    Upload another
                  </Button>
                  <button type="button" onClick={onClose} className="text-sm text-cyan-300 hover:underline">Close</button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ══════════════════════════════════════════
            INDIVIDUAL WORKFLOW
        ══════════════════════════════════════════ */}
        {workflow === "individual" && (
          <div className="mt-6 space-y-4">
            <div className="flex items-center gap-3">
              <button type="button" onClick={() => setWorkflow("choose")} className="text-xs text-cyan-300 hover:underline">← Back</button>
              <p className="text-base font-semibold text-white">Upload Individual Mark</p>
            </div>

            {(indPhase === "select" || indPhase === "processing") && (
              <div className="space-y-3">
                <select
                  aria-label="Select student"
                  value={indStudentUid}
                  onChange={(e) => setIndStudentUid(e.target.value)}
                  className={cls + " w-full"}
                >
                  <option value="">Select student</option>
                  {roster.map((s) => (
                    <option key={s.uid} value={s.uid}>{s.name} ({s.registrationNumber})</option>
                  ))}
                </select>
                {indPhase === "select" && (
                  <>
                    <p className="text-sm text-slate-400">
                      Upload the student's answer sheet or mark sheet.
                      OCR will extract the mark for your review.
                    </p>
                    <input
                      ref={indFileRef}
                      type="file"
                      accept="image/jpeg,image/png,application/pdf"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handleIndFile(f);
                        e.target.value = "";
                      }}
                    />
                    <Button
                      type="button"
                      onClick={() => indFileRef.current?.click()}
                      disabled={!indStudentUid}
                    >
                      Choose file
                    </Button>
                  </>
                )}
                {indPhase === "processing" && (
                  <div className="flex items-center gap-3 py-4">
                    <LoadingSpinner />
                    <p className="text-sm text-slate-300">Extracting mark…</p>
                  </div>
                )}
              </div>
            )}

            {(indPhase === "review" || indPhase === "saving") && indRow && (
              <div className="space-y-4">
                <div className="rounded-lg border border-slate-800 p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-sm text-slate-400">Student</p>
                    <p className="font-semibold text-white">{indRow.matchedStudent?.name} ({indRow.matchedStudent?.registrationNumber})</p>
                  </div>
                  <div className="flex items-center justify-between">
                    <p className="text-sm text-slate-400">Assessment</p>
                    <p className="text-white">{selectedAssessment.title}</p>
                  </div>
                  <div className="flex items-center justify-between">
                    <p className="text-sm text-slate-400">Total</p>
                    <p className="text-white">{indRow.extractedMark ?? "Not detected"}</p>
                  </div>
                  <div className="flex items-center justify-between">
                    <p className="text-sm text-slate-400">Confidence</p>
                    <p className="text-white">
                      {indRow.confidence !== null ? `${Math.round(indRow.confidence * 100)}%` : "—"}
                    </p>
                  </div>
                  <div className="flex items-center justify-between">
                    <p className="text-sm text-slate-400">Status</p>
                    <StatusBadge status={indRow.status} />
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <p className="text-sm text-slate-400">Confirmed mark</p>
                    <div className="flex flex-col items-end gap-1">
                      <input
                        type="number"
                        min="0"
                        max={maxMarks}
                        aria-label="Confirmed mark"
                        value={indRow.confirmedMark ?? ""}
                        onChange={(e) => {
                          const val = e.target.value === "" ? null : Number(e.target.value);
                          const err = validateMark(val, maxMarks);
                          setIndRow((prev) => prev ? {
                            ...prev,
                            confirmedMark: err ? null : val,
                            validationError: err,
                          } : prev);
                        }}
                        className="w-24 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-right text-sm text-white focus:outline-none focus:ring-1 focus:ring-cyan-400/50"
                      />
                      {indRow.validationError && (
                        <p className="text-xs text-rose-300">{indRow.validationError}</p>
                      )}
                    </div>
                  </div>
                </div>
                {indQuestionResults && indQuestionResults.length > 0 && (
                  <div className="rounded-lg border border-slate-800 p-4">
                    <h3 className="text-sm font-semibold uppercase tracking-widest text-cyan-300">Question-level evidence</h3>
                    <div className="mt-3 space-y-3">
                      {indQuestionResults.map((result, index) => {
                        const markError = questionResultMarkError(result);
                        return (
                          <div key={`${result.questionNumber}-${index}`} className="border-t border-slate-800 pt-3 first:border-t-0 first:pt-0">
                            <div className="flex flex-wrap items-baseline justify-between gap-2">
                              <p className="font-medium text-white">Q{result.questionNumber}{result.questionText ? `: ${result.questionText}` : ""}</p>
                              <span className="text-xs text-slate-500">{result.conceptName}</span>
                            </div>
                            <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_100px_100px_150px_1fr]">
                              <input
                                aria-label={`Student answer for question ${result.questionNumber}`}
                                value={result.extractedAnswer ?? ""}
                                onChange={(event) => updateIndQuestionResult(index, { extractedAnswer: event.target.value })}
                                placeholder="Student answer"
                                className={cls}
                              />
                              <input
                                type="number"
                                min="0"
                                max={result.maxMarks ?? undefined}
                                aria-label={`Marks for question ${result.questionNumber}`}
                                value={result.marksObtained ?? ""}
                                onChange={(event) => updateIndQuestionResult(index, { marksObtained: event.target.value === "" ? null : Number(event.target.value) })}
                                className={cls}
                              />
                              <input
                                type="number"
                                min="0.01"
                                aria-label={`Maximum marks for question ${result.questionNumber}`}
                                value={result.maxMarks ?? ""}
                                onChange={(event) => updateIndQuestionResult(index, { maxMarks: event.target.value === "" ? null : Number(event.target.value) })}
                                className={cls}
                              />
                              <select
                                aria-label={`Correctness for question ${result.questionNumber}`}
                                value={result.correctness ?? "UNVERIFIED"}
                                onChange={(event) => {
                                  const correctness = event.target.value as AssessmentQuestionResult["correctness"];
                                  updateIndQuestionResult(index, { correctness, isCorrect: correctness === "CORRECT" ? true : correctness === "WRONG" ? false : null, evidenceSource: correctness === "UNVERIFIED" ? "TEACHER_UNVERIFIED" : "TEACHER_REVIEWED" });
                                }}
                                className={cls}
                              >
                                <option value="CORRECT">Correct</option>
                                <option value="WRONG">Wrong</option>
                                <option value="UNVERIFIED">Unverified</option>
                              </select>
                              <select
                                aria-label={`Concept for question ${result.questionNumber}`}
                                value={result.conceptId ?? ""}
                                onChange={(event) => {
                                  const concept = [...new Map((selectedAssessment.questions ?? []).map((question) => [question.conceptId, question])).values()].find((question) => question.conceptId === event.target.value);
                                  if (concept) updateIndQuestionResult(index, { conceptId: concept.conceptId, conceptName: concept.conceptName });
                                }}
                                className={cls}
                              >
                                {[...new Map((selectedAssessment.questions ?? []).map((question) => [question.conceptId, question])).values()].map((question) => (
                                  <option key={question.conceptId} value={question.conceptId}>{question.conceptName}</option>
                                ))}
                              </select>
                            </div>
                            <p className="mt-1 text-xs text-slate-500">Marks: {result.marksObtained ?? "—"} / {result.maxMarks ?? "—"} · Evidence: {result.evidenceSource ?? "Student answer sheet"}</p>
                            {markError && <p className="mt-1 text-xs text-rose-300">{markError}</p>}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
                <p className="text-xs text-slate-600 italic">
                  Review the extracted mark and question evidence. Edit low-confidence values before saving.
                </p>
                <div className="flex gap-3">
                  <Button
                    type="button"
                    onClick={() => void saveIndRow()}
                    disabled={
                      indPhase === "saving" ||
                      indRow.confirmedMark === null ||
                      indRow.validationError !== null
                    }
                  >
                    {indPhase === "saving" ? "Saving…" : "Confirm and Save"}
                  </Button>
                  <button
                    type="button"
                    onClick={() => { setIndRow(null); setIndPhase("select"); }}
                    className="text-sm text-slate-400 hover:text-white"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {indPhase === "done" && (
              <div className="py-6 text-center">
                <p className="text-lg font-semibold text-emerald-300">Result saved.</p>
                <div className="mt-4 flex justify-center gap-3">
                  <Button type="button" onClick={() => { setIndPhase("select"); setIndRow(null); setIndStudentUid(""); }}>
                    Enter another
                  </Button>
                  <button type="button" onClick={onClose} className="text-sm text-cyan-300 hover:underline">Close</button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ══════════════════════════════════════════
            MANUAL WORKFLOW (existing, unchanged logic)
        ══════════════════════════════════════════ */}
        {workflow === "manual" && (
          <div className="mt-6 space-y-4">
            <div className="flex items-center gap-3">
              <button type="button" onClick={() => setWorkflow("choose")} className="text-xs text-cyan-300 hover:underline">← Back</button>
              <p className="text-base font-semibold text-white">Enter Manually</p>
            </div>
            <p className="text-sm text-slate-400">
              Type each student's mark. Add rows as needed. All entries are validated before saving.
            </p>
            <div className="space-y-2">
              {manualForms.map((row, idx) => (
                <div key={idx} className="grid gap-2 sm:grid-cols-[1fr_120px_1fr_auto]">
                  <select
                    aria-label={`Student for row ${idx + 1}`}
                    value={row.studentUid}
                    onChange={(e) =>
                      setManualForms((prev) => prev.map((r, i) => i === idx ? { ...r, studentUid: e.target.value } : r))
                    }
                    className={cls}
                  >
                    <option value="">Student</option>
                    {roster.map((s) => (
                      <option key={s.uid} value={s.uid}>{s.name}</option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min="0"
                    max={maxMarks}
                    placeholder="Marks"
                    aria-label={`Marks for row ${idx + 1}`}
                    value={row.marks}
                    onChange={(e) =>
                      setManualForms((prev) => prev.map((r, i) => i === idx ? { ...r, marks: e.target.value } : r))
                    }
                    className={cls}
                  />
                  <input
                    placeholder="Remarks (optional)"
                    aria-label={`Remarks for row ${idx + 1}`}
                    value={row.remarks}
                    onChange={(e) =>
                      setManualForms((prev) => prev.map((r, i) => i === idx ? { ...r, remarks: e.target.value } : r))
                    }
                    className={cls}
                  />
                  <button
                    type="button"
                    onClick={() => setManualForms((prev) => prev.filter((_, i) => i !== idx))}
                    aria-label="Remove row"
                    className="rounded border border-slate-700 px-2 py-1 text-xs text-slate-400 hover:text-white"
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => setManualForms((prev) => [...prev, { studentUid: "", marks: "", remarks: "" }])}
                className="text-sm text-cyan-300 hover:underline"
              >
                + Add row
              </button>
              <Button
                type="button"
                onClick={() => void saveManual()}
                disabled={manualSaving || manualForms.every((r) => !r.studentUid || !r.marks)}
              >
                {manualSaving ? "Saving…" : "Save Results"}
              </Button>
            </div>
            <p className="text-xs text-slate-600 italic">
              Results are saved one by one through the existing authorized assessment service.
            </p>
          </div>
        )}
      </Card>
    </div>
  );
}
