"use client";

import { Check, LocateFixed, Navigation, Phone, Plus } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState, useTransition } from "react";
import {
  addToRoad,
  findNear,
  findPlaces,
  leaveRoad,
  type Near as Show,
  saveFeedback,
} from "@/app/near-actions";
import { Button, control, quietButton, textLink } from "@/components/ui";
import { followUpFor, type What } from "@/features/checkin/understand";
import { FitBadge } from "@/features/fit/fit-badge";
import { telOf } from "@/features/go/next-call";
import { useAction } from "@/features/linkedin/editor";
import { LOGGED } from "@/features/notices/bell";
import { COUNTRIES, COUNTRY_KEYS } from "@/lib/countries";
import { READS_WEB } from "@/lib/environment";
import type { NearCard } from "./card";
import { CITIES, kmBetween, kmText, type Place, REACH_KM } from "./places";

export type Item = NearCard & {
  opening: string;
  lastWords: string | null;
  notes: string;
  followUp: string | null;
};

const SHOW: Record<Show, string> = {
  all: "Everyone",
  named: "Name known",
  best: "Best fits",
};
const HOW: [What, string][] = [
  ["noAnswer", "Nobody there"],
  ["call", "We talked"],
  ["interested", "Interested"],
  ["later", "Not now"],
  ["meeting", "Meeting booked"],
  ["no", "Not interested"],
];
const KEY = "near-places";
const KEPT = 4;
const FAILED = "That did not work. Try again.";

const wide = `${quietButton} h-12! w-full`;
const chip = (isOn: boolean) =>
  `min-h-10 rounded-full border px-3 font-medium ${
    isOn
      ? "border-accent bg-accent-soft text-accent-strong"
      : "border-line bg-surface"
  }`;

/** The places somebody chose before, on this phone only. */
function readPlaces(): Place[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "[]") as Place[];
  } catch {
    return [];
  }
}
function keepPlaces(places: Place[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(places));
  } catch {
    // Private windows have no storage.
  }
}

export function Near({
  items,
  today,
  done,
}: {
  items: Item[];
  today: string;
  done: number;
}) {
  const [tab, setTab] = useState<"near" | "list">("near");
  const [place, setPlace] = useState<Place | null>(null);
  const [show, setShow] = useState<Show>("all");
  const [found, setFound] = useState<NearCard[] | null>(null);
  const [problem, setProblem] = useState("");
  const [pending, start] = useTransition();

  const look = useCallback((where: Place, what: Show) => {
    setPlace(where);
    setShow(what);
    start(async () => {
      try {
        setFound(await findNear({ lat: where.lat, lng: where.lng }, what));
        setProblem("");
      } catch {
        setProblem(FAILED);
      }
    });
  }, []);

  const onList = new Set(items.map(({ id }) => id));
  const far = (card: NearCard) => (place ? kmBetween(place, card) : 0);
  const sorted = items.toSorted((a, b) => far(a) - far(b));
  const isLater = ({ followUp }: Item) => !!followUp && followUp > today;
  const now = sorted.filter((item) => !isLater(item));
  const later = items
    .filter(isLater)
    .toSorted((a, b) => a.followUp!.localeCompare(b.followUp!));
  const tabStyle = (isOn: boolean) =>
    `h-12 rounded-md text-base font-medium ${isOn ? "bg-surface text-accent-strong shadow-[inset_0_0_0_1px_var(--color-line)]" : "text-muted"}`;

  return (
    <div className="mx-auto grid max-w-xl gap-4">
      <div
        role="group"
        aria-label="Show"
        className="grid grid-cols-2 gap-1 rounded-lg bg-subtle p-1"
      >
        <button
          type="button"
          aria-pressed={tab === "near"}
          className={tabStyle(tab === "near")}
          onClick={() => setTab("near")}
        >
          Nearby
        </button>
        <button
          type="button"
          aria-pressed={tab === "list"}
          className={tabStyle(tab === "list")}
          onClick={() => setTab("list")}
        >
          My list <span className="tabular-nums">{now.length}</span>
        </button>
      </div>
      {/* Hidden rather than removed, so that what was found stays. */}
      <div hidden={tab !== "near"}>
        <div className="grid gap-4">
          <Where place={place} onChoose={(where) => look(where, show)} />
          {place && (
            <div
              role="group"
              aria-label="Which businesses"
              className="flex flex-wrap gap-1.5"
            >
              {(Object.keys(SHOW) as Show[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={show === key}
                  className={chip(show === key)}
                  onClick={() => look(place, key)}
                >
                  {SHOW[key]}
                </button>
              ))}
            </div>
          )}
          <p
            role={problem ? "alert" : "status"}
            className={problem ? "text-negative" : "text-muted empty:hidden"}
          >
            {problem ||
              (pending
                ? "Looking"
                : found?.length === 0
                  ? `None within ${REACH_KM} km. Try another choice or another town.`
                  : "")}
          </p>
          {place && found && !pending && (
            <ul className="grid gap-3">
              {found.map((card) => (
                <li
                  key={card.id}
                  className="grid gap-3 rounded-lg border border-line bg-surface p-4"
                >
                  <Who card={card} km={far(card)} />
                  <Reach card={card} />
                  <Add id={card.id} isAdded={onList.has(card.id)} />
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      <div hidden={tab !== "list"}>
        <div className="grid gap-4">
          <p className="tabular-nums text-muted">
            {now.length} to do, {done} done today
          </p>
          {!items.length && (
            <div className="grid gap-3 rounded-lg border border-line bg-surface p-4">
              <p>
                Nothing here yet. Choose where you are and add the businesses
                you want to see.
              </p>
              <button
                type="button"
                className={wide}
                onClick={() => setTab("near")}
              >
                Find businesses nearby
              </button>
            </div>
          )}
          <ul className="grid gap-3">
            {now.map((item) => (
              <li
                key={item.id}
                className="grid gap-3 rounded-lg border border-line bg-surface p-4"
              >
                <Who card={item} km={place && far(item)} />
                <Reach card={item} />
                <Todo item={item} today={today} />
              </li>
            ))}
          </ul>
          {later.length > 0 && (
            <section className="grid gap-2">
              <h2 className="text-base font-semibold">Later</h2>
              <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
                {later.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-center justify-between gap-3 px-4 py-2"
                  >
                    <Link
                      href={`/companies/${item.id}`}
                      className={`${textLink} min-w-0 py-2`}
                    >
                      {item.name}
                    </Link>
                    <span className="shrink-0 tabular-nums text-muted">
                      {item.followUp}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
      <p>
        <Link href="/go" className={`${textLink} inline-block py-2`}>
          LinkedIn, calls and the rest
        </Link>
      </p>
    </div>
  );
}

function Where({
  place,
  onChoose,
}: {
  place: Place | null;
  onChoose: (place: Place) => void;
}) {
  const [kept, setKept] = useState<Place[]>([]);
  const [choices, setChoices] = useState<Place[]>([]);
  const [problem, setProblem] = useState("");
  const [pending, start] = useTransition();
  useEffect(() => {
    // After the first drawing, which the server also makes and which cannot know them.
    const timer = setTimeout(() => {
      const places = readPlaces();
      setKept(places);
      if (places[0]) onChoose(places[0]);
    });
    return () => clearTimeout(timer);
    // Only once: later it is the person who chooses.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const choose = (where: Place) => {
    // The latest is first, and opens next time.
    const places = [
      where,
      ...kept.filter(({ label }) => label !== where.label),
    ].slice(0, KEPT);
    setKept(places);
    keepPlaces(places);
    setChoices([]);
    setProblem("");
    onChoose(where);
  };
  const locate = () => {
    setProblem("");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) =>
        // Not kept: tomorrow it is somewhere else.
        onChoose({
          label: "Where I am",
          lat: coords.latitude,
          lng: coords.longitude,
        }),
      () =>
        setProblem(
          "Your phone did not say where you are. Type a town or postcode.",
        ),
      { timeout: 15_000, maximumAge: 60_000, enableHighAccuracy: true },
    );
  };
  return (
    <div className="grid gap-3">
      {READS_WEB && (
        <Button className="h-12! gap-2 text-base" onClick={locate}>
          <LocateFixed aria-hidden className="size-5" />
          Use my location
        </Button>
      )}
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          const typed = String(new FormData(event.currentTarget).get("town"));
          if (!typed.trim()) return;
          start(async () => {
            try {
              const places = await findPlaces(typed);
              if (places.length === 1) return choose(places[0]);
              setChoices(places);
              setProblem(
                places.length
                  ? ""
                  : "We know no businesses there. Try the postcode or a larger town.",
              );
            } catch {
              setProblem(FAILED);
            }
          });
        }}
      >
        <input
          name="town"
          autoComplete="off"
          enterKeyHint="search"
          aria-label="Town or postcode"
          placeholder="Town or postcode"
          className={`${control} h-12! min-w-0 flex-1`}
        />
        <button
          type="submit"
          className={`${quietButton} h-12!`}
          disabled={pending}
        >
          {pending ? "Looking" : "Go"}
        </button>
      </form>
      {problem && (
        <p role="alert" className="text-negative">
          {problem}
        </p>
      )}
      {choices.length > 0 && (
        <div className="grid gap-2">
          <p>Which one?</p>
          {choices.map((choice) => (
            <button
              key={choice.label}
              type="button"
              className={`${wide} justify-start! whitespace-normal! text-left`}
              onClick={() => choose(choice)}
            >
              {choice.label}
            </button>
          ))}
        </div>
      )}
      {!kept.length &&
        !place &&
        !choices.length &&
        COUNTRY_KEYS.toSorted(
          (a, b) => Number(b === "AU") - Number(a === "AU"),
        ).map((country) => (
          <section key={country} className="grid gap-2">
            <h2 className="font-semibold">{COUNTRIES[country].label}</h2>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {CITIES[country].map((city) => (
                <button
                  key={city.label}
                  type="button"
                  className={wide}
                  onClick={() => choose(city)}
                >
                  {city.label.split(",")[0]}
                </button>
              ))}
            </div>
          </section>
        ))}
      {(kept.length > 0 || place) && (
        <div
          role="group"
          aria-label="Your places"
          className="flex flex-wrap gap-1.5"
        >
          {place && !kept.some(({ label }) => label === place.label) && (
            <span className={`${chip(true)} inline-flex items-center`}>
              {place.label}
            </span>
          )}
          {kept.map((where) => (
            <button
              key={where.label}
              type="button"
              aria-pressed={place?.label === where.label}
              className={chip(place?.label === where.label)}
              onClick={() => onChoose(where)}
            >
              {where.label.split(",").slice(0, 2).join(",")}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Who({ card, km }: { card: NearCard; km: number | null }) {
  const { id, name, person, title, address, before, fit, activity } = card;
  return (
    <div>
      <div className="flex items-start justify-between gap-3">
        <h3 className="min-w-0 text-lg font-semibold leading-snug">
          <Link
            href={`/companies/${id}`}
            className="break-words underline-offset-4 hover:underline"
          >
            {name}
          </Link>
        </h3>
        {km !== null && (
          <span className="shrink-0 pt-0.5 font-medium tabular-nums">
            {kmText(km)}
          </span>
        )}
      </div>
      <p className="break-words">
        {person ? (
          <>
            Ask for <strong className="font-semibold">{person}</strong>
            {title && `, ${title}`}
          </>
        ) : (
          <span className="text-muted">No name known yet</span>
        )}
      </p>
      <p className="break-words text-muted">{address}</p>
      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-muted">
        {fit?.priority && <FitBadge fit={fit} />}
        {activity && (
          <span className="first-letter:uppercase">
            {activity.replaceAll("_", " ")}
          </span>
        )}
        {before && <span className="font-medium text-ink">{before}</span>}
      </div>
    </div>
  );
}

function Reach({ card: { phone, name, address } }: { card: NearCard }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      <a
        className={wide}
        target="_blank"
        rel="noreferrer"
        href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${name}, ${address}`)}`}
      >
        <Navigation aria-hidden className="size-4" />
        Directions
      </a>
      {phone ? (
        <a className={wide} href={telOf(phone)}>
          <Phone aria-hidden className="size-4" />
          Call
        </a>
      ) : (
        <span className="flex items-center justify-center text-muted">
          No phone known
        </span>
      )}
    </div>
  );
}

function Add({ id, isAdded }: { id: string; isAdded: boolean }) {
  const { pending, problem, run } = useAction();
  return isAdded ? (
    <p className="flex h-12 items-center justify-center gap-2 font-medium text-accent-strong">
      <Check aria-hidden className="size-5" />
      On your list
    </p>
  ) : (
    <div>
      <Button
        className="h-12! w-full gap-2 text-base"
        disabled={pending}
        onClick={() => run(() => addToRoad(id))}
      >
        <Plus aria-hidden className="size-5" />
        Add to my list
      </Button>
      {problem && (
        <p role="alert" className="mt-2 text-negative">
          {problem}
        </p>
      )}
    </div>
  );
}

function Todo({ item, today }: { item: Item; today: string }) {
  const [isOpen, setIsOpen] = useState(false);
  const [isVisit, setIsVisit] = useState(true);
  const [what, setWhat] = useState<What | null>(null);
  const { pending, problem, run } = useAction(() =>
    window.dispatchEvent(new Event(LOGGED)),
  );
  return (
    <>
      <details>
        <summary className="cursor-pointer py-2 font-medium">
          What to say
        </summary>
        <p className="whitespace-pre-line rounded-md bg-subtle p-3 leading-relaxed">
          {item.opening}
        </p>
        {item.lastWords && (
          <p className="mt-2 break-words">Last time: {item.lastWords}</p>
        )}
        {item.notes && (
          <p className="mt-2 whitespace-pre-line break-words">{item.notes}</p>
        )}
      </details>
      {!isOpen ? (
        <Button
          className="h-12! gap-2 text-base"
          onClick={() => setIsOpen(true)}
        >
          <Check aria-hidden className="size-5" />
          Done, write feedback
        </Button>
      ) : (
        <form
          className="grid gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (!what) return;
            const data = new FormData(event.currentTarget);
            run(() =>
              saveFeedback({
                companyId: item.id,
                isVisit,
                what,
                text: String(data.get("text")),
                followUp: (data.get("followUp") as string) || null,
              }),
            );
          }}
        >
          <div role="group" aria-label="How" className="flex gap-1.5">
            {[true, false].map((visit) => (
              <button
                key={String(visit)}
                type="button"
                aria-pressed={isVisit === visit}
                className={chip(isVisit === visit)}
                onClick={() => setIsVisit(visit)}
              >
                {visit ? "I went there" : "I called"}
              </button>
            ))}
          </div>
          <div
            role="group"
            aria-label="How did it go?"
            className="grid grid-cols-2 gap-2"
          >
            {HOW.map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={what === key}
                className={`${wide} ${what === key ? "border-accent! bg-accent-soft! text-accent-strong" : ""}`}
                onClick={() => setWhat(key)}
              >
                {key === "noAnswer" && !isVisit ? "No answer" : label}
              </button>
            ))}
          </div>
          <textarea
            name="text"
            rows={3}
            maxLength={500}
            aria-label="Feedback"
            placeholder="What did they say?"
            className={`${control} h-auto! w-full py-2 leading-snug`}
          />
          {what && what !== "no" && (
            <label key={what} className="flex flex-wrap items-center gap-2">
              {what === "meeting" ? "Meeting on" : "Go back on"}
              <input
                name="followUp"
                type="date"
                className={control}
                defaultValue={followUpFor(what, "", today) ?? ""}
              />
            </label>
          )}
          <Button
            type="submit"
            className="h-12! text-base"
            disabled={!what || pending}
          >
            {pending ? "Saving" : "Save"}
          </Button>
          <button
            type="button"
            className="py-2 text-muted underline underline-offset-4"
            disabled={pending}
            onClick={() => run(() => leaveRoad(item.id))}
          >
            Take off my list
          </button>
          {problem && (
            <p role="alert" className="text-negative">
              {problem}
            </p>
          )}
        </form>
      )}
    </>
  );
}
