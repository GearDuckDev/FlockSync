import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { test } from "node:test";
import Database from "better-sqlite3";
import { startLootTestServer } from "./lootTestServer.mjs";

test("offline loot awards are revision-aware, idempotent and reject conflicts atomically", async (t) => {
  const { call, token, restart, backups, database } = await startLootTestServer(t);
  const now = Math.floor(Date.now() / 1000);
  const character = (guid) => ({
    guid, name: `${guid} Person`, realm: "Realm", classId: 1, level: 60, isActive: true,
    role: { primaryRole: "DPS", offSpecEnabled: false, updatedAt: now },
    gear: { items: [], updatedAt: now }, lastSeenAt: now
  });
  const payload = {
    addonVersion: "test", exportedAt: now, collectorGuild: { name: "Guild", realm: "Realm" },
    officerCharacter: character("one"), characters: [character("two")]
  };
  const header = { "x-flocksync-loot-snapshots": "1", "x-flocksync-loot-awards": "1" };
  const sync = (body, headers = header) => call("POST", "/api/sync", token, body, headers);
  assert.equal((await sync(payload)).status, 200);
  const team = (await call("POST", "/api/raids", token, {
    teamType: "RAID", name: "Team", instanceName: "Example", raidSize: 10, scheduledDay: "MON",
    startTime: "20:00", endTime: "23:00", timezone: "UTC", targetTanks: 1, targetHealers: 2, targetDps: 7,
    assignments: [], benchGuids: ["one", "two"]
  })).body;
  const raid = (await call("POST", "/api/loot/sessions", token, {
    name: "Raid", instanceName: "Example", scheduledAt: 1800000000, tiers: [{ name: "First", picks: 2 }]
  })).body;
  assert.equal((await call("PUT", `/api/loot/sessions/${raid.id}/raid-plan`, token, {
    raidTeamId: team.id, expectedRevision: null
  })).status, 204);
  const path = `/api/soft-reserves/sessions/${raid.id}`;
  const pick = (await call("POST", path, token, { characterGuid: "one", tierName: "First", itemId: 42 })).body;
  const other = (await call("POST", path, token, { characterGuid: "two", tierName: "First", itemId: 43 })).body;
  const hard = (await call("POST", `/api/loot/sessions/${raid.id}/hard-reserves`, token, {
    itemId: 44, recipient: { kind: "GUEST", name: "Guest Person" }, reason: "Guest priority"
  })).body;
  assert.equal((await call("POST", `/api/loot-locks/${raid.id}/lock`, token, {
    expectedRevision: 0, reason: "Ready"
  })).status, 200);
  const award = {
    id: randomUUID(), sessionId: raid.id, snapshotRevision: 1, reservationId: pick.id,
    reservationRevision: pick.revision, kind: "SOFT", itemId: 42,
    recipientGuid: "one", recipientName: "one Person", controllerGuid: "one", timestamp: now
  };
  assert.equal((await sync({ ...payload, lootAwards: [award] }, {})).status, 400);
  const first = await sync({ ...payload, lootAwards: [award] });
  assert.equal(first.status, 200);
  assert.deepEqual(first.body.lootAwardSync.awards, [award]);
  assert.deepEqual((await sync({ ...payload, lootAwards: [award] })).body.lootAwardSync.awards, [award]);
  assert.equal((await sync({ ...payload, lootAwards: [{ ...award, itemId: 45 }] })).status, 409);
  const duplicate = { ...award, id: randomUUID() };
  assert.equal((await sync({ ...payload, lootAwards: [duplicate] })).status, 409);
  const second = { ...award, id: randomUUID(), reservationId: other.id, itemId: 43,
    recipientGuid: "two", recipientName: "two Person" };
  const guest = { ...award, id: randomUUID(), reservationId: hard.id, reservationRevision: 0,
    kind: "HARD", itemId: 44, recipientGuid: "guest", recipientName: "Guest Person" };
  const otherController = { ...guest, controllerGuid: "two" };
  const controllerConflict = await sync({ ...payload, lootAwards: [otherController] });
  assert.equal(controllerConflict.status, 409);
  assert.match(controllerConflict.body.error, /loot controller.*review/i);
  assert.equal((await sync({ ...payload, lootAwards: [second, otherController] })).status, 409);
  assert.equal((await call("GET", `/api/loot-locks/${raid.id}/awards`, token)).body.length, 1,
    "A conflicting batch must not partially commit");
  assert.equal((await sync({ ...payload, lootAwards: [{ ...second, recipientGuid: "one" }] })).status, 409);
  assert.equal((await sync({ ...payload, collectorGuild: { name: "Other", realm: "Realm" },
    lootAwards: [second] })).status, 409);
  assert.equal((await sync({ ...payload, lootAwards: [{ ...guest, recipientName: "Wrong Person" }] })).status, 409);
  assert.equal((await sync({ ...payload, lootAwards: [guest] })).status, 200);
  const member = await call("POST", "/api/auth/register", undefined, {
    email: "award-member@example.com", username: "AwardMember", password: "secret1"
  });
  assert.equal((await call("GET", `/api/loot-locks/${raid.id}/awards`, undefined)).status, 401);
  assert.equal((await call("GET", `/api/loot-locks/${raid.id}/awards`, member.body.token)).body.length, 2);
  await delay(1100);
  const updated = await call("PUT", `${path}/${pick.id}`, token, {
    tierName: "First", itemId: 45, expectedRevision: pick.revision,
    expectedLockRevision: 1, overrideReason: "Change reserve"
  });
  assert.equal(updated.status, 200, JSON.stringify(updated.body));
  const newAward = { ...award, id: randomUUID(), snapshotRevision: 2,
    reservationRevision: updated.body.revision, itemId: 45 };
  assert.equal((await sync({ ...payload, lootAwards: [newAward] })).status, 200,
    "An edited pick is a distinct revision");
  assert.equal((await sync({ ...payload, lootAwards: [award] })).status, 200,
    "The old snapshot award remains retryable");
  const legacy = await sync(payload, { "x-flocksync-loot-snapshots": "1" });
  assert.equal("lootAwardSync" in legacy.body, false, "Old desktop response shape remains unchanged");
  await restart();
  assert.equal((await sync(payload)).body.lootAwardSync.awards.length, 3, "Awards persist across server restarts");
  const backupResponse = await call("POST", "/api/admin/database/backup", token);
  assert.equal(backupResponse.status, 200);
  const backup = backupResponse.body.backup;
  const snapshot = new Database(join(backups, backup.filename), { readonly: true });
  try { assert.equal(snapshot.prepare("SELECT count(*) AS n FROM loot_awards").get().n, 3); }
  finally { snapshot.close(); }
  assert.equal((await call("POST", "/api/admin/database/wipe", token)).status, 200);
  const wiped = new Database(database, { readonly: true });
  try { assert.equal(wiped.prepare("SELECT count(*) AS n FROM loot_awards").get().n, 0); }
  finally { wiped.close(); }
  const reset = await sync({ ...payload, lootAwards: [award] });
  assert.equal(reset.status, 409);
  assert.equal(reset.body.code, "LOOT_AWARDS_RESET");
  assert.ok(reset.body.databaseResetAt >= award.timestamp);
  assert.equal((await call("POST", "/api/admin/database/restore", token, {
    relativeDirectory: "", filename: backup.filename
  })).status, 200);
  assert.equal((await call("GET", `/api/loot-locks/${raid.id}/awards`, token)).body.length, 3);
});
