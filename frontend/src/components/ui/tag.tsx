import type { ReactNode } from "react";

const TONES = {
  neutral: "bg-subtle text-ink",
  accent: "bg-accent-soft text-accent-strong",
  notice: "bg-notice-soft text-notice",
};

export function Tag({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: keyof typeof TONES;
}) {
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded px-2 py-0.5 text-xs font-medium ${TONES[tone]}`}
    >
      {children}
    </span>
  );
}
