import { describe, expect, it } from "vitest";
import { resolveResultDisplay } from "./academicResultDisplay";
import type { Student } from "../../types";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const makeStudent = (overrides: Partial<Student> & Pick<Student, "uid" | "studentId" | "name" | "registrationNumber">): Student => ({
  schoolId: "school1",
  classId: "c1",
  sectionId: "s1",
  status: "ACTIVE",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  createdBy: "system",
  updatedBy: "system",
  ...overrides,
});

const ramya = makeStudent({
  uid: "uid-ramya",
  studentId: "stud-ramya",
  name: "Ramya",
  registrationNumber: "X112608",
});

const rani = makeStudent({
  uid: "uid-rani",
  studentId: "stud-rani",
  name: "Rani",
  registrationNumber: "X112609",
});

const roster: Student[] = [ramya, rani];

const makeResult = (
  studentUid: string,
  studentId: string,
  percentage: number,
) => ({ studentUid, studentId, percentage });

// ---------------------------------------------------------------------------
// resolveResultDisplay
// ---------------------------------------------------------------------------

describe("resolveResultDisplay — matched student shows name and roll number", () => {
  it('displays "Ramya (X112608): 82%" for a matched result', () => {
    const result = makeResult("uid-ramya", "stud-ramya", 82);
    const { displayName, percentageLabel } = resolveResultDisplay(result, roster);
    expect(displayName).toBe("Ramya (X112608)");
    expect(percentageLabel).toBe("82%");
  });

  it('displays "Rani (X112609): 72%" for a matched result', () => {
    const result = makeResult("uid-rani", "stud-rani", 72);
    const { displayName, percentageLabel } = resolveResultDisplay(result, roster);
    expect(displayName).toBe("Rani (X112609)");
    expect(percentageLabel).toBe("72%");
  });
});

describe("resolveResultDisplay — Firestore document ID is never shown as student name", () => {
  it("never returns a Firestore resultId-like string (encodeURIComponent pattern)", () => {
    const result = makeResult("uid-ramya", "stud-ramya", 82);
    const { displayName } = resolveResultDisplay(result, roster);
    // resultId pattern is assessmentId%_studentUid — must NOT appear
    expect(displayName).not.toMatch(/^[A-Za-z0-9%_]{20,}$/);
    expect(displayName).not.toContain("uid-ramya");
    expect(displayName).toBe("Ramya (X112608)");
  });

  it("does not fall back to studentUid when student is in roster", () => {
    const result = makeResult("uid-ramya", "stud-ramya", 82);
    const { displayName } = resolveResultDisplay(result, roster);
    expect(displayName).not.toBe("uid-ramya");
  });
});

describe("resolveResultDisplay — fallback when student is not in roster", () => {
  it("falls back to studentId (not studentUid) when uid is not found in roster", () => {
    // Rani saved but roster is empty (e.g., page refreshed with wrong section loaded)
    const result = makeResult("uid-rani", "stud-rani", 72);
    const { displayName } = resolveResultDisplay(result, []);
    // Must fall back to studentId, not studentUid
    expect(displayName).toBe("stud-rani");
    expect(displayName).not.toBe("uid-rani");
  });

  it("fallback is never an empty string", () => {
    const result = makeResult("uid-unknown", "stud-fallback", 50);
    const { displayName } = resolveResultDisplay(result, []);
    expect(displayName.length).toBeGreaterThan(0);
  });
});

describe("resolveResultDisplay — unmatched student (Rani with 72) is not saved", () => {
  it("readyToSaveRows excludes UNMATCHED rows so Rani with no match is never written to Firestore", async () => {
    const { readyToSaveRows } = await import("../ai/ocrService");
    const unmatchedRow = {
      rowIndex: 0,
      rawName: "Rani",
      rawRollNumber: "X112609",
      extractedMark: 72,
      confidence: 0.5,
      matchedStudent: null,
      candidates: [],
      status: "UNMATCHED" as const,
      confirmedMark: null,
      validationError: null,
    };
    expect(readyToSaveRows([unmatchedRow])).toHaveLength(0);
  });
});

describe("resolveResultDisplay — percentage label format", () => {
  it("formats percentage as integer string with % suffix", () => {
    const result = makeResult("uid-ramya", "stud-ramya", 82);
    const { percentageLabel } = resolveResultDisplay(result, roster);
    expect(percentageLabel).toBe("82%");
  });

  it("preserves decimal percentages exactly as stored", () => {
    const result = makeResult("uid-ramya", "stud-ramya", 74.5);
    const { percentageLabel } = resolveResultDisplay(result, roster);
    expect(percentageLabel).toBe("74.5%");
  });
});
