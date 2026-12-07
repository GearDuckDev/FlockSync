import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { test } from "node:test";
import Database from "better-sqlite3";
import { scheduledRaidDate } from "../dist/services/raidOccurrence.js";
import { startLootTestServer } from "./lootTestServer.mjs";

test("schedule matching handles time zones and repeated daylight-saving hours", () => {
  const team = { teamType: "RAID", scheduledDay: "SUN", startTime: "01:30", timezone: "America/New_York" };
  const epoch = (s) => Date.parse(s) / 1000;
  assert.equal(scheduledRaidDate(team, epoch("2026-11-01T05:30:00Z")), "2026-11-01");
  assert.equal(scheduledRaidDate(team, epoch("2026-11-01T06:30:00Z")), "2026-11-01");
  assert.equal(scheduledRaidDate(team, epoch("2026-11-01T07:30:00Z")), undefined);
  assert.equal(scheduledRaidDate({ ...team, timezone: "not-a-zone" }, epoch("2026-11-01T05:30:00Z")), undefined);
  assert.equal(scheduledRaidDate({ ...team, teamType: "PVP" }, epoch("2026-11-01T05:30:00Z")), undefined);
});

test("dated raid history and legacy deletions are permissioned, audited and preserved", async (context) => {
  const fixture = await startLootTestServer(context);
  const { call, database, token } = fixture;
  const member = await call("POST", "/api/auth/register", undefined, {
    email: "raid-history-member@example.com", username: "RaidMember", password: "secret1"
  });
  const plan = {
    teamType: "RAID", name: "Team", instanceName: "Example", raidSize: 10,
    scheduledDay: "MON", startTime: "20:00", endTime: "23:00", timezone: "UTC",
    targetTanks: 1, targetHealers: 2, targetDps: 7, assignments: [], benchGuids: []
  };
  const createdPlan = await call("POST", "/api/raids", token, plan);
  assert.equal(createdPlan.status, 201);
  const empty = { status: "UNVERIFIED", rosterGuids: [], benchGuids: [], loot: [] };
  const input = {
    raidTeamId: createdPlan.body.id, scheduledAt: Date.parse("2024-01-01T20:00:00Z") / 1000,
    reason: "Historical review", contents: empty
  };
  assert.equal((await call("POST", "/api/raid-history", undefined, input)).status, 401);
  assert.equal((await call("POST", "/api/raid-history", member.body.token, input)).status, 403);
  assert.equal((await call("POST", "/api/raid-history", token, { ...input, scheduledAt: input.scheduledAt + 60 })).status, 400);
  assert.equal((await call("POST", "/api/raid-history", token, {
    ...input, contents: { ...empty, rosterGuids: ["one"] }
  })).status, 400);
  const created = await call("POST", "/api/raid-history", token, input);
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal(created.body.localDate, "2024-01-01");
  assert.equal((await call("GET", "/api/raid-history?limit=0", token)).status, 400);
  assert.deepEqual((await call("GET", "/api/raid-history?offset=1", token)).body, []);
  assert.equal((await call("POST", "/api/raid-history", token, input)).status, 409);
  assert.equal((await call("PUT", `/api/raids/${createdPlan.body.id}`, token,
    { ...plan, name: "Renamed team" })).status, 200);
  assert.equal((await call("GET", "/api/raid-history", token)).body[0].schedule.name, "Team",
    "Later plan edits must not rewrite a recorded occurrence");
  assert.equal((await call("GET", `/api/raid-history/${created.body.id}/audit`, member.body.token)).status, 403);
  const db = new Database(database);
  try {
    db.prepare("INSERT INTO attendance VALUES (?, ?, ?, ?, ?)").run("old-a", "Old Raid", 1, '["one"]', "[]");
    db.prepare("INSERT INTO loot_history VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .run("old-l", 42, "item", "one", "One Person", "Old Raid", null, 2);
    db.exec(`CREATE TRIGGER reject_raid_history_audit BEFORE INSERT ON raid_history_audit
      BEGIN SELECT RAISE(ABORT, 'test audit rejection'); END`);
    const another = { ...input, scheduledAt: input.scheduledAt + 7 * 86400 };
    assert.equal((await call("POST", "/api/raid-history", token, another)).status, 500);
    assert.equal(db.prepare("SELECT count(*) AS n FROM raid_history").get().n, 1);
    db.exec("DROP TRIGGER reject_raid_history_audit");
  } finally { db.close(); }
  const removeLegacy = "/api/ledger/legacy/ATTENDANCE/old-a";
  assert.equal((await call("DELETE", removeLegacy, member.body.token, { reason: "Correction" })).status, 403);
  assert.equal((await call("DELETE", removeLegacy, token, { reason: "Correction" })).status, 204);
  assert.equal((await call("GET", "/api/ledger/attendance", token)).body.length, 0);
  assert.equal((await call("GET", "/api/ledger/loot", token)).body.length, 1);
  assert.equal((await call("GET", "/api/ledger/legacy/deletions", member.body.token)).status, 403);
  assert.equal((await call("GET", "/api/ledger/legacy/deletions", token)).body[0].record.id, "old-a");
  const now = Math.floor(Date.now() / 1000);
  const character = {
    guid: "one", name: "One Person", realm: "Realm", classId: 1, level: 60, isActive: true,
    role: { primaryRole: "DPS", offSpecEnabled: false, updatedAt: now },
    gear: { items: [], updatedAt: now }, lastSeenAt: now
  };
  const replay = await call("POST", "/api/sync", token, {
    addonVersion: "test", exportedAt: now, collectorGuild: { name: "Guild", realm: "Realm" },
    officerCharacter: character, characters: [], attendanceHistory: [{
      id: "old-a", instanceName: "Old Raid", timestamp: 1, rosterGuids: ["one"], benchGuids: []
    }]
  });
  assert.equal(replay.status, 200, JSON.stringify(replay.body));
  assert.equal((await call("GET", "/api/ledger/attendance", token)).body.length, 0,
    "Offline retries must not make deleted legacy data visible");
  const contents = { status: "VERIFIED", rosterGuids: ["one"], benchGuids: ["two"], loot: [{
    id: randomUUID(), itemId: 42, itemLink: "", recipientGuid: "one",
    recipientName: "One Person", source: "OFFICER", timestamp: input.scheduledAt
  }] };
  assert.equal((await call("PUT", `/api/raid-history/${created.body.id}`, token, {
    expectedRevision: 1, reason: "Forgery attempt", contents: {
      ...contents, loot: [{ ...contents.loot[0], source: "CONFIRMED_AWARD" }]
    }
  })).status, 400);
  await delay(1100);
  const update = await call("PUT", `/api/raid-history/${created.body.id}`, token, {
    expectedRevision: 1, reason: "Officer confirmed", contents
  });
  assert.equal(update.status, 200, JSON.stringify(update.body));
  assert.equal(update.body.revision, 2);
  assert.deepEqual(update.body.contents, contents);
  assert.equal((await call("PUT", `/api/raid-history/${created.body.id}`, token, {
    expectedRevision: 1, reason: "Stale edit", contents
  })).status, 409);
  await delay(1100);
  const removed = await call("DELETE", `/api/raid-history/${created.body.id}`, token,
    { expectedRevision: 2, reason: "Duplicate run" });
  assert.equal(removed.status, 200);
  assert.equal(removed.body.deleted, true);
  assert.deepEqual((await call("GET", "/api/raid-history", token)).body, []);
  assert.equal((await call("POST", "/api/raid-history", token, input)).status, 409);
  const audit = (await call("GET", `/api/raid-history/${created.body.id}/audit`, token)).body;
  assert.deepEqual(audit.map((entry) => entry.action), ["CREATED", "UPDATED", "DELETED"]);
  assert.equal(audit[1].before.contents.status, "UNVERIFIED");
  assert.equal(audit[2].after.deleted, true);
  await fixture.restart();
  assert.equal((await call("GET", "/api/ledger/attendance", token)).body.length, 0);
  const backupResponse = await call("POST", "/api/admin/database/backup", token);
  assert.equal(backupResponse.status, 200);
  const backup = new Database(join(fixture.backups, backupResponse.body.backup.filename), { readonly: true });
  try {
    assert.equal(backup.prepare("SELECT count(*) AS n FROM attendance").get().n, 1);
    assert.equal(backup.prepare("SELECT count(*) AS n FROM raid_history_audit").get().n, 3);
    assert.equal(backup.prepare("SELECT count(*) AS n FROM raid_legacy_tombstones").get().n, 1);
  } finally { backup.close(); }
  assert.equal((await call("POST", "/api/admin/database/wipe", token)).status, 200);
  const restored = await call("POST", "/api/admin/database/restore", token, {
    relativeDirectory: "", filename: backupResponse.body.backup.filename
  });
  assert.equal(restored.status, 200, JSON.stringify(restored.body));
  assert.equal((await call("GET", "/api/ledger/attendance", token)).body.length, 0);
  assert.equal((await call("GET", `/api/raid-history/${created.body.id}/audit`, token)).body.length, 3);
});
