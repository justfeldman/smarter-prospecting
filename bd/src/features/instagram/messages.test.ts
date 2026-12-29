import assert from "node:assert/strict";
import { test } from "node:test";
import type { InstagramReview, Pipeline } from "../../data/model.ts";
import { messageQueue, writeMessage } from "./messages.ts";

const account = (companyId: string) => ({
  companyId,
  account: `${companyId}.sample`,
  country: "AU" as const,
});
const review = (id: string, verdict: InstagramReview["verdict"]) => ({
  account: `${id}.sample`,
  country: "AU" as const,
  followers: null,
  lastPost: null,
  note: "",
  verdict,
  at: "2026-12-28T00:00:00Z",
});
const fit = (score: number) => ({
  status: "done" as const,
  score,
  priority: "high" as const,
  adTag: false,
});
const messaged = (followUp: string, tries = 1): Pipeline => ({
  stage: "contacted",
  followUp,
  tries,
  last: "dm",
});

test("reminders first, then good leads, then the best fit", () => {
  const ids = ["low", "high", "good", "due", "later", "twice", "no", "mailed"];
  const queue = messageQueue(
    [...ids, "refuses"].map(account),
    { good: review("good", "good"), no: review("no", "no") },
    { low: fit(10), high: fit(90), refuses: fit(99) },
    {
      due: messaged("2026-12-29"),
      later: messaged("2027-01-05"),
      twice: messaged("2026-12-20", 2),
      mailed: { ...messaged("2026-12-20"), last: "email" },
    },
    {
      refuses: { status: null, lead: null, refusesEmail: true } as never,
    },
    "2026-12-29",
  );
  assert.deepEqual(
    queue.map(({ companyId }) => companyId),
    ["due", "good", "high", "low"],
  );
});

test("writes only what is known", () => {
  const company = {
    name: "Quillmont Med Spa Pty Ltd",
    segment: "medspa",
    city: "Sydney",
    country: "AU",
  } as const;
  const sender = {
    name: "Ari Sample",
    business: "Example Ads",
    email: "ari@sample.example",
    address: "1 Sample St",
  };
  const plain = writeMessage(
    company,
    { adTag: false, hasFootage: false },
    null,
    0,
  );
  assert.match(
    plain,
    /^Hi Quillmont Med Spa team! I came across your clinic in Sydney\./,
  );
  assert.doesNotMatch(plain, /undefined|null|\[|online ads|your page/);
  const full = writeMessage(
    company,
    { adTag: true, hasFootage: true },
    sender,
    0,
  );
  assert.match(full, /I’m Ari from Example Ads\. I had a look at your page/);
  assert.match(full, /set up for online ads/);
  assert.match(full, /won’t message again/);
  // Instagram takes 1,000 characters.
  assert.ok(full.length < 900);
  assert.match(
    writeMessage(company, { adTag: true, hasFootage: true }, sender, 1),
    /again\./,
  );
});
