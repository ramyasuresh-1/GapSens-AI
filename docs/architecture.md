# Architecture

## Runtime shape

React PWA -> Firebase / FastAPI -> Firestore / Firebase Storage

Firestore is the cloud source of truth. IndexedDB is the local offline cache and store, not a second cloud database.

## Offline shape

React PWA -> IndexedDB -> Sync Queue -> Firebase / FastAPI

Phase 1 creates only `appCache` and `syncQueue`; synchronization policy is reserved for a later phase.

## Future AI shape

Uploads -> FastAPI -> OCR / ML / RAG / LLM -> structured results -> Firestore -> frontend

The AI/ML layer is intentionally not implemented in Phase 1.
