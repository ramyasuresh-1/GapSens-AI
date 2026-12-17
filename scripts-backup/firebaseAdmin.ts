/**
 * firebaseAdmin.ts
 *
 * Initialises the firebase-admin SDK for use by seed scripts.
 *
 * SAFETY GUARD: Reads GAPSENS_DEMO_PROJECT_ID from the environment and
 * compares it against the actual project ID in the service account credentials.
 * If they do not match, the script exits immediately with a non-zero code so
 * a developer cannot accidentally seed the wrong (production) project.
 *
 * This module must be imported BEFORE any Firestore writes.
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { initializeApp, getApps, cert, type App } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { getAuth, type Auth } from "firebase-admin/auth";

// ---------------------------------------------------------------------------
// Load .env.seed if present (silently skip if not — CI may inject env vars)
// ---------------------------------------------------------------------------

function loadDotEnvSeed(): void {
  // Try two locations: alongside firebaseAdmin.ts (scripts/.env.seed)
  // and from the monorepo root (where npm run seed:demo is typically invoked).
  const candidates = [
    resolve(process.cwd(), ".env.seed"),                   // when cwd = scripts/
    resolve(process.cwd(), "scripts", ".env.seed"),        // when cwd = repo root
  ];
  for (const envPath of candidates) {
    try {
      const raw = readFileSync(envPath, "utf-8");
      for (const line of raw.split("\n")) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith("#")) continue;
        const eqIdx = trimmed.indexOf("=");
        if (eqIdx === -1) continue;
        const key = trimmed.slice(0, eqIdx).trim();
        // Strip optional surrounding single or double quotes from the value
        const rawVal = trimmed.slice(eqIdx + 1).trim();
        const val = rawVal.replace(/^["'](.*)["']$/, "$1").trim();
        if (key && val && !process.env[key]) {
          process.env[key] = val;
        }
      }
      return; // loaded successfully — stop trying
    } catch {
      // Not found at this path — try next
    }
  }
}

loadDotEnvSeed();

// ---------------------------------------------------------------------------
// Resolve credentials
// ---------------------------------------------------------------------------

function resolveServiceAccount(): object {
  // Option B: inline JSON
  const inline = process.env["FIREBASE_SERVICE_ACCOUNT_JSON"];
  if (inline) {
    try {
      return JSON.parse(inline) as object;
    } catch {
      throw new Error(
        "FIREBASE_SERVICE_ACCOUNT_JSON is set but is not valid JSON.",
      );
    }
  }

  // Option A: file path
  const keyPath = process.env["GOOGLE_APPLICATION_CREDENTIALS"];
  if (!keyPath) {
    throw new Error(
      "No Firebase credentials found. Set GOOGLE_APPLICATION_CREDENTIALS to " +
        "the path of your service account JSON, or set FIREBASE_SERVICE_ACCOUNT_JSON " +
        "to the inline JSON. See scripts/.env.seed.example for details.",
    );
  }

  const resolved = resolve(process.cwd(), keyPath);
  // Also try resolving from the parent directory in case cwd is scripts/
  const resolvedFromParent = resolve(process.cwd(), "..", keyPath);
  const candidates = [resolved, resolvedFromParent];
  for (const path of candidates) {
    try {
      return JSON.parse(readFileSync(path, "utf-8")) as object;
    } catch {
      // try next
    }
  }
  throw new Error(
    `Could not read service account file. Tried:\n  ${candidates.join("\n  ")}\n` +
      "Ensure GOOGLE_APPLICATION_CREDENTIALS is correct relative to the repository root.",
  );
}

// ---------------------------------------------------------------------------
// Project ID guard
// ---------------------------------------------------------------------------

function assertDemoProject(serviceAccount: Record<string, unknown>): void {
  const expectedProjectId = process.env["GAPSENS_DEMO_PROJECT_ID"];
  if (!expectedProjectId) {
    throw new Error(
      "GAPSENS_DEMO_PROJECT_ID is not set.\n" +
        "This guard prevents accidental seeding of the wrong Firebase project.\n" +
        "Set it to your demo project ID in scripts/.env.seed.",
    );
  }

  const actualProjectId = serviceAccount["project_id"] as string | undefined;
  if (!actualProjectId) {
    throw new Error(
      "Service account JSON does not contain a project_id field.",
    );
  }

  if (actualProjectId !== expectedProjectId) {
    throw new Error(
      `\n${"=".repeat(60)}\n` +
        "⛔  DEMO PROJECT GUARD: PROJECT ID MISMATCH\n" +
        `${"=".repeat(60)}\n` +
        `Expected project ID : ${expectedProjectId}\n` +
        `Actual project ID   : ${actualProjectId}\n\n` +
        "The seed script will NOT run against this project.\n" +
        "If this is your demo project, update GAPSENS_DEMO_PROJECT_ID in\n" +
        "scripts/.env.seed to match the actual project ID.\n" +
        `${"=".repeat(60)}\n`,
    );
  }
}

// ---------------------------------------------------------------------------
// Initialise
// ---------------------------------------------------------------------------

let _db: Firestore | null = null;
let _auth: Auth | null = null;

export function getAdminDb(): Firestore {
  if (_db) return _db;
  initAdmin();
  return _db!;
}

export function getAdminAuth(): Auth {
  if (_auth) return _auth;
  initAdmin();
  return _auth!;
}

function initAdmin(): App {
  if (getApps().length > 0) {
    const app = getApps()[0]!;
    _db = getFirestore(app);
    _auth = getAuth(app);
    return app;
  }

  const serviceAccount = resolveServiceAccount() as Record<string, unknown>;
  assertDemoProject(serviceAccount);

  console.log(
    `\n✅  Demo project guard passed: ${serviceAccount["project_id"] as string}\n`,
  );

  const app = initializeApp({ credential: cert(serviceAccount as Parameters<typeof cert>[0]) });
  _db = getFirestore(app);
  _auth = getAuth(app);
  return app;
}

// ---------------------------------------------------------------------------
// Firestore write helper (mirrors firestoreRepository.createEntity pattern)
// ---------------------------------------------------------------------------

export async function setDoc(
  collection: string,
  id: string,
  data: Record<string, unknown>,
): Promise<void> {
  await getAdminDb().collection(collection).doc(id).set(data);
}

export async function getDoc<T>(
  collection: string,
  id: string,
): Promise<T | null> {
  const snap = await getAdminDb().collection(collection).doc(id).get();
  return snap.exists ? (snap.data() as T) : null;
}

export async function deleteDoc(
  collection: string,
  id: string,
): Promise<void> {
  await getAdminDb().collection(collection).doc(id).delete();
}

export async function listDocs<T>(
  collection: string,
  field: string,
  value: unknown,
): Promise<T[]> {
  const snap = await getAdminDb()
    .collection(collection)
    .where(field, "==", value)
    .get();
  return snap.docs.map((d) => d.data() as T);
}

/** Returns all documents in a collection with IDs starting with "demo-" */
export async function listDemoDocs(
  collectionName: string,
): Promise<Array<{ id: string }>> {
  // Firestore does not support startsWith natively; list all and filter
  const snap = await getAdminDb().collection(collectionName).get();
  return snap.docs
    .filter((d) => d.id.startsWith("demo-"))
    .map((d) => ({ id: d.id }));
}

/** ISO timestamp, mirrors now() in firestoreRepository */
export const ts = (): string => new Date().toISOString();
