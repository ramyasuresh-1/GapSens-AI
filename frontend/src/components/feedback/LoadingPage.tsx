import { LoadingSpinner } from "./LoadingSpinner";
import { useI18n } from "../../i18n";

export function LoadingPage() {
  const { t } = useI18n();
  return <main className="grid min-h-screen place-items-center bg-slate-950 text-slate-200"><div><LoadingSpinner /><p className="mt-3 text-center text-sm">{t("common.loading")}</p></div></main>;
}
