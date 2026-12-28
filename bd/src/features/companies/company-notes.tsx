"use client";

import { useState, useTransition } from "react";
import { saveNotes } from "@/app/actions";
import { quietButton } from "@/components/ui";

export function CompanyNotes({
  companyId,
  notes,
}: {
  companyId: string;
  notes: string;
}) {
  const [text, setText] = useState(notes);
  const [saved, setSaved] = useState(notes);
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();
  return (
    <section>
      <h3 className="font-semibold">
        <label htmlFor="company-notes">Your notes</label>
      </h3>
      <textarea
        id="company-notes"
        rows={4}
        maxLength={10_000}
        value={text}
        onChange={(event) => setText(event.target.value)}
        className="mt-1 w-full rounded-md border border-line bg-surface p-3 text-base sm:text-sm"
      />
      {text !== saved && (
        <button
          type="button"
          className={quietButton}
          disabled={pending}
          onClick={() =>
            start(async () => {
              try {
                await saveNotes(companyId, text);
                setSaved(text);
                setFailed(false);
              } catch {
                setFailed(true);
              }
            })
          }
        >
          Save notes
        </button>
      )}
      {failed && (
        <p role="alert" className="text-negative">
          Your notes were not saved. Try again.
        </p>
      )}
    </section>
  );
}
