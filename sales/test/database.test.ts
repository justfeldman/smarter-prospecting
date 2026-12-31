import assert from "node:assert/strict";
import { test } from "node:test";
import { openDatabase, runAs } from "./fake-supabase.ts";

const db = await openDatabase();
const idOf = async (email: string) =>
  (
    await db.query<{ id: string }>(
      "select id from auth.users where email = $1",
      [`${email}@sales.example`],
    )
  ).rows[0].id;
const [robin, sam, stranger] = await Promise.all(
  ["robin", "sam", "stranger"].map(idOf),
);
type Row = { id: string; stage: string; log: { stage: string; by: string }[] };
const add =
  "insert into leads (site, name) values ('quillmont.example', 'Quillmont') on conflict (site) do nothing returning *";

test("only the team sees and changes leads", async () => {
  const [lead] = await runAs<Row>(db, robin, add);
  assert.equal(lead.stage, "new");
  assert.equal((await runAs(db, sam, "select * from leads")).length, 1);
  assert.equal((await runAs(db, stranger, "select * from leads")).length, 0);
  assert.equal((await runAs(db, stranger, "select * from team")).length, 0);
  assert.equal(
    (await runAs(db, stranger, "update leads set name = 'x' returning *"))
      .length,
    0,
  );
  await assert.rejects(runAs(db, stranger, add), /row-level security/);
  await assert.rejects(
    runAs(db, stranger, "insert into team values ($1, 'Me')", [stranger]),
    /permission denied/,
  );
  await assert.rejects(
    runAs(db, null, "select * from leads"),
    /permission denied/,
  );
  await assert.rejects(
    runAs(db, robin, "delete from leads"),
    /permission denied/,
  );
});

test("the same website is added once, also after it was taken off", async () => {
  await runAs(db, robin, "update leads set stage = 'removed'");
  assert.equal((await runAs(db, sam, add)).length, 0);
});

test("the database writes the history, and nobody can change it", async () => {
  await runAs(db, sam, "update leads set stage = 'contacted'");
  const [lead] = await runAs<Row>(
    db,
    sam,
    "update leads set log = '[]', note = 'Call back' returning *",
  );
  assert.deepEqual(
    lead.log.map(({ stage, by }) => [stage, by]),
    [
      ["new", "Robin"],
      ["removed", "Robin"],
      ["contacted", "Sam"],
    ],
  );
});

test("a wrong stage, owner or address is refused", async () => {
  for (const change of [
    "stage = 'maybe'",
    "owner = 'Nobody'",
    "website = 'javascript:alert(1)'",
  ])
    await assert.rejects(
      runAs(db, robin, `update leads set ${change}`),
      /violates/,
    );
});
