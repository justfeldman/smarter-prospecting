"use client";

import { useState, useTransition } from "react";
import { keepPerson, lookForPeople } from "@/app/connection-actions";
import { quietButton, Source } from "@/components/ui";
import type { FoundPerson } from "@/features/connections/services";

/** Asks the user's Hunter and Apollo who runs this company. */
export function FindPeople({
  companyId,
  onChange,
}: {
  companyId: string;
  onChange: () => void;
}) {
  const [pending, start] = useTransition();
  const [people, setPeople] = useState<FoundPerson[] | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = (work: () => Promise<{ error?: string }>) =>
    start(async () => {
      setSaid(null);
      setError(null);
      try {
        setError((await work()).error ?? null);
      } catch {
        setError("That did not work. Try again.");
      }
    });
  return (
    <div className="mt-2 border-t border-line pt-3">
      <button
        type="button"
        className={quietButton}
        disabled={pending}
        onClick={() =>
          run(async () => {
            const result = await lookForPeople(companyId);
            setPeople(result.people ?? null);
            return result;
          })
        }
      >
        {pending ? "Asking" : "Find people with Hunter or Apollo"}
      </button>
      {people && !people.length && (
        <p role="status" className="mt-2 text-muted">
          They know nobody at this company.
        </p>
      )}
      <ul className="divide-y divide-line">
        {people?.map((person, index) => (
          <li
            key={index}
            className="flex items-start justify-between gap-3 py-2.5"
          >
            <div className="min-w-0 break-words">
              <strong className="font-medium">{person.name}</strong>
              {person.title && (
                <span className="text-muted">, {person.title}</span>
              )}
              {person.email && <p>{person.email}</p>}
              <p className="text-xs text-muted">
                {person.page ? (
                  <Source url={person.page} />
                ) : person.email ? (
                  "Worked out by Hunter. No public page shows it."
                ) : (
                  "From Apollo. The full name uses credits."
                )}
              </p>
            </div>
            <button
              type="button"
              className={quietButton}
              disabled={pending}
              aria-label={`Keep ${person.name}`}
              onClick={() =>
                run(async () => {
                  const result = await keepPerson(companyId, person);
                  if (result.note) {
                    setSaid(result.note);
                    setPeople(people.filter((p) => p !== person));
                    onChange();
                  }
                  return result;
                })
              }
            >
              Keep
            </button>
          </li>
        ))}
      </ul>
      {said && (
        <p role="status" className="mt-2">
          {said}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-2 text-negative">
          {error}
        </p>
      )}
    </div>
  );
}
