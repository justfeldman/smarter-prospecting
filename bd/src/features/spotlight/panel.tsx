"use client";

import { ChevronDown, ChevronLeft, ChevronRight, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { addToToday } from "@/app/actions";
import { addToRoad } from "@/app/near-actions";
import { loadSpotlight } from "@/app/spotlight-actions";
import { Button, quietButton, Source } from "@/components/ui";
import { useAction } from "@/features/linkedin/editor";
import type { Country } from "@/lib/countries";
import { type Need, NEED_KEYS, NEEDS, type Spot } from "./rank";

type Loaded = { key: string; spots: Spot[]; matching: number };

/** Floats over the map on a computer: the most interesting business to look at now, and why. */
export function Spotlight({
  country,
  isOpen,
  onToggle,
  onShow,
}: {
  country: Country;
  isOpen: boolean;
  onToggle: () => void;
  onShow: (id: string) => void;
}) {
  const [needs, setNeeds] = useState<Need[]>([]);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState("");
  const [at, setAt] = useState(0);
  const key = [country, ...needs].join();
  useEffect(() => {
    let isCurrent = true;
    const [from, ...wanted] = key.split(",") as [Country, ...Need[]];
    loadSpotlight(from, wanted)
      .then((result) => {
        if (!isCurrent) return;
        setLoaded({ key, ...result });
        setAt(0);
      })
      .catch(() => isCurrent && setFailed(key));
    return () => {
      isCurrent = false;
    };
  }, [key]);
  const isFresh = loaded?.key === key;
  const spots = loaded?.spots ?? [];
  const spot = spots[at];
  return (
    <section
      aria-label="Spotlight"
      className={`pointer-events-auto hidden w-full flex-col rounded-lg border border-line bg-surface lg:flex ${isOpen ? "min-h-0" : "shrink-0"}`}
    >
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={onToggle}
        className="flex h-11 shrink-0 items-center gap-2 px-3 font-semibold"
      >
        <Sparkles aria-hidden className="size-4 text-accent-strong" />
        Spotlight
        {isFresh && (
          <span className="ml-auto font-normal tabular-nums text-muted">
            {loaded.matching.toLocaleString("en-CA")}{" "}
            {loaded.matching === 1 ? "match" : "matches"}
          </span>
        )}
        <ChevronDown
          aria-hidden
          className={`size-4 shrink-0 ${isFresh ? "" : "ml-auto"} ${isOpen ? "" : "rotate-180"}`}
        />
      </button>
      {isOpen && (
        <div className="grid min-h-0 gap-3 overflow-y-auto border-t border-line p-3">
          <div
            role="group"
            aria-label="Must have"
            className="flex flex-wrap gap-1.5"
          >
            {NEED_KEYS.map((need) => (
              <button
                key={need}
                type="button"
                aria-pressed={needs.includes(need)}
                onClick={() =>
                  setNeeds(
                    needs.includes(need)
                      ? needs.filter((other) => other !== need)
                      : [...needs, need],
                  )
                }
                className={`h-8 rounded-full border px-2.5 text-xs font-medium ${
                  needs.includes(need)
                    ? "border-accent bg-accent-soft text-accent-strong"
                    : "border-line hover:bg-subtle"
                }`}
              >
                {NEEDS[need]}
              </button>
            ))}
          </div>
          {failed === key ? (
            <p role="alert" className="text-negative">
              Could not load. Change a choice or reload the page.
            </p>
          ) : !isFresh ? (
            <p role="status" className="text-muted">
              Comparing every business that was checked.
            </p>
          ) : !spot ? (
            <p>
              {needs.length
                ? "Nothing matches all of these. Take one away."
                : "Nothing to show yet. Check the fit of some businesses first."}
            </p>
          ) : (
            <>
              <Card key={spot.company.id} spot={spot} onShow={onShow} />
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  aria-label="Previous"
                  className={quietButton}
                  disabled={!at}
                  onClick={() => setAt(at - 1)}
                >
                  <ChevronLeft aria-hidden className="size-4" />
                </button>
                <span className="tabular-nums text-muted">
                  {at + 1} of the best {spots.length}
                </span>
                <button
                  type="button"
                  aria-label="Next"
                  className={quietButton}
                  disabled={at === spots.length - 1}
                  onClick={() => setAt(at + 1)}
                >
                  <ChevronRight aria-hidden className="size-4" />
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}

function Card({ spot, onShow }: { spot: Spot; onShow: (id: string) => void }) {
  const { company, score, parts } = spot;
  const [added, setAdded] = useState<string[]>([]);
  const { pending, problem, run } = useAction();
  const add = (where: string, work: () => Promise<unknown>) =>
    run(async () => {
      await work();
      setAdded((all) => [...all, where]);
    });
  // The strongest reasons first. The rest is one click away.
  const reasons = parts
    .filter(({ points, max }) => points > max / 2)
    .toSorted((a, b) => b.points - a.points);
  return (
    <article className="grid gap-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="break-words text-base font-semibold">
            {company.name}
          </h3>
          <p className="text-muted">
            {[company.city, company.province].filter(Boolean).join(", ")}
          </p>
        </div>
        <p className="shrink-0 text-right leading-none">
          <strong className="text-2xl font-semibold tabular-nums">
            {score}
          </strong>
          <span className="block pt-1 text-xs text-muted">of 100</span>
        </p>
      </div>
      <ul className="grid gap-2">
        {reasons.map(({ label, reason, url }) => (
          <li key={label} className="break-words">
            <span className="font-medium">{label}.</span> {reason}{" "}
            {url && <Source url={url} />}
          </li>
        ))}
      </ul>
      <details>
        <summary className="cursor-pointer text-muted">
          How it is scored
        </summary>
        <dl className="mt-2 grid grid-cols-[1fr_auto] gap-x-3 gap-y-1.5">
          {parts.map(({ label, points, max, reason }) => (
            <div key={label} className="col-span-2 grid grid-cols-subgrid">
              <dt>
                {label}
                {!reasons.some((shown) => shown.label === label) && (
                  <span className="block text-xs text-muted">{reason}</span>
                )}
              </dt>
              <dd className="tabular-nums">
                {points} of {max}
              </dd>
            </div>
          ))}
        </dl>
      </details>
      <Button onClick={() => onShow(company.id)}>Open</Button>
      <div className="grid grid-cols-2 gap-2">
        {[
          ["Today", () => addToToday([company.id])] as const,
          ["On the road", () => addToRoad(company.id)] as const,
        ].map(([where, work]) => (
          <button
            key={where}
            type="button"
            className={quietButton}
            disabled={pending || added.includes(where)}
            onClick={() => add(where, work)}
          >
            {added.includes(where) ? `Added to ${where}` : `Add to ${where}`}
          </button>
        ))}
      </div>
      {problem && (
        <p role="alert" className="text-negative">
          {problem}
        </p>
      )}
    </article>
  );
}
