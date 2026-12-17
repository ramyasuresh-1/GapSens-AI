import { getAdminAuth, getAdminDb } from "./firebaseAdmin.js";

const LEGACY_CLASS_IDS = new Set(["demo-class-12", "demo-class-9", "demo-class-10"]);
const LEGACY_SECTION_IDS = new Set(["demo-section-12a", "demo-section-12b", "demo-section-9a"]);
const LEGACY_SUBJECT_IDS = new Set(["demo-subj-ml", "demo-subj-nlp"]);
const LEGACY_ID_PREFIXES = ["demo12-"];
const COLLECTIONS = [
  "classes", "sections", "subjects", "teacherAssignments", "teacherScopes",
  "teacherClassScopes", "teacherSubjectScopes", "students", "studentSubjects",
  "studentClassScopes", "studentSectionScopes", "studentSubjectScopes",
  "studentTeacherScopes", "assessments", "assessmentResults", "learningMaterials",
  "materialAssignments", "interventions", "announcements",
];

function isLegacy(id: string, data: Record<string, unknown>): boolean {
  const values = [data.classId, data.sectionId, data.subjectId, data.assessmentId, data.studentUid];
  return LEGACY_ID_PREFIXES.some((prefix) => id.startsWith(prefix))
    || values.some((value) => typeof value === "string" && (
      LEGACY_CLASS_IDS.has(value) || LEGACY_SECTION_IDS.has(value) || LEGACY_SUBJECT_IDS.has(value) || value.startsWith("demo-student12-")
    ));
}

async function main(): Promise<void> {
  console.log("Removing only legacy Class 12/9/10 demo records...");
  const db = getAdminDb();
  let deleted = 0;
  for (const collectionName of COLLECTIONS) {
    const snapshot = await db.collection(collectionName).get();
    for (const document of snapshot.docs) {
      if (!isLegacy(document.id, document.data())) continue;
      await document.ref.delete();
      deleted++;
    }
  }

  const auth = getAdminAuth();
  for (let index = 1; index <= 20; index++) {
    const uid = `demo-student12-${String(index).padStart(2, "0")}-uid`;
    try {
      await auth.deleteUser(uid);
    } catch (error) {
      if ((error as { code?: string }).code !== "auth/user-not-found") throw error;
    }
  }
  console.log(`Legacy demo cleanup complete. Deleted ${deleted} Firestore documents.`);
}

void main().catch((error: unknown) => {
  console.error("Legacy demo cleanup failed:", error);
  process.exitCode = 1;
});
