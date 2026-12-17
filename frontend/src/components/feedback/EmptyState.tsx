import type { ReactNode } from "react";
import { useI18n, translateDisplay } from "../../i18n";

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  const { language } = useI18n();
  return <div className="rounded-lg border border-dashed border-slate-700 p-6 text-center"><p className="font-semibold text-slate-200">{translateDisplay(title, language)}</p><p className="mt-1 text-sm text-slate-500">{typeof children === "string" ? translateDisplay(children, language) : children}</p></div>;
}
