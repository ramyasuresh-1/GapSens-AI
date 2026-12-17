export type NetworkStatus = "online" | "offline";
export type SyncStatus = "idle" | "pending" | "syncing" | "error" | "synced" | "conflict";

export interface ApiResponse<T> {
  data: T;
  message?: string;
}

export interface ApiError {
  status: number;
  message: string;
  details?: unknown;
}

export interface SyncQueueItem<T = unknown> {
  id?: number;
  action: string;
  entityType?: string;
  entityId?: string;
  userUid?: string;
  payload: T;
  createdAt: string;
  status: SyncStatus;
  attempts?: number;
  lastError?: string;
}
