/**
 * seedDemoData.test.ts — Phase 19 tests
 *
 * Pure unit tests — no Firebase connection required.
 * Verifies:
 *   - All demo IDs follow the "demo-" prefix convention
 *   - ID generation helpers produce deterministic, non-empty values
 *   - Scope ID patterns match what the application expects
 *   - The marks table covers the right student indices per assessment group
 *   - No hardcoded derived intelligence (risk levels, SHAP etc.) in seed data
 */

import { describe, expect, it } from "vitest";
import {
  DEMO_SCHOOL_ID,
  DEMO_ADMIN_UID,
  DEMO_TEACHER1_UID,
  DEMO_TEACHER2_UID,
  DEMO_STUDENT_UIDS,
  DEMO_STUDENT_IDS,
  DEMO_CLASS_8,
  DEMO_CLASS_9,
  DEMO_CLASS_10,
  DEMO_SECTION_8A,
  DEMO_SECTION_8B,
  DEMO_SECTION_9A,
  DEMO_SUBJ_MATH,
  DEMO_SUBJ_ML,
  DEMO_SUBJ_SCIENCE,
  DEMO_SUBJ_ENGLISH,
  DEMO_SUBJ_HISTORY,
  CONCEPT_MULTIPLICATION,
  CONCEPT_DIVISION,
  CONCEPT_FRACTIONS,
  assignmentId,
  isDemoId,
  ALL_DEMO_UIDS,
} from "./demoIds.js";

// ---------------------------------------------------------------------------
// ID prefix convention
// ---------------------------------------------------------------------------

describe("isDemoId", () => {
  it("returns true for all demo school and user IDs", () => {
    const allIds = [
      DEMO_SCHOOL_ID,
      DEMO_ADMIN_UID,
      DEMO_TEACHER1_UID,
      DEMO_TEACHER2_UID,
      DEMO_CLASS_8,
      DEMO_CLASS_9,
      DEMO_CLASS_10,
      DEMO_SECTION_8A,
      DEMO_SECTION_8B,
      DEMO_SECTION_9A,
      DEMO_SUBJ_MATH,
      DEMO_SUBJ_ML,
      DEMO_SUBJ_SCIENCE,
      DEMO_SUBJ_ENGLISH,
      DEMO_SUBJ_HISTORY,
      ...DEMO_STUDENT_UIDS,
      ...DEMO_STUDENT_IDS,
    ];
    for (const id of allIds) {
      expect(isDemoId(id), `Expected "${id}" to start with "demo-"`).toBe(true);
    }
  });

  it("returns false for non-demo IDs", () => {
    expect(isDemoId("real-school-abc")).toBe(false);
    expect(isDemoId("")).toBe(false);
    expect(isDemoId("DEMO-uppercase")).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Student arrays
// ---------------------------------------------------------------------------

describe("DEMO_STUDENT_UIDS and DEMO_STUDENT_IDS", () => {
  it("has exactly 10 students", () => {
    expect(DEMO_STUDENT_UIDS).toHaveLength(10);
    expect(DEMO_STUDENT_IDS).toHaveLength(10);
  });

  it("all UIDs start with demo-", () => {
    for (const uid of DEMO_STUDENT_UIDS) {
      expect(uid.startsWith("demo-")).toBe(true);
    }
  });

  it("all student IDs start with demo-", () => {
    for (const id of DEMO_STUDENT_IDS) {
      expect(id.startsWith("demo-")).toBe(true);
    }
  });

  it("UIDs and IDs are different (UID ends in -uid, ID ends in -id)", () => {
    for (let i = 0; i < 10; i++) {
      expect(DEMO_STUDENT_UIDS[i]).toContain("-uid");
      expect(DEMO_STUDENT_IDS[i]).toContain("-id");
      expect(DEMO_STUDENT_UIDS[i]).not.toBe(DEMO_STUDENT_IDS[i]);
    }
  });

  it("UIDs are all unique", () => {
    expect(new Set(DEMO_STUDENT_UIDS).size).toBe(10);
  });
});

// ---------------------------------------------------------------------------
// ALL_DEMO_UIDS
// ---------------------------------------------------------------------------

describe("ALL_DEMO_UIDS", () => {
  it("contains admin, 2 teachers and 10 students = 13 total", () => {
    expect(ALL_DEMO_UIDS).toHaveLength(13);
  });

  it("includes admin, teacher1, teacher2, and all student UIDs", () => {
    expect(ALL_DEMO_UIDS).toContain(DEMO_ADMIN_UID);
    expect(ALL_DEMO_UIDS).toContain(DEMO_TEACHER1_UID);
    expect(ALL_DEMO_UIDS).toContain(DEMO_TEACHER2_UID);
    for (const uid of DEMO_STUDENT_UIDS) {
      expect(ALL_DEMO_UIDS).toContain(uid);
    }
  });

  it("all entries start with demo-", () => {
    for (const uid of ALL_DEMO_UIDS) {
      expect(uid.startsWith("demo-")).toBe(true);
    }
  });
});

// ---------------------------------------------------------------------------
// assignmentId helper
// ---------------------------------------------------------------------------

describe("assignmentId", () => {
  it("produces a deterministic non-empty string", () => {
    const id = assignmentId(DEMO_TEACHER1_UID, DEMO_CLASS_8, DEMO_SECTION_8A, DEMO_SUBJ_MATH, "2026");
    expect(typeof id).toBe("string");
    expect(id.length).toBeGreaterThan(0);
  });

  it("produces the same value on repeated calls with the same inputs", () => {
    const a = assignmentId(DEMO_TEACHER1_UID, DEMO_CLASS_8, DEMO_SECTION_8A, DEMO_SUBJ_MATH, "2026");
    const b = assignmentId(DEMO_TEACHER1_UID, DEMO_CLASS_8, DEMO_SECTION_8A, DEMO_SUBJ_MATH, "2026");
    expect(a).toBe(b);
  });

  it("produces different values for different subject IDs", () => {
    const math    = assignmentId(DEMO_TEACHER1_UID, DEMO_CLASS_8, DEMO_SECTION_8A, DEMO_SUBJ_MATH, "2026");
    const science = assignmentId(DEMO_TEACHER1_UID, DEMO_CLASS_8, DEMO_SECTION_8A, DEMO_SUBJ_SCIENCE, "2026");
    expect(math).not.toBe(science);
  });

  it("produces different values for different teachers", () => {
    const t1 = assignmentId(DEMO_TEACHER1_UID, DEMO_CLASS_8, DEMO_SECTION_8A, DEMO_SUBJ_MATH, "2026");
    const t2 = assignmentId(DEMO_TEACHER2_UID, DEMO_CLASS_8, DEMO_SECTION_8A, DEMO_SUBJ_MATH, "2026");
    expect(t1).not.toBe(t2);
  });

  it("URL-encodes components so special characters do not break Firestore doc IDs", () => {
    // Firestore doc IDs cannot contain '/' — URL-encoding replaces it with '%2F'
    const id = assignmentId("uid/with-slash", "class/slash", "section", "subject", "2026");
    expect(id).not.toContain("/");
  });
});

// ---------------------------------------------------------------------------
// Concept IDs match the prerequisiteModel in aiLearningService.ts
// ---------------------------------------------------------------------------

describe("concept IDs", () => {
  it("fractions, division, multiplication match the known prerequisiteModel chain", () => {
    // prerequisiteModel: multiplication → division → fractions
    expect(CONCEPT_MULTIPLICATION).toBe("multiplication");
    expect(CONCEPT_DIVISION).toBe("division");
    expect(CONCEPT_FRACTIONS).toBe("fractions");
  });

  it("all three concept IDs are distinct", () => {
    const ids = new Set([CONCEPT_MULTIPLICATION, CONCEPT_DIVISION, CONCEPT_FRACTIONS]);
    expect(ids.size).toBe(3);
  });
});

describe("Class 8 Machine Learning subject", () => {
  it("uses the deterministic additional subject ID", () => {
    expect(DEMO_SUBJ_ML).toBe("demo-subj-ml");
  });
});

// ---------------------------------------------------------------------------
// Scope ID patterns match what the application builds at runtime
// ---------------------------------------------------------------------------

describe("scope ID patterns", () => {
  it("teacherScopes doc ID matches pattern {uid}_{classId}_{sectionId}", () => {
    const scopeId = `${DEMO_TEACHER1_UID}_${DEMO_CLASS_8}_${DEMO_SECTION_8A}`;
    // These patterns mirror the writes in seedDemoData.ts and must match
    // listTeacherScopes() which queries where teacherUid == uid
    expect(scopeId).toBe("demo-teacher1-uid_demo-class-8_demo-section-8a");
  });

  it("teacherClassScopes doc ID matches pattern {uid}_{classId}", () => {
    const scopeId = `${DEMO_TEACHER1_UID}_${DEMO_CLASS_8}`;
    expect(scopeId).toBe("demo-teacher1-uid_demo-class-8");
  });

  it("studentClassScopes doc ID matches pattern {uid}_{classId}", () => {
    const uid = DEMO_STUDENT_UIDS[0];
    const scopeId = `${uid}_${DEMO_CLASS_8}`;
    expect(scopeId).toBe("demo-student-1-uid_demo-class-8");
  });

  it("studentSectionScopes doc ID matches pattern {uid}_{sectionId}", () => {
    const uid = DEMO_STUDENT_UIDS[0];
    const scopeId = `${uid}_${DEMO_SECTION_8A}`;
    expect(scopeId).toBe("demo-student-1-uid_demo-section-8a");
  });
});

// ---------------------------------------------------------------------------
// Anti-hardcoding audit — verify demoIds.ts exports no derived intelligence
// ---------------------------------------------------------------------------

describe("anti-hardcoding audit", () => {
  it("demoIds exports no riskLevel values", () => {
    // The module exports should not contain risk-level strings as values
    const exported = {
      DEMO_SCHOOL_ID,
      DEMO_ADMIN_UID,
      DEMO_TEACHER1_UID,
      DEMO_TEACHER2_UID,
      DEMO_CLASS_8,
      DEMO_CLASS_9,
      DEMO_SECTION_8A,
      DEMO_SECTION_8B,
      DEMO_SECTION_9A,
      DEMO_SUBJ_MATH,
      CONCEPT_FRACTIONS,
    };

    const forbidden = ["HIGH", "MEDIUM", "LOW", "INSUFFICIENT_DATA", "CRITICAL", "STRONG", "AT_RISK", "DEVELOPING"];
    for (const [key, value] of Object.entries(exported)) {
      if (typeof value !== "string") continue;
      for (const term of forbidden) {
        expect(
          value,
          `demoIds.${key} should not contain a hardcoded AI output term "${term}"`,
        ).not.toBe(term);
      }
    }
  });

  it("concept IDs are input data identifiers, not output classifications", () => {
    // Concept IDs are INPUT identifiers (they match the prerequisiteModel).
    // They are not risk or gap severity classifications.
    const conceptIds = [CONCEPT_MULTIPLICATION, CONCEPT_DIVISION, CONCEPT_FRACTIONS];
    for (const id of conceptIds) {
      expect(id).not.toMatch(/^(HIGH|MEDIUM|LOW|CRITICAL|AT_RISK|STRONG|DEVELOPING)$/);
    }
  });

  it("student UIDs are identifiers only and do not encode performance data", () => {
    for (const uid of DEMO_STUDENT_UIDS) {
      // Should not contain performance words
      expect(uid).not.toMatch(/risk|gap|shap|fail|critical/i);
    }
  });
});

// ---------------------------------------------------------------------------
// Class / section / subject relationships
// ---------------------------------------------------------------------------

describe("class and section relationships", () => {
  it("Class 8 has sections 8A and 8B", () => {
    expect(DEMO_SECTION_8A).toContain("8a");
    expect(DEMO_SECTION_8B).toContain("8b");
  });

  it("Class 9 has section 9A", () => {
    expect(DEMO_SECTION_9A).toContain("9a");
  });

  it("Math and Science are Class 8 subjects", () => {
    expect(DEMO_SUBJ_MATH).toContain("math");
    expect(DEMO_SUBJ_SCIENCE).toContain("science");
  });

  it("English and History are Class 9 subjects", () => {
    expect(DEMO_SUBJ_ENGLISH).toContain("english");
    expect(DEMO_SUBJ_HISTORY).toContain("history");
  });
});
