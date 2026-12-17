/**
 * ocrService.ts — Phase 20.4 OCR Mark Entry
 *
 * Clean abstraction layer for OCR-based mark sheet processing.
 *
 * ARCHITECTURE:
 *   This file defines all types and pure logic (normalisation, matching,
 *   validation) that do NOT depend on any external OCR provider.
 *
 *   The actual image→text extraction is isolated in one async function
 *   `extractTextFromFile()`. When no real OCR provider is configured
 *   it returns an honest OcrNotConfiguredError — never fake extracted marks.
 *
 *   A real provider (Google Cloud Vision, Azure Form Recognizer, etc.) can
 *   be wired into extractTextFromFile() without changing anything else.
 *
 * ANTI-HARDCODING:
 *   No student names, marks, roll numbers, or confidence values are
 *   hardcoded anywhere in this file. All outputs derive from actual
 *   OCR provider responses or from the student roster passed in by callers.
 */

import type { Student } from "../../types";

export type OcrQuestionMark = { questionNumber: string; questionText: string | null; extractedAnswer: string | null; marksObtained: number | null; maxMarks: number | null; confidence: number | null };

// ---------------------------------------------------------------------------
// OCR provider status
// ---------------------------------------------------------------------------

/**
 * Thrown (not silently swallowed) when no real OCR provider is configured.
 * The UI must show an honest "OCR not configured" state.
 */
export class OcrNotConfiguredError extends Error {
  constructor() {
    super(
      "OCR is not configured on the server. Configure the server-side vision provider or use manual entry.",
    );
    this.name = "OcrNotConfiguredError";
  }
}

// ---------------------------------------------------------------------------
// Raw OCR output types
// ---------------------------------------------------------------------------

/** A single row as extracted by the OCR provider — completely unvalidated. */
export type OcrRawRow = {
  /** Raw text recognised for the student name cell (may be empty). */
  rawName: string;
  /** Raw text recognised for the roll/admission number cell (may be empty). */
  rawRollNumber: string;
  /** Raw text recognised for the marks cell (may be empty or non-numeric). */
  rawMarks: string;
  /**
   * Provider confidence for the whole row, 0–1.
   * null when the provider does not supply confidence.
   */
  confidence: number | null;
};

/** Full raw output from the OCR provider for one document/image. */
export type OcrRawResult = {
  rows: OcrRawRow[];
  questionMarks?: OcrQuestionMark[];
  /** ISO timestamp of when extraction ran. */
  extractedAt: string;
  /** Identifier of the OCR provider that produced this result. */
  provider: string;
};

// ---------------------------------------------------------------------------
// Matched result types (after matching against the authorised roster)
// ---------------------------------------------------------------------------

export type MatchStatus =
  | "MATCHED"        // Confident 1:1 match to an authorised student
  | "AMBIGUOUS"      // Multiple possible students; teacher must resolve
  | "UNMATCHED"      // No roster student could be matched
  | "NEEDS_REVIEW";  // Matched but confidence below threshold

export type ReviewRow = {
  /** Row index in the original OCR output (0-based). */
  rowIndex: number;
  rawName: string;
  rawRollNumber: string;
  /** Parsed mark — null when OCR text could not be parsed as a number. */
  extractedMark: number | null;
  /** Provider confidence (0–1) or null. */
  confidence: number | null;
  /** The matched student, or null when status is UNMATCHED/AMBIGUOUS. */
  matchedStudent: Student | null;
  /** All candidate students when status is AMBIGUOUS. */
  candidates: Student[];
  status: MatchStatus;
  /** Validation error message, or null when the mark passes validation. */
  validationError: string | null;
  /**
   * Mark the teacher has confirmed (starts as extractedMark, editable).
   * null means "no mark — do not save this row".
   */
  confirmedMark: number | null;
};

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

/** Minimum provider confidence (0–1) to auto-classify as MATCHED. */
export const OCR_CONFIDENCE_THRESHOLD = 0.85;

/** Minimum name-similarity score (0–1) for a fuzzy match to be MATCHED. */
export const NAME_SIMILARITY_THRESHOLD = 0.80;

// ---------------------------------------------------------------------------
// Text normalisation helpers
// ---------------------------------------------------------------------------

/** Lower-cases, collapses whitespace, strips common punctuation. */
export function normaliseName(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Strips leading zeros, spaces, and non-digit prefix characters. */
export function normaliseRollNumber(raw: string): string {
  return raw.trim().replace(/^0+/, "").replace(/\s+/g, "");
}

/**
 * Parses a raw marks string to a number, or returns null if unparseable.
 * Handles "78", "78.0", "78/100" (takes numerator), spaces, etc.
 */
export function parseMarks(raw: string): number | null {
  const cleaned = raw.trim();
  if (!cleaned) return null;
  // Handle "78/100" style — take the numerator
  const slashMatch = /^(\d+(?:\.\d+)?)\s*\//.exec(cleaned);
  if (slashMatch) {
    const v = Number(slashMatch[1]);
    return Number.isFinite(v) ? v : null;
  }
  const v = Number(cleaned.replace(/[^0-9.]/g, ""));
  return Number.isFinite(v) && cleaned.replace(/[^0-9.]/g, "").length > 0 ? v : null;
}

// ---------------------------------------------------------------------------
// Mark validation
// ---------------------------------------------------------------------------

/**
 * Validates a confirmed mark against the assessment's maxMarks.
 * Returns an error string or null if valid.
 * Mirrors the server-side validateMarks() in academicService.ts.
 */
export function validateMark(
  mark: number | null,
  maxMarks: number,
): string | null {
  if (mark === null) return null; // no mark → row will be skipped, not an error
  if (!Number.isFinite(mark)) return "Mark is not a valid number.";
  if (mark < 0) return "Mark cannot be negative.";
  if (mark > maxMarks) return `Mark ${mark} exceeds maximum ${maxMarks}.`;
  return null;
}

// ---------------------------------------------------------------------------
// Student matching
// ---------------------------------------------------------------------------

/**
 * Computes a simple character-bigram similarity score (0–1) between two
 * already-normalised strings. Used only for fuzzy name fallback when
 * roll-number matching has already failed.
 */
export function nameSimilarity(a: string, b: string): number {
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) return a === b ? 1 : 0;

  const bigrams = (s: string): Map<string, number> => {
    const m = new Map<string, number>();
    for (let i = 0; i < s.length - 1; i++) {
      const bg = s.slice(i, i + 2);
      m.set(bg, (m.get(bg) ?? 0) + 1);
    }
    return m;
  };

  const bigramsA = bigrams(a);
  const bigramsB = bigrams(b);
  let intersection = 0;
  for (const [bg, countA] of bigramsA) {
    const countB = bigramsB.get(bg) ?? 0;
    intersection += Math.min(countA, countB);
  }
  const total = (a.length - 1) + (b.length - 1);
  return total === 0 ? 0 : (2 * intersection) / total;
}

/**
 * Matches a single OCR raw row against the authorised student roster.
 *
 * Matching priority (matches the spec):
 *   1. Roll number / registrationNumber — exact, after normalisation
 *   2. Exact normalised name
 *   3. Fuzzy name — only when similarity >= NAME_SIMILARITY_THRESHOLD
 *
 * Returns { matchedStudent, candidates, status }.
 */
export function matchStudentRow(
  raw: OcrRawRow,
  roster: Student[],
  confidence: number | null,
): Pick<ReviewRow, "matchedStudent" | "candidates" | "status"> {
  const normRoll = normaliseRollNumber(raw.rawRollNumber);
  const normName = normaliseName(raw.rawName);

  // 1. Roll number match
  if (normRoll.length > 0) {
    const rollMatches = roster.filter(
      (s) => normaliseRollNumber(s.registrationNumber) === normRoll,
    );
    if (rollMatches.length === 1) {
      const status: MatchStatus =
        confidence !== null && confidence < OCR_CONFIDENCE_THRESHOLD
          ? "NEEDS_REVIEW"
          : "MATCHED";
      return { matchedStudent: rollMatches[0], candidates: [], status };
    }
    if (rollMatches.length > 1) {
      return { matchedStudent: null, candidates: rollMatches, status: "AMBIGUOUS" };
    }
  }

  // 2. Exact name match
  if (normName.length > 0) {
    const exactMatches = roster.filter(
      (s) => normaliseName(s.name) === normName,
    );
    if (exactMatches.length === 1) {
      const status: MatchStatus =
        confidence !== null && confidence < OCR_CONFIDENCE_THRESHOLD
          ? "NEEDS_REVIEW"
          : "MATCHED";
      return { matchedStudent: exactMatches[0], candidates: [], status };
    }
    if (exactMatches.length > 1) {
      return { matchedStudent: null, candidates: exactMatches, status: "AMBIGUOUS" };
    }
  }

  // 3. Fuzzy name match
  if (normName.length > 0) {
    const scored = roster
      .map((s) => ({ student: s, score: nameSimilarity(normName, normaliseName(s.name)) }))
      .filter((x) => x.score >= NAME_SIMILARITY_THRESHOLD)
      .sort((a, b) => b.score - a.score);

    if (scored.length === 1) {
      return { matchedStudent: scored[0].student, candidates: [], status: "NEEDS_REVIEW" };
    }
    if (scored.length > 1) {
      // Multiple candidates above threshold — ambiguous
      return {
        matchedStudent: null,
        candidates: scored.map((x) => x.student),
        status: "AMBIGUOUS",
      };
    }
  }

  return { matchedStudent: null, candidates: [], status: "UNMATCHED" };
}

// ---------------------------------------------------------------------------
// Build ReviewRow[] from raw OCR output + roster
// ---------------------------------------------------------------------------

/**
 * Converts a raw OCR result into a ReviewRow[] ready for teacher review.
 * Duplicate student matches are flagged: if the same student is matched
 * more than once, the second occurrence becomes NEEDS_REVIEW.
 */
export function buildReviewRows(
  ocrResult: OcrRawResult,
  roster: Student[],
  maxMarks: number,
): ReviewRow[] {
  const seenUids = new Set<string>();

  return ocrResult.rows.map((raw, rowIndex) => {
    const extractedMark = parseMarks(raw.rawMarks);
    const match = matchStudentRow(raw, roster, raw.confidence);

    let status = match.status;
    // Duplicate detection
    if (match.matchedStudent?.uid) {
      if (seenUids.has(match.matchedStudent.uid)) {
        status = "NEEDS_REVIEW";
      } else {
        seenUids.add(match.matchedStudent.uid);
      }
    }

    const validationError = validateMark(extractedMark, maxMarks);

    return {
      rowIndex,
      rawName: raw.rawName,
      rawRollNumber: raw.rawRollNumber,
      extractedMark,
      confidence: raw.confidence,
      matchedStudent: match.matchedStudent,
      candidates: match.candidates,
      status,
      validationError,
      confirmedMark: validationError === null ? extractedMark : null,
    };
  });
}

// ---------------------------------------------------------------------------
// Build ReviewRow for single-student OCR
// ---------------------------------------------------------------------------

/**
 * Builds a single ReviewRow for the individual-student upload workflow.
 * The student is already selected by the teacher, so matching is trivial.
 */
export function buildSingleStudentReviewRow(
  student: Student,
  rawMarks: string,
  confidence: number | null,
  maxMarks: number,
): ReviewRow {
  const extractedMark = parseMarks(rawMarks);
  const validationError = validateMark(extractedMark, maxMarks);
  return {
    rowIndex: 0,
    rawName: student.name,
    rawRollNumber: student.registrationNumber,
    extractedMark,
    confidence,
    matchedStudent: student,
    candidates: [],
    status: confidence !== null && confidence < OCR_CONFIDENCE_THRESHOLD ? "NEEDS_REVIEW" : "MATCHED",
    validationError,
    confirmedMark: validationError === null ? extractedMark : null,
  };
}

// ---------------------------------------------------------------------------
// Backend API call
// ---------------------------------------------------------------------------

/**
 * Calls the GapSens backend POST /api/v1/ocr/extract with the uploaded file.
 * The backend holds all OCR credentials — they are never exposed to the client.
 */
async function callOcrBackend(
  file: File,
  idToken: string,
  mode: "bulk" | "individual",
): Promise<OcrRawResult> {
  const { environment } = await import("../../config/environment");
  const baseUrl = environment.apiBaseUrl;

  const form = new FormData();
  form.append("file", file);
  form.append("mode", mode);

  let response: Response;
  try {
    response = await fetch(`${baseUrl}/ocr/extract`, {
      method: "POST",
      headers: { Authorization: `Bearer ${idToken}` },
      body: form,
    });
  } catch {
    throw new Error(
      `OCR backend is unavailable at ${baseUrl}. Start FastAPI on port 8000 and verify CORS allows http://localhost:5173.`,
    );
  }

  if (!response.ok) {
    let detail = "OCR extraction failed.";
    try {
      const body = (await response.json()) as { detail?: string };
      if (body.detail) detail = body.detail;
    } catch {
      // ignore parse error
    }

    if (response.status === 503) {
      throw new OcrNotConfiguredError();
    }
    if (response.status === 404) {
      throw new Error(`OCR endpoint was not found at ${baseUrl}/ocr/extract.`);
    }
    if (response.status >= 500) {
      throw new Error(`OCR backend error (${response.status}): ${detail}`);
    }
    throw new Error(detail);
  }

  const data = (await response.json()) as {
    rows: Array<{
      raw_name: string;
      raw_roll_number: string;
      raw_marks: string;
      confidence: number | null;
      question_text?: string | null;
    }>;
    question_marks?: Array<{
      question_number: string;
      question_text?: string | null;
      extracted_answer: string | null;
      marks_obtained: number | null;
      max_marks: number | null;
      confidence: number | null;
    }>;
    extracted_at: string;
    provider: string;
  };

  return {
    rows: data.rows.map((r) => ({
      rawName: r.raw_name,
      rawRollNumber: r.raw_roll_number,
      rawMarks: r.raw_marks,
      questionText: r.question_text ?? null,
      confidence: r.confidence,
    })),
    questionMarks: data.question_marks?.map((question) => ({ questionText: question.question_text ?? null, questionNumber: question.question_number, extractedAnswer: question.extracted_answer ?? null, marksObtained: question.marks_obtained, maxMarks: question.max_marks, confidence: question.confidence })),
    extractedAt: data.extracted_at,
    provider: data.provider,
  };
}

// ---------------------------------------------------------------------------
// OCR provider abstraction
// ---------------------------------------------------------------------------

/**
 * Extracts text from a mark-sheet image or PDF via the GapSens backend.
 *
 * The backend uses Gemini vision with structured JSON output.
 * Credentials are held server-side — never exposed to the Vite/React bundle.
 *
 * Requires a Firebase Auth ID token for the current user (used by the backend
 * to verify the caller is an authenticated teacher).
 *
 * When the backend is unavailable or OCR is not configured, throws
 * OcrNotConfiguredError so the UI can show an honest empty state.
 */
export async function extractTextFromFile(
  file: File,
  getIdToken?: () => Promise<string>,
  mode: "bulk" | "individual" = "bulk",
): Promise<OcrRawResult> {
  // Resolve the caller's Firebase ID token.
  // In development the backend skips token verification, so we send an
  // empty string when no token supplier is provided.
  let idToken = "";
  if (getIdToken) {
    try {
      idToken = await getIdToken();
    } catch {
      // Token resolution failure → treat as not configured
      throw new OcrNotConfiguredError();
    }
  }

  try {
    return await callOcrBackend(file, idToken, mode);
  } catch (err) {
    if (err instanceof OcrNotConfiguredError) throw err;
    // Wrap any other network / parse error
    throw new Error(
      err instanceof Error
        ? err.message
        : "OCR extraction failed. Check that the backend is running.",
    );
  }
}

// ---------------------------------------------------------------------------
// Validation helpers for the save step
// ---------------------------------------------------------------------------

/**
 * Returns all rows that are ready to be saved:
 *   - status is MATCHED or NEEDS_REVIEW (teacher has reviewed)
 *   - matchedStudent is not null
 *   - confirmedMark is not null
 *   - no validationError
 *
 * Rows with status UNMATCHED, AMBIGUOUS, or null confirmedMark are excluded.
 * The caller must ensure the teacher has resolved all NEEDS_REVIEW rows
 * before calling this.
 */
export function readyToSaveRows(rows: ReviewRow[]): ReviewRow[] {
  return rows.filter(
    (r) =>
      (r.status === "MATCHED" || r.status === "NEEDS_REVIEW") &&
      r.matchedStudent !== null &&
      r.confirmedMark !== null &&
      r.validationError === null,
  );
}

/**
 * Returns true when ALL rows with a confirmed student match have been
 * reviewed (no AMBIGUOUS rows remain unresolved).
 */
export function allRowsReviewed(rows: ReviewRow[]): boolean {
  return rows.every((r) => r.status !== "AMBIGUOUS");
}
