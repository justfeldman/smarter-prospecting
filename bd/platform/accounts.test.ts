import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import {
  findInvitation,
  hasAccounts,
  invite,
  join,
  makeFirstAccount,
  removeMember,
  sessionFor,
  signIn,
  signOut,
} from "./accounts.ts";
import type { Database } from "./db.ts";
import type { ApiError } from "./errors.ts";
import { ensureOrganization } from "./organizations.ts";
import { noticesSeenAt, saveNoticesSeen } from "./notices.ts";
import { latestSteps, outreachEvents, progress } from "./progress.ts";
import { COOKIE, memberships, type Session, sessionOf } from "./session.ts";
import { ensureSession } from "./setup.ts";
import { DATABASES, empty } from "./test-stores.ts";
import { Store } from "../src/data/app-store.ts";

const code = (expected: string) => (error: ApiError) =>
  error.code === expected || assert.fail(`${error.code ?? error.stack}`);
const asking = (host: string, token?: string, more = {}) =>
  new Headers({
    host,
    ...(token && { cookie: `other=1; ${COOKIE}=${token}` }),
    ...more,
  });
const HOME = "localhost:3100";
for (const [name, open] of DATABASES)
  describe(`accounts, ${name}`, () => {
    // The wait after wrong passwords goes by address, so each database has its own.
    const domain = `${name.replace(/\W/g, "")}.example`;
    const kit = {
      name: "Kit Sample",
      email: `Kit@${domain}`,
      password: "a long password",
    };
    const dana = {
      name: "Dana Sample",
      email: `dana@${domain}`,
      password: "another long one",
    };

    let db: Database;
    let owner: Session;
    before(async () => {
      process.env.PLATFORM_LOCAL_USER = "owner@prospect-map.invalid";
      db = await empty(open);
      await ensureOrganization(
        db,
        "My business",
        "owner@prospect-map.invalid",
        "Owner",
      );
      [owner] = await memberships(db, "owner@prospect-map.invalid");
    });
    after(() => {
      delete process.env.APP_URL;
      delete process.env.PLATFORM_LOCAL_USER;
      return db.end();
    });

    test("works without an account, on this computer only", async () => {
      assert.deepEqual(await sessionOf(db, asking(HOME)), owner);
      await assert.rejects(
        sessionOf(db, asking("app.harrowgate.example")),
        code("local_only"),
      );
      process.env.APP_URL = "https://app.harrowgate.example";
      // Open to others, so nobody is let in without signing in, whatever address they claim.
      for (const host of ["app.harrowgate.example", HOME])
        await assert.rejects(
          sessionOf(db, asking(host)),
          code("not_signed_in"),
        );
      delete process.env.APP_URL;
    });

    test("the first account keeps the work that was done before", async () => {
      await new Store(db, owner).createList("Before");
      await assert.rejects(
        makeFirstAccount(db, owner, { ...kit, password: "short" }),
        code("short"),
      );
      const token = await makeFirstAccount(db, owner, kit);
      assert.ok(await hasAccounts(db));
      await assert.rejects(makeFirstAccount(db, owner, dana), code("exists"));
      const session = await sessionOf(db, asking(HOME, token));
      assert.deepEqual(session, owner);
      assert.equal((await new Store(db, session).lists()).length, 1);
      await assert.rejects(sessionOf(db, asking(HOME)), code("not_signed_in"));
      // Work in the background still finds its user, whose address changed.
      assert.deepEqual(await ensureSession(db, false), owner);
      const { rows } = await db.query<{ all: string }>(
        "SELECT (SELECT string_agg(password_hash, ' ') FROM users) || (SELECT token_hash FROM sign_ins) AS all",
      );
      assert.ok(!rows[0].all.includes(kit.password));
      assert.ok(!rows[0].all.includes(token));
    });

    test("signs in and out, and stops somebody who guesses", async () => {
      const token = await signIn(
        db,
        ` ${kit.email.toUpperCase()} `,
        kit.password,
      );
      assert.ok(await sessionFor(db, token));
      await signOut(db, token);
      assert.equal(await sessionFor(db, token), null);
      await assert.rejects(
        signIn(db, "nobody@harrowgate.example", "a long password"),
        code("wrong"),
      );
      for (let i = 0; i < 5; i++)
        await assert.rejects(signIn(db, kit.email, "wrong"), code("wrong"));
      await assert.rejects(
        signIn(db, kit.email, kit.password),
        code("too_many"),
      );
    });

    test("an invitation works once, and a member sees only their own progress", async () => {
      const link = await invite(db, owner, { name: "Dana" });
      assert.equal((await findInvitation(db, link))?.name, "Dana");
      await assert.rejects(
        join(db, link, { ...dana, email: kit.email }),
        code("taken"),
      );
      const token = await join(db, link, dana);
      await assert.rejects(join(db, link, dana), code("expired"));
      const session = (await sessionFor(db, token))!;
      assert.equal(session.role, "member");
      await assert.rejects(
        invite(db, session, { name: "Friend" }),
        code("owners_only"),
      );
      await assert.rejects(
        removeMember(db, session, owner.userId),
        code("owners_only"),
      );

      const { rows } = await db.query<{ id: string }>(
        "INSERT INTO companies (organization_id, name) VALUES ($1, 'Quillmont') RETURNING id",
        [owner.organizationId],
      );
      const theirs = new Store(db, session);
      await theirs.logOutreach(rows[0].id, "email", "Hello", null);
      await theirs.logOutreach(rows[0].id, "call", "", null);
      await theirs.saveStage(rows[0].id, "client");
      const count = async (who: Session) =>
        (await progress(db, who, "2020-01-01T00:00:00Z")).map((p) => [
          p.name,
          p.companies,
          p.emails,
          p.calls,
          p.clients,
        ]);
      const done = ["Dana Sample", 1, 1, 1, 1];
      assert.deepEqual(await count(owner), [["Kit Sample", 0, 0, 0, 0], done]);
      assert.deepEqual(await count(session), [done]);
      const steps = await latestSteps(db, owner, 10);
      assert.deepEqual(
        steps.map(({ name, kind, company }) => [name, kind, company]),
        [
          ["Dana Sample", "call", "Quillmont"],
          ["Dana Sample", "email", "Quillmont"],
        ],
      );
      // What companies answer is news to each member until they have seen it.
      await theirs.logOutreach(rows[0].id, "reply", "Tell me more", null);
      const answer = (await outreachEvents(db, owner)).at(-1)!;
      assert.deepEqual(
        [answer.kind, answer.text, answer.by],
        ["reply", "Tell me more", "Dana Sample"],
      );
      await saveNoticesSeen(db, owner, answer.at);
      assert.equal(await noticesSeenAt(db, owner), answer.at);
      assert.ok((await noticesSeenAt(db, session)) < answer.at);
      await saveNoticesSeen(db, owner, "2020-01-01T00:00:00Z");
      assert.equal(await noticesSeenAt(db, owner), answer.at);

      // Each writes under their own name.
      const sender = {
        name: "Dana",
        email: dana.email,
        business: "Harrowgate",
        address: "1 Sample St",
      };
      await theirs.saveSender(sender);
      assert.deepEqual(await theirs.sender(), sender);
      const mine = new Store(db, owner);
      assert.equal(await mine.sender(), null);
      const record = (await mine.record(rows[0].id))!;
      assert.equal(record.history[0].by, "Dana Sample");
      assert.equal(
        (await theirs.record(rows[0].id))!.history[0].by,
        null,
        "nobody is told their own name",
      );
    });

    test("one person looks after a prospect, and a wrong entry can be taken back", async () => {
      const mine = new Store(db, owner);
      const [, member] = await progress(db, owner, "2020-01-01T00:00:00Z");
      const { rows } = await db.query<{ id: string }>(
        "INSERT INTO companies (organization_id, name) VALUES ($1, 'Thistlewick') RETURNING id",
        [owner.organizationId],
      );
      const [{ id }] = rows;
      const card = async () => (await mine.record(id))!;
      const before = (await outreachEvents(db, owner)).length;
      const had = (await card()).outreach.length;

      await mine.saveOwner(id, member.userId);
      assert.equal((await card()).ownerId, member.userId);
      await assert.rejects(mine.saveOwner(id, id), code("not_found"));

      await mine.logOutreach(id, "visit", "", null);
      await mine.logOutreach(id, "talk", "Liked the samples", "2027-01-05");
      await mine.saveStage(id, "notFit");
      assert.equal((await card()).pipeline?.stage, "notFit");
      // Reaching out does not take a prospect from whoever looks after it.
      assert.equal((await card()).ownerId, member.userId);

      const [talk, visit] = (await card()).outreach;
      await mine.changeOutreach(id, talk.id, "Liked two samples");
      assert.equal((await card()).outreach[0].text, "Liked two samples");
      await mine.removeOutreach(id, talk.id);
      assert.equal((await card()).pipeline?.stage, "contacted");
      await mine.removeOutreach(id, visit.id);
      assert.equal((await card()).outreach.length, had);
      assert.equal((await card()).pipeline?.followUp ?? null, null);
      assert.equal((await outreachEvents(db, owner)).length, before);
      await assert.rejects(
        mine.removeOutreach(id, visit.id),
        code("not_found"),
      );
    });

    test("a new password signs out, and removing ends access at once", async () => {
      const [, member] = await progress(db, owner, "2020-01-01T00:00:00Z");
      const old = await signIn(db, dana.email, dana.password);
      const link = await invite(db, owner, { userId: member.userId });
      const now = await join(db, link, {
        name: "Dana Sample",
        email: "ignored@harrowgate.example",
        password: "a third long one",
      });
      assert.equal(await sessionFor(db, old), null);
      assert.ok(await sessionFor(db, now));
      await assert.rejects(
        removeMember(db, owner, owner.userId),
        code("yourself"),
      );
      await removeMember(db, owner, member.userId);
      assert.equal(await sessionFor(db, now), null);
      await assert.rejects(
        signIn(db, dana.email, "a third long one"),
        code("wrong"),
      );
      // What they did stays.
      assert.equal((await latestSteps(db, owner, 10)).length, 3);
    });
  });
