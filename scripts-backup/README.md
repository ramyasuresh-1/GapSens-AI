# GapSens AI — Demo Data Seed Scripts

## Purpose

These scripts populate a **dedicated development/demo Firebase project** with
realistic input data so GapSens features can be demonstrated end-to-end.

## ⚠️ Critical Rules

- **NEVER run against a production Firebase project.**
- **NEVER runs automatically** — all scripts require explicit developer invocation.
- Scripts write **input data only** (students, assessments, raw marks, materials,
  interventions). They never write risk levels, SHAP values, learning gaps, AI
  insights, dashboard statistics, or any derived intelligence. All derived values
  are calculated at runtime by the existing GapSens AI engines.
- All demo records use deterministic `demo-` prefixed IDs for safe identification
  and cleanup.

## Setup

### 1. Install dependencies (from monorepo root)

```bash
npm install --save-dev firebase-admin tsx dotenv vitest
```

### 2. Create a dedicated demo Firebase project

Use a **separate Firebase project** from production — e.g. `gapsens-demo`.

### 3. Configure credentials

```bash
cp scripts/.env.seed.example scripts/.env.seed
```

Edit `scripts/.env.seed`:
- Set `GAPSENS_DEMO_PROJECT_ID` to match your demo project ID exactly.
- Set `GOOGLE_APPLICATION_CREDENTIALS` to the path of your service account JSON
  (downloaded from Firebase Console → Project Settings → Service Accounts).

### 4. Enable Firebase Auth in the demo project

The seed script creates Firebase Auth users (admin, teachers, students).
Ensure Email/Password is enabled in Authentication → Sign-in method.

## Running

### Seed demo data

```bash
npm run seed:demo
```

Idempotent: safe to run multiple times. Existing records are overwritten with
the same data.

### Reset (delete) demo data

```bash
npm run seed:reset
```

Only deletes records with the `demo-` ID prefix. Will not touch any other school.

## What is seeded

| Collection | Count |
|---|---|
| School | 1 |
| Admin | 1 |
| Teachers | 2 |
| Students | 10 |
| Classes | 3 |
| Sections | 3 |
| Subjects | 4 |
| Teacher assignments | 6 |
| Student subjects | 40 |
| Assessments | 18 (across 3 months) |
| Assessment results | ~180 (18 assessments × 10 students) |
| Learning materials | 4 |
| Material assignments | ~20 |
| Interventions | 8 (various lifecycle states) |

## What is NOT seeded (calculated at runtime)

- Learning gaps → `analyzeLearningGaps()`
- Root cause → `analyzeRootCauseCandidates()`
- Risk predictions → `RuleBasedRiskPredictor`
- SHAP attributions → computed inside risk predictor
- Intervention recommendations → `generateInterventionPlan()`
- Material recommendations → `recommendLearningMaterials()`
- Learning path → `buildLearningPath()`
- Progress → `progressFromAssessmentEvidence()`
- AI insights → `buildAdminInsights()`
- Alert/action-center items → `computeTeacherAlerts()` etc.

## Demo accounts

After seeding, use these Firebase Auth credentials (created by the seed):

| Role | Email | Password |
|---|---|---|
| Admin | admin@gapsens-demo.school | GapSens@Demo2026 |
| Teacher 1 | teacher1@gapsens-demo.school | GapSens@Demo2026 |
| Teacher 2 | teacher2@gapsens-demo.school | GapSens@Demo2026 |
| Student 1–5 | student1@gapsens-demo.school … student5@… | GapSens@Demo2026 |
| Student 6–10 | student6@gapsens-demo.school … student10@… | GapSens@Demo2026 |
