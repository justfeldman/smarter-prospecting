"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { type Checked, saveCheckup } from "@/app/instagram-actions";
import { Button, control, quietButton, textLink } from "@/components/ui";
import type {
  Answers,
  Company,
  FitSummary,
  InstagramReview,
} from "@/data/model";
import { FitBadge } from "@/features/fit/fit-badge";
import { adLibraryUrl } from "@/features/fit/links";
import { SEGMENTS } from "@/lib/segments";
import { accountUrl, LAST_POSTS, readingOf, VERDICTS } from "./queue";

export type Item = {
  company: Company;
  account: string;
  fit?: FitSummary;
  answers: Answers;
  review: InstagramReview | null;
};

/** One account at a time, with the next ones below it. */
export function Checkup({ items }: { items: Item[] }) {
  const [skipped, setSkipped] = useState<string[]>([]);
  const [chosen, setChosen] = useState<string | null>(null);
  const waiting = items.filter(({ company }) => !skipped.includes(company.id));
  const current =
    items.find(({ company }) => company.id === chosen) ??
    waiting[0] ??
    items[0];
  if (!current) return null;
  const { id } = current.company;
  const next = waiting.filter(({ company }) => company.id !== id);
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <Account
        key={id}
        item={current}
        onDone={() => setChosen(null)}
        onSkip={() => {
          setSkipped([...skipped.filter((other) => other !== id), id]);
          setChosen(null);
        }}
      />
      <section>
        <h2 className="mb-2 font-semibold">Next up</h2>
        <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
          {next.slice(0, 10).map(({ company, account, fit, review }) => (
            <li key={company.id}>
              <button
                type="button"
                className="flex w-full items-start justify-between gap-3 px-4 py-2.5 text-left -outline-offset-2 hover:bg-subtle"
                onClick={() => {
                  setChosen(company.id);
                  scrollTo({ top: 0 });
                }}
              >
                <span className="min-w-0">
                  <span className="block break-words font-medium">
                    @{account}
                  </span>
                  <span className="block break-words text-muted">
                    {company.name}
                    {review && ". You asked for this one"}
                  </span>
                </span>
                <FitBadge fit={fit} />
              </button>
            </li>
          ))}
          {!next.length && (
            <li className="px-4 py-3 text-muted">Nothing after this one.</li>
          )}
        </ul>
      </section>
    </div>
  );
}

function Account({
  item: { company, account, fit, answers, review },
  onDone,
  onSkip,
}: {
  item: Item;
  onDone: () => void;
  onSkip: () => void;
}) {
  const [followers, setFollowers] = useState(String(review?.followers ?? ""));
  const [lastPost, setLastPost] = useState(review?.lastPost ?? null);
  const [footage, setFootage] = useState(answers.footage ?? null);
  const [ads, setAds] = useState(answers.ads ?? null);
  const [note, setNote] = useState(review?.note ?? "");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const count = countOf(followers);
  const reading = readingOf(
    { followers: count ?? null, lastPost },
    !!fit?.adTag,
  );
  const save = (verdict: Checked["verdict"]) =>
    start(async () => {
      setError("");
      const result = await saveCheckup(company.id, {
        account,
        followers: count ?? null,
        lastPost,
        note,
        verdict,
        answers: { ads: ads ?? undefined, footage: footage ?? undefined },
      }).catch(() => ({ error: "That was not saved. Try again." }));
      if (result.error) setError(result.error);
      else onDone();
    });
  return (
    <section
      aria-label={`@${account}`}
      className="grid min-w-0 gap-4 rounded-lg border border-line bg-surface p-4 sm:p-5"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="break-words text-xl font-semibold">@{account}</h2>
          <p className="break-words">
            <Link href={`/companies/${company.id}`} className={textLink}>
              {company.name}
            </Link>
          </p>
          <p className="text-muted">
            {[SEGMENTS[company.segment].label, company.city, company.province]
              .filter(Boolean)
              .join(", ")}
            {fit?.adTag && ". Ad tag on their website"}
          </p>
        </div>
        <FitBadge fit={fit} />
      </div>
      <div className="flex flex-wrap gap-2">
        <a
          href={accountUrl(account)}
          target="_blank"
          rel="noreferrer"
          className="inline-flex h-11 flex-1 items-center justify-center rounded-md bg-accent px-4 font-medium text-white hover:bg-accent-strong"
        >
          Open on Instagram
        </a>
        <a
          href={adLibraryUrl(company)}
          target="_blank"
          rel="noreferrer"
          className={`${quietButton} h-11! flex-1`}
        >
          See their ads
        </a>
      </div>
      <label className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium">Followers</span>
        <input
          inputMode="decimal"
          autoComplete="off"
          placeholder="Such as 850 or 12.5k"
          className={`${control} w-48`}
          value={followers}
          onChange={(event) => setFollowers(event.target.value)}
        />
      </label>
      {count === undefined && (
        <p role="alert" className="text-negative">
          Write a number, such as 850 or 12.5k.
        </p>
      )}
      <Choice
        label="Last post"
        options={LAST_POSTS}
        value={lastPost}
        onChange={setLastPost}
      />
      <Choice
        label="Footage we could reuse?"
        options={YES_NO}
        value={footage}
        onChange={setFootage}
      />
      <Choice
        label="Ads running now?"
        options={YES_NO}
        value={ads}
        onChange={setAds}
      />
      <input
        aria-label="Note"
        placeholder="Note, such as what their videos look like"
        maxLength={500}
        autoComplete="off"
        className={control}
        value={note}
        onChange={(event) => setNote(event.target.value)}
      />
      {reading && (
        <p className="rounded-md bg-accent-soft px-4 py-3">
          <strong className="font-semibold">Our reading: </strong>
          {reading}
        </p>
      )}
      <div>
        <p className="mb-2 font-medium">Save as</p>
        <div className="flex flex-wrap gap-2">
          <Button
            disabled={pending || count === undefined}
            onClick={() => save("good")}
          >
            {VERDICTS.good}
          </Button>
          {(["maybe", "no"] as const).map((verdict) => (
            <button
              key={verdict}
              type="button"
              className={quietButton}
              disabled={pending || count === undefined}
              onClick={() => save(verdict)}
            >
              {VERDICTS[verdict]}
            </button>
          ))}
          <button
            type="button"
            className="ml-auto h-10 px-2 text-muted underline underline-offset-4 hover:text-ink"
            onClick={onSkip}
          >
            Skip for now
          </button>
        </div>
      </div>
      {error && (
        <p role="alert" className="text-negative">
          {error}
        </p>
      )}
    </section>
  );
}

const YES_NO = { yes: "Yes", no: "No" } as const;

/** "12.5k" as 12500, null for nothing, undefined for something else. */
function countOf(text: string): number | null | undefined {
  const clean = text.trim().toLowerCase().replaceAll(",", "");
  if (!clean) return null;
  const [, number, unit] = /^(\d+(?:\.\d+)?)\s*([km]?)$/.exec(clean) ?? [];
  if (!number) return undefined;
  return Math.round(
    Number(number) * (unit === "k" ? 1000 : unit === "m" ? 1_000_000 : 1),
  );
}

function Choice<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: Record<T, string>;
  value: T | null;
  onChange: (value: T | null) => void;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="flex flex-wrap items-center justify-between gap-2"
    >
      <span className="font-medium">{label}</span>
      <span className="flex flex-wrap gap-1.5">
        {(Object.entries(options) as [T, string][]).map(([key, text]) => (
          <button
            key={key}
            type="button"
            aria-pressed={value === key}
            // Pressing the chosen answer again takes it back.
            onClick={() => onChange(value === key ? null : key)}
            className={`h-10 rounded-md border px-3 font-medium ${
              value === key
                ? "border-accent bg-accent text-white"
                : "border-line bg-surface hover:bg-subtle"
            }`}
          >
            {text}
          </button>
        ))}
      </span>
    </div>
  );
}
