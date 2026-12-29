import assert from "node:assert/strict";
import { mkdtemp, readFile, stat } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { Company, Contact, Pipeline } from "../../data/model.ts";
import { findReplies, type Message, readExport } from "./replies.ts";

const companies = ["quillmont", "varnholt"].map((id) => ({
  id,
  email: `hello@${id}.example`,
  website: `http://www.${id}.example`,
})) as Company[];
const contacts = new Map([
  ["varnholt", [{ email: "dana@other.example" } as Contact]],
]);
const written = { stage: "contacted" } as Pipeline;
const read = (
  messages: Partial<Message>[],
  pipelines: Record<string, Pipeline> = {
    quillmont: written,
    varnholt: written,
  },
) =>
  findReplies(
    messages.map((m) => ({
      from: "hello@quillmont.example",
      subject: "Re: A question",
      text: "Sounds good",
      at: "2026-12-20T00:00:00.000Z",
      ...m,
    })),
    companies,
    contacts,
    pipelines,
    companies.map(({ id }) => ({
      companyId: id,
      kind: "email" as const,
      at: "2026-12-10T00:00:00.000Z",
    })),
  ).map(({ companyId, kind }) => [companyId, kind]);

test("finds answers by address, contact and website, and nothing else", () => {
  assert.deepEqual(read([{}]), [["quillmont", "reply"]]);
  assert.deepEqual(read([{ from: "Boss@Quillmont.example" }]), [
    ["quillmont", "reply"],
  ]);
  assert.deepEqual(read([{ from: "dana@other.example" }]), [
    ["varnholt", "reply"],
  ]);
  for (const other of [
    { from: "friend@elsewhere.example" },
    { from: "mailer-daemon@quillmont.example" },
    { subject: "Automatic reply: A question" },
    { at: "2026-12-01T00:00:00.000Z" },
    { at: null, subject: "Our winter sale" },
    { from: "" },
  ])
    assert.deepEqual(read([other]), []);
});

test("takes a no as a no, and not our own words as theirs", () => {
  assert.deepEqual(read([{ text: "No thanks." }, {}]), [["quillmont", "no"]]);
  assert.deepEqual(read([{}, { text: "Please remove us from your list" }]), [
    ["quillmont", "no"],
  ]);
  const ours = 'reply "no thanks" and I will not write again';
  for (const quote of [
    `On Mon, Dec 14, 2026 at 9:00 AM Sam wrote:\n> ${ours}`,
    `\r\n________________________________\r\nFrom: Sam\r\n${ours}`,
    `\r\nFrom: Sam <sam@us.example> Sent: Monday ${ours}`,
  ])
    assert.deepEqual(read([{ text: `Tell me more. ${quote}` }]), [
      ["quillmont", "reply"],
    ]);
  // Somebody who answered before can still say no.
  const later = { quillmont: { stage: "replied" } as Pipeline };
  assert.deepEqual(read([{}], later), []);
  assert.deepEqual(read([{ text: "Not interested" }], later), [
    ["quillmont", "no"],
  ]);
});

test("reads a file that Outlook exported", () => {
  const file =
    '\uFEFF"Subject","Body","From: (Name)","From: (Address)"\r\n"Re: A question","Yes, ""please""\r\nCall me","Dana","dana@other.example"\r\n';
  assert.deepEqual(readExport(file), [
    {
      from: "dana@other.example",
      subject: "Re: A question",
      text: 'Yes, "please"\nCall me',
      at: null,
    },
  ]);
  assert.equal(readExport("Name,Phone\nDana,1"), null);
});

test("signs in to Outlook, reads new messages and keeps its place", async (t) => {
  let pending = true;
  const asked: string[] = [];
  const sent: unknown[] = [];
  const server = createServer(async (request, response) => {
    let body = "";
    for await (const chunk of request) body += chunk;
    const url = decodeURIComponent(request.url!.replaceAll("+", " "));
    asked.push(url);
    const answer = (json: object, status = 200) =>
      response.writeHead(status).end(JSON.stringify(json));
    if (url === "/devicecode")
      return answer({
        device_code: "device",
        user_code: "ABCD",
        verification_uri: "https://sign-in.example",
      });
    if (url === "/token") {
      if (body.includes("device_code") && pending)
        return answer({ error: "authorization_pending" }, 400);
      return answer({ access_token: "access", refresh_token: "secret-2" });
    }
    assert.equal(request.headers.authorization, "Bearer access");
    if (url === "/me") return answer({ mail: "me@us.example" });
    if (url === "/me/sendMail") {
      sent.push(JSON.parse(body));
      return response.writeHead(202).end();
    }
    return answer({
      value: [
        {
          from: { emailAddress: { address: "hello@quillmont.example" } },
          subject: "Re: A question",
          receivedDateTime: "2027-01-05T10:00:00Z",
          bodyPreview: "Yes",
        },
      ],
      // Somebody else's address must not be given our permission.
      "@odata.nextLink": "https://elsewhere.example/more",
    });
  }).listen(0, "127.0.0.1");
  t.after(() => server.close());
  await new Promise((resolve) => server.once("listening", resolve));
  process.env.OUTLOOK_TEST_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  process.env.MAIL_DATA = await mkdtemp(join(tmpdir(), "mail-"));
  const outlook = await import("./outlook.ts");
  const id = "1234abcd-12ab-34cd-56ef-1234567890ab";
  await assert.rejects(outlook.beginSignIn("nonsense"), outlook.OutlookError);
  assert.equal((await outlook.beginSignIn(id)).code, "ABCD");
  assert.equal(await outlook.finishSignIn("me", id, "device"), false);
  pending = false;
  assert.equal(await outlook.finishSignIn("me", id, "device"), true);
  assert.equal(await outlook.outlookAddress("me"), "me@us.example");
  const file = join(process.env.MAIL_DATA, "connections/me/outlook.json");
  assert.equal((await stat(file)).mode & 0o777, 0o600);

  const inbox = (await outlook.newMessages("me"))!;
  assert.deepEqual(inbox.messages, [
    {
      from: "hello@quillmont.example",
      subject: "Re: A question",
      text: "Yes",
      at: "2027-01-05T10:00:00.000Z",
    },
  ]);
  await inbox.done();
  assert.match(await readFile(file, "utf8"), /2027-01-05T10:00:00.000Z/);
  await outlook.newMessages("me");
  assert.match(asked.at(-1)!, /receivedDateTime gt 2027-01-05T10:00:00.000Z/);
  await outlook.sendWithOutlook("me", "hello@quillmont.example", {
    subject: "Hi",
    body: "There",
  });
  assert.equal(sent.length, 1);
  await outlook.disconnectOutlook("me");
  assert.equal(await outlook.newMessages("me"), null);
});
