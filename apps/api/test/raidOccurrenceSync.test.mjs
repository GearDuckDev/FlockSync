import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { test } from "node:test";
import { RaidOccurrenceSyncSchema } from "@flocksync/shared-types";
import { buildRaidOccurrenceSync } from "../dist/services/raidOccurrenceWindow.js";
import { startLootTestServer } from "./lootTestServer.mjs";

const now = Date.parse("2026-11-02T03:00:00Z") / 1000;
const team = {
  id: randomUUID(), teamType: "RAID", name: "Team", instanceName: "Example", raidSize: 10,
  scheduledDay: "SUN", startTime: "20:00", endTime: "23:00", timezone: "America/New_York",
  targetTanks: 1, targetHealers: 2, targetDps: 7, assignments: [], benchGuids: ["one"], updatedAt: 1
};

test("sync window uses each plan's local dates and refuses to truncate", () => {
  const other = { ...team, id: randomUUID(), timezone: "Pacific/Kiritimati" };
  const invalid = { ...team, id: randomUUID(), timezone: "Invalid/Zone" };
  const result = buildRaidOccurrenceSync([team, other, invalid, { ...team, teamType: "PVP" }],
    new Set([`${team.id}:2026-11-08`]), now);
  assert.equal(result.status, "AVAILABLE");
  assert.deepEqual(result.issues, [{ raidTeamId: invalid.id, reason: "INVALID_TIMEZONE" }]);
  const first = result.occurrences.filter((entry) => entry.raidTeamId === team.id);
  assert.deepEqual(first.map((entry) => entry.localDate), ["2026-11-01", "2026-11-08", "2026-11-15"]);
  assert.equal(first[1].reason, "HISTORY_EXISTS");
  assert.deepEqual(first[0].benchGuids, ["one"]);
  assert.deepEqual(result.occurrences.filter((entry) => entry.raidTeamId === other.id)
    .map((entry) => entry.localDate), ["2026-11-01", "2026-11-08", "2026-11-15"]);
  assert.equal(RaidOccurrenceSyncSchema.safeParse({
    ...result, occurrences: [...result.occurrences, first[0]]
  }).success, false, "Duplicate occurrence identities must be rejected");
  assert.equal(RaidOccurrenceSyncSchema.safeParse({
    ...result, issues: [...result.issues, { raidTeamId: team.id, reason: "INVALID_TIMEZONE" }]
  }).success, false, "A plan cannot simultaneously have previews and a timezone issue");
  const extreme = buildRaidOccurrenceSync([{ ...other, scheduledDay: "TUE" }], new Set(),
    Date.parse("2026-11-02T23:00:00Z") / 1000);
  assert.equal(extreme.occurrences.at(-1).localDate, "2026-11-17",
    "The window follows the plan's local date even when it is a day ahead of UTC");
  const hundred = Array.from({ length: 100 }, () => ({ ...invalid, id: randomUUID() }));
  const maximum = buildRaidOccurrenceSync(hundred, new Set(), now);
  assert.equal(maximum.status, "AVAILABLE");
  assert.equal(maximum.issues.length, 100);
  assert.deepEqual(buildRaidOccurrenceSync([...hundred, invalid], new Set(), now),
    { status: "UNAVAILABLE", reason: "TOO_MANY_RAID_TEAMS" });
});

test("dated previews are negotiated, guild-scoped and preserve deleted history", async (t) => {
  const { call, token } = await startLootTestServer(t);
  const clock = Math.floor(Date.now() / 1000);
  const character = {
    guid: "one", name: "One Person", realm: "Realm", classId: 1, level: 60, isActive: true,
    role: { primaryRole: "DPS", offSpecEnabled: false, updatedAt: clock },
    gear: { items: [], updatedAt: clock }, lastSeenAt: clock
  };
  const payload = { addonVersion: "test", exportedAt: clock, officerCharacter: character, characters: [] };
  const headers = { "x-flocksync-raid-occurrences": "1" };
  const sync = (body, extra = headers) => call("POST", "/api/sync", token, body, extra);
  assert.deepEqual((await sync(payload)).body.raidOccurrenceSync,
    { status: "UNAVAILABLE", reason: "GUILD_IDENTITY_REQUIRED" });
  const guild = { ...payload, collectorGuild: { name: "Guild", realm: "Realm" } };
  const legacy = await sync(guild, {});
  assert.equal(legacy.status, 200);
  assert.equal("raidOccurrenceSync" in legacy.body, false, "Old desktop response shape remains unchanged");
  const plan = {
    teamType: "RAID", name: "Team", instanceName: "Example", raidSize: 10, scheduledDay: "MON",
    startTime: "20:00", endTime: "23:00", timezone: "UTC", targetTanks: 1, targetHealers: 2, targetDps: 7,
    assignments: [], benchGuids: ["one"]
  };
  const created = await call("POST", "/api/raids", token, plan);
  assert.equal(created.status, 201);
  const bad = await call("POST", "/api/raids", token, { ...plan, timezone: "Invalid/Zone" });
  assert.equal(bad.status, 201);
  const sent = await sync(guild);
  assert.equal(sent.status, 200);
  assert.equal(sent.body.raidOccurrenceSync.status, "AVAILABLE");
  assert.deepEqual(sent.body.raidOccurrenceSync.issues, [{ raidTeamId: bad.body.id, reason: "INVALID_TIMEZONE" }]);
  const occurrence = sent.body.raidOccurrenceSync.occurrences.find(
    (value) => value.raidTeamId === created.body.id && value.status === "AVAILABLE");
  assert.ok(occurrence);
  assert.deepEqual(occurrence.benchGuids, ["one"]);
  const recorded = await call("POST", "/api/raid-history", token, {
    raidTeamId: created.body.id, scheduledAt: occurrence.scheduledAt, reason: "Record occurrence",
    contents: { status: "UNVERIFIED", rosterGuids: [], benchGuids: [], loot: [] }
  });
  assert.equal(recorded.status, 201);
  await delay(1100);
  assert.equal((await call("DELETE", `/api/raid-history/${recorded.body.id}`, token,
    { expectedRevision: 1, reason: "Duplicate run" })).status, 200);
  const after = await sync(guild);
  assert.equal(after.body.raidOccurrenceSync.occurrences.find(
    (value) => value.raidTeamId === created.body.id && value.localDate === occurrence.localDate
  ).reason, "HISTORY_EXISTS");
  assert.equal((await sync({ ...guild, collectorGuild: { name: "Guild", realm: "Other Realm" } })).status, 200,
    "Connected-realm collectors in the same guild remain supported");
  const wrong = await sync({ ...guild, exportedAt: clock + 10, collectorGuild: { name: "Other", realm: "Realm" } });
  assert.equal(wrong.status, 409);
  assert.match(wrong.body.error, /guild.*no data was synced/i);
  assert.equal((await call("GET", "/api/guild", token)).body.guild.name, "Guild",
    "A mismatching collector cannot replace the guild before previewing");
  const member = (await call("POST", "/api/auth/register", undefined, {
    email: "occurrence-sync-member@example.com", username: "OccurrenceSyncMember", password: "secret1"
  })).body.token;
  assert.equal((await call("POST", "/api/sync", member, guild, headers)).status, 403);
});

test("concurrent first syncs cannot bind previews to different guilds", async (t) => {
  const { call, token } = await startLootTestServer(t);
  const clock = Math.floor(Date.now() / 1000);
  const character = {
    guid: "one", name: "One Person", realm: "Realm", classId: 1, level: 60, isActive: true,
    role: { primaryRole: "DPS", offSpecEnabled: false, updatedAt: clock },
    gear: { items: [], updatedAt: clock }, lastSeenAt: clock
  };
  const payload = { addonVersion: "test", exportedAt: clock, officerCharacter: character, characters: [] };
  const headers = { "x-flocksync-raid-occurrences": "1" };
  const send = (name) => call("POST", "/api/sync", token,
    { ...payload, collectorGuild: { name, realm: "Realm" } }, headers);
  const results = await Promise.all([send("Guild A"), send("Guild B")]);
  assert.deepEqual(results.map((result) => result.status).sort(), [200, 409]);
  assert.ok(["Guild A", "Guild B"].includes((await call("GET", "/api/guild", token)).body.guild.name));
});
