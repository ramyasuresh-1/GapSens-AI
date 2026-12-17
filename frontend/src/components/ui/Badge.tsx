import type { ReactNode } from "react";

export function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "success" | "warning" }) {
  const colors = { neutral: "bg-slate-800 text-slate-300", success: "bg-emerald-400/10 text-emerald-300", warning: "bg-amber-400/10 text-amber-300" };
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${colors[tone]}`}>{children}</span>;
}
