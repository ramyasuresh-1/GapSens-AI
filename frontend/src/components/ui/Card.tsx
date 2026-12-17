import type { HTMLAttributes } from "react";

export function Card({ className = "", ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={`rounded-[10px] border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[var(--shadow)] ${className}`} {...props} />;
}
