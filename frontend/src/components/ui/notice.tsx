import type { ReactNode } from "react";

export function Notice({ children }: { children: ReactNode }) {
  return (
    <p
      role="alert"
      className="mb-5 rounded-lg bg-notice-soft px-4 py-3 text-notice"
    >
      {children}
    </p>
  );
}
