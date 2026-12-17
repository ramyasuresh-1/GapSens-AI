import { Badge } from "../ui/Badge";
import type { SyncStatus } from "../../types";

export function SyncStatusIndicator({ status = "idle" }: { status?: SyncStatus }) {
  return <Badge tone={status === "error" ? "warning" : status === "idle" ? "neutral" : "success"}>Sync: {status}</Badge>;
}
