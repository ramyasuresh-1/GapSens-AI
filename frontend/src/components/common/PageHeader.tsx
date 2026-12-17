import type { ReactNode } from "react";
import { useI18n, translateDisplay } from "../../i18n";

export function PageHeader({ eyebrow, title, description, actions }: { eyebrow: string; title: string; description: string; actions?: ReactNode }) {
  const { language } = useI18n();
  return <header className="flex flex-col gap-4 border-b border-[var(--border)] pb-7 sm:flex-row sm:items-end sm:justify-between"><div><p className="text-[11px] font-bold uppercase tracking-[0.22em] text-[var(--primary)]">{translateDisplay(eyebrow, language)}</p><h1 className="mt-2 text-3xl font-bold tracking-[-0.02em] text-[var(--text)]">{translateDisplay(title, language)}</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-[var(--muted)]">{translateDisplay(description, language)}</p></div>{actions}</header>;
}
