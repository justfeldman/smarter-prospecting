import assert from "node:assert/strict";
import { mkdtemp, stat, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { Company, Pipeline } from "../../data/model.ts";
import { acceptsMail } from "../outreach/mail-domain.ts";
import { findMeetings } from "../outreach/meetings.ts";
import { mayKeepEmail } from "./rules.ts";
import * as services from "./services.ts";
import { adoptOldFiles, forgetAll, get, put } from "./vault.ts";

const company = (id: string, more: Partial<Company> = {}) =>
  ({
    id,
    name: id,
    website: `https://${id}.example`,
    email: null,
    ...more,
  }) as Company;

test("finds meetings with companies we know, once each", () => {
  const stage = (stage: string) => ({ stage }) as Pipeline;
  const found = findMeetings(
    [
      {
        id: "2",
        at: "2027-02-03T10:00:00Z",
        emails: ["dana@quillmont.example"],
      },
      {
        id: "1",
        at: "2027-02-01T10:00:00Z",
        emails: ["me@us.example", "Kit@Quillmont.example"],
      },
      { id: "3", at: "2027-02-01T10:00:00Z", emails: ["a@orrin.example"] },
      {
        id: "4",
        at: "2027-02-01T10:00:00Z",
        emails: ["friend@elsewhere.example"],
      },
    ],
    [company("quillmont"), company("orrin")],
    new Map(),
    { orrin: stage("meeting"), quillmont: stage("contacted") },
  );
  assert.deepEqual(found, [{ companyId: "quillmont", day: "2027-02-01" }]);
});

test("asks each service with its own key, and keeps keys apart", async (t) => {
  const asked: string[] = [];
  const server = createServer((request, response) => {
    const { method, url, headers } = request;
    asked.push(`${method} ${decodeURIComponent(url!)}`);
    const answer = (json: object, status = 200) =>
      response.writeHead(status).end(JSON.stringify(json));
    const key = headers.authorization ?? headers["x-api-key"];
    if (url === "/users/me")
      return key === "Bearer calendly-key"
        ? answer({
            resource: { uri: "https://c/users/1", email: "kit@us.example" },
          })
        : answer({}, 401);
    if (url === "/account")
      return answer({ data: { email: "kit@us.example" } });
    if (url === "/auth/health")
      return answer({ is_logged_in: key === "apollo-key" });
    if (url!.startsWith("/scheduled_events?"))
      return answer({
        collection: [
          {
            uri: "https://c/scheduled_events/EV1",
            start_time: "2027-02-01T10:00:00Z",
          },
        ],
      });
    if (url!.startsWith("/scheduled_events/EV1/invitees"))
      return answer({ collection: [{ email: "dana@quillmont.example" }] });
    if (url!.startsWith("/domain-search"))
      return answer({
        data: {
          emails: [
            {
              value: "Dana@quillmont.example",
              first_name: "Dana",
              last_name: "Sample",
              position: "Owner",
              provenance: "found",
              sources: [{ uri: "https://quillmont.example/team" }],
            },
            {
              value: "lee@quillmont.example",
              first_name: "Lee",
              last_name: "Sample",
              position: null,
              provenance: "inferred",
              sources: [],
            },
            {
              value: "x@quillmont.example",
              first_name: null,
              last_name: null,
              position: null,
            },
          ],
        },
      });
    if (url!.startsWith("/mixed_people"))
      return answer({
        people: [
          {
            id: "p1",
            first_name: "Ash",
            last_name_obfuscated: "Sa***e",
            title: "CEO",
          },
        ],
      });
    return answer({
      person: {
        first_name: "Ash",
        last_name: "Sample",
        title: "CEO",
        email: "ash@quillmont.example",
        email_status: "guessed",
      },
    });
  }).listen(0, "127.0.0.1");
  t.after(() => server.close());
  await new Promise((resolve) => server.once("listening", resolve));
  process.env.SERVICES_TEST_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  process.env.MAIL_DATA = await mkdtemp(join(tmpdir(), "keys-"));

  await assert.rejects(
    services.findPeople("kit", "quillmont.example"),
    /Connect Hunter or Apollo/,
  );
  for (const [service, key] of [
    ["calendly", "wrong-key"],
    ["apollo", "wrong-key"],
  ] as const)
    await assert.rejects(
      services.connectService("kit", service, key),
      /did not accept that key/,
    );
  assert.equal(await services.serviceAccount("kit", "calendly"), null);
  await services.connectService("kit", "calendly", "calendly-key");
  await services.connectService("kit", "hunter", "hunter-key");
  await services.connectService("kit", "apollo", "apollo-key");
  assert.equal(
    await services.serviceAccount("kit", "hunter"),
    "kit@us.example",
  );
  assert.equal(await services.serviceAccount("dana", "hunter"), null);
  const file = join(process.env.MAIL_DATA, "connections/kit/hunter.json");
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  await assert.rejects(put("../kit", "hunter", {}), /Not a user/);

  const day = new Date("2027-01-01T00:00:00Z");
  assert.deepEqual(await services.calendlyMeetings("kit", day, day), [
    {
      id: "EV1",
      at: "2027-02-01T10:00:00Z",
      emails: ["dana@quillmont.example"],
    },
  ]);
  const people = await services.findPeople("kit", "quillmont.example");
  assert.deepEqual(
    people.map(({ name, email, page, id }) => [name, email, page, id]),
    [
      [
        "Dana Sample",
        "dana@quillmont.example",
        "https://quillmont.example/team",
        null,
      ],
      ["Lee Sample", "lee@quillmont.example", null, null],
      ["Ash Sa***e", null, null, "p1"],
    ],
  );
  // An address that Apollo only guessed is not kept.
  const ash = await services.reveal("kit", "p1");
  assert.deepEqual([ash.name, ash.email], ["Ash Sample", null]);
  assert.ok(asked.some((line) => line.includes("domain=quillmont.example")));

  await forgetAll("kit");
  assert.equal(await services.serviceAccount("kit", "apollo"), null);
  await writeFile(
    join(process.env.MAIL_DATA, "email-account.json"),
    '{"address":"a"}',
  );
  await adoptOldFiles("kit");
  assert.deepEqual(await get("kit", "gmail"), { address: "a" });
});

test("keeps a bought address only where the law allows it", () => {
  assert.equal(mayKeepEmail("AU", null), false);
  assert.equal(mayKeepEmail("CA", null), false);
  assert.equal(mayKeepEmail("AU", "https://quillmont.example/team"), true);
  assert.equal(mayKeepEmail("US", null), true);
});

test("tells whether a domain can take email, without sending any", async () => {
  const fail = (code: string) => () =>
    Promise.reject(Object.assign(new Error(code), { code }));
  const check = (resolveMx: unknown, lookup: unknown = fail("ENOTFOUND")) =>
    acceptsMail("dana@quillmont.example", { resolveMx, lookup } as never);
  const mx = (exchange: string) => async () => [{ exchange, priority: 1 }];
  assert.equal(await check(mx("mail.quillmont.example")), "yes");
  assert.equal(await check(mx("")), "no");
  assert.equal(await check(fail("ENOTFOUND")), "no");
  assert.equal(await check(fail("ETIMEOUT")), "unknown");
  assert.equal(await check(fail("ENODATA")), "no");
  assert.equal(await check(fail("ENODATA"), async () => ({})), "unknown");
});
