/**
 * resetDemoData.ts — Phase 19.6
 *
 * Safely removes ONLY the demo dataset from the Firebase project.
 *
 * Safety guarantees:
 *   1. The firebase-admin project-guard in firebaseAdmin.ts must pass before
 *      anything is deleted (GAPSENS_DEMO_PROJECT_ID must match).
 *   2. Only documents with IDs starting with "demo-" are deleted.
 *   3. Firebase Auth users are deleted only for the known demo UIDs.
 *   4. This script will NEVER delete documents from non-demo schools.
 *   5. Must be run explicitly — never called automatically.
 *
 * Run: npm run seed:reset   (from monorepo root)
 */

import { getAdminAuth, getAdminDb, listDemoDocs, deleteDoc, ts } from "./firebaseAdmin.js";
import { ALL_DEMO_UIDS } from "./demoIds.js";

// ---------------------------------------------------------------------------
// Collections that may contain demo records
// ---------------------------------------------------------------------------

const DEMO_COLLECTIONS = [
  "schools",
  "admins",
  "teachers",
  "students",
  "classes",
  "sections",
  "subjects",
  "teacherAssignments",
  "teacherScopes",
  "teacherClassScopes",
  "teacherSubjectScopes",
  "studentSubjects",
  "studentClassScopes",
  "studentSectionScopes",
  "studentSubjectScopes",
  "studentTeacherScopes",
  "assessments",
  "assessmentResults",
  "learningMaterials",
  "materialAssignments",
  "interventions",
  "announcements",
];

// ---------------------------------------------------------------------------
// Main reset function
// ---------------------------------------------------------------------------

export async function resetDemoData(): Promise<void> {
  console.log("\n⚠️   Starting demo data reset…");
  console.log("    Only documents with IDs starting with 'demo-' will be deleted.\n");

  let totalDeleted = 0;

  // ---- Firestore documents ----
  for (const collectionName of DEMO_COLLECTIONS) {
    const docs = await listDemoDocs(collectionName);
    if (docs.length === 0) {
      console.log(`  ${collectionName}: nothing to delete`);
      continue;
    }
    for (const { id } of docs) {
      await deleteDoc(collectionName, id);
      totalDeleted++;
    }
    console.log(`  ${collectionName}: deleted ${docs.length} document(s)`);
  }

  // ---- users collection (UIDs, not "demo-" prefix pattern) ----
  // Demo user documents are keyed by UID (e.g. "demo-admin-uid") — still starts with "demo-"
  const userDocs = await listDemoDocs("users");
  for (const { id } of userDocs) {
    await deleteDoc("users", id);
    totalDeleted++;
  }
  console.log(`  users: deleted ${userDocs.length} document(s)`);

  // ---- Firebase Auth accounts ----
  console.log("\n  Firebase Auth accounts…");
  const auth = getAdminAuth();
  let authDeleted = 0;
  for (const uid of ALL_DEMO_UIDS) {
    try {
      await auth.deleteUser(uid);
      authDeleted++;
      console.log(`    Deleted auth user: ${uid}`);
    } catch (err) {
      const e = err as { code?: string };
      if (e.code === "auth/user-not-found") {
        console.log(`    Auth user not found (already deleted?): ${uid}`);
      } else {
        throw err;
      }
    }
  }

  console.log(
    `\n✅  Demo reset complete.\n` +
    `    Firestore documents deleted : ${totalDeleted}\n` +
    `    Auth accounts deleted       : ${authDeleted}\n`,
  );
}

// ---------------------------------------------------------------------------
// CLI entry point (when run directly)
// ---------------------------------------------------------------------------

if (process.argv[1] && process.argv[1].endsWith("resetDemoData.ts")) {
  resetDemoData()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error("\n❌  Reset failed:", err);
      process.exit(1);
    });
}

// Suppress unused import warning
void ts;
void getAdminDb;
