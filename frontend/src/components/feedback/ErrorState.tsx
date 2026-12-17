import type { ReactNode } from "react";
import { translateDisplay, useI18n } from "../../i18n";

export function ErrorState({ children = "Something went wrong." }: { children?: ReactNode }) {
  const { language } = useI18n();
  return <div className="rounded-lg border border-rose-400/30 bg-rose-400/10 p-4 text-sm text-rose-200" role="alert">{typeof children === "string" ? translateDisplay(children, language) : children}</div>;
}
