import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import Database from "better-sqlite3";
import { startLootTestServer } from "./lootTestServer.mjs";

test("offline scheduled/manual runs sync idempotently and respect occurrence snapshots and deletions", async (t) => {
  const { call, token, database, backups } = await startLootTestServer(t);
  const now = Math.floor(Date.now() / 1000);
  const today = new Date(now * 1000);
  const date = today.toISOString().slice(0, 10);
  const day = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"][today.getUTCDay()];
  const scheduledAt = Math.floor(Date.parse(`${date}T00:00:00Z`) / 1000);
  const character = {
    guid: "one", name: "One Person", realm: "Realm", classId: 1, level: 60, isActive: true,
    role: { primaryRole: "DPS", offSpecEnabled: false, updatedAt: now },
    gear: { items: [], updatedAt: now }, lastSeenAt: now
  };
  const guild = { name: "Guild", realm: "Realm" };
  const headers = { "x-flocksync-raid-history": "1", "x-flocksync-raid-occurrences": "1" };
  const base = { addonVersion: "test", exportedAt: now, collectorGuild: guild,
    officerCharacter: character, characters: [] };
  const boot = await call("POST", "/api/sync", token, base, headers);
  assert.equal(boot.status, 200);
  const plan = await call("POST", "/api/raids", token, {
    teamType: "RAID", name: "Team", instanceName: "Example", raidSize: 10,
    scheduledDay: day, startTime: "00:00", endTime: "23:59", timezone: "UTC",
    targetTanks: 1, targetHealers: 2, targetDps: 7, assignments: [], benchGuids: ["bench"]
  });
  assert.equal(plan.status, 201);
  const db = new Database(database);
  try { db.prepare("UPDATE raid_teams SET updated_at = 1 WHERE id = ?").run(plan.body.id); }
  finally { db.close(); }
  const previewResponse = await call("POST", "/api/sync", token, { ...base, exportedAt: now + 1 }, headers);
  assert.equal(previewResponse.status, 200);
  const occurrence = previewResponse.body.raidOccurrenceSync.occurrences.find(
    (entry) => entry.raidTeamId === plan.body.id && entry.localDate === date
  );
  assert.ok(occurrence && occurrence.status === "AVAILABLE");
  const loot = [{ clientId: "local-loot-1", itemId: 42, itemLink: "item:42",
    recipientGuid: "one", recipientName: "One Person", source: "GAME_LOOT", timestamp: now - 60 }];
  const scheduled = { clientId: "client-run-scheduled-1", kind: "SCHEDULED", occurrence,
    controllerGuid: "one", startedAt: scheduledAt + 60, endedAt: now - 30,
    rosterGuids: ["one"], loot };
  assert.equal((await call("POST", "/api/sync", token, { ...base, raidHistory: { runs: [scheduled] } })).status, 400,
    "Run uploads require explicit capability negotiation");
  const changedPlan = await call("PUT", `/api/raids/${plan.body.id}`, token, {
    teamType: "RAID", name: "Team", instanceName: "Example", raidSize: 10,
    scheduledDay: day, startTime: "00:00", endTime: "23:59", timezone: "UTC",
    targetTanks: 1, targetHealers: 2, targetDps: 7, assignments: [], benchGuids: ["changed"]
  });
  assert.equal(changedPlan.status, 200);
  const accepted = await call("POST", "/api/sync", token, {
    ...base, raidHistory: { runs: [scheduled] }
  }, headers);
  assert.equal(accepted.status, 200, JSON.stringify(accepted.body));
  assert.deepEqual(accepted.body.raidHistorySync.results, [
    { clientId: scheduled.clientId, status: "ACCEPTED" }
  ], "A preview already issued to this collector remains verifiable after a later plan edit");
  let history = (await call("GET", "/api/raid-history", token)).body;
  assert.equal(history.length, 1);
  assert.equal(history[0].kind, "SCHEDULED");
  assert.deepEqual(history[0].contents.benchGuids, ["bench"]);
  assert.equal(history[0].schedule.name, "Team");
  assert.equal(history[0].contents.loot[0].source, "GAME_LOOT");
  const retry = await call("POST", "/api/sync", token, { ...base, raidHistory: { runs: [scheduled] } }, headers);
  assert.equal(retry.body.raidHistorySync.results[0].status, "ALREADY_SYNCED");
  const altered = { ...scheduled, rosterGuids: ["one", "two"] };
  const tampered = await call("POST", "/api/sync", token, { ...base, raidHistory: { runs: [altered] } }, headers);
  assert.equal(tampered.body.raidHistorySync.results[0].status, "CONFLICT");
  const duplicateOccurrence = await call("POST", "/api/sync", token, { ...base, raidHistory: {
    runs: [{ ...scheduled, clientId: "another-local-run-id" }]
  } }, headers);
  assert.equal(duplicateOccurrence.body.raidHistorySync.results[0].status, "CONFLICT");

  const manual = { clientId: "client-run-manual-2", kind: "MANUAL", instanceName: "Unscheduled Instance",
    controllerGuid: "one", startedAt: now - 300, endedAt: now - 10, rosterGuids: ["one"], loot: [] };
  const manualAccepted = await call("POST", "/api/sync", token, {
    ...base, raidHistory: { runs: [manual] }
  }, headers);
  assert.equal(manualAccepted.body.raidHistorySync.results[0].status, "ACCEPTED");
  const manualRun = (await call("GET", "/api/raid-history", token)).body.find((entry) => entry.kind === "MANUAL");
  assert.ok(manualRun);
  const backupResponse = await call("POST", "/api/admin/database/backup", token);
  assert.equal(backupResponse.status, 200);
  const backup = new Database(`${backups}/${backupResponse.body.backup.filename}`, { readonly: true });
  try { assert.equal(backup.prepare("SELECT count(*) AS n FROM raid_occurrence_issued").get().n > 0, true); }
  finally { backup.close(); }
  await new Promise((resolve) => setTimeout(resolve, 1100));
  assert.equal((await call("DELETE", `/api/raid-history/${manualRun.id}`, token,
    { expectedRevision: 1, reason: "Test deletion marker" })).status, 200);
  const deletedRetry = await call("POST", "/api/sync", token, {
    ...base, raidHistory: { runs: [manual] }
  }, headers);
  assert.equal(deletedRetry.body.raidHistorySync.results[0].status, "DELETED",
    "A retry after officer deletion must be acknowledged without resurrecting history");
});

test("invalid raid history is rejected at the shared sync boundary", async () => {
  const { OfficerSyncPayloadSchema, RaidHistorySyncUploadSchema } = await import("@flocksync/shared-types");
  const run = { clientId: "run", kind: "MANUAL", instanceName: "Example", controllerGuid: "one",
    startedAt: 10, endedAt: 20, rosterGuids: ["one"], loot: [{
      clientId: "loot", itemId: 42, itemLink: "", recipientGuid: "one",
      recipientName: "One", source: "GAME_LOOT", timestamp: 30
    }] };
  assert.equal(RaidHistorySyncUploadSchema.safeParse({ runs: [run] }).success, false,
    "Loot timestamps outside the captured run are invalid");
  assert.equal(OfficerSyncPayloadSchema.safeParse({ raidHistory: { runs: [run] } }).success, false);
});
