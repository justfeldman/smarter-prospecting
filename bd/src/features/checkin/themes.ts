/** What companies tell us, counted from the notes. Our reading: a note counts when it uses such words. */
import { SEGMENTS, type Segment } from "../../lib/segments.ts";

const THEMES: [string, RegExp][] = [
  [
    "Price or budget",
    /\b(expensive|budget|cost|costs|price|pricing|afford|cheaper)\b/,
  ],
  [
    "Bad timing",
    /\b(not (right )?now|not yet|too busy|bad time|later|after (christmas|new year|the holidays)|next (month|quarter|year))\b/,
  ],
  [
    "They have somebody already",
    /\b(in[- ]house|(have|has|got|with|use|uses) (an?|their|another|our) (own )?(agency|editor|team|videographer|marketing (team|person)))\b/,
  ],
  [
    "They do not run ads",
    /\b((do not|don't|doesn't|not) (run|running|do|doing|use|using) (any )?(paid )?ads|no ads)\b/,
  ],
  [
    "They want to see samples",
    /\b(sample|samples|example|examples|portfolio|demo)\b/,
  ],
  [
    "Doubts about AI",
    /\b(looks? (fake|ai)|(hates?|dislikes?|against|worried about|(do not|don't) (like|trust)) (the )?ai)\b/,
  ],
  [
    "Results of their ads",
    /\b(roas|conversions?|performance|results|not working|tired|fatigue)\b/,
  ],
];

export const themesIn = (text: string): string[] => {
  const lower = text.toLowerCase().replace(/[’‘]/g, "'");
  return THEMES.filter(([, words]) => words.test(lower)).map(([name]) => name);
};

export type Theme = {
  name: string;
  companies: number;
  /** The type of business that says it most, when at least two do. */
  mostly: string | null;
};

/** How many companies raised each subject. Our own emails are not something they said. */
export function countThemes(
  events: readonly { companyId: string; kind: string; text: string }[],
  segments: ReadonlyMap<string, Segment>,
): Theme[] {
  const byTheme = new Map<string, Set<string>>();
  for (const { companyId, kind, text } of events)
    if (kind !== "email" && kind !== "dm" && kind !== "linkedin")
      for (const name of themesIn(text))
        byTheme.set(name, (byTheme.get(name) ?? new Set()).add(companyId));
  return [...byTheme]
    .map(([name, ids]) => {
      const [most] = [...Map.groupBy(ids, (id) => segments.get(id))]
        .filter(([segment, all]) => segment && all.length > 1)
        .sort((a, b) => b[1].length - a[1].length);
      return {
        name,
        companies: ids.size,
        mostly: most ? SEGMENTS[most[0]!].label : null,
      };
    })
    .sort((a, b) => b.companies - a.companies || a.name.localeCompare(b.name));
}
