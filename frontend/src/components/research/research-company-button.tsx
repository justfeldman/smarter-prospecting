"use client";

import { useRouter, useSelectedLayoutSegment } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { errorMessage, researchApi } from "@/lib/research-api";

/** Starts research from any workspace section, then opens Live Research. */
export function ResearchCompanyButton({ slug }: { slug: string }) {
  const router = useRouter();
  const segment = useSelectedLayoutSegment();
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Live Research has its own button, next to the progress.
  if (segment === "research") return null;

  async function start() {
    setStarting(true);
    setError(null);
    try {
      await researchApi.start(slug);
      router.push(`/prospects/${slug}/research`);
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setStarting(false);
    }
  }

  return (
    <div>
      <Button onClick={start} disabled={starting}>
        Research Company
      </Button>
      {error && (
        <p role="alert" className="mt-1 max-w-64 text-xs text-negative">
          {error}
        </p>
      )}
    </div>
  );
}
