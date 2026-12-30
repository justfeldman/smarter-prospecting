"use server";

import { refresh } from "next/cache";
import type { Store } from "@/data/app-store";
import type { Company } from "@/data/model";
import { store } from "@/data/store";
import {
  findByName,
  understand,
  WHAT,
  type What,
} from "@/features/checkin/understand";
import { COUNTRY_KEYS } from "@/lib/countries";

const LONGEST = 4000;
const MOST = 20;

export type Choice = { id: string; name: string; place: string };
export type Draft = {
  text: string;
  what: What;
  byPhone: boolean;
  companyId: string | null;
  choices: Choice[];
};

const toChoice = ({ id, name, city, province }: Company): Choice => ({
  id,
  name,
  place: [city, province].filter(Boolean).join(", "),
});

async function directory(saved: Store): Promise<Company[]> {
  const all: Company[] = [];
  for (const country of COUNTRY_KEYS)
    // Not push(...): there are too many for one call.
    for (const company of await saved.companies(country)) all.push(company);
  return all;
}

/** Reads what somebody said. It saves nothing. */
export async function readCheckIn(said: string): Promise<Draft[]> {
  const text = String(said).trim().slice(0, LONGEST);
  if (!text) return [];
  const saved = await store();
  return understand(text, await saved.savedCompanies(), await directory(saved))
    .slice(0, MOST)
    .map(({ company, choices, ...entry }) => ({
      ...entry,
      companyId: company?.id ?? null,
      choices: choices.map(toChoice),
    }));
}

export async function findCompanies(name: string): Promise<Choice[]> {
  const saved = await store();
  return findByName(
    String(name).slice(0, 200),
    await saved.savedCompanies(),
    await directory(saved),
  ).map(toChoice);
}

export type Confirmed = {
  companyId: string;
  text: string;
  what: What;
  byPhone: boolean;
  /** They went there. Then it is not a call. */
  isVisit?: boolean;
  followUp: string | null;
};

/** Records what the person confirmed. The map, the follow-ups and the learning all read from this. */
export async function saveCheckIn(
  entry: Confirmed,
): Promise<{ error?: string }> {
  const saved = await store();
  const id = String(entry.companyId);
  const { what, followUp } = entry;
  const text = String(entry.text).trim().slice(0, 500);
  const record = await saved.record(id);
  if (!record) return { error: "That business is not known." };
  if (!Object.hasOwn(WHAT, what)) return { error: "Choose what happened." };
  if (followUp !== null && !/^\d{4}-\d\d-\d\d$/.test(followUp))
    return { error: "That is not a date." };
  // A call and what was said are two steps: that is how the learning knows what a call brings.
  const talk = entry.isVisit ? "visit" : "call";
  const isTalk = entry.byPhone || entry.isVisit;
  const answer = isTalk ? "talk" : "reply";
  const called = async () => {
    if (isTalk) await saved.logOutreach(id, talk, "", null);
  };
  switch (what) {
    case "call":
      await called();
      await saved.logOutreach(id, "talk", text, followUp);
      break;
    case "noAnswer":
    case "email":
    case "dm":
    case "linkedin":
      await saved.logOutreach(
        id,
        what === "noAnswer" ? talk : what,
        text,
        followUp,
      );
      break;
    case "later":
      await called();
      await saved.logOutreach(id, answer, text, followUp);
      break;
    case "interested":
    case "meeting":
      await called();
      await saved.logOutreach(
        id,
        what === "meeting" ? "meeting" : answer,
        text,
        followUp,
      );
      // In a conversation the status does not move by itself.
      if (what === "interested" && isTalk) await saved.saveStage(id, "replied");
      break;
    case "client":
      await called();
      await saved.logOutreach(id, answer, text, null);
      await saved.saveStage(id, "client");
      if (followUp) await saved.saveFollowUp(id, followUp);
      break;
    case "no":
      await called();
      await saved.logOutreach(id, answer, text, null);
      await saved.saveStage(id, "notFit");
      break;
    case "note": {
      const day = new Date().toLocaleDateString("en-CA");
      await saved.saveNotes(
        id,
        [record.notes, `${day}: ${text}`].filter(Boolean).join("\n"),
      );
      if (followUp && record.pipeline) await saved.saveFollowUp(id, followUp);
    }
  }
  refresh();
  return {};
}
