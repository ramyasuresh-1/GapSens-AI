# GapSens Class 12 demo seed

## Dataset and class structure

- Class: **12**
- Sections: **12-A** and **12-B**
- Students: **20 total**, 10 per section
- Teacher 1: **Machine Learning**, both sections
- Teacher 2: **Natural Language Processing**, both sections

## ML assessment data

The first 20 rows of the supplied `Teacher_manual_marks_Anonymized.csv` are used as the source for the Class 12 ML diagnostic. The aggregate score is converted from the dataset's 50-mark exam to a percentage.

The seed also derives concept-level diagnostic scores from the item-level corrected/manual marks for:

- Supervised Learning Foundations
- Data Pre-processing
- Model Evaluation
- Support Vector Machines

These are input evidence for the existing learning-gap engine; risk, gaps, SHAP-style explanations, recommendations, and insights are **not hardcoded**.

## Test 2 / reassessment

A **Machine Learning Reassessment — Test 2** assessment shell is seeded for all 20 students **without results**. This is intentional: the judge/demo operator can enter the real Test 2 marks manually after the intervention. The reassessment record is linked from one seeded intervention example.

## NLP

The NLP assessment is demo baseline input data. It is explicitly **not claimed to be derived from the ML answer-sheet dataset**. The seed uses it only to demonstrate the second teacher/subject and authorization path.

## Prerequisites

The existing backend prerequisite model currently contains only the old Math chain. `backend-prerequisite.patch` adds a small, additive Class 12 ML/NLP concept graph. This is required for prerequisite-aware ML/NLP interventions; it does not remove or alter the existing Math chain.

## Safe migration

1. Apply `backend-prerequisite.patch` to the existing source.
2. Run the demo reset script once.
3. Run the Class 12 seed.

The reset is guarded by the Firebase demo-project check and deletes only demo-prefixed Firestore records plus the known demo Auth UIDs. Manually created non-demo accounts are not targeted.

**Do not put `serviceAccountKey.json` into source control or share it.** The package intentionally excludes credentials and `.env.seed`.
