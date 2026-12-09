import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { migrateDatabase } from "../dist/db/migrate.js";
import { startLootTestServer } from "./lootTestServer.mjs";

test("timezone migration preserves existing accounts", async () => {
  const folder = await mkdtemp(join(tmpdir(), "flocksync-timezone-migration-"));
  const db = new Database(":memory:");
  try {
    const source = new URL("../drizzle/", import.meta.url);
    const journal = JSON.parse(await readFile(new URL("meta/_journal.json", source), "utf8"));
    journal.entries = journal.entries.filter((entry) => entry.idx < 18);
    await mkdir(join(folder, "meta"));
    await writeFile(join(folder, "meta", "_journal.json"), JSON.stringify(journal));
    for (const entry of journal.entries) await copyFile(new URL(`${entry.tag}.sql`, source), join(folder, `${entry.tag}.sql`));
    db.pragma("foreign_keys = ON");
    migrate(drizzle(db), { migrationsFolder: folder });
    const id = randomUUID();
    db.prepare("INSERT INTO users (id, email, username, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?, ?)")
      .run(id, "existing@example.com", "Existing", "hash", "MEMBER", 1);
    migrateDatabase(db); migrateDatabase(db);
    assert.equal(db.prepare("SELECT username FROM users WHERE id = ?").get(id).username, "Existing");
    assert.equal(db.prepare("SELECT count(*) AS n FROM user_timezones").get().n, 0);
    assert.deepEqual(db.pragma("foreign_key_check"), []);
  } finally { db.close(); await rm(folder, { recursive: true, force: true }); }
});

test("account time zones are validated, isolated, and survive restart", async (t) => {
  const fixture = await startLootTestServer(t);
  const { call, token } = fixture;
  const member = (await call("POST", "/api/auth/register", undefined, {
    email: "timezone-member@example.com", username: "TimezoneMember", password: "secret1"
  })).body.token;
  assert.equal((await call("GET", "/api/settings/timezone")).status, 401);
  assert.deepEqual((await call("GET", "/api/settings/timezone", token)).body, { timezone: null });
  assert.equal((await call("PUT", "/api/settings/timezone", token, { timezone: "Bad/Zone" })).status, 400);
  assert.deepEqual((await call("POST", "/api/settings/timezone/initialize", token, { timezone: "America/New_York" })).body,
    { timezone: "America/New_York" });
  assert.deepEqual((await call("POST", "/api/settings/timezone/initialize", token, { timezone: "UTC" })).body,
    { timezone: "America/New_York" });
  assert.deepEqual((await call("GET", "/api/settings/timezone", member)).body, { timezone: null });
  await call("PUT", "/api/settings/timezone", token, { timezone: "Asia/Kathmandu" });
  await fixture.restart();
  assert.deepEqual((await call("GET", "/api/settings/timezone", token)).body, { timezone: "Asia/Kathmandu" });
});

test("planned draft derives time and atomically rolls back failed initial reserves", async (t) => {
  const { call, token, database } = await startLootTestServer(t);
  const clock = Math.floor(Date.now() / 1000);
  const character = { guid: "one", name: "One Person", realm: "Realm", classId: 1, level: 60,
    isActive: true, role: { primaryRole: "DPS", offSpecEnabled: false, updatedAt: clock },
    gear: { items: [], updatedAt: clock }, lastSeenAt: clock };
  assert.equal((await call("POST", "/api/sync", token, { addonVersion: "test", exportedAt: clock,
    collectorGuild: { name: "Guild", realm: "Realm" }, officerCharacter: character, characters: [] })).status, 200);
  const future = new Date(Date.now() + 14 * 86400000);
  const date = future.toISOString().slice(0, 10);
  const weekdays = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
  const plan = await call("POST", "/api/raids", token, { teamType: "RAID", name: "Team", instanceName: "Example",
    raidSize: 10, scheduledDay: weekdays[future.getUTCDay()], startTime: "20:00", endTime: "23:00",
    timezone: "UTC", targetTanks: 1, targetHealers: 2, targetDps: 7, assignments: [], benchGuids: [] });
  assert.equal(plan.status, 201);
  const reserve = { itemId: 123, recipient: { kind: "GUEST", name: "Test Person" }, reason: "Officer choice" };
  const input = { raidTeamId: plan.body.id, localDate: date, name: "Raid", tiers: [{ name: "First", picks: 1 }],
    hardReserves: [reserve, reserve] };
  const path = "/api/loot/sessions/planned";
  assert.equal((await call("POST", path, undefined, input)).status, 401);
  const member = (await call("POST", "/api/auth/register", undefined, {
    email: "planned-member@example.com", username: "PlannedMember", password: "secret1"
  })).body.token;
  assert.equal((await call("POST", path, member, input)).status, 403);
  assert.equal((await call("POST", path, token, input)).status, 409);
  const db = new Database(database, { readonly: true });
  try {
    for (const table of ["loot_sessions", "loot_session_audit", "loot_raid_plans", "loot_hard_reserves", "loot_hard_reserve_audit"]) {
      assert.equal(db.prepare(`SELECT count(*) AS n FROM ${table}`).get().n, 0, table);
    }
  } finally { db.close(); }
  assert.equal((await call("POST", path, token, { ...input, raidTeamId: randomUUID() })).status, 404);
  const wrongDay = new Date(future.getTime() + 86400000).toISOString().slice(0, 10);
  assert.equal((await call("POST", path, token, { ...input, localDate: wrongDay })).status, 400);
  const created = await call("POST", path, token, { ...input, hardReserves: [reserve] });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal(created.body.scheduledAt, Date.parse(`${date}T20:00:00Z`) / 1000);
  assert.equal(created.body.instanceName, "Example");
  assert.equal((await call("GET", `/api/loot/sessions/${created.body.id}/hard-reserves`, token)).body.length, 1);
  assert.equal((await call("GET", `/api/soft-reserves/sessions/${created.body.id}`, token)).status, 200);
  const empty = await call("POST", path, token, { ...input, hardReserves: [] });
  assert.equal(empty.status, 201);
  const locked = await call("POST", `/api/loot-locks/${empty.body.id}/lock`, token,
    { expectedRevision: 0, reason: "Lock empty picks" });
  assert.equal(locked.status, 200, JSON.stringify(locked.body));
  assert.deepEqual(locked.body.snapshot.softReserves, []);
  assert.deepEqual(locked.body.snapshot.hardReserves, []);
});
