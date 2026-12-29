"use client";

import { Mic, Square } from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";
import {
  type Choice,
  type Draft,
  findCompanies,
  readCheckIn,
  saveCheckIn,
} from "@/app/check-in-actions";
import { Button, control, Panel, quietButton } from "@/components/ui";
import { LOGGED } from "@/features/notices/bell";
import { canListen, listen } from "./speech";
import { followUpFor, WHAT, WHAT_KEYS, type What } from "./understand";

type Card = Draft & { key: number; followUp: string | null };
const FAILED = "That did not work. Try again.";
/** Here they said something, and those words are what we learn from. */
const ANSWERS: What[] = [
  "call",
  "interested",
  "later",
  "meeting",
  "client",
  "no",
];
let cards = 0;

/** Say what happened, look at what was understood, save. */
export function CheckIn({ today }: { today: string }) {
  const [text, setText] = useState("");
  const [guess, setGuess] = useState("");
  const [drafts, setDrafts] = useState<Card[]>([]);
  const [message, setMessage] = useState({ text: "", isProblem: false });
  const [hasMic, setHasMic] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const stop = useRef<(() => void) | null>(null);
  const [pending, start] = useTransition();
  useEffect(() => {
    let isHere = true;
    void canListen().then((can) => isHere && setHasMic(can));
    return () => {
      isHere = false;
      stop.current?.();
    };
  }, []);

  const tell = (words: string, isProblem = false) =>
    setMessage({ text: words, isProblem });
  const talk = () => {
    if (stop.current) return stop.current();
    tell("");
    setIsListening(true);
    stop.current = listen({
      onText: (words) =>
        setText((before) => [before.trim(), words.trim()].join(" ").trim()),
      onGuess: setGuess,
      onEnd: (problem) => {
        stop.current = null;
        setIsListening(false);
        setGuess("");
        if (problem) tell(problem, true);
      },
    });
  };
  const read = () =>
    start(async () => {
      stop.current?.();
      tell("");
      try {
        const found = await readCheckIn(text);
        setDrafts(
          found.map((draft) => ({
            ...draft,
            key: ++cards,
            followUp: followUpFor(draft.what, draft.text, today),
          })),
        );
      } catch {
        tell(FAILED, true);
      }
    });
  const save = () =>
    start(async () => {
      const names = [];
      for (const draft of drafts) {
        const { error } = await saveCheckIn({
          ...draft,
          companyId: draft.companyId!,
        }).catch(() => ({ error: FAILED }));
        if (error) {
          tell(error, true);
          return;
        }
        // What is saved leaves the screen, so that trying again never saves it twice.
        setDrafts((all) => all.filter(({ key }) => key !== draft.key));
        names.push(
          draft.choices.find(({ id }) => id === draft.companyId)?.name,
        );
      }
      setText("");
      window.dispatchEvent(new Event(LOGGED));
      tell(`Saved: ${names.join(", ")}.`);
    });
  const change = (key: number, more: Partial<Card>) =>
    setDrafts((all) =>
      all.map((draft) => (draft.key === key ? { ...draft, ...more } : draft)),
    );
  const isReady = drafts.every(({ companyId }) => companyId);
  return (
    <div className="grid gap-4">
      {!drafts.length && (
        <form
          className="grid gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            read();
          }}
        >
          <textarea
            aria-label="What happened?"
            placeholder="Called Quillmont Med Spa, too expensive, try again in February. Tarrowby Gym booked a demo for Thursday."
            rows={4}
            maxLength={4000}
            className={`${control} h-auto! w-full py-3 text-base!`}
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && (event.metaKey || event.ctrlKey))
                event.currentTarget.form?.requestSubmit();
            }}
          />
          {isListening && (
            <p role="status" className="text-muted">
              {guess || "Listening. Say who it was and what happened."}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            {hasMic && (
              <button
                type="button"
                className={quietButton}
                aria-pressed={isListening}
                onClick={talk}
              >
                {isListening ? (
                  <Square aria-hidden className="size-4" />
                ) : (
                  <Mic aria-hidden className="size-4" />
                )}
                {isListening ? "Stop" : "Speak"}
              </button>
            )}
            <Button type="submit" disabled={pending || !text.trim()}>
              {pending ? "Reading" : "Next"}
            </Button>
          </div>
        </form>
      )}
      {message.text && (
        <p
          role={message.isProblem ? "alert" : "status"}
          className={message.isProblem ? "text-negative" : ""}
        >
          {message.text}
        </p>
      )}
      {drafts.length > 0 && (
        <>
          <h2 className="font-semibold">Is this right?</h2>
          {drafts.map((draft) => (
            <DraftCard
              key={draft.key}
              draft={draft}
              today={today}
              onChange={(more) => change(draft.key, more)}
              onRemove={() =>
                setDrafts((all) => all.filter(({ key }) => key !== draft.key))
              }
            />
          ))}
          <div className="flex flex-wrap items-center gap-2">
            <Button disabled={pending || !isReady} onClick={save}>
              {pending
                ? "Saving"
                : drafts.length > 1
                  ? `Save all ${drafts.length}`
                  : "Save"}
            </Button>
            <button
              type="button"
              className={quietButton}
              disabled={pending}
              onClick={() => setDrafts([])}
            >
              Change what I said
            </button>
            {!isReady && (
              <p className="text-muted">Choose the business first.</p>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function DraftCard({
  draft: { key, companyId, choices, what, followUp, text },
  today,
  onChange,
  onRemove,
}: {
  draft: Card;
  today: string;
  onChange: (more: Partial<Card>) => void;
  onRemove: () => void;
}) {
  const [isSearching, setIsSearching] = useState(!choices.length);
  const chosen = choices.find(({ id }) => id === companyId);
  const field = `${control} w-full`;
  return (
    <Panel>
      <div className="grid gap-4 p-4">
        {chosen && !isSearching ? (
          <div className="flex flex-wrap items-baseline justify-between gap-x-4">
            <p>
              <strong className="text-lg font-semibold">{chosen.name}</strong>{" "}
              <span className="text-muted">{chosen.place}</span>
            </p>
            <button
              type="button"
              className="min-h-10 text-muted underline underline-offset-4"
              onClick={() => setIsSearching(true)}
            >
              Somebody else
            </button>
          </div>
        ) : (
          <Chooser
            choices={choices}
            onChoose={(choice) => {
              onChange({
                companyId: choice.id,
                choices: [
                  choice,
                  ...choices.filter(({ id }) => id !== choice.id),
                ],
              });
              setIsSearching(false);
            }}
          />
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="grid gap-1" htmlFor={`what-${key}`}>
            What happened
            <select
              id={`what-${key}`}
              className={field}
              value={what}
              onChange={(event) => {
                const next = event.target.value as What;
                onChange({
                  what: next,
                  followUp: followUpFor(next, text, today),
                });
              }}
            >
              {WHAT_KEYS.map((name) => (
                <option key={name} value={name}>
                  {WHAT[name]}
                </option>
              ))}
            </select>
          </label>
          {what !== "no" && (
            <label className="grid gap-1" htmlFor={`date-${key}`}>
              {what === "meeting" ? "Day of the meeting" : "Go back to them on"}
              <input
                id={`date-${key}`}
                type="date"
                className={field}
                value={followUp ?? ""}
                onChange={(event) =>
                  onChange({ followUp: event.target.value || null })
                }
              />
            </label>
          )}
        </div>
        <label className="grid gap-1" htmlFor={`note-${key}`}>
          {ANSWERS.includes(what) ? "What they said" : "Note"}
          <textarea
            id={`note-${key}`}
            rows={2}
            maxLength={500}
            className={`${field} h-auto! py-2`}
            value={text}
            onChange={(event) => onChange({ text: event.target.value })}
          />
        </label>
        <button
          type="button"
          className="min-h-10 justify-self-start text-muted underline underline-offset-4"
          onClick={onRemove}
        >
          Leave this one out
        </button>
      </div>
    </Panel>
  );
}

function Chooser({
  choices,
  onChoose,
}: {
  choices: Choice[];
  onChoose: (choice: Choice) => void;
}) {
  const [name, setName] = useState("");
  const [found, setFound] = useState<Choice[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();
  const find = () =>
    start(async () => {
      setFailed(false);
      await findCompanies(name).then(setFound, () => setFailed(true));
    });
  return (
    <div className="grid gap-2">
      <p className="font-medium">Which business was it?</p>
      <div className="flex flex-wrap gap-2">
        {(found ?? choices).map((choice) => (
          <button
            key={choice.id}
            type="button"
            className={`${quietButton} h-auto! min-h-10 whitespace-normal! text-left`}
            onClick={() => onChoose(choice)}
          >
            {[choice.name, choice.place].filter(Boolean).join(", ")}
          </button>
        ))}
      </div>
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          find();
        }}
      >
        <input
          aria-label="Name of the business"
          placeholder="Name of the business"
          autoComplete="off"
          className={`${control} min-w-0 flex-1`}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <button
          type="submit"
          className={quietButton}
          disabled={pending || name.trim().length < 3}
        >
          {pending ? "Looking" : "Find"}
        </button>
      </form>
      {(failed || found?.length === 0) && (
        <p role="alert" className="text-negative">
          {failed ? FAILED : "No business with that name is in our directory."}
        </p>
      )}
    </div>
  );
}
