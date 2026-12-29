"use client";

import { Check, Copy, Phone } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { saveCheckIn } from "@/app/check-in-actions";
import { linkedInStep } from "@/app/linkedin-actions";
import { Button, control, quietButton, textLink } from "@/components/ui";
import type { FitSummary, LinkedInMessage, OutreachItem } from "@/data/model";
import { followUpFor, type What } from "@/features/checkin/understand";
import { FitBadge } from "@/features/fit/fit-badge";
import { Messenger } from "@/features/instagram/messenger";
import { Found, useAction } from "@/features/linkedin/editor";
import { personUrl } from "@/features/linkedin/write";
import { LOGGED } from "@/features/notices/bell";
import { OUTREACH } from "@/features/outreach/plan";
import type { Country } from "@/lib/countries";
import { callable, NextCall, telOf } from "./next-call";
import { type Task, TASKS, type Todo } from "./queue";

export type Card = Todo & {
  company: string;
  place: string;
  fit?: FitSummary;
  person: string | null;
  title: string | null;
  phone: string | null;
  linkedin: LinkedInMessage | null;
  history: OutreachItem[];
  /** Whose clock they keep, or null when we do not know. */
  zone: string | null;
  /** The first words of a call. */
  opening: string;
};

const VIEWS = {
  all: { label: "All", tasks: Object.keys(TASKS) as Task[] },
  linkedin: { label: "LinkedIn", tasks: ["message", "accepted", "invite"] },
  calls: { label: "Calls", tasks: ["reply", "follow", "call"] },
  instagram: { label: "Instagram", tasks: [] },
} satisfies Record<string, { label: string; tasks: Task[] }>;
type View = keyof typeof VIEWS;

const OUTCOMES: [What, string][] = [
  ["noAnswer", "No answer"],
  ["call", "We talked"],
  ["interested", "Interested"],
  ["later", "Not now"],
  ["meeting", "Meeting booked"],
  ["no", "Not interested"],
];
const ANSWERS: [What, string][] = [
  ["email", "I emailed"],
  ["call", "We talked"],
  ["linkedin", "Wrote on LinkedIn"],
  ["dm", "Wrote on Instagram"],
  ["meeting", "Meeting booked"],
  ["no", "Not interested"],
];

const big =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-md bg-accent px-4 py-2 text-base font-medium text-white hover:bg-accent-strong";
const wide = `${quietButton} h-12! whitespace-normal! text-base`;
/** While the phone was in a pocket, something may have been approved. */
const LOOK_EVERY = 60_000;

/** One thing to do at a time, with everything needed to do it. */
export function Station({
  cards,
  country,
  today,
  drafts,
}: {
  cards: Card[];
  country: Country;
  today: string;
  drafts: number;
}) {
  const [view, setView] = useState<View>("all");
  const [isCalling, setIsCalling] = useState(false);
  const [skipped, setSkipped] = useState<string[]>([]);
  const router = useRouter();
  useEffect(() => {
    const look = () => {
      if (!document.hidden) router.refresh();
    };
    const timer = setInterval(look, LOOK_EVERY);
    document.addEventListener("visibilitychange", look);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", look);
    };
  }, [router]);

  const of = (key: View) =>
    cards.filter(({ task }) => (VIEWS[key].tasks as Task[]).includes(task));
  const later = (card: Card) => skipped.indexOf(card.companyId);
  const list = of(view).toSorted((a, b) => later(a) - later(b));
  const [current, ...rest] = list;
  const put = (id: string, first: boolean) =>
    setSkipped((all) => {
      const others = all.filter((other) => other !== id);
      return first
        ? [...list.map((c) => c.companyId).filter((other) => other !== id)]
        : [...others, id];
    });
  return (
    <div className="grid gap-4">
      <div role="group" aria-label="Show" className="flex flex-wrap gap-1.5">
        {(Object.keys(VIEWS) as View[]).map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={view === key}
            onClick={() => setView(key)}
            className={`h-10 rounded-full border px-2.5 font-medium ${
              view === key
                ? "border-accent bg-accent-soft text-accent-strong"
                : "border-line bg-surface"
            }`}
          >
            {VIEWS[key].label}
            {key !== "instagram" && (
              <span className="tabular-nums"> {of(key).length}</span>
            )}
          </button>
        ))}
      </div>
      {(view === "all" || view === "calls") && of("calls").length > 0 && (
        <StartCalls cards={cards} onStart={() => setIsCalling(true)} />
      )}
      {isCalling && (
        <NextCall
          cards={cards}
          today={today}
          onEnd={() => setIsCalling(false)}
        />
      )}
      {drafts > 0 && (view === "all" || view === "linkedin") && (
        <p>
          <Link href="/linkedin" className={textLink}>
            {drafts} LinkedIn {drafts === 1 ? "message waits" : "messages wait"}{" "}
            for your approval
          </Link>
        </p>
      )}
      {view === "instagram" ? (
        <Messenger key={country} country={country} isFlat />
      ) : current ? (
        <>
          <article
            key={current.companyId + current.task}
            className="grid gap-4 rounded-lg border border-line bg-surface p-4"
          >
            <Heading card={current} />
            {current.task === "invite" ||
            current.task === "message" ||
            current.task === "accepted" ? (
              <LinkedInTask card={current} message={current.linkedin!} />
            ) : (
              <CallTask card={current} today={today} />
            )}
            {current.history.length > 0 && (
              <details>
                <summary className="cursor-pointer py-1 text-muted">
                  What happened before
                </summary>
                <ul className="mt-1 grid gap-1">
                  {current.history.map(({ at, kind, text }) => (
                    <li key={at + kind} className="break-words">
                      <span className="tabular-nums text-muted">
                        {at.slice(0, 10)}
                      </span>{" "}
                      {OUTREACH[kind].done}
                      {text && <span className="text-muted">: {text}</span>}
                    </li>
                  ))}
                </ul>
              </details>
            )}
            {rest.length > 0 && (
              <button
                type="button"
                className="min-h-10 text-muted underline underline-offset-4"
                onClick={() => put(current.companyId, false)}
              >
                Skip for now
              </button>
            )}
          </article>
          {rest.length > 0 && (
            <section>
              <h2 className="mb-2 font-semibold">Next</h2>
              <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
                {rest.map((card) => (
                  <li key={card.companyId}>
                    <button
                      type="button"
                      className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left"
                      onClick={(event) => {
                        put(card.companyId, true);
                        event.currentTarget.closest("main")?.scrollTo(0, 0);
                      }}
                    >
                      <span className="min-w-0">
                        <span className="block break-words font-medium">
                          {card.person ?? card.company}
                        </span>
                        <span className="block break-words text-muted">
                          {card.person ? card.company : card.place}
                        </span>
                      </span>
                      <span className="shrink-0 text-right text-muted">
                        {TASKS[card.task].split(",")[0]}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      ) : (
        <p className="flex items-center gap-2 py-6 text-base">
          <Check aria-hidden className="size-5 text-positive" />
          Nothing left to do here.
        </p>
      )}
    </div>
  );
}

function StartCalls({
  cards,
  onStart,
}: {
  cards: Card[];
  onStart: () => void;
}) {
  // Read again with every new list, which comes at least once a minute.
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    const timer = setTimeout(() =>
      setCount(callable(cards, new Date()).length),
    );
    return () => clearTimeout(timer);
  }, [cards]);
  if (count === null) return null;
  return count ? (
    <button type="button" className={big} onClick={onStart}>
      <Phone aria-hidden className="size-5" />
      Start Next Call
    </button>
  ) : (
    <p className="text-muted">
      Next Call starts again in working hours: it is before 9, after 5 or the
      weekend where these companies are.
    </p>
  );
}

function Heading({ card }: { card: Card }) {
  const { person, title, company, companyId, place, fit, task } = card;
  return (
    <header>
      <div className="flex items-center justify-between gap-2">
        <p className="font-medium text-accent-strong">{TASKS[task]}</p>
        <FitBadge fit={fit} />
      </div>
      <h2 className="mt-1 break-words text-xl font-semibold">
        {person ?? company}
      </h2>
      <p className="break-words text-muted">
        {title && `${title}, `}
        <Link href={`/companies/${companyId}`} className={textLink}>
          {person ? company : "Company card"}
        </Link>
        {place && `, ${place}`}
      </p>
    </header>
  );
}

function LinkedInTask({
  card: { companyId, company, task, why, fit },
  message,
}: {
  card: Card;
  message: LinkedInMessage;
}) {
  const [text, setText] = useState(message.text);
  const [note, setNote] = useState("");
  const { pending, problem, run } = useAction();
  const url = personUrl(message, company);
  const firstName = message.person.split(" ")[0];
  const step = (...input: Parameters<typeof linkedInStep>) =>
    run(() => linkedInStep(...input));
  return (
    <div className="grid gap-3">
      {task === "accepted" ? (
        <>
          <p>
            {why} Look at their page: does it offer Message, or still Pending?
          </p>
          <a href={url} target="_blank" rel="noreferrer" className={big}>
            Open LinkedIn
          </a>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              className={wide}
              disabled={pending}
              onClick={() => step(companyId, "accepted")}
            >
              They accepted
            </button>
            <button
              type="button"
              className={wide}
              disabled={pending}
              onClick={() => step(companyId, "notYet")}
            >
              Not yet
            </button>
          </div>
          <button
            type="button"
            className="min-h-10 text-muted underline underline-offset-4"
            disabled={pending}
            onClick={() => step(companyId, "stop")}
          >
            Stop waiting for {firstName}
          </button>
        </>
      ) : (
        <>
          {task === "invite" && <Found angle={message.angle} fit={fit} />}
          <textarea
            aria-label={`Message to ${message.person}`}
            rows={task === "invite" ? 5 : 10}
            maxLength={task === "invite" ? 300 : 2000}
            className={`${control} h-auto! w-full py-2 text-base! leading-snug`}
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
          {/* A link, so that the phone opens the LinkedIn app from the tap itself. */}
          <a
            href={url}
            target="_blank"
            rel="noreferrer"
            className={big}
            onClick={() => {
              navigator.clipboard.writeText(text).then(
                () =>
                  setNote(
                    task === "invite"
                      ? "Copied. Tap Connect, add a note, paste and send. Then come back here."
                      : "Copied. Tap Message, paste and send. Then come back here.",
                  ),
                () => setNote("Could not copy. Select the text and copy it."),
              );
            }}
          >
            <Copy aria-hidden className="size-5" />
            {message.profileUrl
              ? "Copy and open LinkedIn"
              : `Copy and find ${firstName}`}
          </a>
          {note && <p role="status">{note}</p>}
          <button
            type="button"
            className={wide}
            disabled={pending}
            onClick={() =>
              step(companyId, task === "invite" ? "sent" : "messaged", text)
            }
          >
            <Check aria-hidden className="size-5" />I sent it
          </button>
        </>
      )}
      {problem && (
        <p role="alert" className="text-negative">
          {problem}
        </p>
      )}
    </div>
  );
}

function CallTask({
  card: { companyId, phone, task, why },
  today,
}: {
  card: Card;
  today: string;
}) {
  const [what, setWhat] = useState<What | null>(null);
  const { pending, problem, run } = useAction(() =>
    window.dispatchEvent(new Event(LOGGED)),
  );
  const choices =
    task === "call"
      ? OUTCOMES
      : task === "reply"
        ? ANSWERS
        : [...OUTCOMES, ANSWERS[0], ANSWERS[2]];
  return (
    <div className="grid gap-3">
      {why && <p className="break-words">{why}</p>}
      {phone ? (
        <a href={telOf(phone)} className={big}>
          <Phone aria-hidden className="size-5" />
          <span className="tabular-nums">Call {phone}</span>
        </a>
      ) : (
        <p className="text-muted">We have no phone number for them.</p>
      )}
      <div>
        <h3 className="mb-2 font-medium">
          {task === "reply" ? "What did you do?" : "How did it go?"}
        </h3>
        <div className="grid grid-cols-2 gap-2">
          {choices.map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={what === key}
              className={`${wide} ${what === key ? "border-accent! bg-accent-soft! text-accent-strong" : ""}`}
              onClick={() => setWhat(what === key ? null : key)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {what && (
        <form
          key={what}
          className="grid gap-3 rounded-md bg-subtle p-3"
          action={(data) =>
            run(() =>
              saveCheckIn({
                companyId,
                what,
                text: String(data.get("text") ?? ""),
                byPhone:
                  task !== "reply" && !["email", "linkedin"].includes(what),
                followUp: String(data.get("followUp") ?? "") || null,
              }),
            )
          }
        >
          <input
            name="text"
            maxLength={500}
            autoComplete="off"
            aria-label="Note"
            placeholder="Note, such as what they said"
            className={control}
          />
          {what !== "no" && (
            <label className="flex flex-wrap items-center gap-2">
              {what === "meeting" ? "Meeting on" : "Come back on"}
              <input
                name="followUp"
                type="date"
                className={control}
                defaultValue={followUpFor(what, "", today) ?? ""}
              />
            </label>
          )}
          <Button type="submit" className="h-12! text-base" disabled={pending}>
            {pending ? "Saving" : "Save"}
          </Button>
        </form>
      )}
      {problem && (
        <p role="alert" className="text-negative">
          {problem}
        </p>
      )}
    </div>
  );
}
