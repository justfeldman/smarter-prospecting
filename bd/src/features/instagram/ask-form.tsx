"use client";

import { useState, useTransition } from "react";
import { askFor, type Guess } from "@/app/instagram-actions";
import { control, quietButton } from "@/components/ui";

/** For an account the user came across: puts it at the front of the queue. */
export function AskForm() {
  const [link, setLink] = useState("");
  const [guesses, setGuesses] = useState<Guess[]>([]);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();
  const ask = (companyId?: string) =>
    start(async () => {
      const answer = await askFor(link, companyId).catch(() => ({
        error: "That did not work. Try again.",
        added: undefined,
        guesses: undefined,
      }));
      setGuesses(answer.guesses ?? []);
      setFailed(!!answer.error);
      setMessage(
        answer.error ??
          (answer.added
            ? `${answer.added} is at the front of the queue.`
            : "Whose account is it?"),
      );
      if (answer.added) setLink("");
    });
  return (
    <form
      className="mb-6 grid gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        ask();
      }}
    >
      <div className="flex flex-wrap gap-2">
        <input
          aria-label="Instagram link or @name"
          placeholder="Found one yourself? Paste its link or @name"
          autoComplete="off"
          autoCapitalize="none"
          className={`${control} min-w-0 flex-1 basis-60`}
          value={link}
          onChange={(event) => setLink(event.target.value)}
        />
        <button
          type="submit"
          className={quietButton}
          disabled={pending || !link.trim()}
        >
          {pending ? "Looking" : "Add to queue"}
        </button>
      </div>
      {message && (
        <p
          role={failed ? "alert" : "status"}
          className={failed ? "text-negative" : ""}
        >
          {message}
        </p>
      )}
      {guesses.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {guesses.map(({ id, name, place }) => (
            <button
              key={id}
              type="button"
              className={`${quietButton} h-auto! min-h-10 whitespace-normal!`}
              disabled={pending}
              onClick={() => ask(id)}
            >
              {name}, {place}
            </button>
          ))}
        </div>
      )}
    </form>
  );
}
