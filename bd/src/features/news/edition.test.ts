import assert from "node:assert/strict";
import { test } from "node:test";
import type { Pipeline, Stage } from "../../data/model.ts";
import { makeEdition, type OutreachEvent } from "./edition.ts";
import type { NewsItem } from "./suggest.ts";

const TODAY = "2027-01-15";
const event = (
  company: string,
  day: string,
  kind: OutreachEvent["kind"],
  text = "",
): OutreachEvent => ({
  companyId: company,
  company,
  city: "Ballarat",
  at: new Date(`${day}T12:00:00`).toISOString(),
  kind,
  text,
});
const stage = (stage: Stage, followUp: string | null = null): Pipeline => ({
  stage,
  followUp,
  tries: 0,
  last: null,
});
const article = (companyId: string, publishedOn: string): NewsItem => ({
  id: companyId + publishedOn,
  companyId,
  company: companyId,
  url: "https://news.example",
  title: "News",
  publisher: "Sample News",
  excerpt: "",
  publishedOn,
  seenOn: publishedOn,
  topic: "opening",
  matchedBy: "",
});

test("puts the best news first and tells each company's whole story", () => {
  const events = [
    event("Quillmont", "2026-12-20", "email"),
    event("Orrin", "2027-01-05", "email"),
    event("Quillmont", "2027-01-10", "call"),
    event("Orrin", "2027-01-11", "reply", "Tell me more"),
    event("Harrow", "2027-01-11", "email"),
    event("Quillmont", "2027-01-12", "meeting"),
    event("Tamsin", "2027-01-12", "email"),
    event("Tamsin", "2027-01-13", "reply", "Asked us to stop."),
    event("Tamsin", "2027-01-13", "no"),
    event("Undone", "2027-01-13", "email"),
    event("Undone", "2027-01-13", "client"),
    event("Never asked", "2027-01-13", "no"),
  ];
  const paper = makeEdition(
    events,
    {
      Quillmont: stage("meeting", "2027-01-18"),
      Orrin: stage("replied", "2027-01-14"),
      Harrow: stage("contacted", "2027-03-01"),
      Tamsin: stage("notFit"),
      Undone: stage("contacted"),
      "Never asked": stage("notFit"),
      "Not contacted": stage("ready", TODAY),
    },
    [
      article("Orrin", "2027-01-14"),
      article("Orrin", "2026-12-01"),
      article("Stranger", "2027-01-14"),
    ],
    "week",
    TODAY,
  );
  assert.equal(paper.from, "2027-01-09");
  assert.equal(paper.headline, "Quillmont agrees to meet");
  assert.deepEqual(paper.lead!.sentences, [
    "We sent 1 email and made 1 call between December 20 and January 10.",
    "A meeting was logged on January 12.",
    "Our next step is on January 18.",
  ]);
  assert.deepEqual(
    paper.stories.map(({ headline }) => headline),
    ["Orrin writes back", "Tamsin is not a fit"],
  );
  assert.match(paper.stories[0].sentences[1], /The log says: “Tell me more”/);
  assert.deepEqual(paper.counts, {
    contacted: 4,
    emails: 3,
    calls: 1,
    visits: 0,
    messages: 0,
    talks: 0,
    replies: 2,
    meetings: 1,
    clients: 0,
  });
  assert.equal(paper.before.emails, 1);
  assert.deepEqual(
    paper.waiting.map(({ company }) => company),
    ["Harrow", "Undone"],
  );
  assert.deepEqual(
    paper.next.map(({ company }) => company),
    ["Orrin", "Quillmont"],
  );
  assert.equal(paper.news.length, 1);
});

test("says so when nothing happened, and never leads with a no", () => {
  const empty = makeEdition([], {}, [], "week", TODAY);
  assert.equal(empty.headline, "Nothing went out in the last 7 days");
  assert.equal(empty.lead, null);
  const sent = [event("Orrin", TODAY, "email")];
  const quiet = makeEdition(
    sent,
    { Orrin: stage("contacted") },
    [],
    "day",
    TODAY,
  );
  assert.equal(quiet.headline, "1 business contacted, no answers yet");
  const no = makeEdition(
    [...sent, event("Orrin", TODAY, "reply"), event("Orrin", TODAY, "no")],
    { Orrin: stage("notFit") },
    [],
    "day",
    TODAY,
  );
  assert.equal(no.headline, "1 reply in, none a yes");
  assert.equal(no.stories.length, 1);
});
