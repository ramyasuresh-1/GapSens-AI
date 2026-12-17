# GapSens AI

GapSens AI is an offline-first education platform foundation. Phase 1 establishes the fixed React, Firebase, IndexedDB, PWA, and FastAPI architecture only.

## Setup

Install frontend dependencies with `cd frontend; npm install`, copy `frontend/.env.example` to `frontend/.env.local`, and fill Firebase values when available. Create a Python virtual environment in `backend`, then run `pip install -r requirements.txt`.

Run the frontend with `npm run frontend:dev` and the backend with `npm run backend:run` from the project root. Verify `http://localhost:8000/api/v1/health`, then run `npm run frontend:build`, `npm run frontend:lint`, and `npm run backend:test`.

Phase 2 adds the school and identity foundation, Firestore organization services, role-aware authentication, and admin/teacher/student structural screens. See [docs/architecture.md](docs/architecture.md), [docs/development.md](docs/development.md), [docs/phase-1.md](docs/phase-1.md), and [docs/phase-2.md](docs/phase-2.md).

Business workflows, authentication screens, OCR, assessments, analytics, and AI/ML are intentionally deferred.
# React + TypeScript + Vite

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend enabling type-aware lint rules by installing `oxlint-tsgolint` and editing `.oxlintrc.json`:

```json
{
  "$schema": "./node_modules/oxlint/configuration_schema.json",
  "plugins": ["react", "typescript", "oxc"],
  "options": {
    "typeAware": true
  },
  "rules": {
    "react/rules-of-hooks": "error",
    "react/only-export-components": ["warn", { "allowConstantExport": true }]
  }
}
```

See the [Oxlint rules documentation](https://oxc.rs/docs/guide/usage/linter/rules) for the full list of rules and categories.
