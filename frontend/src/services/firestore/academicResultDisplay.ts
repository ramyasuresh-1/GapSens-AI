/**
 * academicResultDisplay.ts
 *
 * Pure helper for resolving a human-readable label for a saved AssessmentResult.
 * The AssessmentResult document stores studentUid and studentId but no name.
 * The caller must supply the roster (Student[]) loaded for the current class/section.
 *
 * Display format: "Name (registrationNumber)"
 * Fallback (student not in roster): studentId — never the Firestore document ID
 *   or the Firebase Auth UID.
 */

import type { AssessmentResult } from "../../types";
import type { Student } from "../../types";

export interface ResultDisplayInfo {
  /** Human-readable label, e.g. "Ramya (X112608)" */
  displayName: string;
  /** Percentage string, e.g. "82%" */
  percentageLabel: string;
}

/**
 * Resolves the display name for a single AssessmentResult by looking up the
 * matched student in the provided roster.
 *
 * @param result  - The saved AssessmentResult from Firestore.
 * @param roster  - The Student[] for the current class/section.
 * @returns       - { displayName, percentageLabel }
 */
export function resolveResultDisplay(
  result: Pick<AssessmentResult, "studentUid" | "studentId" | "percentage">,
  roster: Student[],
): ResultDisplayInfo {
  const student = roster.find((s) => s.uid === result.studentUid);
  const displayName = student
    ? `${student.name} (${student.registrationNumber})`
    : result.studentId;
  const percentageLabel = `${result.percentage}%`;
  return { displayName, percentageLabel };
}
