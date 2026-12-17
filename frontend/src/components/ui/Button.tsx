import type { ButtonHTMLAttributes } from "react";

export function Button({ className = "", ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button className={`rounded-[8px] bg-[var(--primary)] px-4 py-2 text-sm font-bold text-[#07111f] transition hover:bg-[#75d6e3] focus:outline-none focus:ring-2 focus:ring-[var(--primary)] ${className}`} {...props} />;
}
