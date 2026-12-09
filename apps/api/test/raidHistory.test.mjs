import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { setTimeout as delay } from "node:timers/promises";
import { test } from "node:test";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { migrateDatabase } from "../dist/db/migrate.js";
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

test("upgrading scheduled history preserves existing rows, audit bytes and foreign keys", async () => {
  const directory = await mkdtemp(join(tmpdir(), "flocksync-history-migration-"));
  const db = new Database(":memory:");
  try {
    const source = new URL("../drizzle/", import.meta.url);
    const journal = JSON.parse(await readFile(new URL("meta/_journal.json", source), "utf8"));
    journal.entries = journal.entries.slice(0, 15);
    await mkdir(join(directory, "meta"));
    await writeFile(join(directory, "meta", "_journal.json"), JSON.stringify(journal));
    for (const entry of journal.entries) {
      await copyFile(new URL(`${entry.tag}.sql`, source), join(directory, `${entry.tag}.sql`));
    }
    db.pragma("foreign_keys = ON");
    migrate(drizzle(db), { migrationsFolder: directory });
    const contents = JSON.stringify({ status: "VERIFIED", rosterGuids: ["one"], benchGuids: [], loot: [] });
    const schedule = JSON.stringify({ name: "Team", instanceName: "Example", scheduledDay: "MON",
      startTime: "20:00", endTime: "23:00", timezone: "UTC" });
    const id = randomUUID(), team = randomUUID();
    const old = JSON.stringify({ id, raidTeamId: team, scheduledAt: 1704139200, localDate: "2024-01-01",
      schedule: JSON.parse(schedule), contents: JSON.parse(contents), revision: 1, createdAt: 1, updatedAt: 1, deleted: false });
    db.prepare("INSERT INTO raid_history VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .run(id, team, 1704139200, "2024-01-01", schedule, contents, 1, 1, 1, 0);
    db.prepare("INSERT INTO raid_history_audit VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .run(randomUUID(), id, 1, "officer", "Officer", "CREATED", "Test", null, old, 1);
    migrateDatabase(db);
    migrateDatabase(db);
    assert.equal(db.prepare("SELECT kind FROM raid_history WHERE id = ?").get(id).kind, "SCHEDULED");
    assert.equal(db.prepare("SELECT after_json FROM raid_history_audit WHERE run_id = ?").get(id).after_json, old);
    assert.deepEqual(db.pragma("foreign_key_check"), []);
    assert.equal(db.pragma("foreign_keys", { simple: true }), 1);
  } finally {
    db.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test("dated raid history and legacy deletions are permissioned, audited and preserved", async (context) => {
  const fixture = await startLootTestServer(context);
  const { call, database, token } = fixture;
  assert.deepEqual((await call("GET", "/api/raid-history", token)).body, [],
    "Unstarted raids must not be recorded automatically");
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
    const { kind: _kind, startedAt: _startedAt, instanceName: _instanceName, ...legacyAudit } = created.body;
    db.prepare("UPDATE raid_history_audit SET after_json = ? WHERE run_id = ? AND revision = 1")
      .run(JSON.stringify(legacyAudit), created.body.id);
    db.prepare("INSERT INTO attendance VALUES (?, ?, ?, ?, ?)").run("old-a", "Old Raid", 1, '["one"]', "[]");
    db.prepare("INSERT INTO loot_history VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .run("old-l", 42, "item", "one", "One Person", "Old Raid", null, 2);
    db.exec(`CREATE TRIGGER reject_raid_history_audit BEFORE INSERT ON raid_history_audit
      BEGIN SELECT RAISE(ABORT, 'test audit rejection'); END`);
    const another = { ...input, scheduledAt: input.scheduledAt + 7 * 86400 };
    assert.equal((await call("POST", "/api/raid-history", token, another)).status, 500);
    assert.equal(db.prepare("SELECT count(*) AS n FROM raid_history").get().n, 1);
    const failedManual = { id: randomUUID(), instanceName: "Example", startedAt: Math.floor(Date.now() / 1000),
      rosterGuids: ["one"], reason: "Test rollback" };
    assert.equal((await call("POST", "/api/raid-history/manual", token, failedManual)).status, 500);
    assert.equal(db.prepare("SELECT count(*) AS n FROM raid_history WHERE id = ?").get(failedManual.id).n, 0);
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
      ...contents, loot: [{ ...contents.loot[0], source: "UNSUPPORTED" }]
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
  assert.equal(audit[0].after.kind, "SCHEDULED", "Legacy audit entries remain readable");
  assert.equal(audit[1].before.contents.status, "UNVERIFIED");
  assert.equal(audit[2].after.deleted, true);
  const manual = { id: randomUUID(), instanceName: "Unscheduled Instance", startedAt: now,
    rosterGuids: ["one", "two"], reason: "Officer started raid" };
  assert.equal((await call("POST", "/api/raid-history/manual", member.body.token, manual)).status, 403);
  assert.equal((await call("POST", "/api/raid-history/manual", token, { ...manual, rosterGuids: [] })).status, 400);
  assert.equal((await call("POST", "/api/raid-history/manual", token,
    { ...manual, rosterGuids: ["one", "one"] })).status, 400);
  assert.equal((await call("POST", "/api/raid-history/manual", token,
    { ...manual, startedAt: now + 10000 })).status, 400);
  const manualCreated = await call("POST", "/api/raid-history/manual", token, manual);
  assert.equal(manualCreated.status, 201, JSON.stringify(manualCreated.body));
  assert.equal(manualCreated.body.kind, "MANUAL");
  assert.equal(manualCreated.body.raidTeamId, null);
  assert.deepEqual(manualCreated.body.contents.rosterGuids, ["one", "two"]);
  assert.deepEqual(manualCreated.body.contents.benchGuids, []);
  assert.equal((await call("GET", "/api/raid-history", token)).body[0].id, manual.id,
    "Manual runs appear alongside scheduled history");
  assert.equal((await call("POST", "/api/raid-history/manual", token, manual)).body.id, manual.id);
  assert.equal((await call("POST", "/api/raid-history/manual", token,
    { ...manual, instanceName: "Different" })).status, 409);
  await delay(1100);
  const changedManual = await call("PUT", `/api/raid-history/${manual.id}`, token, {
    expectedRevision: 1, reason: "Add member", contents: {
      status: "VERIFIED", rosterGuids: ["one", "two", "three"], benchGuids: [], loot: []
    }
  });
  assert.equal(changedManual.status, 200);
  const retried = await call("POST", "/api/raid-history/manual", token, manual);
  assert.equal(retried.body.revision, 2, "A retry must not overwrite an officer correction");
  await delay(1100);
  assert.equal((await call("DELETE", `/api/raid-history/${manual.id}`, token,
    { expectedRevision: 2, reason: "Cancel run" })).status, 200);
  assert.equal((await call("POST", "/api/raid-history/manual", token, manual)).status, 409,
    "A retry cannot resurrect a deleted manual run");
  await fixture.restart();
  assert.equal((await call("GET", "/api/ledger/attendance", token)).body.length, 0);
  const backupResponse = await call("POST", "/api/admin/database/backup", token);
  assert.equal(backupResponse.status, 200);
  const backup = new Database(join(fixture.backups, backupResponse.body.backup.filename), { readonly: true });
  try {
    assert.equal(backup.prepare("SELECT count(*) AS n FROM attendance").get().n, 1);
    assert.equal(backup.prepare("SELECT count(*) AS n FROM raid_history_audit").get().n, 6);
    assert.equal(backup.prepare("SELECT count(*) AS n FROM raid_legacy_tombstones").get().n, 1);
  } finally { backup.close(); }
  assert.equal((await call("POST", "/api/admin/database/wipe", token)).status, 200);
  const restored = await call("POST", "/api/admin/database/restore", token, {
    relativeDirectory: "", filename: backupResponse.body.backup.filename
  });
  assert.equal(restored.status, 200, JSON.stringify(restored.body));
  assert.equal((await call("GET", "/api/ledger/attendance", token)).body.length, 0);
  assert.equal((await call("GET", `/api/raid-history/${created.body.id}/audit`, token)).body.length, 3);
  assert.equal((await call("GET", `/api/raid-history/${manual.id}/audit`, token)).body.length, 3);
  assert.equal((await call("POST", "/api/raid-history/manual", token, manual)).status, 409);
});

test("unrecorded issued occurrences can be confirmed once with audited verified contents", async (context) => {
  const { call, database, token } = await startLootTestServer(context);
  const now = Math.floor(Date.now() / 1000);
  const character = {
    guid: "one", name: "One Person", realm: "Realm", classId: 1, level: 60, isActive: true,
    role: { primaryRole: "DPS", offSpecEnabled: false, updatedAt: now },
    gear: { items: [], updatedAt: now }, lastSeenAt: now
  };
  const sync = await call("POST", "/api/sync", token, {
    addonVersion: "test", exportedAt: now, collectorGuild: { name: "Guild", realm: "Realm" },
    officerCharacter: character, characters: []
  });
  assert.equal(sync.status, 200);
  const plan = {
    teamType: "RAID", name: "Tracked Team", instanceName: "Example", raidSize: 10,
    scheduledDay: "MON", startTime: "20:00", endTime: "23:00", timezone: "UTC",
    targetTanks: 1, targetHealers: 2, targetDps: 7, assignments: [], benchGuids: ["bench"]
  };
  const created = await call("POST", "/api/raids", token, plan);
  assert.equal(created.status, 201);
  const occurrence = {
    raidTeamId: created.body.id, localDate: "2024-01-08", status: "AVAILABLE",
    scheduledAt: Date.parse("2024-01-08T20:00:00Z") / 1000,
    endsAt: Date.parse("2024-01-08T23:00:00Z") / 1000, planUpdatedAt: 1,
    schedule: { name: plan.name, instanceName: plan.instanceName, scheduledDay: "MON",
      startTime: "20:00", endTime: "23:00", timezone: "UTC" },
    benchGuids: ["bench"], snapshotHash: "a".repeat(64)
  };
  const db = new Database(database);
  try {
    db.prepare(`INSERT INTO raid_occurrence_issued
      (raid_team_id, local_date, snapshot_hash, snapshot_json, issued_at) VALUES (?, ?, ?, ?, ?)`)
      .run(occurrence.raidTeamId, occurrence.localDate, occurrence.snapshotHash,
        JSON.stringify(occurrence), Math.floor(Date.now() / 1000));
    const future = { ...occurrence, endsAt: now + 3600 };
    const insert = db.prepare(`INSERT INTO raid_occurrence_issued
      (raid_team_id, local_date, snapshot_hash, snapshot_json, issued_at) VALUES (?, ?, ?, ?, ?)`);
    for (let index = 0; index < 101; index++) {
      const localDate = new Date(Date.UTC(2090, 0, index + 1)).toISOString().slice(0, 10);
      const snapshotHash = String(index).padStart(64, "0");
      insert.run(occurrence.raidTeamId, localDate, snapshotHash, JSON.stringify({
        ...future, localDate, snapshotHash
      }), Math.floor(Date.now() / 1000));
    }
  } finally { db.close(); }
  const listed = await call("GET", "/api/raid-history/unrecorded?limit=1", token);
  assert.equal(listed.status, 200);
  assert.deepEqual(listed.body, [occurrence]);
  const contents = { status: "VERIFIED", rosterGuids: ["one"], benchGuids: ["bench"], loot: [] };
  assert.equal((await call("POST", "/api/raid-history/occurrence", undefined,
    { occurrence, contents, reason: "Confirm missed run" })).status, 401);
  const member = await call("POST", "/api/auth/register", undefined, {
    email: "raid-confirm-member@example.com", username: "RaidConfirmMember", password: "secret1"
  });
  assert.equal((await call("GET", "/api/raid-history/unrecorded", member.body.token)).status, 403);
  assert.equal((await call("POST", "/api/raid-history/occurrence", member.body.token,
    { occurrence, contents, reason: "Confirm missed run" })).status, 403);
  const confirmed = await call("POST", "/api/raid-history/occurrence", token,
    { occurrence, contents, reason: "Confirm missed run" });
  assert.equal(confirmed.status, 201, JSON.stringify(confirmed.body));
  assert.equal(confirmed.body.contents.status, "VERIFIED");
  assert.deepEqual(confirmed.body.contents.benchGuids, ["bench"]);
  assert.deepEqual((await call("GET", "/api/raid-history/unrecorded", token)).body, []);
  const audit = await call("GET", `/api/raid-history/${confirmed.body.id}/audit`, token);
  assert.equal(audit.body[0].reason, "Confirm missed run");
  assert.equal((await call("POST", "/api/raid-history/occurrence", token,
    { occurrence, contents, reason: "Duplicate confirmation" })).status, 409);
});
