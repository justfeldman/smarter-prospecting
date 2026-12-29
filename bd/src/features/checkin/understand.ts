/**
 * Turns what somebody typed or said, such as "Called Quillmont Med Spa, too expensive, try again in February", into
 * something to record. Fixed rules read it, and nothing is saved before the person has looked at the result.
 */
import type { Company } from "../../data/model.ts";
import { nextFollowUp } from "../outreach/plan.ts";

/* ---------- What happened ---------- */

export const WHAT = {
  noAnswer: "Called, no answer",
  call: "Talked on the phone",
  email: "Emailed them",
  dm: "Messaged on Instagram",
  linkedin: "Messaged on LinkedIn",
  interested: "Interested",
  later: "Not now, maybe later",
  meeting: "Meeting booked",
  client: "Became a client",
  no: "Not interested",
  note: "Just a note",
} as const;
export type What = keyof typeof WHAT;
export const WHAT_KEYS = Object.keys(WHAT) as What[];

const DAYS = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
];
const MONTHS = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
];
const EVENT = "(?:demo|meeting|appointment|zoom|video call|coffee)";
const WHEN = `(?:${DAYS.join("|")}|tomorrow|today|next week|at \\d)`;

/** The first that fits wins, so a refusal is not taken for interest. */
const SIGNS: [What, RegExp][] = [
  [
    "no",
    /\b(not (really |that |at all )?interested|no interest|said no(?=$|[.,;!]| to\b| thank)|no thank|turned (us|it) down|(do not|don't|stop) (call|contact|email)|not for them|went with (someone|somebody|another)|with another agency)/,
  ],
  [
    "noAnswer",
    /\b(no answer|no one answered|nobody answered|voice ?mail|(did not|didn't) (answer|pick up)|left (a|them a) message)\b/,
  ],
  [
    "client",
    /\b((they|have|just|and|now|finally) signed|signed (up|on|the)|bec[ao]me a client|new client|closed the deal|said yes|paid (us|the)|bought)\b/,
  ],
  [
    "meeting",
    new RegExp(
      `\\b(booked|scheduled|set up|agreed|confirmed)\\b.*\\b${EVENT}\\b|\\b${EVENT}\\b.*\\b(booked|scheduled|set|agreed|confirmed)\\b|\\b${EVENT} (is |on |for |next )*${WHEN}`,
    ),
  ],
  [
    "later",
    /\b(not (right )?now|not yet|too expensive|no budget|too busy|try (again|them|me)|later|(call|get|come|check) back|bad time|after (christmas|new year|the holidays))\b/,
  ],
  [
    "interested",
    /\b(interested|keen|replied|wrote back|answered|got back|wants?|wanted|asked (for|about|how|if)|would like|loved?|likes?)\b/,
  ],
  [
    "linkedin",
    /\b((messaged|wrote to|sent|added|connected|invited)\b.*\blinked ?in|linked ?in (message|invite|invitation|request))\b/,
  ],
  [
    "dm",
    /\b(dm('?e?d|s)?|messaged|sent (them )?an? (instagram|insta|message|dm))\b/,
  ],
  ["call", /\b(called|rang|phoned|spoke|talked|on the phone)\b/],
  ["email", /\b(emailed|sent)\b/],
];
const BY_PHONE =
  /\b(called|rang|phoned|spoke|talked|phone|voice ?mail|pick(ed)? up)\b/;

const plain = (text: string) => text.toLowerCase().replace(/[’‘]/g, "'");

export function whatIn(text: string): { what: What; byPhone: boolean } {
  const lower = plain(text).replace(/\s+/g, " ");
  return {
    what: SIGNS.find(([, sign]) => sign.test(lower))?.[0] ?? "note",
    byPhone: BY_PHONE.test(lower),
  };
}

/* ---------- When to go back ---------- */

const iso = (date: Date) => date.toISOString().slice(0, 10);
const NUMBERS = "a one two three four five six seven eight nine ten".split(" ");
const amount = (word: string) =>
  Number(word) ||
  (word === "an" ? 1 : /couple/.test(word) ? 2 : NUMBERS.indexOf(word) || 1);

/** The first day that the text names, counted from today. Null when it names none. */
export function dateIn(text: string, today: string): string | null {
  const lower = plain(text);
  const from = (days: number) => {
    const date = new Date(`${today}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + days);
    return date;
  };
  const now = from(0);
  const onDay = (month: number, day: number) => {
    const date = new Date(Date.UTC(now.getUTCFullYear(), month, day));
    if (date < now) date.setUTCFullYear(date.getUTCFullYear() + 1);
    // 31 February does not exist.
    return date.getUTCMonth() === month ? date : null;
  };
  const month = `(${MONTHS.map((name) => `${name}|${name.slice(0, 3)}`).join("|")})`;
  const monthOf = (word: string) =>
    MONTHS.findIndex((name) => name.startsWith(word));
  const rules: [RegExp, (match: RegExpExecArray) => Date | null][] = [
    [/\btoday|tonight\b/, () => now],
    [/\btomorrow\b/, () => from(1)],
    [
      /\bin (a couple (?:of )?|an? |\d{1,2} |one |two |three |four |five |six |seven |eight |nine |ten )(day|week|month)s?\b/,
      ([, count, unit]) => {
        const n = amount(count.trim());
        if (unit !== "month") return from(unit === "week" ? 7 * n : n);
        const date = from(0);
        date.setUTCMonth(date.getUTCMonth() + n);
        return date;
      },
    ],
    [/\bnext week\b/, () => from((8 - now.getUTCDay()) % 7 || 7)],
    [
      /\bnext month\b/,
      () => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)),
    ],
    [
      new RegExp(`(?<!last )\\b(${DAYS.join("|")})\\b`),
      ([, day]) => from((DAYS.indexOf(day) - now.getUTCDay() + 7) % 7 || 7),
    ],
    [
      new RegExp(`\\b${month}\\.? (\\d{1,2})(?:st|nd|rd|th)?\\b`),
      ([, name, day]) => onDay(monthOf(name), Number(day)),
    ],
    [
      new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)? (?:of )?${month}\\b`),
      ([, day, name]) => onDay(monthOf(name), Number(day)),
    ],
    [
      new RegExp(`\\b(?:in|until|till|after|by|early) ${month}\\b(?! \\d)`),
      ([, name]) => onDay(monthOf(name), 1),
    ],
  ];
  const found = rules
    .flatMap(([rule, day]) => {
      const match = rule.exec(lower);
      const date = match && day(match);
      return date ? [{ at: match.index, date }] : [];
    })
    .sort((a, b) => a.at - b.at)[0];
  return found ? iso(found.date) : null;
}

/** When to come back to them: the day that was named, or our usual wait. */
export function followUpFor(
  what: What,
  text: string,
  today: string,
): string | null {
  if (what === "no") return null;
  const named = dateIn(text, today);
  if (named) return named;
  switch (what) {
    case "noAnswer":
    case "call":
      return nextFollowUp("call", 0, today);
    case "email":
    case "dm":
    case "linkedin":
      return nextFollowUp(what, 0, today);
    case "interested":
      return nextFollowUp("reply", 0, today);
    case "later": {
      const date = new Date(`${today}T00:00:00Z`);
      date.setUTCDate(date.getUTCDate() + 30);
      return iso(date);
    }
    default:
      return null;
  }
}

/* ---------- Who it is about ---------- */

type Named = Pick<Company, "id" | "name">;
type Word = { text: string; start: number; end: number };

const LEGAL = new Set(
  "inc ltd pty llc corp limited co company incorporated".split(" "),
);
/** Words of ordinary speech. A name made only of these says nothing. */
const ORDINARY = new Set(
  `the a an and or of to for with at in on by from we i they she he it us them our their is was are be been has have had
  not no yes now next last week month year day today tomorrow later soon again back after before until new good great
  best more very really just also then so but if all out up get got go went come call called email emailed sent send
  phone spoke talked asked wants want wanted likes love loved needs need price budget money time busy demo meeting
  booked video videos ad ads content agency marketing client clients business store shop online gym fitness spa med
  beauty studio clinic health body skin hair owner manager team answer message reply replied interested sign signed
  try think free sample samples media social city first one two three please thanks follow
  ${DAYS.join(" ")} ${MONTHS.join(" ")}`.split(/\s+/),
);
const LONGEST = 6;
const SHORT = 5;

const clean = (text: string) =>
  text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f'’‘.]/g, "")
    .toLowerCase();

function words(text: string): Word[] {
  // Accents and apostrophes stay in the word, so that positions keep pointing into the text.
  return [...text.matchAll(/[\p{L}\p{N}\p{M}'’‘]+|&/gu)].map((match) => ({
    text: match[0] === "&" ? "and" : clean(match[0]),
    start: match.index,
    end: match.index + match[0].length,
  }));
}

function nameWords(name: string): string[] {
  const all = words(name).map(({ text }) => text);
  while (all.length > 1 && LEGAL.has(all.at(-1)!)) all.pop();
  if (all.length > 1 && all[0] === "the") all.shift();
  return all;
}

/** How many letters differ, or more than `most`. */
function distance(a: string, b: string, most: number): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++)
      next[j] = Math.min(
        row[j] + 1,
        next[j - 1] + 1,
        row[j - 1] + Number(a[i - 1] !== b[j - 1]),
      );
    if (Math.min(...next) > most) return most + 1;
    row = next;
  }
  return row[b.length];
}

/** A place in the text that may be a company's name. */
type Mention<C> = {
  start: number;
  end: number;
  score: number;
  /** Good enough to choose without asking. */
  isStrong: boolean;
  companies: C[];
};

/** `known` are the companies we work on: a near miss or half their name is enough, as speech is misspelt. */
function mentionsIn<C extends Named>(
  text: string,
  known: readonly C[],
  others: readonly C[],
): Mention<C>[] {
  const said = words(text);
  const phrases = new Map<string, { from: number; to: number }[]>();
  for (let from = 0; from < said.length; from++)
    for (let to = from; to < Math.min(said.length, from + LONGEST); to++) {
      const key = said
        .slice(from, to + 1)
        .map(({ text }) => text)
        .join("");
      if (!phrases.has(key)) phrases.set(key, []);
      phrases.get(key)!.push({ from, to });
    }
  const found = new Map<string, Mention<C>>();
  const add = (key: string, company: C, score: number, isStrong: boolean) => {
    for (const { from, to } of phrases.get(key) ?? []) {
      if (said.slice(from, to + 1).every(({ text }) => ORDINARY.has(text)))
        continue;
      const id = `${from}-${to}`;
      const before = found.get(id);
      if (before && before.score > score) continue;
      if (before?.score === score) {
        if (!before.companies.includes(company)) before.companies.push(company);
        continue;
      }
      found.set(id, {
        start: said[from].start,
        end: said[to].end,
        score,
        isStrong,
        companies: [company],
      });
    }
  };
  const ids = new Set(known.map(({ id }) => id));
  const look = (company: C, isKnown: boolean) => {
    const name = nameWords(company.name);
    const whole = name.join("");
    const bonus = isKnown ? 100 : 0;
    if (whole.length >= SHORT || (isKnown && whole.length > 2))
      add(whole, company, whole.length + bonus + 5, isKnown || name.length > 1);
    for (let count = Math.min(name.length, LONGEST) - 1; count > 1; count--) {
      const part = name.slice(0, count);
      add(part.join(""), company, part.join("").length + bonus, isKnown);
    }
    if (!isKnown) return;
    if (name.length > 1 && name[0].length >= SHORT)
      add(name[0], company, name[0].length, false);
    const most = Math.min(2, Math.floor(whole.length / 7));
    if (most && !phrases.has(whole))
      for (const key of phrases.keys())
        if (
          key[0] === whole[0] &&
          Math.abs(key.length - whole.length) <= most &&
          distance(key, whole, most) <= most
        )
          add(key, company, whole.length + bonus - 3, true);
  };
  for (const company of known) look(company, true);
  for (const company of others) if (!ids.has(company.id)) look(company, false);
  return [...found.values()].sort((a, b) => b.score - a.score);
}

export const CHOICES = 6;

export type Entry<C> = {
  text: string;
  what: What;
  byPhone: boolean;
  /** The company we take it to be about. Null when the person must choose. */
  company: C | null;
  /** Everybody it could be, likeliest first. */
  choices: C[];
};

/** Where one story ends and the next begins: a full stop if there is one, else a comma, "then" or "and". */
function cutBetween(text: string, from: number, to: number): number {
  const part = text.slice(from, to);
  for (const boundary of [
    /[.!?;\n]+\s*/g,
    /,\s*(?:then |and )?|\s(?:then|and)\s/g,
  ]) {
    const last = [...part.matchAll(boundary)].at(-1);
    if (last) return from + last.index + last[0].length;
  }
  return to;
}

/** One entry for each company that the text speaks of. */
export function understand<C extends Named>(
  text: string,
  known: readonly C[],
  others: readonly C[],
): Entry<C>[] {
  const mentions = mentionsIn(text, known, others);
  const chosen: Mention<C>[] = [];
  for (const mention of mentions) {
    const isFree = chosen.every(
      ({ start, end }) => mention.end <= start || mention.start >= end,
    );
    if (mention.isStrong && isFree) chosen.push(mention);
  }
  // The same company twice is one story.
  const stories = chosen
    .toSorted((a, b) => a.start - b.start)
    .filter(
      ({ companies }, index, all) =>
        all.findIndex((other) => other.companies[0] === companies[0]) === index,
    );
  if (!stories.length)
    return [
      {
        text: text.trim(),
        ...whatIn(text),
        company: null,
        choices: unique(mentions.flatMap(({ companies }) => companies)),
      },
    ];
  let from = 0;
  return stories.map((story, index) => {
    const next = stories[index + 1];
    const to = next ? cutBetween(text, story.end, next.start) : text.length;
    const own = text
      .slice(from, to)
      .replace(/^[\s,;.]+|[\s,;]+$/g, "")
      .replace(/[\s,]+(then|and)$/, "");
    from = to;
    return {
      text: own,
      ...whatIn(own),
      company: story.companies.length === 1 ? story.companies[0] : null,
      choices: unique([
        ...story.companies,
        ...mentions
          .filter(({ start, end }) => start < story.end && end > story.start)
          .flatMap(({ companies }) => companies),
      ]),
    };
  });
}

const unique = <C>(companies: C[]) => [...new Set(companies)].slice(0, CHOICES);

/** Companies with this in their name, the ones we work on first. */
export function findByName<C extends Named>(
  name: string,
  known: readonly C[],
  others: readonly C[],
): C[] {
  const wanted = nameWords(name).join("");
  if (wanted.length < 3) return [];
  const byId = new Map<string, { company: C; score: number }>();
  const look = (company: C, bonus: number) => {
    const own = nameWords(company.name).join("");
    const at = own.indexOf(wanted);
    if (at >= 0 && !byId.has(company.id))
      byId.set(company.id, {
        company,
        score: bonus + (at === 0 ? 100 : 0) - own.length / 100,
      });
  };
  for (const company of known) look(company, 1000);
  for (const company of others) look(company, 0);
  return [...byId.values()]
    .sort((a, b) => b.score - a.score)
    .slice(0, CHOICES)
    .map(({ company }) => company);
}
