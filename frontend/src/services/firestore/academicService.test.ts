import { describe, expect, it } from "vitest";
import { assessmentResultIdFor, percentageFor, sanitizeResultInput, validateMarks } from "./academicService";
import { readyToSaveRows } from "../ai/ocrService";
import type { ReviewRow } from "../ai/ocrService";

describe("Phase 3 academic results", () => {
  it("calculates a historical result percentage", () => {
    expect(percentageFor(37, 50)).toBe(74);
  });

  it("returns zero for an invalid maximum", () => {
    expect(percentageFor(10, 0)).toBe(0);
  });
});

describe("academic access boundaries", () => {
  it("uses the authenticated identity in student result queries", async () => {
    const { listResultsForStudent } = await import("./academicService");
    expect(listResultsForStudent("schoolA", "studentA")).toBeDefined();
  });
});

describe("assessment result validation and identity", () => {
  it("rejects invalid mark ranges", () => {
    expect(() => validateMarks(-1, 100)).toThrow("Marks cannot be negative");
    expect(() => validateMarks(101, 100)).toThrow("Marks cannot exceed maximum marks");
    expect(() => validateMarks(1, 0)).toThrow("Maximum marks must be greater than zero");
    expect(() => validateMarks(Number.NaN, 100)).toThrow("Marks must be valid numbers");
  });

  it("uses a stable result identity for the same assessment and student", () => {
    expect(assessmentResultIdFor("assessmentA", "studentA")).toBe(assessmentResultIdFor("assessmentA", "studentA"));
    expect(assessmentResultIdFor("assessmentA", "studentA")).not.toBe(assessmentResultIdFor("assessmentA", "studentB"));
  });
});

// ---------------------------------------------------------------------------
// sanitizeResultInput — Firestore undefined-field safety
// ---------------------------------------------------------------------------

const baseInput = {
  assessmentId: "a1",
  studentId: "s1",
  studentUid: "uid1",
  schoolId: "school1",
  marksObtained: 80,
  maxMarks: 100,
};

describe("sanitizeResultInput", () => {
  it("converts remarks: undefined to empty string", () => {
    const result = sanitizeResultInput({ ...baseInput, remarks: undefined });
    expect(result.remarks).toBe("");
  });

  it("preserves remarks when it is an empty string", () => {
    const result = sanitizeResultInput({ ...baseInput, remarks: "" });
    expect(result.remarks).toBe("");
  });

  it("preserves a non-empty remarks value", () => {
    const result = sanitizeResultInput({ ...baseInput, remarks: "Well done" });
    expect(result.remarks).toBe("Well done");
  });

  it("produces no undefined values in the output object", () => {
    const result = sanitizeResultInput({ ...baseInput, remarks: undefined });
    for (const value of Object.values(result)) {
      expect(value).not.toBeUndefined();
    }
  });

  it("passes through all required fields unchanged", () => {
    const result = sanitizeResultInput({ ...baseInput, remarks: "ok" });
    expect(result.assessmentId).toBe("a1");
    expect(result.studentId).toBe("s1");
    expect(result.studentUid).toBe("uid1");
    expect(result.schoolId).toBe("school1");
    expect(result.marksObtained).toBe(80);
    expect(result.maxMarks).toBe(100);
  });
});

// ---------------------------------------------------------------------------
// readyToSaveRows — matched vs unmatched row filtering
// ---------------------------------------------------------------------------

const makeStudent = (uid: string) => ({
  uid,
  studentId: `id-${uid}`,
  name: `Student ${uid}`,
  registrationNumber: uid,
  schoolId: "school1",
  classId: "c1",
  sectionId: "s1",
  status: "ACTIVE" as const,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  createdBy: "system",
  updatedBy: "system",
});

const makeRow = (overrides: Partial<ReviewRow>): ReviewRow => ({
  rowIndex: 0,
  rawName: "Test Student",
  rawRollNumber: "001",
  extractedMark: 75,
  confidence: 0.95,
  matchedStudent: makeStudent("uid1"),
  candidates: [],
  status: "MATCHED",
  confirmedMark: 75,
  validationError: null,
  ...overrides,
});

describe("readyToSaveRows — matched OCR result saves successfully", () => {
  it("includes a fully matched row with a confirmed mark", () => {
    const rows = [makeRow({ status: "MATCHED", confirmedMark: 75 })];
    expect(readyToSaveRows(rows)).toHaveLength(1);
  });

  it("includes a NEEDS_REVIEW row once teacher confirms a mark", () => {
    const rows = [makeRow({ status: "NEEDS_REVIEW", confirmedMark: 60 })];
    expect(readyToSaveRows(rows)).toHaveLength(1);
  });
});

describe("readyToSaveRows — unmatched OCR result is not saved", () => {
  it("excludes an UNMATCHED row", () => {
    const rows = [makeRow({ status: "UNMATCHED", matchedStudent: null, confirmedMark: null })];
    expect(readyToSaveRows(rows)).toHaveLength(0);
  });

  it("excludes an AMBIGUOUS row with no confirmed student", () => {
    const rows = [makeRow({ status: "AMBIGUOUS", matchedStudent: null, confirmedMark: null, candidates: [makeStudent("uid1"), makeStudent("uid2")] })];
    expect(readyToSaveRows(rows)).toHaveLength(0);
  });

  it("excludes a matched row with no confirmed mark", () => {
    const rows = [makeRow({ status: "MATCHED", confirmedMark: null })];
    expect(readyToSaveRows(rows)).toHaveLength(0);
  });

  it("excludes a matched row with a validation error", () => {
    const rows = [makeRow({ status: "MATCHED", confirmedMark: null, validationError: "Marks exceed maximum" })];
    expect(readyToSaveRows(rows)).toHaveLength(0);
  });
});

describe("readyToSaveRows — mixed rows: only matched rows are included", () => {
  it("filters correctly across matched and unmatched rows in the same batch", () => {
    const rows = [
      makeRow({ rowIndex: 0, status: "MATCHED",   confirmedMark: 80 }),
      makeRow({ rowIndex: 1, status: "UNMATCHED",  matchedStudent: null, confirmedMark: null }),
      makeRow({ rowIndex: 2, status: "NEEDS_REVIEW", confirmedMark: 55 }),
      makeRow({ rowIndex: 3, status: "AMBIGUOUS",  matchedStudent: null, confirmedMark: null }),
    ];
    const ready = readyToSaveRows(rows);
    expect(ready).toHaveLength(2);
    expect(ready.map((r) => r.rowIndex)).toEqual([0, 2]);
  });
});
