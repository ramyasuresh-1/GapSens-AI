import { collection, doc } from "firebase/firestore";

import { auth, firestore } from "../../config/firebase";
import type { Announcement, AnnouncementPriority, AnnouncementStatus, UserProfile } from "../../types";
import { createEntity, deleteEntity, getEntity, listEntities, listEntitiesByValues, now, updateEntity, where } from "./firestoreRepository";
import { listStudentByUid, listTeacherScopes } from "./organizationService";

const idFor = (): string => firestore ? doc(collection(firestore, "announcements")).id : crypto.randomUUID();
const audit = (uid: string) => ({ createdAt: now(), updatedAt: now(), createdBy: uid, updatedBy: uid });

export type AnnouncementInput = Pick<Announcement, "title" | "message" | "type" | "classId" | "sectionId" | "status" | "priority" | "publishAt" | "expiresAt">;

export function announcementStatus(announcement: Pick<Announcement, "status" | "publishAt" | "expiresAt">, at = new Date()): AnnouncementStatus {
  if (announcement.status !== "PUBLISHED") return announcement.status;
  if (announcement.expiresAt && new Date(announcement.expiresAt).getTime() <= at.getTime()) return "EXPIRED";
  if (announcement.publishAt && new Date(announcement.publishAt).getTime() > at.getTime()) return "DRAFT";
  return "PUBLISHED";
}

function validateAnnouncement(input: AnnouncementInput): void {
  if (!input.title.trim()) throw new Error("Announcement title is required.");
  if (!input.message.trim()) throw new Error("Announcement message is required.");
  if (!["DRAFT", "PUBLISHED"].includes(input.status)) throw new Error("Announcement status is invalid.");
  if (!["NORMAL", "IMPORTANT", "URGENT"].includes(input.priority as AnnouncementPriority)) throw new Error("Announcement priority is invalid.");
  if (input.publishAt && Number.isNaN(new Date(input.publishAt).getTime())) throw new Error("Publish date is invalid.");
  if (input.expiresAt && Number.isNaN(new Date(input.expiresAt).getTime())) throw new Error("Expiry date is invalid.");
  if (input.publishAt && input.expiresAt && new Date(input.expiresAt).getTime() < new Date(input.publishAt).getTime()) throw new Error("Expiry date cannot be earlier than publish date.");
  if (input.type === "CLASS" && !input.classId) throw new Error("Class is required for a class announcement.");
  if (input.type === "SECTION" && (!input.classId || !input.sectionId)) throw new Error("Class and section are required for a section announcement.");
  if (input.type === "SCHOOL" && (input.classId || input.sectionId)) throw new Error("School announcements cannot target a class or section.");
}

export async function createAnnouncement(input: AnnouncementInput, uid: string): Promise<Announcement> {
  validateAnnouncement(input);
  const profile = await getEntity<UserProfile>("users", uid);
  if (!profile || (profile.role !== "ADMIN" && profile.role !== "TEACHER")) throw new Error("Only administrators and teachers can create announcements.");
  if (profile.role === "TEACHER") {
    if (input.type === "SCHOOL") throw new Error("Teachers can only create class or section announcements.");
    const scopes = await listTeacherScopes(profile.schoolId, uid);
    if (!scopes.some((scope) => scope.classId === input.classId && (input.type === "CLASS" || scope.sectionId === input.sectionId))) throw new Error("The teacher is not authorized for this announcement scope.");
  }
  const announcement = { ...input, announcementId: idFor(), schoolId: profile.schoolId, createdByUid: uid, createdByRole: profile.role, ...(input.status === "PUBLISHED" ? { publishedAt: now() } : {}), ...audit(uid) } as Announcement;
  return createEntity("announcements", announcement.announcementId, announcement);
}

export async function updateAnnouncement(announcementId: string, input: AnnouncementInput, uid: string): Promise<void> {
  validateAnnouncement(input);
  const existing = await getEntity<Announcement>("announcements", announcementId);
  if (!existing || existing.createdByUid !== uid) throw new Error("You can only edit announcements you created.");
  await updateEntity("announcements", announcementId, { ...input, ...(input.status === "PUBLISHED" && !existing.publishedAt ? { publishedAt: now() } : {}), updatedAt: now(), updatedBy: uid });
}

export async function removeAnnouncement(announcementId: string, uid: string): Promise<void> {
  const existing = await getEntity<Announcement>("announcements", announcementId);
  if (!existing || existing.createdByUid !== uid) throw new Error("You can only delete announcements you created.");
  await deleteEntity("announcements", announcementId);
}

export const listSchoolAnnouncements = async (schoolId: string, publishedOnly = true) => { const items = await listEntities<Announcement>("announcements", [where("schoolId", "==", schoolId)]); return items.filter((item) => !publishedOnly || announcementStatus(item) === "PUBLISHED"); };

export async function listVisibleAnnouncements(profile: UserProfile): Promise<Announcement[]> {
  const active = (item: Announcement) => announcementStatus(item) === "PUBLISHED";
  const school = await listEntities<Announcement>("announcements", [
    where("schoolId", "==", profile.schoolId),
    where("type", "==", "SCHOOL"),
    where("status", "==", "PUBLISHED"),
  ]);
  if (profile.role === "ADMIN") return listSchoolAnnouncements(profile.schoolId);
  if (profile.role === "TEACHER") {
    const authenticatedUid = auth?.currentUser?.uid ?? profile.uid;
    const scopes = await listTeacherScopes(profile.schoolId, authenticatedUid);
    const [classes, sections] = await Promise.all([
      Promise.all([...new Set(scopes.map((scope) => scope.classId))].map((classId) =>
        listEntities<Announcement>("announcements", [
          where("schoolId", "==", profile.schoolId),
          where("type", "==", "CLASS"),
          where("classId", "==", classId),
          where("status", "==", "PUBLISHED"),
        ]),
      )),
      Promise.all(scopes.map((scope) =>
        listEntities<Announcement>("announcements", [
          where("schoolId", "==", profile.schoolId),
          where("type", "==", "SECTION"),
          where("classId", "==", scope.classId),
          where("sectionId", "==", scope.sectionId),
          where("status", "==", "PUBLISHED"),
        ]),
      )),
    ]);
    return unique([...school, ...classes.flat(), ...sections.flat()]);
  }
  const student = (await listStudentByUid(profile.schoolId, profile.uid))[0];
  if (!student) return school;
  const classScope = await getEntity<{ classId: string }>("studentClassScopes", `${profile.uid}_${student.classId}`);
  const sectionScope = await getEntity<{ sectionId: string }>("studentSectionScopes", `${profile.uid}_${student.sectionId}`);
  const classIds = classScope ? [classScope.classId] : [];
  const sectionIds = sectionScope ? [sectionScope.sectionId] : [];
  const [classes, sections] = await Promise.all([
    listEntitiesByValues<Announcement>("announcements", "classId", classIds, [
      where("schoolId", "==", profile.schoolId),
      where("type", "==", "CLASS"),
      where("status", "==", "PUBLISHED"),
    ]),
    listEntitiesByValues<Announcement>("announcements", "sectionId", sectionIds, [
      where("schoolId", "==", profile.schoolId),
      where("type", "==", "SECTION"),
      where("status", "==", "PUBLISHED"),
    ]),
  ]);
  return unique([...school, ...classes.filter(active), ...sections.filter(active)]);
}

function unique(items: Announcement[]): Announcement[] { return [...new Map(items.map((item) => [item.announcementId, item])).values()].sort((left, right) => right.createdAt.localeCompare(left.createdAt)); }
export { validateAnnouncement };
