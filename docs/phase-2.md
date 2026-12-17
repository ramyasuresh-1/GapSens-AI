# Phase 2: Identity and School Structure

## Implemented

- Typed School, UserProfile, Admin, Teacher, Student, Class, Section, Subject, TeacherAssignment, and StudentSubject models.
- Firebase email/password sign-in through the existing Firebase Authentication client.
- Role-aware AuthProvider and protected routes for ADMIN, TEACHER, and STUDENT.
- Firestore repository and organization service boundaries for school data.
- Duplicate validation for employee IDs, registration numbers, class/year pairs, section/class/year pairs, and subject codes.
- Stable generated Student IDs and audit timestamps.
- Admin counts and management screens for teachers, students, classes, sections, and subjects.
- Teacher assignment dashboard with assigned roster display.
- Student identity dashboard with school, class, section, and subject context.
- Firestore security rules with school isolation foundations.
- IndexedDB cache read/delete helpers retained behind the Phase 1 service.

## Firestore collections

`schools`, `users`, `admins`, `teachers`, `students`, `classes`, `sections`, `subjects`, `teacherAssignments`, and `studentSubjects`.

Each major entity carries `createdAt` and `updatedAt`. Relationships use stable IDs rather than embedded arrays, so future academic records can reference students, classes, subjects, and assignments without redesigning identity.

## Authorization

Firebase Authentication supplies credentials. The `users/{uid}` profile supplies role and school membership. Route guards enforce the UI boundary, while `firestore.rules` enforces authenticated school/resource boundaries. Production deployment should pair these rules with verified profile provisioning or Firebase custom claims.

## Deferred

Assessments, marks, attendance, assignments, quizzes, OCR, analytics, AI, ML, RAG, LLM, and learning-gap workflows are not part of Phase 2.

## Configuration and verification

Copy `frontend/.env.example` to `frontend/.env.local` and provide Firebase values. Deploy `firestore.rules` with Firebase CLI before using cloud data. Verify with `npm run frontend:build`, `npm run frontend:lint`, `npm run backend:test`, and an authenticated Firebase project.

Frontend unit validation runs with `cd frontend; npm run test`. Firestore authorization tests are in `frontend/src/services/firestore/security.rules.test.ts` and run with `npm run test:rules` while the Firestore emulator is available. From `frontend`, the intended local command is `$env:npm_config_cache='D:\\npm-cache'; $env:TEMP='D:\\temp'; $env:TMP='D:\\temp'; npx --yes --cache D:\\npm-cache firebase-tools emulators:exec --only firestore --project demo-gapsens-phase2 "npm run test:rules"`. In the current verification environment, npm installation was redirected successfully to D:, but the Firestore Java emulator could not start because the Windows paging file is too small (JVM error 1455).
