/**
 * runSeed.ts — Phase 19.1 / 19.2
 *
 * Orchestrator for the GapSens demo data seed.
 *
 * SAFETY:
 *   - Never called automatically. Must be run explicitly by a developer.
 *   - The project-guard in firebaseAdmin.ts will abort if GAPSENS_DEMO_PROJECT_ID
 *     does not match the service-account project ID.
 *   - All writes use deterministic "demo-" prefixed IDs so cleanup is safe.
 *
 * Usage (from monorepo root):
 *   npm run seed:demo
 *
 * Order:
 *   1. Organisation  — school, admin, teachers, students, classes, sections, subjects, scopes
 *   2. Assessments   — 18 assessments + ~180 raw result records across June–August 2026
 *   3. Materials     — 4 materials + 10 material assignments
 *   4. Interventions — 8 interventions in varied lifecycle states + reassessment links
 *
 * After seeding, derived intelligence (gaps, risk, SHAP, recommendations,
 * learning path, insights) is calculated at runtime by the existing GapSens
 * AI engines — nothing is hardcoded.
 */

import { seedDemoOrganisation } from "./seedDemoData.js";
import { seedDemoAssessments } from "./seedDemoAssessments.js";
import { seedDemoMaterials } from "./seedDemoMaterials.js";
import { seedDemoInterventions } from "./seedDemoInterventions.js";

async function main(): Promise<void> {
  console.log("\n" + "=".repeat(60));
  console.log("  GapSens AI — Demo Data Seed");
  console.log("=".repeat(60));
  console.log("\n  This will write INPUT DATA ONLY to the demo Firebase project.");
  console.log("  No AI outputs, risk levels, or derived intelligence are seeded.");
  console.log("  All derived values are computed at runtime by existing engines.");
  console.log("\n" + "=".repeat(60) + "\n");

  try {
    await seedDemoOrganisation();
    await seedDemoAssessments();
    await seedDemoMaterials();
    await seedDemoInterventions();

    console.log("=".repeat(60));
    console.log("  ✅  GapSens demo seed complete.");
    console.log("");
    console.log("  Login credentials (all passwords: GapSens@Demo2026):");
    console.log("    Admin   : admin@gapsens-demo.school");
    console.log("    Teacher1: teacher1@gapsens-demo.school");
    console.log("    Teacher2: teacher2@gapsens-demo.school");
    console.log("    Students: student1@gapsens-demo.school … student20@gapsens-demo.school");
    console.log("");
    console.log("  Derived intelligence (learning gaps, risk, SHAP, interventions,");
    console.log("  materials, learning path, insights) will be computed by the app");
    console.log("  from the seeded raw marks when each page is loaded.");
    console.log("=".repeat(60) + "\n");
  } catch (err) {
    console.error("\n❌  Seed failed:", err);
    process.exit(1);
  }
}

void main();
