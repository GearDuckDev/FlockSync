import assert from "node:assert/strict";
import { test } from "node:test";
import Database from "better-sqlite3";
import { startLootTestServer } from "./lootTestServer.mjs";

test("loot sync is negotiated, guild-bound, complete and excludes reopened or archived raids", async (t) => {
  const { call, token, database } = await startLootTestServer(t);
  const now = Math.floor(Date.now() / 1000);
  const character = {
    guid: "one", name: "One Person", realm: "Realm", classId: 1, level: 60, isActive: true,
    role: { primaryRole: "DPS", offSpecEnabled: false, updatedAt: now },
    gear: { items: [], updatedAt: now }, lastSeenAt: now
  };
  const payload = { addonVersion: "test", exportedAt: now, officerCharacter: character, characters: [] };
  const header = { "x-flocksync-loot-snapshots": "1" };
  const sync = (body, headers = header) => call("POST", "/api/sync", token, body, headers);
  assert.deepEqual((await sync(payload)).body.lootSync, { status: "UNAVAILABLE", reason: "GUILD_IDENTITY_REQUIRED" });
  const team = (await call("POST", "/api/raids", token, {
    teamType: "RAID", name: "Team", instanceName: "Example", raidSize: 10, scheduledDay: "MON",
    startTime: "20:00", endTime: "23:00", timezone: "UTC", targetTanks: 1, targetHealers: 2, targetDps: 7,
    assignments: [], benchGuids: ["one"]
  })).body;
  const createRaid = async (name) => {
    const raid = (await call("POST", "/api/loot/sessions", token, {
      name, instanceName: "Example", scheduledAt: 1800000000, tiers: [{ name: "First", picks: 1 }]
    })).body;
    assert.equal((await call("PUT", `/api/loot/sessions/${raid.id}/raid-plan`, token, {
      raidTeamId: team.id, expectedRevision: null
    })).status, 204);
    return raid.id;
  };
  const old = await createRaid("Old");
  assert.equal((await call("POST", `/api/loot-locks/${old}/lock`, token, { expectedRevision: 0, reason: "Lock raid" })).status, 200);
  const guildPayload = { ...payload, collectorGuild: { name: "Guild", realm: "Realm" } };
  const legacy = await sync(guildPayload, {});
  assert.equal(legacy.status, 200);
  assert.equal("lootSync" in legacy.body, false);
  assert.deepEqual((await sync(guildPayload)).body.lootSync, { status: "UNAVAILABLE", reason: "SNAPSHOT_GUILD_UNKNOWN" });
  assert.equal((await call("POST", `/api/loot-locks/${old}/reopen`, token, { expectedRevision: 1, reason: "Bind guild" })).status, 200);
  assert.equal((await call("POST", `/api/loot-locks/${old}/lock`, token, { expectedRevision: 2, reason: "Bind guild" })).status, 200);
  const second = await createRaid("Second");
  assert.equal((await call("POST", `/api/loot-locks/${second}/lock`, token, { expectedRevision: 0, reason: "Lock second" })).status, 200);
  const archived = await createRaid("Archived");
  assert.equal((await call("POST", `/api/loot-locks/${archived}/archive`, token, { expectedRevision: 0, reason: "Archive" })).status, 200);
  await createRaid("Draft");
  const result = await sync(guildPayload);
  assert.equal(result.status, 200);
  assert.equal(result.body.lootSync.status, "AVAILABLE");
  assert.deepEqual(result.body.lootSync.raids.map(({ snapshot }) => snapshot.session.id).sort(), [old, second].sort());
  assert.equal(result.body.lootSync.raids.find(({ snapshot }) => snapshot.session.id === old).revision, 3);
  assert.equal(result.body.lootSync.raids[0].snapshot.guild.name, "Guild");
  assert.equal((await sync({ ...guildPayload, collectorGuild: { name: "Other", realm: "Realm" } })).status, 409);
  const other = { ...guildPayload, exportedAt: now + 1, collectorGuild: { name: "Other", realm: "Realm" } };
  const wrong = await sync(other);
  assert.equal(wrong.status, 409);
  assert.equal((await sync(other)).status, 409);
  assert.equal((await call("GET", "/api/guild", token)).body.guild.name, "Guild");
  const member = (await call("POST", "/api/auth/register", undefined, {
    email: "member@example.com", username: "Member", password: "secret1"
  })).body.token;
  assert.equal((await call("POST", "/api/sync", member, guildPayload, header)).status, 403);
  const legacyDb = new Database(database);
  try {
    legacyDb.prepare("UPDATE guild_identity SET name = ? WHERE id = ?").run("Other", "server");
  } finally { legacyDb.close(); }
  assert.deepEqual((await sync(other)).body.lootSync,
    { status: "UNAVAILABLE", reason: "SNAPSHOT_GUILD_MISMATCH" },
    "A historical guild switch must not expose snapshots bound to the old guild");
});
