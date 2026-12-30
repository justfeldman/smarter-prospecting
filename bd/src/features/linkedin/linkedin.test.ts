import assert from "node:assert/strict";
import { test } from "node:test";
import type {
  Company,
  Contact,
  FitSummary,
  LinkedInMessage,
  Pipeline,
  Research,
} from "../../data/model.ts";
import { todosOf } from "../go/queue.ts";
import type { NewsItem } from "../news/suggest.ts";
import { nextPeople, resultsOf } from "./pick.ts";
import {
  angleOf,
  personUrl,
  profileOf,
  SHORT,
  writeAfter,
  writeInvitation,
} from "./write.ts";

const TODAY = "2026-12-29";
const company = (id: string, more: Partial<Company> = {}) =>
  ({
    id,
    name: `${id} Med Spa Inc.`,
    segment: "medspa",
    country: "CA",
    city: "Hamilton",
    locations: 1,
    phone: "+1 555 0100",
    ...more,
  }) as Company;
const contact = (companyId: string, name: string, title: string | null) =>
  ({ companyId, name, title, isEdited: false }) as Contact;
const high = {
  status: "done",
  score: 80,
  priority: "high",
  adTag: true,
} as FitSummary;
const message = (
  status: LinkedInMessage["status"],
  more: Partial<LinkedInMessage> = {},
): LinkedInMessage => ({
  person: "Dana Whitlock",
  title: "Owner",
  profileUrl: null,
  angle: null,
  text: "Hi",
  status,
  at: "2026-12-20T10:00:00.000Z",
  ...more,
});
const pipeline = (more: Partial<Pipeline>): Pipeline => ({
  stage: "contacted",
  followUp: null,
  tries: 1,
  last: "linkedin",
  ...more,
});
const article = (more: Partial<NewsItem>) =>
  ({
    companyId: "Quillmont",
    title: "Quillmont opens a second clinic",
    publisher: "The Example Post",
    url: "https://post.example/1",
    topic: "opening",
    publishedOn: "2026-12-20",
    seenOn: "2026-12-21",
    ...more,
  }) as NewsItem;
const research = (findings: object) =>
  ({
    status: "done",
    at: "",
    findings: { news: [], about: null, ...findings },
  }) as unknown as Research;

test("writes from recent good news, and never from old or bad news", () => {
  const record = { company: company("Quillmont"), research: null };
  assert.equal(
    angleOf(record, [article({})], TODAY)?.hook,
    "I read “Quillmont opens a second clinic”.",
  );
  for (const wrong of [
    { topic: "trouble" as const },
    { topic: "mention" as const },
    { publishedOn: "2026-09-01" },
    { companyId: "Tarrowby" },
  ])
    assert.equal(angleOf(record, [article(wrong)], TODAY), null);
  const about = { text: "Family run.", url: "https://q.example/about" };
  const own = {
    ...record,
    research: research({
      about,
      news: [
        { title: "Undated", url: "https://q.example/a", date: "" },
        { title: "Old", url: "https://q.example/b", date: "2020-01-01" },
      ],
    }),
  };
  assert.deepEqual(angleOf(own, [], TODAY), { found: about, hook: null });
});

test("an invitation fits every account and claims nothing we do not know", () => {
  const place = company("Quillmont");
  assert.equal(
    writeInvitation("Dana Whitlock", place, null),
    "Hi Dana, I came across Quillmont Med Spa in Hamilton. I help clinics turn footage they already have into video ads. Would be great to connect.",
  );
  for (const name of [
    "Q",
    "The Very Long Name of a Business That Goes On ".repeat(6),
  ])
    for (const hook of [null, "I read “Something new”.", "x".repeat(400)])
      assert.ok(
        writeInvitation("Dana Whitlock", { ...place, name }, hook).length <=
          SHORT,
      );
  assert.doesNotMatch(
    writeInvitation("Dana", { ...place, name: "Hamilton Glow" }, null),
    / in Hamilton/,
  );
  assert.match(
    writeAfter("Dana Whitlock", company("Q", { country: "AU" }), null),
    /moving to Australia/,
  );
});

test("takes only the link of a person's own page", () => {
  assert.equal(
    profileOf("ca.linkedin.com/in/dana-example?utm=1"),
    "https://www.linkedin.com/in/dana-example/",
  );
  for (const wrong of [
    "https://www.linkedin.com/company/quillmont",
    "https://evil.example/linkedin.com/in/dana",
    "javascript:alert(1)",
  ])
    assert.equal(profileOf(wrong), null);
  assert.match(
    personUrl({ person: "Dana Whitlock", profileUrl: null }, "Quillmont Inc."),
    /keywords=Dana\+Whitlock\+Quillmont$/,
  );
});

test("picks decision-makers nobody is in touch with", () => {
  const ids = ["a", "b", "c", "d", "e", "f"];
  const chosen = nextPeople(
    ids.map((id) => company(id)),
    new Map([
      ["a", [contact("a", "Dana Whitlock", "Marketing Manager")]],
      ["b", [contact("b", "Kit Orrin", "Owner")]],
      ["c", [contact("c", "Sam Tallis", "Receptionist")]],
      ["d", [contact("d", "Lee Marsh", "Owner")]],
      ["e", [contact("e", "Kit Orrin", "Owner")]],
      ["f", [contact("f", "Ash Vale", "Owner")]],
    ]),
    Object.fromEntries(ids.map((id) => [id, high])),
    { d: pipeline({}) },
    { f: { refusesEmail: true } as never },
    {},
    20,
  );
  assert.deepEqual(
    chosen.map(({ person }) => person.name),
    ["Kit Orrin", "Dana Whitlock"],
  );
});

test("counts an answer only after our message", () => {
  const touch = (companyId: string, kind: "linkedin" | "reply") => ({
    companyId,
    kind,
    at: "",
  });
  assert.deepEqual(
    resultsOf(
      { a: message("done", { acceptedAt: TODAY }), b: message("sent") },
      [
        touch("b", "reply"),
        touch("a", "linkedin"),
        touch("b", "linkedin"),
        touch("a", "reply"),
      ],
    ),
    { sent: 2, accepted: 1, replied: 1, meetings: 0 },
  );
});

test("the phone shows who waits for us first, each company once", () => {
  const base = {
    waiting: [
      {
        companyId: "r",
        text: "Tell me more",
        at: "2026-12-28T10:00:00Z",
      } as never,
    ],
    messages: {
      r: message("accepted"),
      m: message("accepted"),
      s: message("sent"),
      later: message("sent"),
      i: message("approved"),
      gone: message("approved"),
    },
    pipelines: {
      r: pipeline({ stage: "replied", followUp: TODAY }),
      m: pipeline({ followUp: TODAY }),
      s: pipeline({ followUp: "2026-12-28" }),
      later: pipeline({ followUp: "2027-01-05" }),
      f: pipeline({ last: "call", followUp: "2026-12-20" }),
      tired: pipeline({ last: "email", tries: 4, followUp: "2026-12-20" }),
      gone: pipeline({ stage: "notFit" }),
    },
    daily: [],
    ready: [],
    companies: [company("n"), company("mute", { phone: null }), company("no")],
    fits: { n: high, mute: high, no: high },
    refused: (id: string) => id === "no",
    hasName: () => false,
    isOpen: () => true,
    today: TODAY,
  };
  assert.deepEqual(
    todosOf(base).map(({ companyId, task }) => `${companyId} ${task}`),
    ["r reply", "m message", "s accepted", "f follow", "i invite", "n call"],
  );
  assert.deepEqual(todosOf({ ...base, daily: [company("listed")] }).at(-1), {
    companyId: "listed",
    task: "call",
    why: "On today’s list.",
  });
});
