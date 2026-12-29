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

  await assert.rejects(connect(sender.email, "b".repeat(16)), MailError);
  await assert.rejects(connect(sender.email, "my password"), /16 letters/);
  assert.equal(await connectedAddress(), null);

  await connect(sender.email, "aaaa aaaa aaaa aaaa");
  assert.equal(await connectedAddress(), sender.email);
  const file = join(process.env.MAIL_DATA, "email-account.json");
  assert.equal(statSync(file).mode & 0o777, 0o600);

  got.length = 0;
  const draft = { subject: "Hello", body: "Hi Dana" };
  await sendMail("dana@quillmont.example", draft, sender.name);
  assert.deepEqual(
    got.filter((line) => /^RCPT/.test(line)),
    ["RCPT TO:<dana@quillmont.example>"],
  );
  assert.ok(got.includes("Subject: Hello"));
  assert.ok(got.includes("From: Kit Sample <kit@harrowgate.example>"));

  await disconnect();
  await assert.rejects(
    sendMail("dana@quillmont.example", draft, sender.name),
    /No email account/,
  );
});
