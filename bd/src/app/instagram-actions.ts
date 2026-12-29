"use server";

import { refresh } from "next/cache";
import { store } from "@/data/store";
import type { InstagramReview, Question } from "@/data/model";
import {
  accountOf,
  guessCompanies,
  LAST_POSTS,
  PICKS,
  VERDICTS,
} from "@/features/instagram/queue";
import { COUNTRY_KEYS } from "@/lib/countries";

export type Checked = Pick<
  InstagramReview,
  "account" | "followers" | "lastPost" | "note"
> & {
  verdict: keyof typeof VERDICTS;
  answers: Partial<Record<Extract<Question, "ads" | "footage">, "yes" | "no">>;
};

/** Keeps what somebody saw. A good lead goes on a list; "not for us" also ends it on the map. */
export async function saveCheckup(
  companyId: string,
  { answers, ...seen }: Checked,
): Promise<{ error?: string }> {
  const saved = await store();
  const id = String(companyId);
  const record = await saved.record(id);
  const account = accountOf(String(seen.account));
  if (!record || !account) return { error: "That account is not known." };
  if (!Object.hasOwn(VERDICTS, seen.verdict))
    return { error: "Choose what you think of them." };
  const { followers, lastPost, verdict } = seen;
  await saved.saveInstagram(id, {
    account,
    country: record.company.country,
    followers:
      Number.isSafeInteger(followers) && followers! >= 0 ? followers : null,
    lastPost: lastPost && Object.hasOwn(LAST_POSTS, lastPost) ? lastPost : null,
    verdict,
    note: String(seen.note).trim().slice(0, 500),
    at: new Date().toISOString(),
  });
  for (const question of ["ads", "footage"] as const) {
    const answer = answers[question] ?? null;
    if (
      (answer === null || answer === "yes" || answer === "no") &&
      answer !== (record.answers[question] ?? null)
    )
      await saved.saveAnswer(id, question, answer);
  }
  const list = record.lists.find(({ name }) => name === PICKS);
  if (verdict === "good")
    await saved.addToList(await saved.createList(PICKS, false), [id]);
  else if (list && record.memberOf.includes(list.id))
    await saved.removeFromList(list.id, id);
  const stage = record.pipeline?.stage;
  if (verdict === "no" && stage !== "notFit" && !record.outreach.length)
    await saved.saveStage(id, "notFit");
  if (
    verdict !== "no" &&
    record.instagram?.verdict === "no" &&
    stage === "notFit"
  )
    await saved.saveStage(id, null);
  refresh();
  return {};
}

export type Guess = { id: string; name: string; place: string };

/** Puts an account at the front. It needs a business to belong to, which the user confirms when we only guess. */
export async function askFor(
  link: string,
  companyId?: string,
): Promise<{ error?: string; added?: string; guesses?: Guess[] }> {
  const saved = await store();
  const account = accountOf(String(link));
  if (!account)
    return { error: "Paste a link to an Instagram account, or its @name." };
  let id = companyId && String(companyId);
  if (!id) {
    const reviews = await saved.instagramReviews();
    id =
      (await saved.instagramAccounts()).find(
        (item) => accountOf(item.account) === account,
      )?.companyId ??
      Object.keys(reviews).find((key) => reviews[key].account === account);
  }
  if (!id) {
    const all = [];
    for (const country of COUNTRY_KEYS)
      all.push(...(await saved.companies(country)));
    const guesses = guessCompanies(account, all);
    return guesses.length
      ? {
          guesses: guesses.map(({ id, name, city, province }) => ({
            id,
            name,
            place: [city, province].filter(Boolean).join(", "),
          })),
        }
      : {
          error: `No business in our directory seems to own @${account}. We only have businesses with their own website in Canada, Australia and the states that are open.`,
        };
  }
  const record = await saved.record(id);
  if (!record) return { error: "That business is not known." };
  const before = record.instagram;
  await saved.saveInstagram(id, {
    followers: null,
    lastPost: null,
    note: "",
    ...before,
    account,
    country: record.company.country,
    verdict: null,
    at: new Date().toISOString(),
  });
  refresh();
  return { added: record.company.name };
}
