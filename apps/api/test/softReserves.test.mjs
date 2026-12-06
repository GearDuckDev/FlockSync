import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { test } from "node:test";
import Database from "better-sqlite3";
import { SoftReserveSessionSchema } from "@flocksync/shared-types";
import { startLootTestServer } from "./lootTestServer.mjs";

test("live raid soft reserves enforce membership, tiers, author permissions and revision safety", async (t) => {
  const fixture = await startLootTestServer(t);
  const { call, database, token } = fixture;
  const register = async (name) => {
    const result = await call("POST", "/api/auth/register", undefined, {
      email: `${name}@example.com`, username: name, password: "secret1"
    });
    assert.equal(result.status, 201);
    return result.body.token;
  };
  const alice = await register("Alice"), bob = await register("Bob");
  const db = new Database(database);
  try {
    const adminId = db.prepare("SELECT id FROM users WHERE role = 'ADMIN'").get().id;
    const insert = db.prepare(`INSERT INTO characters
      (guid, name, realm, class_id, level, primary_role, off_spec_enabled,
       role_updated_at, gear_json, gear_updated_at, last_seen_at, updated_by_officer_id)
      VALUES (?, ?, ?, 1, 60, 'DPS', 0, 1, '[]', 1, 1, ?)`);
    for (const guid of ["lineup", "bench", "outsider"]) insert.run(guid, `${guid} Last`, "Realm", adminId);
  } finally { db.close(); }
  const teamInput = {
    teamType: "RAID", name: "Team", instanceName: "Example", raidSize: 10,
    scheduledDay: "MON", startTime: "20:00", endTime: "23:00", timezone: "UTC",
    targetTanks: 1, targetHealers: 2, targetDps: 7,
    assignments: [{ characterGuid: "lineup", assignedRole: "DPS", groupIndex: 1, slotIndex: 1 }],
    benchGuids: ["bench"]
  };
  const team = await call("POST", "/api/raids", token, teamInput);
  assert.equal(team.status, 201);
  const draftInput = {
    name: "Raid", instanceName: "Example", scheduledAt: 1800000000,
    tiers: [{ name: "First", picks: 1 }, { name: "Second", picks: 2 }]
  };
  const draft = await call("POST", "/api/loot/sessions", token, draftInput);
  assert.equal(draft.status, 201);
  const id = draft.body.id, base = `/api/soft-reserves/sessions/${id}`;
  const link = `/api/loot/sessions/${id}/raid-plan`;
  const linkInput = { raidTeamId: team.body.id, expectedRevision: null };
  assert.equal((await call("PUT", link, alice, linkInput)).status, 403);
  assert.equal((await call("PUT", link, token, linkInput)).status, 204);
  assert.equal((await call("PUT", link, token, linkInput)).status, 409);
  assert.equal((await call("GET", "/api/soft-reserves/sessions", undefined)).status, 401);
  assert.equal((await call("GET", base, alice)).status, 200);
  assert.equal((await call("GET", base, bob)).status, 200);
  assert.equal((await call("GET", `/api/loot/sessions/${id}`, alice)).status, 403);
  const pick = { characterGuid: "lineup", tierName: "First", itemId: 123 };
  assert.equal((await call("POST", base, undefined, pick)).status, 401);
  assert.equal((await call("POST", base, alice, { ...pick, characterGuid: "outsider" })).status, 400);
  assert.equal((await call("POST", base, alice, { ...pick, tierName: "Unknown" })).status, 400);
  const race = await Promise.all([
    call("POST", base, alice, pick),
    call("POST", base, bob, { ...pick, itemId: 124 })
  ]);
  assert.deepEqual(race.map((response) => response.status).sort(), [201, 409]);
  const winner = race.find((response) => response.status === 201).body;
  const author = winner.createdByUsername === "Alice" ? alice : bob;
  const other = author === alice ? bob : alice;
  assert.equal((await call("POST", base, other, { ...pick, tierName: "Second", itemId: winner.itemId })).status, 409);
  const bench = await call("POST", base, other, { ...pick, characterGuid: "bench", itemId: 125 });
  assert.equal(bench.status, 201);
  const view = SoftReserveSessionSchema.parse((await call("GET", base, alice)).body);
  assert.equal(view.picks.length, 2);
  assert.equal(view.raidTeam.id, team.body.id);
  const update = { tierName: "Second", itemId: 126, expectedRevision: winner.revision };
  assert.equal((await call("PUT", `${base}/${winner.id}`, other, update)).status, 403);
  assert.equal((await call("DELETE", `${base}/${winner.id}`, other, { expectedRevision: winner.revision })).status, 403);
  await delay(1100);
  const tierChange = await call("PUT", `/api/loot/sessions/${id}`, token, {
    ...draftInput, tiers: [{ name: "Changed", picks: 1 }], expectedRevision: 1, reason: "Change tiers"
  });
  assert.equal(tierChange.status, 409);
  assert.match(tierChange.body.error, /Remove soft reserves/);
  const saved = await call("PUT", `${base}/${winner.id}`, author, update);
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  assert.equal(saved.body.createdBy, winner.createdBy);
  assert.equal(saved.body.revision, 2);
  assert.ok(saved.body.updatedAt > winner.updatedAt);
  assert.equal((await call("PUT", `${base}/${winner.id}`, author, update)).status, 409);
  assert.equal((await call("DELETE", `${base}/${winner.id}`, author, { expectedRevision: 1 })).status, 409);
  const injected = new Database(database);
  try {
    injected.exec(`CREATE TRIGGER reject_soft_audit BEFORE INSERT ON loot_soft_reserve_audit
      BEGIN SELECT RAISE(ABORT, 'test audit rejection'); END`);
    assert.equal((await call("POST", base, author, { ...pick, tierName: "Second", itemId: 127 })).status, 500);
    assert.equal((await call("DELETE", `${base}/${winner.id}`, token, { expectedRevision: 2 })).status, 500);
    await delay(1100);
    assert.equal((await call("PUT", `${base}/${winner.id}`, author, {
      tierName: "Second", itemId: 128, expectedRevision: 2
    })).status, 500);
    assert.equal(SoftReserveSessionSchema.parse((await call("GET", base, alice)).body).picks.find((p) => p.id === winner.id).itemId, 126);
    assert.equal(SoftReserveSessionSchema.parse((await call("GET", base, alice)).body).picks.length, 2);
    injected.exec("DROP TRIGGER reject_soft_audit");
  } finally { injected.close(); }
  assert.equal((await call("PUT", `/api/raids/${team.body.id}`, token, {
    ...teamInput, assignments: [], benchGuids: []
  })).status, 200);
  assert.equal((await call("POST", base, alice, { ...pick, tierName: "Second", itemId: 127 })).status, 400);
  assert.equal(SoftReserveSessionSchema.parse((await call("GET", base, alice)).body).picks.length, 2);
  assert.equal((await call("DELETE", `${base}/${winner.id}`, token, { expectedRevision: 2 })).status, 204);
  assert.equal((await call("DELETE", `${base}/${winner.id}`, author, { expectedRevision: 2 })).status, 404);
  const otherTeam = await call("POST", "/api/raids", token, { ...teamInput, name: "Other" });
  assert.equal((await call("PUT", link, token, {
    raidTeamId: otherTeam.body.id, expectedRevision: 1
  })).status, 409);
  await fixture.restart();
  assert.equal(SoftReserveSessionSchema.parse((await call("GET", base, alice)).body).picks.length, 1);
  const backupResponse = await call("POST", "/api/admin/database/backup", token);
  assert.equal(backupResponse.status, 200);
  const backup = backupResponse.body.backup;
  const snapshot = new Database(join(fixture.backups, backup.filename), { readonly: true });
  try {
    assert.equal(snapshot.prepare("SELECT count(*) AS n FROM loot_raid_plans").get().n, 1);
    assert.equal(snapshot.prepare("SELECT count(*) AS n FROM loot_soft_reserves").get().n, 1);
    assert.equal(snapshot.prepare("SELECT count(*) AS n FROM loot_soft_reserve_audit").get().n, 4);
  } finally { snapshot.close(); }
  assert.equal((await call("POST", "/api/admin/database/wipe", token)).status, 200);
  const wiped = new Database(database, { readonly: true });
  try {
    for (const table of ["loot_raid_plans", "loot_soft_reserves", "loot_soft_reserve_audit"]) {
      assert.equal(wiped.prepare(`SELECT count(*) AS n FROM ${table}`).get().n, 0);
    }
  } finally { wiped.close(); }
  const restored = await call("POST", "/api/admin/database/restore", token, {
    relativeDirectory: "", filename: backup.filename
  });
  assert.equal(restored.status, 200, `${JSON.stringify(restored.body)}\n${fixture.logs()}`);
  assert.equal(SoftReserveSessionSchema.parse((await call("GET", base, alice)).body).picks.length, 1);
  assert.equal((await call("PUT", `/api/raids/${team.body.id}`, token, { ...teamInput, teamType: "PVP" })).status, 200);
  assert.equal(SoftReserveSessionSchema.parse((await call("GET", base, alice)).body).raidTeam, null);
  assert.equal((await call("POST", base, alice, pick)).status, 409);
  assert.equal((await call("DELETE", `/api/raids/${team.body.id}`, token)).status, 409);
  const links = await call("GET", `/api/raids/${team.body.id}/loot-links`, token);
  assert.equal((await call("DELETE", `/api/raids/${team.body.id}`, token, {
    links: links.body, action: "ARCHIVE", reason: "Retire this plan"
  })).status, 204);
  assert.equal((await call("GET", base, alice)).status, 404);
  assert.equal((await call("GET", `/api/soft-reserves/sessions/${randomUUID()}`, alice)).status, 404);
});
