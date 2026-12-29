"use client";

import { ChevronDown, MessageCircle } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import {
  loadMessages,
  type Messages,
  messageSent,
} from "@/app/message-actions";
import { control, quietButton, textLink } from "@/components/ui";
import { FitBadge } from "@/features/fit/fit-badge";
import type { Country } from "@/lib/countries";
import { chatUrl, MESSAGES_PER_DAY } from "./messages";
import { accountUrl } from "./queue";

/** Floats over the map: the next Instagram account to write to, with the message ready to copy. */
export function Messenger({
  country,
  isFlat = false,
}: {
  country: Country;
  /** Part of a page, and not floating over the map. */
  isFlat?: boolean;
}) {
  // Null until the user chooses: open beside a wide map, closed on a phone.
  const [isOpen, setIsOpen] = useState<boolean | null>(isFlat || null);
  const [loaded, setLoaded] = useState<Messages | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let isCurrent = true;
    loadMessages(country)
      .then((result) => isCurrent && setLoaded(result))
      .catch(() => isCurrent && setFailed(true));
    return () => {
      isCurrent = false;
    };
  }, [country, attempt]);
  const [current, ...rest] = loaded?.messages ?? [];
  const move = (isSent: boolean) =>
    setLoaded(
      (before) =>
        before && {
          ...before,
          messages: isSent ? rest : [...rest, current],
          sentToday: before.sentToday + Number(isSent),
        },
    );
  const sent = loaded?.sentToday ?? 0;
  return (
    <section
      aria-label="Instagram messages"
      className={`flex flex-col rounded-lg border border-line bg-surface ${
        isFlat
          ? ""
          : `absolute bottom-10 right-3 z-10 max-h-[calc(100%-7.5rem)] ${
              isOpen
                ? "w-80 max-w-[calc(100%-1.5rem)]"
                : isOpen === null
                  ? "lg:w-80"
                  : ""
            }`
      }`}
    >
      <button
        type="button"
        aria-expanded={!!isOpen}
        onClick={(event) =>
          setIsOpen(
            isOpen === null
              ? !event.currentTarget.nextElementSibling?.checkVisibility()
              : !isOpen,
          )
        }
        className="flex h-11 shrink-0 items-center gap-2 px-3 font-semibold"
      >
        <MessageCircle aria-hidden className="size-4 text-accent-strong" />
        Instagram messages
        {loaded && (
          <span className="ml-auto font-normal tabular-nums text-muted">
            {sent} of {MESSAGES_PER_DAY}
            <span className="sr-only"> sent today</span>
          </span>
        )}
        <ChevronDown
          aria-hidden
          className={`size-4 shrink-0 ${isOpen === false ? "rotate-180" : isOpen === null ? "max-lg:rotate-180" : ""}`}
        />
      </button>
      <div
        className={`min-h-0 overflow-y-auto border-t border-line p-3 ${
          isOpen ? "" : isOpen === null ? "max-lg:hidden" : "hidden"
        }`}
      >
        {failed ? (
          <button
            type="button"
            className={quietButton}
            onClick={() => {
              setFailed(false);
              setAttempt(attempt + 1);
            }}
          >
            Could not load. Try again
          </button>
        ) : !loaded ? (
          <p role="status" className="text-muted">
            Choosing whom to write to.
          </p>
        ) : sent >= MESSAGES_PER_DAY ? (
          <p>
            {sent} sent today. Go on tomorrow: Instagram blocks accounts that
            write to too many strangers.
          </p>
        ) : !current ? (
          <p>No accounts are waiting in this country.</p>
        ) : (
          <>
            <MessageCard
              key={current.companyId}
              message={current}
              hasSender={loaded.hasSender}
              onSent={() => move(true)}
              onSkip={() => move(false)}
            />
            {rest.length > 0 && (
              <details className="mt-3 border-t border-line pt-1">
                <summary className="cursor-pointer py-2 text-muted">
                  Next {rest.length}
                </summary>
                <ul>
                  {rest.map((message) => (
                    <li key={message.companyId}>
                      <button
                        type="button"
                        className="w-full py-1.5 text-left hover:underline"
                        onClick={(event) => {
                          event.currentTarget.closest("details")!.open = false;
                          setLoaded({
                            ...loaded,
                            messages: [
                              message,
                              ...loaded.messages.filter((m) => m !== message),
                            ],
                          });
                        }}
                      >
                        {message.company}
                        <span className="block break-words text-muted">
                          @{message.account}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </>
        )}
      </div>
    </section>
  );
}

function MessageCard({
  message: { companyId, company, place, account, fit, text, ...message },
  hasSender,
  onSent,
  onSkip,
}: {
  message: Messages["messages"][number];
  hasSender: boolean;
  onSent: () => void;
  onSkip: () => void;
}) {
  const [draft, setDraft] = useState(text);
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();
  return (
    <div className="grid gap-3">
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0">
          <Link
            href={`/companies/${companyId}`}
            className="font-semibold hover:underline"
          >
            {company}
          </Link>
          <span className="block break-words text-muted">
            <a
              href={accountUrl(account)}
              target="_blank"
              rel="noreferrer"
              className={textLink}
            >
              @{account}
            </a>
            {place && `, ${place}`}
          </span>
          {(message.isReminder || message.isGoodLead) && (
            <span className="block">
              {message.isReminder ? "Reminder, no answer yet" : "Good lead"}
            </span>
          )}
        </p>
        <FitBadge fit={fit} />
      </div>
      <textarea
        aria-label="Message"
        rows={7}
        maxLength={1000}
        className={`${control} h-auto! w-full py-2 leading-snug`}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
      />
      {!hasSender && (
        <p className="text-muted">
          Fill in{" "}
          <Link href="/email" className={textLink}>
            About you
          </Link>{" "}
          and it says who you are.
        </p>
      )}
      {/* A link, so that the browser opens it from the click itself. */}
      <a
        href={chatUrl(account)}
        target="_blank"
        rel="noreferrer"
        className="inline-flex h-10 items-center justify-center rounded-md bg-accent px-4 font-medium text-white hover:bg-accent-strong"
        onClick={() => {
          navigator.clipboard.writeText(draft).then(
            () => setNote("Copied. Paste it in the chat, then come back here."),
            () => setNote("Could not copy. Select the text and copy it."),
          );
        }}
      >
        Copy and open chat
      </a>
      {note && <p role="status">{note}</p>}
      <div className="flex gap-2">
        <button
          type="button"
          className={`${quietButton} flex-1`}
          disabled={pending}
          onClick={() =>
            start(async () => {
              try {
                await messageSent(companyId, draft);
                onSent();
              } catch {
                setNote("That was not saved. Try again.");
              }
            })
          }
        >
          I sent it
        </button>
        <button
          type="button"
          className={`${quietButton} flex-1`}
          disabled={pending}
          onClick={onSkip}
        >
          Skip
        </button>
      </div>
    </div>
  );
}
