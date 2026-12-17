import { useNetworkStatus } from "../../hooks/useNetworkStatus";
import { useSyncStatus } from "../../hooks/useSyncStatus";
import { useI18n } from "../../i18n";

export function OfflineIndicator() {
  const { isOnline } = useNetworkStatus();
  const syncStatus = useSyncStatus();
  const { t } = useI18n();
  const label = !isOnline ? t("offline.offline") : syncStatus === "syncing" ? t("offline.syncing") : syncStatus === "error" ? t("offline.syncFailed") : syncStatus === "synced" ? t("offline.synced") : syncStatus === "pending" ? t("offline.pending") : t("offline.online");
  return <div className={`fixed bottom-4 right-4 z-20 rounded-full px-3 py-1.5 text-xs font-bold shadow-lg ${!isOnline || syncStatus === "error" ? "bg-amber-300 text-amber-950" : "bg-emerald-400 text-emerald-950"}`} aria-live="polite">{label}</div>;
}
