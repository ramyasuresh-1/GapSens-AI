import { describe, expect, it } from "vitest";
import { announcementStatus, validateAnnouncement, type AnnouncementInput } from "./announcementService";

const input = (changes: Partial<AnnouncementInput> = {}): AnnouncementInput => ({ title: "Notice", message: "Read this", type: "SCHOOL", status: "DRAFT", priority: "NORMAL", ...changes });

describe("announcement validation", () => {
  it("requires title and message", () => {
    expect(() => validateAnnouncement(input({ title: "" }))).toThrow("title");
    expect(() => validateAnnouncement(input({ message: "" }))).toThrow("message");
  });

  it("requires valid class and section targets", () => {
    expect(() => validateAnnouncement(input({ type: "CLASS" }))).toThrow("Class");
    expect(() => validateAnnouncement(input({ type: "SECTION", classId: "classA" }))).toThrow("section");
    expect(() => validateAnnouncement(input({ type: "SCHOOL", classId: "classA" }))).toThrow("School announcements");
  });

  it("rejects invalid priority and date ranges", () => {
    expect(() => validateAnnouncement(input({ priority: "HIGH" as never }))).toThrow("priority");
    expect(() => validateAnnouncement(input({ publishAt: "not-a-date" }))).toThrow("Publish date");
    expect(() => validateAnnouncement(input({ publishAt: "2026-08-10T10:00", expiresAt: "2026-08-10T09:00" }))).toThrow("Expiry date");
  });

  it("excludes drafts, future schedules, and expired announcements from active feeds", () => {
    const now = new Date("2026-08-22T12:00:00.000Z");
    expect(announcementStatus({ status: "DRAFT" }, now)).toBe("DRAFT");
    expect(announcementStatus({ status: "PUBLISHED", publishAt: "2026-08-22T13:00:00.000Z" }, now)).toBe("DRAFT");
    expect(announcementStatus({ status: "PUBLISHED", publishAt: "2026-08-22T11:00:00.000Z", expiresAt: "2026-08-23T11:00:00.000Z" }, now)).toBe("PUBLISHED");
    expect(announcementStatus({ status: "PUBLISHED", expiresAt: "2026-08-22T11:00:00.000Z" }, now)).toBe("EXPIRED");
  });
});
