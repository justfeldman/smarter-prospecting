import type { ReactNode } from "react";

export function BackendNotice() {
  return (
    <Notice>
      This page cannot be loaded, because the backend is not responding. Check
      that it is running.
    </Notice>
  );
}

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
