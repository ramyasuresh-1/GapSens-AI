import type { SyncQueueItem } from "../../types";

const DATABASE_NAME = "gapsens-ai";
const DATABASE_VERSION = 2;
const APP_CACHE_STORE = "appCache";
const SYNC_QUEUE_STORE = "syncQueue";

let databasePromise: Promise<IDBDatabase> | undefined;

export const initializeOfflineDatabase = (): Promise<IDBDatabase> => {
  if (typeof indexedDB === "undefined") {
    return Promise.reject(new Error("IndexedDB is unavailable in this environment."));
  }

  const promise = databasePromise ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB could not be opened."));
    request.onblocked = () => reject(new Error("IndexedDB upgrade is blocked by another open connection."));
    request.onsuccess = () => resolve(request.result);
    request.onupgradeneeded = () => {
      try {
        const database = request.result;
        if (!database.objectStoreNames.contains(APP_CACHE_STORE)) database.createObjectStore(APP_CACHE_STORE, { keyPath: "key" });
        if (!database.objectStoreNames.contains(SYNC_QUEUE_STORE)) database.createObjectStore(SYNC_QUEUE_STORE, { keyPath: "id", autoIncrement: true });
      } catch (error) {
        reject(error instanceof Error ? error : new Error("IndexedDB upgrade failed."));
      }
    };
  }).catch((error: unknown) => {
    databasePromise = undefined;
    throw error instanceof Error ? error : new Error("IndexedDB initialization failed.");
  });
  return promise;
};

export const openDatabase = initializeOfflineDatabase;

export async function putCache<T>(key: string, value: T): Promise<void> {
  const database = await openDatabase();
  await transaction(database, APP_CACHE_STORE, "readwrite", (store) => store.put({ key, value }));
}

export async function getCache<T>(key: string): Promise<T | undefined> {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const request = database.transaction(APP_CACHE_STORE, "readonly").objectStore(APP_CACHE_STORE).get(key);
    request.onsuccess = () => resolve((request.result as { value?: T } | undefined)?.value);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB read failed."));
  });
}

export async function deleteCache(key: string): Promise<void> {
  const database = await openDatabase();
  await transaction(database, APP_CACHE_STORE, "readwrite", (store) => store.delete(key));
}

export async function addToSyncQueue<T>(item: Omit<SyncQueueItem<T>, "id">): Promise<void> {
  const database = await openDatabase();
  await transaction(database, SYNC_QUEUE_STORE, "readwrite", (store) => store.add(item));
}

export async function listSyncQueue<T = unknown>(): Promise<Array<SyncQueueItem<T>>> {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const request = database.transaction(SYNC_QUEUE_STORE, "readonly").objectStore(SYNC_QUEUE_STORE).getAll();
    request.onsuccess = () => resolve(request.result as Array<SyncQueueItem<T>>);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB queue read failed."));
  });
}

export async function updateSyncQueueItem<T>(item: SyncQueueItem<T>): Promise<void> {
  if (item.id === undefined) throw new Error("A queued operation requires an id.");
  const database = await openDatabase();
  await transaction(database, SYNC_QUEUE_STORE, "readwrite", (store) => store.put(item));
}

export async function clearSyncQueueItem(id: number): Promise<void> {
  const database = await openDatabase();
  await transaction(database, SYNC_QUEUE_STORE, "readwrite", (store) => store.delete(id));
}

export const userCacheKey = (uid: string, entity: string, scope = "all"): string => `user:${uid}:${entity}:${scope}`;

function transaction(database: IDBDatabase, storeName: string, mode: IDBTransactionMode, operation: (store: IDBObjectStore) => IDBRequest): Promise<void> {
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(storeName, mode);
    operation(transaction.objectStore(storeName));
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("IndexedDB transaction failed."));
  });
}
