import { addDoc, collection, deleteDoc, doc, documentId, getDoc, getDocs, query, setDoc, updateDoc, where, type DocumentData, type QueryConstraint } from "firebase/firestore";

import { firestore, isFirebaseConfigured } from "../../config/firebase";
import type { AuditFields } from "../../types";

const requireFirestore = () => {
  if (!firestore || !isFirebaseConfigured) throw new Error("Firebase is not configured. Add frontend environment values before using cloud data.");
  return firestore;
};

export const now = (): string => new Date().toISOString();

export async function createEntity<T extends AuditFields>(collectionName: string, id: string, value: T): Promise<T> {
  await setDoc(doc(requireFirestore(), collectionName, id), value);
  return value;
}

export async function mergeEntity<T extends DocumentData>(collectionName: string, id: string, value: T): Promise<T> {
  await setDoc(doc(requireFirestore(), collectionName, id), value, { merge: true });
  return value;
}

export async function addEntity<T extends AuditFields>(collectionName: string, value: T): Promise<T> {
  await addDoc(collection(requireFirestore(), collectionName), value);
  return value;
}

export async function getEntity<T>(collectionName: string, id: string): Promise<T | null> {
  const snapshot = await getDoc(doc(requireFirestore(), collectionName, id));
  return snapshot.exists() ? snapshot.data() as T : null;
}

export async function listEntities<T>(collectionName: string, constraints: QueryConstraint[] = []): Promise<T[]> {
  const result = await getDocs(query(collection(requireFirestore(), collectionName), ...constraints));
  return result.docs.map((item) => item.data() as T);
}

export async function listEntitiesByIds<T>(collectionName: string, ids: string[], constraints: QueryConstraint[] = []): Promise<T[]> {
  const chunks = Array.from({ length: Math.ceil(ids.length / 30) }, (_, index) => ids.slice(index * 30, index * 30 + 30));
  const results = await Promise.all(chunks.map((chunk) => listEntities<T>(collectionName, [where(documentId(), "in", chunk), ...constraints])));
  return results.flat();
}

export async function listEntitiesByValues<T>(collectionName: string, field: string, values: string[], constraints: QueryConstraint[] = []): Promise<T[]> {
  const chunks = Array.from({ length: Math.ceil(values.length / 30) }, (_, index) => values.slice(index * 30, index * 30 + 30));
  const results = await Promise.all(chunks.map((chunk) => listEntities<T>(collectionName, [where(field, "in", chunk), ...constraints])));
  return results.flat();
}

export async function updateEntity(collectionName: string, id: string, value: Partial<DocumentData>): Promise<void> {
  await updateDoc(doc(requireFirestore(), collectionName, id), value);
}

export async function deleteEntity(collectionName: string, id: string): Promise<void> {
  await deleteDoc(doc(requireFirestore(), collectionName, id));
}

export { where };
