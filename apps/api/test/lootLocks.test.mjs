import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import Database from "better-sqlite3";
import { startLootTestServer } from "./lootTestServer.mjs";

test("locked loot snapshots enforce permissions and refresh atomically for plan changes", async (t) => {
  const { call, database, backups, token } = await startLootTestServer(t);
  const member = (await call("POST", "/api/auth/register", undefined, {
    email: "member@example.com", username: "Member", password: "secret1"
  })).body.token;
  const db = new Database(database);
  const admin = db.prepare("SELECT id FROM users WHERE role = 'ADMIN'").get().id;
  const insert = db.prepare(`INSERT INTO characters
    (guid, name, realm, class_id, level, primary_role, off_spec_enabled,
     role_updated_at, gear_json, gear_updated_at, last_seen_at, updated_by_officer_id)
    VALUES (?, ?, 'Realm', 1, 60, 'DPS', 0, 1, '[]', 1, 1, ?)`);
  insert.run("one", "One Person", admin);
  insert.run("two", "Two Person", admin);
  const teamInput = {
    teamType: "RAID", name: "Team", instanceName: "Example", raidSize: 10,
    scheduledDay: "MON", startTime: "20:00", endTime: "23:00", timezone: "UTC",
    targetTanks: 1, targetHealers: 2, targetDps: 7,
    assignments: [{ characterGuid: "one", assignedRole: "DPS", groupIndex: 1, slotIndex: 1 }],
    benchGuids: ["two"]
  };
  try {
    const team = (await call("POST", "/api/raids", token, teamInput)).body;
    const other = (await call("POST", "/api/raids", token, { ...teamInput, name: "Other", benchGuids: [] })).body;
    const raid = (await call("POST", "/api/loot/sessions", token, {
      name: "Raid", instanceName: "Example", scheduledAt: 1800000000, tiers: [{ name: "First", picks: 2 }]
    })).body;
    const id = raid.id, base = `/api/soft-reserves/sessions/${id}`, lock = `/api/loot-locks/${id}`;
    assert.equal((await call("PUT", `/api/loot/sessions/${id}/raid-plan`, token, {
      raidTeamId: team.id, expectedRevision: null
    })).status, 204);
    const pick = (await call("POST", base, member, { characterGuid: "two", tierName: "First", itemId: 123 })).body;
    assert.equal((await call("POST", `/api/loot/sessions/${id}/hard-reserves`, token, {
      itemId: 456, recipient: { kind: "GUEST", name: "Guest Person" }, reason: "Guest priority"
    })).status, 201);
    assert.equal((await call("POST", `${lock}/lock`, member, { expectedRevision: 0, reason: "Lock raid" })).status, 403);
    const locked = await call("POST", `${lock}/lock`, token, { expectedRevision: 0, reason: "Lock raid" });
    assert.equal(locked.status, 200);
    assert.equal(locked.body.snapshot.softReserves.length, 1);
    assert.equal((await call("GET", lock, member)).body.snapshot.hardReserves[0].recipient.name, "Guest Person");
    assert.equal((await call("DELETE", `${base}/${pick.id}`, member, { expectedRevision: 1 })).status, 403);
    assert.equal((await call("DELETE", `${base}/${pick.id}`, token, {
      expectedRevision: 1, expectedLockRevision: 2, overrideReason: "Remove pick"
    })).status, 409);
    assert.equal((await call("PUT", `/api/raids/${team.id}`, token, { ...teamInput, benchGuids: [] })).status, 409);
    assert.equal((await call("PUT", `/api/raids/${team.id}`, token, {
      ...teamInput, teamType: "PVP", lootOverrideReason: "Change plan"
    })).status, 409);
    const initialLinks = (await call("GET", `/api/raids/${team.id}/loot-links`, token)).body;
    assert.equal((await call("PUT", `/api/raids/${team.id}`, token, {
      ...teamInput, benchGuids: [], lootOverrideReason: "Remove bench", expectedLootLinks: initialLinks
    })).status, 200);
    const updated = (await call("GET", lock, member)).body;
    assert.equal(updated.revision, 2);
    assert.deepEqual(updated.snapshot.excludedSoftReserveIds, [pick.id]);
    assert.equal(updated.snapshot.hardReserves[0].recipient.name, "Guest Person");
    assert.equal((await call("DELETE", "/api/roster/one", token)).status, 409);
    const purgeLinks = (await call("GET", "/api/roster/one/loot-links", token)).body;
    assert.equal((await call("DELETE", "/api/roster/one", token, {
      lootOverrideReason: "Remove player", expectedLootLinks: purgeLinks
    })).status, 204);
    assert.equal((await call("GET", lock, token)).body.revision, 3);

    db.exec(`CREATE TRIGGER reject_lock_history BEFORE INSERT ON loot_lock_history
      BEGIN SELECT RAISE(ABORT, 'test rejection'); END`);
    const beforeRejected = (await call("GET", `/api/raids/${team.id}/loot-links`, token)).body;
    assert.equal((await call("PUT", `/api/raids/${team.id}`, token, {
      ...teamInput, assignments: [], benchGuids: [], lootOverrideReason: "Change team", expectedLootLinks: beforeRejected
    })).status, 500);
    assert.equal((await call("GET", lock, token)).body.revision, 3);
    db.exec("DROP TRIGGER reject_lock_history");
    const links = (await call("GET", `/api/raids/${team.id}/loot-links`, token)).body;
    assert.equal((await call("DELETE", `/api/raids/${team.id}`, token)).status, 409);
    assert.equal((await call("DELETE", `/api/raids/${team.id}`, token, {
      links: [], action: "MOVE", destinationId: other.id, reason: "Move raid"
    })).status, 409);
    assert.equal((await call("DELETE", `/api/raids/${team.id}`, token, {
      links, action: "MOVE", destinationId: other.id, reason: "Move raid"
    })).status, 204);
    const moved = (await call("GET", lock, token)).body;
    assert.equal(moved.revision, 4);
    assert.equal(moved.snapshot.raidTeam.id, other.id);
    const backup = (await call("POST", "/api/admin/database/backup", token)).body.backup;
    const snapshot = new Database(join(backups, backup.filename), { readonly: true });
    assert.equal(snapshot.prepare("SELECT count(*) AS n FROM loot_lock_history").get().n, 4);
    snapshot.close();
    assert.equal((await call("POST", "/api/admin/database/wipe", token)).status, 200);
    assert.equal(db.prepare("SELECT count(*) AS n FROM loot_lock_history").get().n, 0);
    assert.equal((await call("POST", "/api/admin/database/restore", token, {
      relativeDirectory: "", filename: backup.filename
    })).status, 200);
    assert.equal((await call("GET", lock, token)).body.revision, 4);
    assert.equal((await call("POST", `${lock}/archive`, token, { expectedRevision: 4, reason: "Finished raid" })).status, 200);
    assert.equal((await call("GET", lock, member)).status, 404);
    assert.equal((await call("GET", `${lock}/history`, token)).body.length, 5);
  } finally { db.close(); }
});

test("locked officer overrides, reopen and archive preserve revision history", async (t) => {
  const { call, database, token } = await startLootTestServer(t);
  const db = new Database(database);
  const admin = db.prepare("SELECT id FROM users WHERE role = 'ADMIN'").get().id;
  db.prepare(`INSERT INTO characters
    (guid, name, realm, class_id, level, primary_role, off_spec_enabled,
     role_updated_at, gear_json, gear_updated_at, last_seen_at, updated_by_officer_id)
    VALUES ('one', 'One Person', 'Realm', 1, 60, 'DPS', 0, 1, '[]', 1, 1, ?)`).run(admin);
  db.close();
  const team = (await call("POST", "/api/raids", token, {
    teamType: "RAID", name: "Team", instanceName: "Example", raidSize: 10, scheduledDay: "MON",
    startTime: "20:00", endTime: "23:00", timezone: "UTC", targetTanks: 1, targetHealers: 2, targetDps: 7,
    assignments: [], benchGuids: ["one"]
  })).body;
  const raid = (await call("POST", "/api/loot/sessions", token, {
    name: "Raid", instanceName: "Example", scheduledAt: 1800000000, tiers: [{ name: "First", picks: 2 }]
  })).body;
  const base = `/api/soft-reserves/sessions/${raid.id}`, lock = `/api/loot-locks/${raid.id}`;
  assert.equal((await call("PUT", `/api/loot/sessions/${raid.id}/raid-plan`, token, {
    raidTeamId: team.id, expectedRevision: null
  })).status, 204);
  assert.equal((await call("POST", `${lock}/lock`, token, { expectedRevision: 0, reason: "Lock raid" })).status, 200);
  const now = Math.floor(Date.now() / 1000);
  const sync = await call("POST", "/api/sync", token, {
    addonVersion: "test", exportedAt: now, characters: [], officerCharacter: {
      guid: "one", name: "Renamed Person", realm: "Realm", classId: 1, level: 60, isActive: true,
      role: { primaryRole: "DPS", offSpecEnabled: false, updatedAt: now },
      gear: { items: [], updatedAt: now }, lastSeenAt: now
    }
  });

  assert.equal(sync.status, 200);
  assert.equal((await call("GET", lock, token)).body.snapshot.characters[0].name, "Renamed Person");
  const input = { characterGuid: "one", tierName: "First", itemId: 123 };
  assert.equal((await call("POST", base, token, input)).status, 409);
  const added = await call("POST", base, token, { ...input, expectedLockRevision: 2, overrideReason: "Officer choice" });
  assert.equal(added.status, 201);
  assert.equal((await call("GET", lock, token)).body.snapshot.softReserves.length, 1);
  const hardPath = `/api/loot/sessions/${raid.id}/hard-reserves`;
  const hard = await call("POST", hardPath, token, {
    itemId: 456, recipient: { kind: "GUEST", name: "Guest Person" }, reason: "Guest priority",
    expectedLockRevision: 3, overrideReason: "Guest priority"
  });
  assert.equal(hard.status, 201);
  assert.equal((await call("DELETE", `${hardPath}/${hard.body.id}`, token, {
    reason: "Remove guest", expectedLockRevision: 3, overrideReason: "Remove guest"
  })).status, 409);
  assert.equal((await call("DELETE", `${hardPath}/${hard.body.id}`, token, {
    reason: "Remove guest", expectedLockRevision: 4, overrideReason: "Remove guest"
  })).status, 204);
  assert.equal((await call("POST", `${lock}/reopen`, token, { expectedRevision: 1, reason: "Reopen raid" })).status, 409);
  assert.equal((await call("POST", `${lock}/reopen`, token, { expectedRevision: 5, reason: "Reopen raid" })).body.status, "DRAFT");
  assert.equal((await call("DELETE", `${base}/${added.body.id}`, token, { expectedRevision: 1 })).status, 204);
  assert.equal((await call("POST", `${lock}/lock`, token, { expectedRevision: 6, reason: "Lock again" })).status, 200);
  assert.equal((await call("POST", `${lock}/archive`, token, { expectedRevision: 7, reason: "Archive raid" })).status, 200);
  assert.equal((await call("POST", base, token, { ...input, expectedLockRevision: 7, overrideReason: "Late change" })).status, 404);
  const history = (await call("GET", `${lock}/history`, token)).body;
  assert.deepEqual(history.map((entry) => entry.action), [
    "LOCKED", "UPDATED", "UPDATED", "UPDATED", "UPDATED", "REOPENED", "LOCKED", "ARCHIVED"
  ]);
  assert.equal(history[2].reason, "Officer choice");
  assert.equal(history[2].snapshot.softReserves.length, 1);
});

test("deleting a plan archives all linked raids atomically and rejects stale confirmation", async (t) => {
  const { call, database, token } = await startLootTestServer(t);
  const team = (await call("POST", "/api/raids", token, {
    teamType: "RAID", name: "Team", instanceName: "Example", raidSize: 10, scheduledDay: "MON",
    startTime: "20:00", endTime: "23:00", timezone: "UTC", targetTanks: 1, targetHealers: 2, targetDps: 7,
    assignments: [], benchGuids: []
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
  const first = await createRaid("First");
  const before = (await call("GET", `/api/raids/${team.id}/loot-links`, token)).body;
  const second = await createRaid("Second");
  const decision = { links: before, action: "ARCHIVE", reason: "Retire plan" };
  assert.equal((await call("DELETE", `/api/raids/${team.id}`, token, decision)).status, 409);
  assert.equal((await call("GET", `/api/soft-reserves/sessions/${first}`, token)).status, 200);
  decision.links = (await call("GET", `/api/raids/${team.id}/loot-links`, token)).body;
  const db = new Database(database);
  try {
    const failId = decision.links[1].sessionId;
    db.exec(`CREATE TRIGGER reject_second_archive BEFORE INSERT ON loot_lock_history
      WHEN NEW.session_id = '${failId}' BEGIN SELECT RAISE(ABORT, 'test rejection'); END`);
    assert.equal((await call("DELETE", `/api/raids/${team.id}`, token, decision)).status, 500);
    assert.equal((await call("GET", `/api/loot-locks/${first}`, token)).body.status, "DRAFT");
    assert.equal((await call("GET", `/api/loot-locks/${second}`, token)).body.status, "DRAFT");
    db.exec("DROP TRIGGER reject_second_archive");
    assert.equal((await call("DELETE", `/api/raids/${team.id}`, token, decision)).status, 204);
    assert.equal((await call("GET", `/api/soft-reserves/sessions/${first}`, token)).status, 404);
    assert.equal((await call("GET", `/api/soft-reserves/sessions/${second}`, token)).status, 404);
    assert.equal((await call("GET", `/api/loot-locks/${first}/history`, token)).body[0].action, "ARCHIVED");
  } finally { db.close(); }
});
