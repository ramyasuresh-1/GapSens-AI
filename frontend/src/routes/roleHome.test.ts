import { describe, expect, it } from "vitest";
import { roleHome } from "./roleHome";

describe("role routing", () => {
  it.each([["ADMIN", "/admin/dashboard"], ["TEACHER", "/teacher/dashboard"], ["STUDENT", "/student/dashboard"]] as const)("maps %s to its workspace", (role, expected) => {
    expect(roleHome(role)).toBe(expected);
  });
});