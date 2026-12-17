import { useEffect, useState } from "react";
import type { SyncStatus } from "../types";
import { getSyncStatus, subscribeSyncStatus } from "../services/offline/syncManager";

export function useSyncStatus(): SyncStatus {
  const [status, setStatus] = useState<SyncStatus>(getSyncStatus);
  useEffect(() => subscribeSyncStatus(setStatus), []);
  return status;
}