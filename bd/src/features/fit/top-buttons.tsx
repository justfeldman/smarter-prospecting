"use client";

import { Star } from "lucide-react";
import { useState, useTransition } from "react";
import { setTop, suggestTop } from "@/app/actions";
import { Button, quietButton } from "@/components/ui";
import { TOP_TARGET } from "@/data/model";

export function SuggestTopButton({ listId }: { listId: string }) {
  const [pending, start] = useTransition();
  return (
    <Button
      disabled={pending}
      onClick={() => start(() => suggestTop(listId).catch(() => {}))}
    >
      Fill the top {TOP_TARGET} by score
    </Button>
  );
}

export function TopToggle({
  listId,
  companyId,
  name,
  isTop,
  blocked,
}: {
  listId: string;
  companyId: string;
  name: string;
  isTop: boolean;
  /** Why it cannot be chosen. */
  blocked: string | null;
}) {
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);
  const reason = isTop ? null : blocked;
  return (
    <button
      type="button"
      aria-pressed={isTop}
      aria-label={`${name} in the top ${TOP_TARGET}`}
      title={
        failed
          ? "That was not saved. Try again."
          : (reason ??
            (isTop
              ? `Take out of the top ${TOP_TARGET}`
              : `Put in the top ${TOP_TARGET}`))
      }
      disabled={pending || !!reason}
      onClick={() =>
        start(async () => {
          setFailed(false);
          await setTop(listId, companyId, !isTop).catch(() => setFailed(true));
        })
      }
      className={`${quietButton} w-10 px-0! ${isTop ? "border-accent! text-accent-strong" : "text-muted"}`}
    >
      <Star
        aria-hidden
        className={`size-4 ${isTop ? "fill-current" : reason ? "opacity-30" : ""}`}
      />
    </button>
  );
}
