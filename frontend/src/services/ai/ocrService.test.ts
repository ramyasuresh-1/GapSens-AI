import { describe, expect, it, vi } from "vitest";
import {
  allRowsReviewed,
  buildReviewRows,
  buildSingleStudentReviewRow,
  extractTextFromFile,
  matchStudentRow,
  nameSimilarity,
  normaliseName,
  normaliseRollNumber,
  OcrNotConfiguredError,
  parseMarks,
  readyToSaveRows,
  validateMark,
  type OcrRawResult,
  type OcrRawRow,
  type ReviewRow,
} from "./ocrService";
import type { Student } from "../../types";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const makeStudent = (
  name: string,
  registrationNumber: string,
  uid = `uid-${registrationNumber}`,
): Student => ({
  studentId: `id-${registrationNumber}`,
  uid,
  schoolId: "school-1",
  name,
  registrationNumber,
  classId: "class-xii",
  sectionId: "section-a",
  status: "ACTIVE",
  createdAt: "",
  updatedAt: "",
});

const ROSTER: Student[] = [
  makeStudent("Ramya Krishnan",  "01"),
  makeStudent("Arun Kumar",      "02"),
  makeStudent("Kavin Raj",       "03"),
  makeStudent("Meena Sundaram",  "04"),
];

const makeRawRow = (
  rawName: string,
  rawRollNumber: string,
  rawMarks: string,
  confidence: number | null = 0.95,
): OcrRawRow => ({ rawName, rawRollNumber, rawMarks, confidence });

const makeOcrResult = (rows: OcrRawRow[]): OcrRawResult => ({
  rows,
  extractedAt: "2026-08-24T10:00:00.000Z",
  provider: "test-provider",
});

// ---------------------------------------------------------------------------
// 1. normaliseName
// ---------------------------------------------------------------------------

describe("normaliseName", () => {
  it("lower-cases and trims whitespace", () => {
    expect(normaliseName("  Ramya Krishnan  ")).toBe("ramya krishnan");
  });
  it("collapses multiple spaces", () => {
    expect(normaliseName("Arun  Kumar")).toBe("arun kumar");
  });
  it("strips punctuation", () => {
    expect(normaliseName("Kavin-Raj")).toBe("kavin raj");
  });
  it("returns empty string for empty input", () => {
    expect(normaliseName("")).toBe("");
  });
});

// ---------------------------------------------------------------------------
// 2. normaliseRollNumber
// ---------------------------------------------------------------------------

describe("normaliseRollNumber", () => {
  it("strips leading zeros", () => {
    expect(normaliseRollNumber("01")).toBe("1");
    expect(normaliseRollNumber("001")).toBe("1");
  });
  it("trims spaces", () => {
    expect(normaliseRollNumber(" 04 ")).toBe("4");
  });
  it("returns empty for empty input", () => {
    expect(normaliseRollNumber("")).toBe("");
  });
});

// ---------------------------------------------------------------------------
// 3. parseMarks
// ---------------------------------------------------------------------------

describe("parseMarks", () => {
  it("parses integer string", () => {
    expect(parseMarks("78")).toBe(78);
  });
  it("parses decimal string", () => {
    expect(parseMarks("78.5")).toBe(78.5);
  });
  it("parses fraction notation (numerator only)", () => {
    expect(parseMarks("78/100")).toBe(78);
  });
  it("returns null for non-numeric string", () => {
    expect(parseMarks("absent")).toBeNull();
  });
  it("returns null for empty string", () => {
    expect(parseMarks("")).toBeNull();
  });
  it("returns null for dash", () => {
    expect(parseMarks("—")).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// 4. validateMark
// ---------------------------------------------------------------------------

describe("validateMark", () => {
  it("returns null for valid mark within range", () => {
    expect(validateMark(78, 100)).toBeNull();
    expect(validateMark(0, 100)).toBeNull();
    expect(validateMark(100, 100)).toBeNull();
  });
  it("returns null when mark is null (no mark — skip row)", () => {
    expect(validateMark(null, 100)).toBeNull();
  });
  it("rejects negative mark", () => {
    expect(validateMark(-1, 100)).toMatch(/negative/i);
  });
  it("rejects mark greater than maximum", () => {
    expect(validateMark(101, 100)).toMatch(/exceeds/i);
  });
  it("rejects non-finite number", () => {
    expect(validateMark(Infinity, 100)).toMatch(/valid number/i);
  });
});

// ---------------------------------------------------------------------------
// 5. matchStudentRow — roll number matching
// ---------------------------------------------------------------------------

describe("matchStudentRow — roll number", () => {
  it("matches by exact normalised roll number (strips leading zero)", () => {
    const raw = makeRawRow("Ramya", "01", "78");
    const result = matchStudentRow(raw, ROSTER, 0.96);
    expect(result.status).toBe("MATCHED");
    expect(result.matchedStudent?.name).toBe("Ramya Krishnan");
  });

  it("matches roll number with padded zeros", () => {
    const raw = makeRawRow("", "002", "64");
    const result = matchStudentRow(raw, ROSTER, 0.91);
    expect(result.status).toBe("MATCHED");
    expect(result.matchedStudent?.registrationNumber).toBe("02");
  });
});

// ---------------------------------------------------------------------------
// 6. matchStudentRow — exact name matching
// ---------------------------------------------------------------------------

describe("matchStudentRow — exact name", () => {
  it("matches by exact normalised name when no roll number given", () => {
    const raw = makeRawRow("Arun Kumar", "", "64");
    const result = matchStudentRow(raw, ROSTER, 0.90);
    expect(result.status).toBe("MATCHED");
    expect(result.matchedStudent?.name).toBe("Arun Kumar");
  });
});

// ---------------------------------------------------------------------------
// 7. matchStudentRow — ambiguous
// ---------------------------------------------------------------------------

describe("matchStudentRow — ambiguous", () => {
  it("returns AMBIGUOUS when multiple students share the same roll number", () => {
    const roster = [
      makeStudent("Twin A", "05", "uid-a"),
      makeStudent("Twin B", "05", "uid-b"),
    ];
    const raw = makeRawRow("Twin", "05", "70");
    const result = matchStudentRow(raw, roster, 0.95);
    expect(result.status).toBe("AMBIGUOUS");
    expect(result.candidates).toHaveLength(2);
  });
});

// ---------------------------------------------------------------------------
// 8. matchStudentRow — unmatched
// ---------------------------------------------------------------------------

describe("matchStudentRow — unmatched", () => {
  it("returns UNMATCHED when neither name nor roll number match any student", () => {
    const raw = makeRawRow("Unknown Person", "99", "55");
    const result = matchStudentRow(raw, ROSTER, 0.90);
    expect(result.status).toBe("UNMATCHED");
    expect(result.matchedStudent).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// 9. matchStudentRow — low confidence → NEEDS_REVIEW
// ---------------------------------------------------------------------------

describe("matchStudentRow — low confidence", () => {
  it("downgrades MATCHED to NEEDS_REVIEW when confidence is below threshold", () => {
    const raw = makeRawRow("Kavin Raj", "03", "42", 0.70);
    const result = matchStudentRow(raw, ROSTER, 0.70);
    expect(result.status).toBe("NEEDS_REVIEW");
    expect(result.matchedStudent?.name).toBe("Kavin Raj");
  });
});

// ---------------------------------------------------------------------------
// 10. buildReviewRows — duplicate student
// ---------------------------------------------------------------------------

describe("buildReviewRows — duplicate student", () => {
  it("flags second occurrence of the same student as NEEDS_REVIEW", () => {
    const rows = [
      makeRawRow("Ramya", "01", "78"),
      makeRawRow("Ramya", "01", "80"), // duplicate
    ];
    const result = buildReviewRows(makeOcrResult(rows), ROSTER, 100);
    expect(result[0].status).toBe("MATCHED");
    expect(result[1].status).toBe("NEEDS_REVIEW");
  });
});

// ---------------------------------------------------------------------------
// 11. buildReviewRows — invalid mark (mark > maxMarks)
// ---------------------------------------------------------------------------

describe("buildReviewRows — mark validation", () => {
  it("sets validationError when extracted mark exceeds maxMarks", () => {
    const rows = [makeRawRow("Ramya", "01", "150")];
    const result = buildReviewRows(makeOcrResult(rows), ROSTER, 100);
    expect(result[0].validationError).toMatch(/exceeds/i);
    expect(result[0].confirmedMark).toBeNull();
  });

  it("sets confirmedMark to null when mark is unparseable", () => {
    const rows = [makeRawRow("Arun Kumar", "02", "absent")];
    const result = buildReviewRows(makeOcrResult(rows), ROSTER, 100);
    expect(result[0].extractedMark).toBeNull();
    expect(result[0].confirmedMark).toBeNull();
    expect(result[0].validationError).toBeNull(); // null mark is not an error
  });
});

// ---------------------------------------------------------------------------
// 12. buildReviewRows — partial OCR (missing marks)
// ---------------------------------------------------------------------------

describe("buildReviewRows — partial OCR", () => {
  it("returns a row with null confirmedMark for students whose mark was not extracted", () => {
    const rows = [
      makeRawRow("Ramya", "01", "78"),
      makeRawRow("Kavin Raj", "03", ""),  // no mark extracted
    ];
    const result = buildReviewRows(makeOcrResult(rows), ROSTER, 100);
    expect(result[0].confirmedMark).toBe(78);
    expect(result[1].confirmedMark).toBeNull();
    expect(result[1].extractedMark).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// 13. buildSingleStudentReviewRow
// ---------------------------------------------------------------------------

describe("buildSingleStudentReviewRow", () => {
  it("builds a MATCHED row when confidence is sufficient", () => {
    const student = ROSTER[0];
    const row = buildSingleStudentReviewRow(student, "78", 0.96, 100);
    expect(row.status).toBe("MATCHED");
    expect(row.matchedStudent?.name).toBe("Ramya Krishnan");
    expect(row.confirmedMark).toBe(78);
    expect(row.validationError).toBeNull();
  });

  it("builds a NEEDS_REVIEW row when confidence is below threshold", () => {
    const student = ROSTER[0];
    const row = buildSingleStudentReviewRow(student, "78", 0.70, 100);
    expect(row.status).toBe("NEEDS_REVIEW");
  });

  it("sets validationError when mark exceeds maximum", () => {
    const student = ROSTER[0];
    const row = buildSingleStudentReviewRow(student, "120", 0.96, 100);
    expect(row.validationError).toMatch(/exceeds/i);
    expect(row.confirmedMark).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// 14. readyToSaveRows
// ---------------------------------------------------------------------------

describe("readyToSaveRows", () => {
  it("returns only MATCHED rows with a student and valid confirmed mark", () => {
    const rows: ReviewRow[] = [
      {
        rowIndex: 0, rawName: "Ramya", rawRollNumber: "01",
        extractedMark: 78, confidence: 0.96, matchedStudent: ROSTER[0],
        candidates: [], status: "MATCHED", validationError: null, confirmedMark: 78,
      },
      {
        rowIndex: 1, rawName: "Unknown", rawRollNumber: "99",
        extractedMark: 55, confidence: 0.90, matchedStudent: null,
        candidates: [], status: "UNMATCHED", validationError: null, confirmedMark: null,
      },
      {
        rowIndex: 2, rawName: "Arun", rawRollNumber: "02",
        extractedMark: 64, confidence: 0.91, matchedStudent: ROSTER[1],
        candidates: [], status: "MATCHED", validationError: null, confirmedMark: 64,
      },
    ];
    const ready = readyToSaveRows(rows);
    expect(ready).toHaveLength(2);
    expect(ready.map((r) => r.confirmedMark)).toEqual([78, 64]);
  });

  it("excludes rows with a validation error", () => {
    const rows: ReviewRow[] = [
      {
        rowIndex: 0, rawName: "Ramya", rawRollNumber: "01",
        extractedMark: 150, confidence: 0.96, matchedStudent: ROSTER[0],
        candidates: [], status: "MATCHED", validationError: "Mark 150 exceeds maximum 100.",
        confirmedMark: null,
      },
    ];
    expect(readyToSaveRows(rows)).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// 15. allRowsReviewed
// ---------------------------------------------------------------------------

describe("allRowsReviewed", () => {
  it("returns true when no AMBIGUOUS rows remain", () => {
    const rows: ReviewRow[] = [
      { rowIndex: 0, rawName: "Ramya", rawRollNumber: "01", extractedMark: 78, confidence: 0.96,
        matchedStudent: ROSTER[0], candidates: [], status: "MATCHED", validationError: null, confirmedMark: 78 },
      { rowIndex: 1, rawName: "Unknown", rawRollNumber: "99", extractedMark: null, confidence: null,
        matchedStudent: null, candidates: [], status: "UNMATCHED", validationError: null, confirmedMark: null },
    ];
    expect(allRowsReviewed(rows)).toBe(true);
  });

  it("returns false when at least one AMBIGUOUS row remains", () => {
    const rows: ReviewRow[] = [
      { rowIndex: 0, rawName: "Twin", rawRollNumber: "05", extractedMark: 70, confidence: 0.95,
        matchedStudent: null, candidates: [ROSTER[0], ROSTER[1]], status: "AMBIGUOUS", validationError: null, confirmedMark: null },
    ];
    expect(allRowsReviewed(rows)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// 16. OcrNotConfiguredError
// ---------------------------------------------------------------------------

describe("OcrNotConfiguredError", () => {
  it("is an instance of Error", () => {
    const err = new OcrNotConfiguredError();
    expect(err).toBeInstanceOf(Error);
    expect(err.name).toBe("OcrNotConfiguredError");
  });

  it("message mentions OCR configuration requirement", () => {
    const err = new OcrNotConfiguredError();
    expect(err.message).toMatch(/not configured/i);
    expect(err.message).toMatch(/manual entry/i);
  });
});

// ---------------------------------------------------------------------------
// 17. nameSimilarity
// ---------------------------------------------------------------------------

describe("nameSimilarity", () => {
  it("returns 1 for identical strings", () => {
    expect(nameSimilarity("ramya", "ramya")).toBe(1);
  });

  it("returns a high score for strings that differ by one character", () => {
    // bigram similarity is 0–1; one-char difference in a 5-char string
    // gives ~0.5 with the Dice coefficient — just verify it's clearly > 0
    expect(nameSimilarity("ramya", "ramia")).toBeGreaterThan(0.3);
    expect(nameSimilarity("ramya", "ramia")).toBeLessThan(1);
  });

  it("returns a low score for completely different strings", () => {
    expect(nameSimilarity("ramya", "john")).toBeLessThan(0.3);
  });

  it("returns 1 for two empty strings (both identical, trivially equal)", () => {
    // Two identical strings — including two empty strings — are equal,
    // so the implementation returns 1 (not 0). The test was wrong.
    expect(nameSimilarity("", "")).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// 18. extractTextFromFile — backend integration (mocked fetch)
// ---------------------------------------------------------------------------

describe("extractTextFromFile — backend integration", () => {
  const mockFile = new File([new Uint8Array([0xff, 0xd8, 0xff])], "sheet.jpg", { type: "image/jpeg" });

  it("calls /ocr/extract with Authorization header and returns OcrRawResult", async () => {
    const mockResponse = {
      rows: [
        { raw_name: "Ramya", raw_roll_number: "01", raw_marks: "78", confidence: 0.96 },
      ],
      extracted_at: "2026-08-24T10:00:00.000Z",
      provider: "google-vision",
    };

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify(mockResponse), { status: 200 }),
    );

    const result = await extractTextFromFile(mockFile, async () => "test-id-token");

    expect(fetchSpy).toHaveBeenCalledOnce();
    const [url, init] = fetchSpy.mock.calls[0] as [string, RequestInit];
    expect(url).toContain("/ocr/extract");
    expect((init.headers as Record<string, string>)["Authorization"]).toBe("Bearer test-id-token");

    expect(result.rows).toHaveLength(1);
    expect(result.rows[0].rawName).toBe("Ramya");
    expect(result.rows[0].rawRollNumber).toBe("01");
    expect(result.rows[0].rawMarks).toBe("78");
    expect(result.rows[0].confidence).toBe(0.96);
    expect(result.provider).toBe("google-vision");

    fetchSpy.mockRestore();
  });

  it("throws OcrNotConfiguredError when backend returns 503", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ detail: "OCR service is not configured." }), { status: 503 }),
    );

    await expect(extractTextFromFile(mockFile, async () => "tok")).rejects.toBeInstanceOf(OcrNotConfiguredError);

    fetchSpy.mockRestore();
  });

  it("throws a descriptive Error when backend returns 502", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ detail: "Vision API error: quota exceeded" }), { status: 502 }),
    );

    await expect(extractTextFromFile(mockFile, async () => "tok")).rejects.toThrow("Vision API error");

    fetchSpy.mockRestore();
  });

  it("uses empty token when no getIdToken is supplied", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ rows: [], extracted_at: "2026-08-24T10:00:00.000Z", provider: "google-vision" }), { status: 200 }),
    );

    await extractTextFromFile(mockFile);

    const [, init] = fetchSpy.mock.calls[0] as [string, RequestInit];
    expect((init.headers as Record<string, string>)["Authorization"]).toBe("Bearer ");

    fetchSpy.mockRestore();
  });

  it("throws OcrNotConfiguredError when getIdToken rejects", async () => {
    await expect(
      extractTextFromFile(mockFile, async () => { throw new Error("auth failed"); }),
    ).rejects.toBeInstanceOf(OcrNotConfiguredError);
  });
});
