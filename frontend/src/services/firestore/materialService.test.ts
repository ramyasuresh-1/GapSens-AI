import { describe, expect, it } from "vitest";
import { definedMaterialFields, materialIdFor, studentMaterialMatchesScope } from "./materialService";

describe("learning material identity", () => {
  it("creates deterministic identities within a school and teacher scope", () => {
    expect(materialIdFor("schoolA", "teacherA", "Fractions Basics")).toBe(materialIdFor("schoolA", "teacherA", " fractions basics "));
    expect(materialIdFor("schoolA", "teacherA", "Fractions Basics")).not.toBe(materialIdFor("schoolB", "teacherA", "Fractions Basics"));
  });
});

describe("learning material optional fields", () => {
  it("omits empty optional values without changing valid values", () => {
    expect(definedMaterialFields({ description: "Guide", estimatedMinutes: undefined, difficulty: "FOUNDATION" })).toEqual({ description: "Guide", difficulty: "FOUNDATION" });
    expect(definedMaterialFields({ estimatedMinutes: 30 })).toEqual({ estimatedMinutes: 30 });
  });
});

describe("student material scope", () => {
  const scope = { schoolId: "schoolA", classId: "classA", sectionId: "sectionA", subjectId: "math" };
  it("accepts only active materials in the exact authorized scope", () => {
    expect(studentMaterialMatchesScope({ ...scope, status: "ACTIVE" }, scope)).toBe(true);
    expect(studentMaterialMatchesScope({ ...scope, sectionId: "sectionB", status: "ACTIVE" }, scope)).toBe(false);
    expect(studentMaterialMatchesScope({ ...scope, subjectId: "science", status: "ACTIVE" }, scope)).toBe(false);
    expect(studentMaterialMatchesScope({ ...scope, status: "INACTIVE" }, scope)).toBe(false);
  });
});
