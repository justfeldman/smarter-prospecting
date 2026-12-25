import type { ReactNode } from "react";

/* 16px text on phones stops iOS zooming in when a field is focused. */
export const control =
  "h-10 w-full rounded-md border border-line bg-surface px-3 text-base text-ink sm:text-sm";

export function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="grid gap-1 text-xs text-muted">
      {label}
      {children}
    </label>
  );
}
