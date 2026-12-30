/**
 * The prospects for v1: the best of each country, with the person to ask for, why, and what to say. The app's own rules
 * choose and write. The file holds real companies: keep it out of this public repository.
 *
 * Usage: node v1/make-data.ts <copy of prospects.db> <output folder>
 */
import { writeFileSync } from "node:fs";
import { Store } from "../preview/store.ts";
import type { Contact } from "../src/data/model.ts";
import { scoreFit } from "../src/features/fit/score.ts";
import { clockAt, zoneOf } from "../src/features/go/hours.ts";
import { openingOf } from "../src/features/go/opening.ts";
import { personAt } from "../src/features/linkedin/pick.ts";
import { personUrl, writeInvitation } from "../src/features/linkedin/write.ts";
import { spotlight } from "../src/features/spotlight/rank.ts";
import { SEGMENTS } from "../src/lib/segments.ts";

const EACH = 100;
const REASONS = 3;
/** Said by the header of the card, or true of nearly everybody. */
const PLAIN = new Set(["A decision-maker is named", "Website analytics"]);

const [database, out] = process.argv.slice(2);
const store = new Store(database);
const contacts = Map.groupBy(store.contacts(), ({ companyId }) => companyId);
const personOf = (id: string): Contact | undefined =>
  personAt(contacts.get(id) ?? []);

const prospects = (["AU", "CA"] as const).flatMap((country) =>
  spotlight(
    {
      // Without somebody to ask for and a number there is nothing to do yet.
      companies: store
        .companies(country)
        .filter(({ id, phone }) => phone && personOf(id)),
      fits: store.fits(),
      pipelines: {},
      personOf,
      refuses: () => false,
      isTaken: () => false,
      articles: [],
      trends: [],
      today: new Date().toLocaleDateString("en-CA"),
    },
    [],
    EACH,
  ).spots.map(({ company, person, score }) => {
    const { check, answers } = store.record(company.id)!;
    const fit = scoreFit(
      company,
      check?.status === "done" ? check.evidence : [],
      answers,
    );
    const zone = zoneOf(company);
    // Fails here rather than on the page if a clock has no name.
    if (zone) clockAt(zone, new Date());
    const title = person!.title?.replace(/[\s,&/|-]+$/, "") || null;
    return {
      id: company.id,
      country,
      name: company.name,
      kind: SEGMENTS[company.segment].label,
      city: [company.city, company.province].filter(Boolean).join(", "),
      locations: company.locations,
      phone: company.phone,
      website: company.website,
      zone,
      score,
      person: person!.name,
      title,
      linkedin: personUrl(
        { person: person!.name, profileUrl: null },
        company.name,
      ),
      why: fit.criteria
        .toSorted((a, b) => b.points / b.max - a.points / a.max)
        .flatMap(({ reasons }) => reasons)
        .filter(({ text, evidence }) => evidence && !PLAIN.has(text))
        .slice(0, REASONS)
        .map(({ text, evidence }) => ({ text, url: evidence!.url })),
      call: openingOf(company, person!.name, null, undefined),
      message: writeInvitation(person!.name, company, null),
    };
  }),
);
writeFileSync(
  `${out}/prospects.json`,
  `[\n${prospects.map((one) => JSON.stringify(one)).join(",\n")}\n]\n`,
);
console.log(`${prospects.length} prospects in ${out}/prospects.json`);
