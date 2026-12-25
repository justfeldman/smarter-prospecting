"use client";

import { Button } from "@/components/ui/button";

export default function ErrorPage() {
  return (
    <div className="py-16 text-center">
      <h1 className="text-2xl font-semibold tracking-tight">
        This page could not be loaded
      </h1>
      <p className="mx-auto mt-1 mb-4 max-w-prose text-muted">
        The backend may not be running. Sample companies still work without it.
      </p>
      <Button onClick={() => window.location.reload()}>Try again</Button>
    </div>
  );
}
