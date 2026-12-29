"use client";

import { quietButton } from "@/components/ui";

export const PrintButton = () => (
  <button type="button" className={quietButton} onClick={() => window.print()}>
    Print or save as PDF
  </button>
);
