import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { findInvitation, makeFirstAccount } from "./accounts.ts";
import { backUp, backups, isBackupDue } from "./backup.ts";
import { openEmbedded } from "./embedded.ts";
import { up } from "./migrate.ts";
import { ensureSession, welcomeOwner } from "./setup.ts";

test("a nightly copy opens again, and only three are kept", async () => {
  const folder = mkdtempSync(join(tmpdir(), "hosting-"));
  const data = join(folder, "platform");
  const database = await openEmbedded(data);
  try {
    await up(database);
    const session = await ensureSession(database);
    const { file } = await backUp(database, data);
    const restored = join(folder, "restored");
    mkdirSync(restored);
    execFileSync("tar", ["-xzf", file, "-C", restored]);
    const copy = await openEmbedded(join(restored, "platform"));
    const { rows } = await copy.query("SELECT id FROM organizations");
    await copy.end();
    assert.deepEqual(rows, [{ id: session.organizationId }]);
    assert.equal(statSync(join(folder, "backups")).mode & 0o777, 0o700);
    for (const day of [1, 2, 3, 4])
      execFileSync("cp", [
        file,
        join(folder, "backups", `prospect-map-2020-01-0${day}T000000.tar.gz`),
      ]);
    await backUp(database, data);
    assert.equal((await backups(data)).length, 3);
  } finally {
    await database.end();
    rmSync(folder, { recursive: true });
  }
});

test("copies are due once a night", () => {
  const at = (day: number, hour: number) => new Date(2026, 11, day, hour);
  const last = at(10, 3).toISOString();
  assert.equal(isBackupDue(undefined, at(10, 14)), true);
  assert.equal(isBackupDue(last, at(10, 4)), false);
  assert.equal(isBackupDue(last, at(10, 20)), false);
  assert.equal(isBackupDue(last, at(11, 2)), true);
  assert.equal(isBackupDue(last, at(12, 14)), true);
});

test("a new shared copy gives its owner one link, until there is an account", async (t) => {
  const folder = mkdtempSync(join(tmpdir(), "hosting-"));
  const database = await openEmbedded(join(folder, "platform"));
  const said: string[] = [];
  t.mock.method(console, "log", (text: string) => said.push(text));
  const before = process.env.RENDER_EXTERNAL_URL;
  try {
    await up(database);
    const session = await ensureSession(database);
    delete process.env.RENDER_EXTERNAL_URL;
    await welcomeOwner(database);
    assert.equal(said.length, 0);
    process.env.RENDER_EXTERNAL_URL = "https://map.example";
    await welcomeOwner(database);
    const token = /https:\/\/map\.example\/join\/([\w-]+)$/.exec(said[0])![1];
    assert.equal((await findInvitation(database, token))?.role, "owner");
    await makeFirstAccount(database, session, {
      name: "Kit",
      email: "kit@us.example",
      password: "long enough words",
    });
    await welcomeOwner(database);
    assert.equal(said.length, 1);
  } finally {
    if (before === undefined) delete process.env.RENDER_EXTERNAL_URL;
    else process.env.RENDER_EXTERNAL_URL = before;
    await database.end();
    rmSync(folder, { recursive: true });
  }
});
