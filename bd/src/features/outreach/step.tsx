"use client";

import Link from "next/link";
import type { ReactNode } from "react";

const cell =
  "block h-full w-full bg-surface px-4 py-3 text-left hover:bg-subtle";

/** A step that opens the page where it is done, or moves down to a part of this one. */
export function Step({ to, children }: { to: string; children: ReactNode }) {
  return to.startsWith("#") ? (
    <button
      type="button"
      className={cell}
      onClick={() => {
        const part = document.getElementById(to.slice(1));
        part?.scrollIntoView({ block: "start" });
        part?.focus({ preventScroll: true });
      }}
    >
      {children}
    </button>
  ) : (
    <Link href={to} className={cell}>
      {children}
    </Link>
  );
}
