"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { checkFit } from "@/app/actions";
import { quietButton } from "@/components/ui";
import { READS_WEB } from "@/lib/environment";

const AT_ONCE = 200;

/** Scores the next companies on screen, and keeps the page current while it runs. */
export function CheckButton({
  unchecked,
  queued,
}: {
  unchecked: string[];
  queued: number;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!queued) return;
    const timer = setInterval(() => router.refresh(), 3000);
    return () => clearInterval(timer);
  }, [queued, router]);

  if (!READS_WEB)
    return (
      <p className="text-xs text-muted">
        This preview cannot read new websites. The app on your computer can.
      </p>
    );
  if (queued)
    return (
      <p role="status" className="tabular-nums text-muted">
        Checking home pages. {queued} to go.
      </p>
    );
  const next = unchecked.slice(0, AT_ONCE);
  if (!next.length) return null;
  return (
    <>
      <button
        type="button"
        className={quietButton}
        disabled={pending}
        onClick={() =>
          start(async () => {
            setFailed(false);
            await checkFit(next).catch(() => setFailed(true));
          })
        }
      >
        {next.length === 1
          ? "Check the fit of 1 more"
          : `Check the fit of the next ${next.length}`}
      </button>
      {failed && (
        <p role="alert" className="text-negative">
          The check did not start. Try again.
        </p>
      )}
    </>
  );
}
