import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { test } from "node:test";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { migrateDatabase } from "../dist/db/migrate.js";
import { startLootTestServer } from "./lootTestServer.mjs";

test("upgrading existing raid plans leaves ownership unknown without changing data", async () => {
  const folder = await mkdtemp(join(tmpdir(), "flocksync-raid-guild-migration-"));
  const db = new Database(":memory:");
  try {
    const source = new URL("../drizzle/", import.meta.url);
    const journal = JSON.parse(await readFile(new URL("meta/_journal.json", source), "utf8"));
    journal.entries = journal.entries.slice(0, 16);
    await mkdir(join(folder, "meta"));
    await writeFile(join(folder, "meta", "_journal.json"), JSON.stringify(journal));
    for (const entry of journal.entries) await copyFile(new URL(`${entry.tag}.sql`, source), join(folder, `${entry.tag}.sql`));
    db.pragma("foreign_keys = ON");
    migrate(drizzle(db), { migrationsFolder: folder });
    const id = randomUUID();
    db.prepare("INSERT INTO guild_identity VALUES (?, ?, ?, ?)").run("server", "Guild", "1", 1);
    db.prepare("INSERT INTO raid_teams VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .run(id, "Existing", "RAID", "Example", 10, "MON", "20:00", "23:00", "UTC", 1, 2, 7, "[]", '["one"]', 1);
    migrateDatabase(db);
    migrateDatabase(db);
    assert.equal(db.prepare("SELECT name FROM raid_teams WHERE id = ?").get(id).name, "Existing");
    assert.equal(db.prepare("SELECT count(*) AS n FROM raid_guild_bindings").get().n, 0,
      "A mutable old guild identity cannot establish historical ownership");
    assert.deepEqual(db.pragma("foreign_key_check"), []);
  } finally {
    db.close();
    await rm(folder, { recursive: true, force: true });
  }
});

test("guild bindings require admin confirmation and reject legacy guild switches", async (t) => {
  const { call, token, database, backups, restart } = await startLootTestServer(t);
  const clock = Math.floor(Date.now() / 1000);
  const character = {
    guid: "one", name: "One Person", realm: "Realm", classId: 1, level: 60, isActive: true,
    role: { primaryRole: "DPS", offSpecEnabled: false, updatedAt: clock },
    gear: { items: [], updatedAt: clock }, lastSeenAt: clock
  };
  const payload = { addonVersion: "test", exportedAt: clock, officerCharacter: character, characters: [] };
  const headers = { "x-flocksync-raid-occurrences": "1" };
  const plan = { teamType: "RAID", name: "Legacy", instanceName: "Example", raidSize: 10,
    scheduledDay: "MON", startTime: "20:00", endTime: "23:00", timezone: "UTC",
    targetTanks: 1, targetHealers: 2, targetDps: 7, assignments: [], benchGuids: [] };
  const created = await call("POST", "/api/raids", token, plan);
  assert.equal(created.status, 201);
  const path = `/api/raids/${created.body.id}/guild-binding`;
  assert.equal((await call("GET", path)).status, 401);
  assert.equal((await call("GET", `/api/raids/${randomUUID()}/guild-binding`, token)).status, 404);
  assert.equal((await call("POST", `/api/raids/${randomUUID()}/guild-binding`, token,
    { expectedGuildName: "Guild", reason: "Verified" })).status, 404);
  assert.deepEqual((await call("GET", path, token)).body, { serverGuildName: null, binding: null });
  assert.equal((await call("POST", path, token, { expectedGuildName: "Guild", reason: "Verified" })).status, 409);
  const guild = { ...payload, collectorGuild: { name: "Guild", realm: "Realm" } };
  const bootstrap = await call("POST", "/api/sync", token, guild, headers);
  assert.equal(bootstrap.status, 200, "An old plan must not prevent initial guild setup");
  assert.deepEqual(bootstrap.body.raidOccurrenceSync, { status: "UNAVAILABLE", reason: "GUILD_IDENTITY_REQUIRED" });
  const date = "2030-01-07";
  const occurrenceUrl = `/api/raid-history/occurrence?raidTeamId=${created.body.id}&localDate=${date}`;
  assert.equal((await call("GET", occurrenceUrl, token)).status, 409);
  const officer = await call("POST", "/api/users", token, {
    email: "officer-bind@example.com", username: "OfficerBind", password: "secret1", role: "OFFICER"
  });
  assert.equal(officer.status, 201);
  const login = await call("POST", "/api/auth/login", undefined, {
    email: "officer-bind@example.com", password: "secret1"
  });
  assert.equal((await call("GET", path, login.body.token)).status, 403);
  assert.equal((await call("POST", path, login.body.token, { expectedGuildName: "Guild", reason: "Verified" })).status, 403);
  const member = await call("POST", "/api/auth/register", undefined, {
    email: "member-bind@example.com", username: "MemberBind", password: "secret1"
  });
  assert.equal((await call("GET", path, member.body.token)).status, 403);
  assert.equal((await call("POST", path, member.body.token,
    { expectedGuildName: "Guild", reason: "Verified" })).status, 403);
  assert.equal((await call("POST", path, token, { expectedGuildName: "Other", reason: "Verified" })).status, 409);
  assert.equal((await call("POST", path, token, { expectedGuildName: "Guild", reason: "ok" })).status, 400);
  const bound = await call("POST", path, token, { expectedGuildName: "Guild", reason: "Reviewed legacy plan" });
  assert.equal(bound.status, 200);
  assert.deepEqual(bound.body, { guildName: "Guild" });
  const status = (await call("GET", path, token)).body;
  assert.equal(status.binding.guildName, "Guild");
  assert.equal(status.binding.reason, "Reviewed legacy plan");
  assert.ok(status.binding.actorId && status.binding.timestamp > 0);
  assert.equal((await call("POST", path, token, { expectedGuildName: "Guild", reason: "Try overwrite" })).status, 409);
  assert.equal((await call("GET", occurrenceUrl, token)).status, 200);
  assert.equal((await call("POST", "/api/sync", token, guild, headers)).body.raidOccurrenceSync.status, "AVAILABLE");
  const second = await call("POST", "/api/raids", token, { ...plan, name: "New" });
  assert.equal((await call("GET", `/api/raids/${second.body.id}/guild-binding`, token)).body.binding.guildName, "Guild");
  assert.equal((await call("DELETE", `/api/raids/${second.body.id}`, token)).status, 204);
  const audit = new Database(database, { readonly: true });
  try { assert.equal(audit.prepare("SELECT guild_name FROM raid_guild_bindings WHERE raid_team_id = ?").get(second.body.id).guild_name, "Guild"); }
  finally { audit.close(); }
  for (const capabilities of [{}, headers]) {
    const other = { ...guild, exportedAt: clock + 10, collectorGuild: { name: "Other", realm: "Realm" },
      officerCharacter: { ...character, name: "Changed", lastSeenAt: clock + 10 } };
    assert.equal((await call("POST", "/api/sync", token, other, capabilities)).status, 409);
  }
  assert.equal((await call("GET", "/api/guild", token)).body.guild.name, "Guild");
  assert.equal((await call("GET", "/api/roster", token)).body.find((entry) => entry.guid === "one").name, "One Person");
  assert.equal((await call("POST", "/api/sync", token,
    { ...guild, collectorGuild: { name: "Guild", realm: "Other Realm" } }, headers)).status, 200);
  await restart();
  assert.equal((await call("GET", path, token)).body.binding.reason, "Reviewed legacy plan");
  const backup = await call("POST", "/api/admin/database/backup", token);
  assert.equal(backup.status, 200);
  const copy = new Database(join(backups, backup.body.backup.filename), { readonly: true });
  try { assert.equal(copy.prepare("SELECT count(*) AS n FROM raid_guild_bindings").get().n, 2); }
  finally { copy.close(); }
  assert.equal((await call("POST", "/api/admin/database/wipe", token)).status, 200);
  const wiped = new Database(database, { readonly: true });
  try { assert.equal(wiped.prepare("SELECT count(*) AS n FROM raid_guild_bindings").get().n, 0); }
  finally { wiped.close(); }
  assert.equal((await call("POST", "/api/admin/database/restore", token,
    { relativeDirectory: "", filename: backup.body.backup.filename })).status, 200);
  assert.equal((await call("GET", path, token)).body.binding.reason, "Reviewed legacy plan");
  const db = new Database(database, { readonly: true });
  try { assert.equal(db.prepare("SELECT count(*) AS n FROM raid_guild_bindings").get().n, 2); }
  finally { db.close(); }
});
