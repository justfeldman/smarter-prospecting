import assert from "node:assert/strict";
import { test } from "node:test";
import type { Company, InstagramReview, Pipeline } from "../../data/model.ts";
import { accountOf, guessCompanies, queueOf, readingOf } from "./queue.ts";

test("reads an account from a link or a name, and knows what is none", () => {
  for (const text of [
    "https://www.instagram.com/Quillmont.Beds/?hl=en",
    "instagram.com/quillmont.beds",
    "@quillmont.beds",
    " quillmont.beds ",
  ])
    assert.equal(accountOf(text), "quillmont.beds");
  for (const text of [
    "instagram.com/wix",
    "https://instagram.com/p/abc123/",
    "https://quillmont.example/",
    "two words",
    "",
  ])
    assert.equal(accountOf(text), null, text);
});

const review = (changes: Partial<InstagramReview>): InstagramReview => ({
  account: "x1",
  country: "AU",
  followers: null,
  lastPost: null,
  verdict: null,
  note: "",
  at: "2027-01-01T00:00:00.000Z",
  ...changes,
});

test("puts asked accounts first, then the best fit, each account once", () => {
  const account = (companyId: string, name = companyId) => ({
    companyId,
    account: `instagram.com/${name}`,
    country: "AU" as const,
  });
  const fit = (score: number) => ({
    status: "done" as const,
    score,
    priority: null,
    adTag: false,
  });
  const queue = queueOf(
    ["low", "high", "done", "gone", "asked"]
      .map((id) => account(id))
      .concat(account("branch", "high"), account("branch2", "done")),
    {
      done: review({ account: "done", verdict: "maybe" }),
      asked: review({ account: "asked" }),
      typed: review({ account: "typed_au" }),
    },
    { low: fit(10), high: fit(90), branch: fit(80), done: fit(99) },
    { gone: { stage: "notFit" } as Pipeline },
  );
  assert.deepEqual(
    queue.map(({ account }) => account),
    ["asked", "typed_au", "high", "low"],
  );
});

test("guesses whose account it is, and only from a name that is long enough", () => {
  const company = (name: string, website: string) =>
    ({ id: name, name, website }) as Company;
  const all = [
    company("Quillmont Beds Pty", "https://www.quillmontbeds.example"),
    company("Orr", "https://orr.example"),
  ];
  assert.deepEqual(
    guessCompanies("quillmont.bedsau", all).map(({ id }) => id),
    ["Quillmont Beds Pty"],
  );
  assert.equal(guessCompanies("orrsomething", all).length, 0);
});

test("only reads something into answers that were given", () => {
  assert.equal(readingOf({ followers: null, lastPost: null }, true), null);
  assert.match(readingOf({ followers: 4, lastPost: "week" }, true)!, /small/);
});
