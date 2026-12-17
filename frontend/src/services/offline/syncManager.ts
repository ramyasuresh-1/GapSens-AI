import type { SyncQueueItem, SyncStatus } from "../../types";
import { addToSyncQueue, clearSyncQueueItem, listSyncQueue, updateSyncQueueItem } from "./database";

type SyncHandler = (item: SyncQueueItem) => Promise<void>;
type SyncListener = (status: SyncStatus) => void;

const handlers = new Map<string, SyncHandler>();
const listeners = new Set<SyncListener>();
let syncing = false;
let currentStatus: SyncStatus = "idle";

const publish = (status: SyncStatus) => { currentStatus = status; listeners.forEach((listener) => listener(status)); };

export const registerSyncHandler = (action: string, handler: SyncHandler): void => { handlers.set(action, handler); };
export const subscribeSyncStatus = (listener: SyncListener): (() => void) => { listeners.add(listener); listener(currentStatus); return () => listeners.delete(listener); };
export const getSyncStatus = (): SyncStatus => currentStatus;

export async function queueOfflineOperation<T>(item: Omit<SyncQueueItem<T>, "id" | "status" | "createdAt">): Promise<void> {
  await addToSyncQueue({ ...item, createdAt: new Date().toISOString(), status: "pending", attempts: 0 });
  publish("pending");
}

export async function syncPendingOperations(): Promise<void> {
  if (!navigator.onLine || syncing) return;
  syncing = true;
  try {
    const queue = await listSyncQueue();
    const pending = queue.filter((item) => item.status === "pending" || item.status === "error");
    if (!pending.length) { publish("synced"); return; }
    publish("syncing");
    for (const item of pending) {
      const handler = handlers.get(item.action);
      if (!handler) continue;
      const next = { ...item, status: "syncing" as const, attempts: (item.attempts ?? 0) + 1 };
      await updateSyncQueueItem(next);
      try {
        await handler(next);
        if (next.id !== undefined) await clearSyncQueueItem(next.id);
      } catch (reason) {
        await updateSyncQueueItem({ ...next, status: "error", lastError: reason instanceof Error ? reason.message : "Synchronization failed." });
        publish("error");
      }
    }
    if (currentStatus !== "error") publish("synced");
  } finally {
    syncing = false;
  }
}

export function startOfflineSync(): () => void {
  const onOnline = () => void syncPendingOperations();
  window.addEventListener("online", onOnline);
  if (navigator.onLine) void syncPendingOperations();
  return () => window.removeEventListener("online", onOnline);
}