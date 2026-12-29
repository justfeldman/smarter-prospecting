import assert from "node:assert/strict";
import { mkdtempSync, statSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  connect,
  connectedAddress,
  disconnect,
  MailError,
  sendMail,
} from "./mail-account.ts";
import { batchFor, isName, pickAudience, recipientOf } from "./campaign.ts";
import type {
  Company,
  Contact,
  FitSummary,
  Pipeline,
  Stage,
} from "../../data/model.ts";
import { nextFollowUp, pinOf } from "./plan.ts";
import { TEMPLATES, writeDraft } from "./templates.ts";

const sender = {
  name: "Kit Sample",
  email: "kit@harrowgate.example",
  business: "Harrowgate Reels",
  address: "1 Sample Street, Brindle",
};

test("a follow-up falls on a working day and stops after four tries", () => {
  // 2026-12-29 is a Tuesday.
  assert.equal(nextFollowUp("email", 0, "2026-12-29"), "2027-01-01");
  assert.equal(nextFollowUp("call", 1, "2026-12-29"), "2027-01-04");
  assert.equal(nextFollowUp("email", 3, "2026-12-29"), null);
  assert.equal(nextFollowUp("reply", 2, "2027-01-01"), "2027-01-04");
  assert.equal(nextFollowUp("meeting", 0, "2026-12-29"), null);
});

test("a pin shows the latest step", () => {
  const pipeline = { followUp: null, tries: 1, last: "call" } as const;
  assert.equal(pinOf(null), "none");
  assert.equal(pinOf({ ...pipeline, stage: "contacted" }), "called");
  assert.equal(pinOf({ ...pipeline, stage: "replied" }), "replied");
  assert.equal(pinOf({ ...pipeline, stage: "ready" }), "none");
});

test("a draft fills in the names and says who sends it", () => {
  const company = { name: "Quillmont Outfitters", segment: "store" } as const;
  for (const template of TEMPLATES) {
    const { subject, body } = writeDraft(
      template,
      { ...company, country: "AU" },
      { name: "Dana Sample" },
      sender,
    );
    assert.match(body, /^Hi Dana,/);
    assert.ok(!/[{}[\]]/.test(subject + body), body);
    for (const needed of [sender.name, sender.business, sender.address])
      assert.ok(body.includes(needed));
    assert.match(body, /no thanks/);
  }
  const first = (country: "AU" | "CA") =>
    writeDraft(TEMPLATES[0], { ...company, country }, null, sender).body;
  assert.match(first("AU"), /moving to Australia/);
  assert.doesNotMatch(first("CA"), /Australia/);
});

test("an account is kept only when it works, and sends to one person", async (t) => {
  const got: string[] = [];
  const server = createServer((socket) => {
    let message = false;
    let rest = "";
    const say = (line: string) => socket.write(`${line}\r\n`);
    say("220 test");
    socket.on("error", () => {});
    socket.on("data", (data) => {
      const lines = (rest + data).split("\r\n");
      rest = lines.pop()!;
      for (const line of lines) {
        got.push(line);
        if (message) {
          if (line === ".") {
            message = false;
            say("250 ok");
          }
        } else if (/^EHLO/.test(line)) {
          say("250-test");
          say("250 AUTH PLAIN");
        } else if (/^AUTH/.test(line)) {
          const key = Buffer.from(line.split(" ")[2], "base64").toString();
          say(key.endsWith("a".repeat(16)) ? "235 ok" : "535 no");
        } else if (line === "DATA") {
          message = true;
          say("354 go");
        } else say("250 ok");
      }
    });
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  t.after(() => server.close());
  process.env.MAIL_TEST_PORT = String(
    (server.address() as { port: number }).port,
  );
  process.env.MAIL_DATA = mkdtempSync(join(tmpdir(), "mail-"));

  await assert.rejects(connect("me", sender.email, "b".repeat(16)), MailError);
  await assert.rejects(
    connect("me", sender.email, "my password"),
    /16 letters/,
  );
  assert.equal(await connectedAddress("me"), null);

  await connect("me", sender.email, "aaaa aaaa aaaa aaaa");
  assert.equal(await connectedAddress("me"), sender.email);
  const file = join(process.env.MAIL_DATA, "connections/me/gmail.json");
  assert.equal(statSync(file).mode & 0o777, 0o600);

  got.length = 0;
  const draft = { subject: "Hello", body: "Hi Dana" };
  await sendMail("me", "dana@quillmont.example", draft, sender.name);
  assert.deepEqual(
    got.filter((line) => /^RCPT/.test(line)),
    ["RCPT TO:<dana@quillmont.example>"],
  );
  assert.ok(got.includes("Subject: Hello"));
  assert.ok(got.includes("From: Kit Sample <kit@harrowgate.example>"));

  await disconnect("me");
  await assert.rejects(
    sendMail("me", "dana@quillmont.example", draft, sender.name),
    /No email account/,
  );
});

const company = (id: string, more: object = {}): Company => ({
  id,
  name: `Shop ${id}`,
  country: "AU",
  segment: "store",
  activity: null,
  locations: 1,
  phone: null,
  website: `https://www.shop-${id}.example/`,
  email: `hello@shop-${id}.example`,
  address: "1 Sample Street",
  city: "Brindle",
  province: "QLD",
  lng: 150,
  lat: -27,
  ...more,
});
const person = (companyId: string, more: object = {}): Contact => ({
  id: companyId,
  companyId,
  name: "Dana Sample",
  title: "Founder",
  email: null,
  phone: null,
  sourceUrl: "https://shop.example/team",
  isEdited: false,
  doNotEmail: false,
  ...more,
});

test("only what looks like a name is used as one", () => {
  for (const name of ["Dana Sample", "Jo-Ann O’Hara", "Élise De La"])
    assert.ok(isName(name), name);
  for (const name of [
    "Google Tag Manager",
    "I’m Dana Sample",
    "Gift Cards",
    "Master Injector",
    "Book Appointment",
    "Jane Doe",
    "OUR TEAM",
    "Dana",
  ])
    assert.ok(!isName(name), name);
});

test("the address is their own, and not the help desk", () => {
  const to = (more: object, contacts: Contact[] = []) =>
    recipientOf(company("a1234", more), contacts)?.email;
  assert.equal(to({}), "hello@shop-a1234.example");
  assert.equal(to({ email: "support@shop-a1234.example" }), undefined);
  assert.equal(to({ email: "info@theirdesigner.example" }), undefined);
  assert.equal(to({}, [person("a1234", { doNotEmail: true })]), undefined);
  assert.equal(
    to({}, [person("a1234", { email: "dana@shop-a1234.example" })]),
    "dana@shop-a1234.example",
  );
});

test("the audience leaves out refusals, agencies, chains and earlier contacts", () => {
  const all = [
    company("plain"),
    company("named"),
    company("refuses"),
    company("agency", { segment: "agency" }),
    company("chain", { locations: 90 }),
    company("known"),
    company("medium"),
    company("shared", { email: "hello@shop-named.example" }),
  ];
  const fit = {
    status: "done",
    score: 70,
    priority: "high",
    adTag: true,
  } as const;
  const fits = Object.fromEntries(all.map(({ id }) => [id, fit as FitSummary]));
  fits.medium = { ...fit, priority: "medium" };
  const refuses = {
    status: "done",
    lead: null,
    hasDecisionMaker: false,
    refusesEmail: true,
  } as const;
  const contacts = new Map([["named", [person("named")]]]);
  const known: Pipeline = {
    stage: "contacted",
    followUp: null,
    tries: 1,
    last: "call",
  };
  const names = (count: number) =>
    pickAudience(all, fits, contacts, { refuses }, { known }, count).map(
      ({ id }) => id,
    );
  assert.deepEqual(names(10), ["named", "plain"]);
  assert.deepEqual(names(1), ["named"]);
});

test("a batch has the follow-ups that are due and stops at an answer", () => {
  const all = ["fresh", "due", "later", "replied", "client", "four"].map((id) =>
    company(id),
  );
  const at = (stage: Stage, tries: number, followUp: string | null) => ({
    stage,
    tries,
    followUp,
    last: "email" as const,
  });
  const batch = batchFor(
    all,
    new Map([["due", [person("due")]]]),
    {},
    {
      due: at("contacted", 1, "2026-12-29"),
      later: at("contacted", 1, "2026-12-30"),
      replied: at("replied", 0, "2026-12-29"),
      client: at("client", 0, "2026-12-29"),
      four: at("contacted", 4, null),
    },
    sender,
    "2026-12-29",
    10,
  );
  assert.deepEqual(
    batch.map(({ companyId, tries, person }) => [companyId, tries, person]),
    [
      ["due", 1, "Dana Sample"],
      ["fresh", 0, null],
    ],
  );
  assert.match(batch[0].draft.body, /^Hi Dana,/);
  assert.match(batch[1].draft.body, /^Hi Shop fresh team,/);
});
