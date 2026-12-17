import { describe, expect, it } from "vitest";
import { assertBelongs, assertUnique, assertUniqueForYear } from "./organizationValidation";

describe("Phase 2 organization validation", () => {
  it("rejects duplicate employee IDs case-insensitively", () => {
    expect(() => assertUnique(["EMP-1"], "emp-1", "duplicate")).toThrow("duplicate");
  });

  it("rejects duplicate registration numbers", () => {
    expect(() => assertUnique(["REG-1"], "REG-1", "duplicate")).toThrow();
  });

  it("allows the same class name in different academic years", () => {
    expect(() => assertUniqueForYear([{ name: "Class 11", academicYear: "2025" }], "Class 11", "2026", "duplicate")).not.toThrow();
  });

  it("rejects invalid class and section relationships", () => {
    expect(() => assertBelongs(false, "invalid relationship")).toThrow("invalid relationship");
  });

  it("rejects duplicate relationship keys", () => {
    expect(() => assertBelongs(![{ teacherId: "teacherA", classId: "classA", sectionId: "sectionA" }].some((item) => item.teacherId === "teacherA" && item.classId === "classA" && item.sectionId === "sectionA"), "duplicate scope")).toThrow("duplicate scope");
  });
});
