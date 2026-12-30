"use client";

import { Search } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { choose, findProspects, type Found } from "@/app/spotlight-actions";
import { Button, control, quietButton, Source } from "@/components/ui";
import { describe } from "@/features/companies/company-table";
import { CheckButton } from "@/features/fit/check-button";
import { useAction } from "@/features/linkedin/editor";
import {
  type Need,
  NEED_KEYS,
  NEEDS,
  type Spot,
} from "@/features/spotlight/rank";
import { COUNTRIES, type Country, COUNTRY_KEYS } from "@/lib/countries";

const number = (value: number) => value.toLocaleString("en-CA");
const EXAMPLES = [
  "Med spas in Perth that advertise, owner known",
  "Online stores in Melbourne with footage",
  "Gyms in Queensland with several locations",
];
type Request = { country: Country; needs: Need[]; text: string };
const START: Request = { country: "AU", needs: [], text: "" };
// Kept while the app is open, so that looking at a company does not lose the search.
const memory: {
  request: Request;
  answer: { key: string; found: Found } | null;
} = { request: START, answer: null };
const keep = (request: Request) => Object.assign(memory, { request });
/** The next visit starts from the beginning. */
export const forgetFind = () =>
  Object.assign(memory, { request: START, answer: null });

/** Whom to contact next, and why. Somebody can ask for a kind of business in their own words. */
export function Workspace({ queued }: { queued: number }) {
  const [request, setRequest] = useState(memory.request);
  const [answer, setAnswer] = useState(memory.answer);
  const [failed, setFailed] = useState("");
  const [chosen, setChosen] = useState<string[]>([]);
  const key = JSON.stringify([request, queued]);
  useEffect(() => {
    let isCurrent = true;
    const [{ country, needs, text }] = JSON.parse(key) as [Request];
    findProspects(country, needs, text)
      .then((found) => {
        memory.answer = { key, found };
        if (isCurrent) setAnswer(memory.answer);
      })
      .catch(() => isCurrent && setFailed(key));
    return () => {
      isCurrent = false;
    };
  }, [key]);
  const ask = (change: Partial<Request>) => {
    const next = { ...request, ...change };
    keep(next);
    setRequest(next);
  };
  const found = answer?.found;
  const isFresh = answer?.key === key;
  const { needs, text } = request;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
      <form
        key={text}
        role="search"
        className="grid gap-3 rounded-lg border border-line bg-surface p-4"
        onSubmit={(event) => {
          event.preventDefault();
          const typed = new FormData(event.currentTarget).get("text");
          ask({ text: String(typed ?? "").trim() });
        }}
      >
        <label htmlFor="ask" className="font-semibold">
          Describe the businesses you want
        </label>
        <div className="flex flex-wrap gap-2">
          <input
            id="ask"
            name="text"
            type="search"
            maxLength={300}
            autoComplete="off"
            defaultValue={text}
            placeholder={EXAMPLES[0]}
            className={`${control} h-12! min-w-0 flex-[1_1_16rem] text-base!`}
          />
          <Button type="submit" className="h-12! gap-2 max-sm:w-full">
            <Search aria-hidden className="size-4" />
            Find prospects
          </Button>
        </div>
        {!text && (
          <p className="flex flex-wrap gap-x-4 text-muted">
            {EXAMPLES.slice(1).map((example) => (
              <button
                key={example}
                type="button"
                className="min-h-8 text-left underline underline-offset-4 hover:text-ink"
                onClick={() => ask({ text: example })}
              >
                {example}
              </button>
            ))}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Country"
            className={control}
            value={(isFresh && found?.country) || request.country}
            onChange={(event) =>
              ask({ country: event.target.value as Country, text: "" })
            }
          >
            {COUNTRY_KEYS.map((country) => (
              <option key={country} value={country}>
                {COUNTRIES[country].label}
              </option>
            ))}
          </select>
          <div
            role="group"
            aria-label="Must have"
            className="flex flex-wrap gap-2"
          >
            {NEED_KEYS.map((need) => (
              <button
                key={need}
                type="button"
                aria-pressed={needs.includes(need)}
                onClick={() =>
                  ask({
                    needs: needs.includes(need)
                      ? needs.filter((other) => other !== need)
                      : [...needs, need],
                  })
                }
                className={`h-10 rounded-full border px-3 font-medium ${
                  needs.includes(need)
                    ? "border-accent bg-accent-soft text-accent-strong"
                    : "border-line hover:bg-subtle"
                }`}
              >
                {NEEDS[need]}
              </button>
            ))}
          </div>
        </div>
      </form>

      {failed === key ? (
        <p role="alert" className="text-negative">
          Could not search. Change something or reload the page.
        </p>
      ) : !found || !isFresh ? (
        <p role="status" className="text-muted">
          Comparing every business that was checked.
        </p>
      ) : (
        <section className="grid grid-cols-[minmax(0,1fr)] gap-3">
          <header>
            <h2 className="text-lg font-semibold">
              {text ? "What fits best" : "Your best opportunities"}
            </h2>
            <p className="text-muted">
              {found.says.length > 0 && (
                <>
                  Understood: {found.says.join(", ")}.{" "}
                  <button
                    type="button"
                    className="underline underline-offset-4 hover:text-ink"
                    onClick={() => ask({ text: "" })}
                  >
                    Clear
                  </button>
                  <br />
                </>
              )}
              {number(found.total)}{" "}
              {found.total === 1 ? "business" : "businesses"},{" "}
              {number(found.matching)} ranked and not contacted yet
              {found.matching > found.spots.length &&
                `. These are the best ${found.spots.length}`}
              .
            </p>
            {found.notes.map((note) => (
              <p
                key={note}
                className="mt-2 rounded-md bg-notice-soft px-4 py-3 text-notice"
              >
                {note}
              </p>
            ))}
          </header>
          {found.spots.length > 0 && (
            <ol className="divide-y divide-line rounded-lg border border-line bg-surface">
              {found.spots.map((spot) => (
                <Row
                  key={spot.company.id}
                  spot={spot}
                  isChosen={chosen.includes(spot.company.id)}
                  onChosen={() => setChosen([...chosen, spot.company.id])}
                />
              ))}
            </ol>
          )}
          {!found.total ? (
            <p>
              Nothing in the list fits that. It holds online stores and brands,
              med spas, gyms and marketing agencies in Canada, Australia and
              part of the United States.
            </p>
          ) : (
            !found.spots.length && (
              <p>
                {found.uncheckedTotal
                  ? "None of these can be ranked yet, because nobody has read their websites."
                  : "All of these are taken, or none has everything you asked for. Take a wish away."}
              </p>
            )
          )}
          {found.unchecked.length > 0 && (
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-muted">
                {number(found.uncheckedTotal)} more have not been checked.
              </p>
              <CheckButton unchecked={found.unchecked} queued={queued} />
            </div>
          )}
        </section>
      )}
    </div>
  );
}

function Row({
  spot: { company, person, score, parts, has },
  isChosen,
  onChosen,
}: {
  spot: Spot;
  isChosen: boolean;
  onChosen: () => void;
}) {
  const { pending, problem, run } = useAction(onChosen);
  const news = has.includes("news")
    ? parts.find(({ url }) => url)?.reason
    : null;
  return (
    <li className="grid grid-cols-[minmax(0,1fr)] gap-x-5 gap-y-3 p-4 sm:grid-cols-[3rem_minmax(0,1fr)_auto]">
      <p className="leading-none max-sm:flex max-sm:items-baseline max-sm:gap-1.5">
        <strong className="text-2xl font-semibold tabular-nums">{score}</strong>
        <span className="block pt-1 text-xs text-muted">of 100</span>
      </p>
      <div className="min-w-0">
        <h3 className="break-words text-base font-semibold">
          <Link href={`/companies/${company.id}`} className="hover:underline">
            {company.name}
          </Link>
        </h3>
        <p className="text-muted">{describe(company)}</p>
        <p className="mt-1.5">
          {person ? (
            <>
              Ask for <strong className="font-semibold">{person.name}</strong>
              {person.title && `, ${person.title}`}
            </>
          ) : (
            "No name known yet"
          )}
        </p>
        {news && <p className="break-words">{news}</p>}
        <details className="mt-1.5">
          <summary className="cursor-pointer break-words">
            {has.map((need) => NEEDS[need]).join(", ") || "Why this score"}
          </summary>
          <ul className="mt-2 grid gap-1.5">
            {parts.map(({ label, points, max, reason, url }) => (
              <li key={label} className="flex justify-between gap-4">
                <span className="min-w-0 break-words">
                  <span className="font-medium">{label}.</span> {reason}{" "}
                  {url && <Source url={url} />}
                </span>
                <span className="shrink-0 tabular-nums text-muted">
                  {points} of {max}
                </span>
              </li>
            ))}
          </ul>
        </details>
        {problem && (
          <p role="alert" className="text-negative">
            {problem}
          </p>
        )}
      </div>
      <div className="grid content-start gap-2 max-sm:grid-cols-2">
        <Link href={`/companies/${company.id}`} className={quietButton}>
          Open
        </Link>
        <Button
          disabled={pending || isChosen}
          onClick={() => run(() => choose(company.id))}
        >
          {isChosen ? "In the pipeline" : "Add to pipeline"}
        </Button>
      </div>
    </li>
  );
}
