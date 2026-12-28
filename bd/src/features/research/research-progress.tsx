"use client";

import { useRouter } from "next/navigation";
import { useEffect, useTransition } from "react";
import { research } from "@/app/actions";
import { Button } from "@/components/ui";
import { READS_WEB } from "@/lib/environment";

/** Starts research for the companies that need it, and keeps the page current while it runs. */
export function ResearchProgress({
  untouched,
  queued,
}: {
  untouched: string[];
  queued: number;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  useEffect(() => {
    if (!queued) return;
    const timer = setInterval(() => router.refresh(), 3000);
    return () => clearInterval(timer);
  }, [queued, router]);

  return (
    <div className="flex flex-wrap items-center gap-3">
      {READS_WEB && untouched.length > 0 && (
        <Button
          disabled={pending}
          onClick={() =>
            start(async () => {
              await research(untouched);
            })
          }
        >
          Research {untouched.length}{" "}
          {untouched.length === 1 ? "company" : "companies"}
        </Button>
      )}
      <p role="status" className="tabular-nums text-muted">
        {queued > 0 && `Reading websites. ${queued} to go.`}
      </p>
    </div>
  );
}
