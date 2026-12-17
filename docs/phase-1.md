# Phase 1

## Implemented

Project structure, strict TypeScript Vite frontend, Tailwind, React Router role placeholders, PWA manifest/service worker, Firebase client boundaries, API client, IndexedDB stores, network indicator, reusable UI and feedback components, FastAPI versioned health route, configurable CORS, docs, scripts, linting, and backend tests.

## Intentionally excluded

No student or teacher management, classes, assessments, marks, attendance, assignments, quizzes, OCR, AI, ML, XGBoost, SHAP, RAG, LLM, analytics, learning-gap detection, or real authentication screens/workflows.

## Verification

Run frontend build/lint and backend tests from the root. Start both servers and visit the home page and role placeholder routes. The browser's online state is shown by the fixed indicator.

## Next phase dependencies

Future features should use the existing Firebase, API, IndexedDB, route, layout, and type boundaries instead of accessing infrastructure directly from components.
