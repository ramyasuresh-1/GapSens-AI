import { describe, expect, it } from "vitest";
import { userCacheKey } from "./database";
import { translateDisplay } from "../../i18n";

describe("offline-first display and cache boundaries", () => {
  it("keeps cache keys isolated by authenticated user and scope", () => {
    expect(userCacheKey("student-a", "learningMaterials", "school:class:section:math")).not.toBe(
      userCacheKey("student-b", "learningMaterials", "school:class:section:math"),
    );
    expect(userCacheKey("student-a", "learningMaterials", "school:class:section:math")).not.toBe(
      userCacheKey("student-a", "learningMaterials", "school:class:section:science"),
    );
  });

  it("localizes offline status without changing its meaning", () => {
    expect(translateDisplay("Offline - changes will sync when connected.", "ta")).toContain("ஆஃப்லைன்");
    expect(translateDisplay("Syncing...", "hi")).toContain("सिंक");
  });
});