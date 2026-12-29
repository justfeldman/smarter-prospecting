"use client";

import { Phone, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { saveCheckIn } from "@/app/check-in-actions";
import { Button, control, quietButton, textLink } from "@/components/ui";
import { followUpFor, type What } from "@/features/checkin/understand";
import { useAction } from "@/features/linkedin/editor";
import { LOGGED } from "@/features/notices/bell";
import { clockAt, mayCall } from "./hours";
import type { Task } from "./queue";
import type { Card } from "./station";

/** Time to read who is next, and to stop it. */
const COUNT = 5;
const TASKS: Task[] = ["reply", "follow", "call"];
/** These need nothing more, so one tap goes on to the next person. */
const QUICK: [What, string][] = [
  ["noAnswer", "No answer"],
  ["no", "Not interested"],
];
const TALKED: [What, string][] = [
  ["call", "We talked"],
  ["interested", "Interested"],
  ["later", "Not now"],
  ["meeting", "Meeting booked"],
];

const big =
  "inline-flex min-h-14 items-center justify-center gap-2 rounded-md bg-accent px-4 py-2 text-lg font-medium text-white hover:bg-accent-strong";
const wide = `${quietButton} h-14! whitespace-normal! text-base`;
export const telOf = (phone: string) => `tel:${phone.replace(/[^\d+]/g, "")}`;

/** Whom this can call now: a number, and working hours where they are. */
export const callable = (cards: readonly Card[], now: Date): Card[] =>
  cards.filter(
    ({ task, phone, zone }) =>
      phone && TASKS.includes(task) && mayCall(zone, now),
  );

/** Calls one person after another. The person says how each call went, and that starts the next. */
export function NextCall({
  cards,
  today,
  onEnd,
}: {
  cards: Card[];
  today: string;
  onEnd: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  // Kept here, because the list changes with every call that is saved.
  const [current, setCurrent] = useState<Card | null>(
    () => callable(cards, new Date())[0] ?? null,
  );
  const [left, setLeft] = useState(COUNT);
  const [phase, setPhase] = useState<"counting" | "waiting" | "called">(
    "counting",
  );
  const [passed, setPassed] = useState<string[]>([]);
  const [results, setResults] = useState<What[]>([]);
  const [what, setWhat] = useState<What | null>(null);
  const { pending, problem, run } = useAction();

  useEffect(() => dialog.current?.showModal(), []);
  useEffect(() => {
    if (phase !== "counting" || !current) return;
    const timer = setInterval(() => {
      // Not while the phone is locked or another app is open.
      if (document.hidden) return;
      if (left > 1) return setLeft(left - 1);
      setPhase("called");
      const link = document.createElement("a");
      link.href = telOf(current.phone!);
      link.click();
    }, 1000);
    return () => clearInterval(timer);
  }, [phase, current, left]);

  const others = () =>
    callable(cards, new Date()).filter(
      ({ companyId }) =>
        companyId !== current?.companyId && !passed.includes(companyId),
    );
  const goOn = () => {
    const [next] = others();
    if (current) setPassed([...passed, current.companyId]);
    setCurrent(next ?? null);
    setWhat(null);
    setLeft(COUNT);
    setPhase("counting");
  };
  const save = (how: What, text = "", followUp?: string | null) =>
    run(async () => {
      const answer = await saveCheckIn({
        companyId: current!.companyId,
        what: how,
        text,
        byPhone: true,
        followUp:
          followUp === undefined ? followUpFor(how, "", today) : followUp,
      });
      if (answer.error) return answer;
      window.dispatchEvent(new Event(LOGGED));
      setResults((all) => [...all, how]);
      goOn();
    });
  const talks = results.filter((how) => how !== "noAnswer").length;
  const score = `${results.length} ${results.length === 1 ? "call" : "calls"}, ${talks} ${talks === 1 ? "talk" : "talks"}`;

  return (
    <dialog
      ref={dialog}
      aria-label="Next Call"
      onClose={onEnd}
      className="m-0 h-dvh max-h-none w-full max-w-none overflow-y-auto bg-page text-ink"
    >
      <div className="mx-auto grid max-w-xl content-start gap-5 px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <div className="flex items-center justify-between gap-3">
          <p className="tabular-nums">
            <strong className="text-base font-semibold">Next Call</strong>
            <span className="ml-3 text-muted">{score}</span>
          </p>
          <button
            type="button"
            className={quietButton}
            onClick={() => dialog.current?.close()}
          >
            <X aria-hidden className="size-4" />
            End
          </button>
        </div>
        {!current ? (
          <Summary results={results} />
        ) : (
          <>
            <Who key={current.companyId} card={current} />
            {phase !== "called" ? (
              <>
                <a
                  href={telOf(current.phone!)}
                  className={big}
                  onClick={() => setPhase("called")}
                >
                  <Phone aria-hidden className="size-5" />
                  <span className="tabular-nums">Call {current.phone}</span>
                </a>
                {phase === "counting" && (
                  <p className="text-center text-base tabular-nums">
                    Calling in {left}
                  </p>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    className={wide}
                    onClick={() => {
                      setLeft(COUNT);
                      setPhase(phase === "counting" ? "waiting" : "counting");
                    }}
                  >
                    {phase === "counting" ? "Pause" : "Go on"}
                  </button>
                  <button type="button" className={wide} onClick={goOn}>
                    Skip
                  </button>
                </div>
              </>
            ) : (
              <div className="grid gap-3">
                <h3 className="text-base font-semibold">How did it go?</h3>
                <div className="grid grid-cols-2 gap-2">
                  {QUICK.map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      className={wide}
                      disabled={pending}
                      onClick={() => save(key)}
                    >
                      {label}
                    </button>
                  ))}
                  {TALKED.map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={what === key}
                      disabled={pending}
                      className={`${wide} ${what === key ? "border-accent! bg-accent-soft! text-accent-strong" : ""}`}
                      onClick={() => setWhat(key)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {what && (
                  <form
                    key={what}
                    className="grid gap-3 rounded-md bg-subtle p-3"
                    onSubmit={(event) => {
                      event.preventDefault();
                      const data = new FormData(event.currentTarget);
                      save(
                        what,
                        String(data.get("text")),
                        String(data.get("followUp")) || null,
                      );
                    }}
                  >
                    <input
                      name="text"
                      maxLength={500}
                      autoComplete="off"
                      aria-label="Note"
                      placeholder="Note, such as what they said"
                      className={control}
                    />
                    <label className="flex flex-wrap items-center gap-2">
                      {what === "meeting" ? "Meeting on" : "Come back on"}
                      <input
                        name="followUp"
                        type="date"
                        className={control}
                        defaultValue={followUpFor(what, "", today) ?? ""}
                      />
                    </label>
                    <Button
                      type="submit"
                      className="h-12! text-base"
                      disabled={pending}
                    >
                      Save and go on
                    </Button>
                  </form>
                )}
                <p
                  role={problem ? "alert" : "status"}
                  className={problem ? "text-negative" : "text-muted"}
                >
                  {problem ||
                    (pending ? "Saving" : "Your answer starts the next call.")}
                </p>
                <a
                  href={telOf(current.phone!)}
                  className={`${textLink} py-2 text-center tabular-nums`}
                >
                  Call {current.phone} again
                </a>
              </div>
            )}
          </>
        )}
      </div>
    </dialog>
  );
}

function Who({ card }: { card: Card }) {
  const { person, title, company, companyId, place, why, zone, opening } = card;
  const [now] = useState(() => new Date());
  const [last] = card.history;
  return (
    <div className="grid gap-4">
      <div>
        <h2 className="break-words text-2xl font-semibold">
          {person ?? company}
        </h2>
        <p className="break-words text-base text-muted">
          {[title, person && company, place].filter(Boolean).join(", ")}
        </p>
        <p className="text-muted">
          {zone && (
            <span className="tabular-nums">
              It is {clockAt(zone, now).time} there.{" "}
            </span>
          )}
          <Link href={`/companies/${companyId}`} className={textLink}>
            Company card
          </Link>
        </p>
      </div>
      <div className="rounded-lg border border-line bg-surface p-4">
        <h3 className="font-medium text-muted">What to say</h3>
        <p className="mt-1 whitespace-pre-line text-base leading-relaxed">
          {opening}
        </p>
      </div>
      {(last?.text || why) && (
        <p className="break-words">
          {why}
          {last?.text && ` Last time: ${last.text}`}
        </p>
      )}
    </div>
  );
}

function Summary({ results }: { results: What[] }) {
  const count = (...kinds: What[]) =>
    results.filter((how) => kinds.includes(how)).length;
  return (
    <div className="grid gap-5 py-6">
      <h2 className="text-2xl font-semibold">
        {results.length ? "That was everybody for now" : "Nobody to call now"}
      </h2>
      <dl className="grid grid-cols-2 gap-4">
        {[
          ["Calls", results.length],
          ["Talked", results.length - count("noAnswer")],
          ["Interested", count("interested", "meeting")],
          ["Meetings", count("meeting")],
        ].map(([label, value]) => (
          <div key={label}>
            <dt className="text-muted">{label}</dt>
            <dd className="text-2xl font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
