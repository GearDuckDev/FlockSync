import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { RaidOccurrencePreviewSchema, RaidOccurrenceQuerySchema } from "@flocksync/shared-types";
import { previewRaidOccurrence } from "../dist/services/raidOccurrencePreview.js";
import { startLootTestServer } from "./lootTestServer.mjs";

const id = randomUUID();
const team = {
  id, teamType: "RAID", name: "Team", instanceName: "Example", raidSize: 10,
  scheduledDay: "SUN", startTime: "20:00", endTime: "23:00", timezone: "America/New_York",
  targetTanks: 1, targetHealers: 2, targetDps: 7, assignments: [], benchGuids: ["two", "one", "two"], updatedAt: 1
};
const preview = (overrides, date = "2026-11-01") => previewRaidOccurrence({ ...team, ...overrides }, date, false);
const epoch = (date) => Date.parse(date) / 1000;

test("dated previews identify exact time zones, overnight raids and bench snapshots", () => {
  const result = preview({ startTime: "22:30", endTime: "01:30" }, "2026-11-08");
  assert.equal(result.status, "AVAILABLE");
  assert.equal(result.scheduledAt, epoch("2026-11-09T03:30:00Z"));
  assert.equal(result.endsAt, epoch("2026-11-09T06:30:00Z"));
  assert.deepEqual(result.benchGuids, ["one", "two"]);
  assert.equal(RaidOccurrencePreviewSchema.parse(result).snapshotHash, result.snapshotHash);
  assert.equal(preview({ startTime: "22:30", endTime: "01:30", benchGuids: ["one", "two"] }, "2026-11-08")
    .snapshotHash, result.snapshotHash);
  assert.notEqual(preview({ startTime: "22:30", endTime: "01:30", name: "Changed" }, "2026-11-08")
    .snapshotHash, result.snapshotHash);
  const unusual = preview({ timezone: "Asia/Kathmandu", startTime: "20:00", endTime: "21:00" }, "2026-11-08");
  assert.equal(unusual.scheduledAt, epoch("2026-11-08T14:15:00Z"));
  const fall = preview({ startTime: "00:30", endTime: "02:30" });
  assert.equal(fall.endsAt - fall.scheduledAt, 3 * 3600, "A repeated hour changes the actual duration");
  assert.equal(preview({ scheduledDay: "SAT", startTime: "23:00", endTime: "01:30" },
    "2026-10-31").reason, "AMBIGUOUS_END");
});

test("ambiguous or nonexistent daylight-saving times are not guessed", () => {
  assert.equal(preview({ startTime: "01:30", endTime: "03:00" }).reason, "AMBIGUOUS_START");
  assert.equal(preview({ startTime: "00:30", endTime: "01:30" }).reason, "AMBIGUOUS_END");
  assert.equal(preview({ startTime: "02:30", endTime: "04:00" }, "2026-03-08").reason, "UNRESOLVABLE_START");
  assert.equal(preview({ startTime: "01:30", endTime: "02:30" }, "2026-03-08").reason, "UNRESOLVABLE_END");
  assert.equal(preview({ timezone: "Australia/Lord_Howe", startTime: "01:45", endTime: "03:00" },
    "2026-04-05").reason, "AMBIGUOUS_START");
  assert.equal(preview({ timezone: "Africa/Monrovia" }, "1971-01-03").reason, "UNRESOLVABLE_START",
    "Historical sub-minute offsets cannot be represented by the existing minute-aligned history API");
  assert.equal(preview({ timezone: "Invalid/Zone" }).reason, "INVALID_TIMEZONE");
  assert.equal(preview({ startTime: "20:00", endTime: "20:00" }).reason, "INVALID_DURATION");
  assert.equal(preview({ teamType: "PVP" }).reason, "NOT_RAID");
  assert.equal(preview({ scheduledDay: "MON" }).reason, "NOT_SCHEDULED");
  assert.equal(preview({ benchGuids: ["bad|guid"] }).reason, "INVALID_BENCH");
  assert.equal(preview({ updatedAt: epoch("2026-11-02T01:00:00Z") }).reason, "PLAN_CHANGED_AFTER_START");
  assert.equal(previewRaidOccurrence(team, "2026-11-01", true).reason, "HISTORY_EXISTS");
  for (const localDate of ["2026-02-29", "1969-12-31", "9999-12-31", "not-a-date"]) {
    assert.equal(RaidOccurrenceQuerySchema.safeParse({ raidTeamId: id, localDate }).success, false);
  }
});

test("occurrence preview is officer-only and detects existing and deleted history", async (t) => {
  const { call, token } = await startLootTestServer(t);
  const member = await call("POST", "/api/auth/register", undefined, {
    email: "occurrence-member@example.com", username: "OccurrenceMember", password: "secret1"
  });
  const future = new Date(Date.now() + 14 * 86400000);
  const date = future.toISOString().slice(0, 10);
  const weekdays = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
  const plan = {
    teamType: "RAID", name: "Team", instanceName: "Example", raidSize: 10,
    scheduledDay: weekdays[future.getUTCDay()], startTime: "20:00", endTime: "23:00", timezone: "UTC",
    targetTanks: 1, targetHealers: 2, targetDps: 7, assignments: [], benchGuids: ["bench"]
  };
  const now = Math.floor(Date.now() / 1000);
  assert.equal((await call("POST", "/api/sync", token, {
    addonVersion: "test", exportedAt: now, collectorGuild: { name: "Guild", realm: "Realm" },
    officerCharacter: { guid: "one", name: "One Person", realm: "Realm", classId: 1, level: 60,
      isActive: true, role: { primaryRole: "DPS", offSpecEnabled: false, updatedAt: now },
      gear: { items: [], updatedAt: now }, lastSeenAt: now },
    characters: []
  })).status, 200);
  const created = await call("POST", "/api/raids", token, plan);
  assert.equal(created.status, 201);
  const url = `/api/raid-history/occurrence?raidTeamId=${created.body.id}&localDate=${date}`;
  assert.equal((await call("GET", url)).status, 401);
  assert.equal((await call("GET", url, member.body.token)).status, 403);
  assert.equal((await call("GET", `${url}&extra=1`, token)).status, 400);
  assert.equal((await call("GET", `/api/raid-history/occurrence?raidTeamId=${randomUUID()}&localDate=${date}`, token)).status, 404);
  const available = await call("GET", url, token);
  assert.equal(available.status, 200);
  assert.equal(available.body.status, "AVAILABLE");
  assert.deepEqual(available.body.benchGuids, ["bench"]);
  assert.deepEqual((await call("GET", "/api/raid-history", token)).body, []);
  assert.equal((await call("PUT", `/api/raids/${created.body.id}`, token,
    { ...plan, benchGuids: ["other"] })).status, 200);
  const changed = await call("GET", url, token);
  assert.deepEqual(changed.body.benchGuids, ["other"]);
  assert.notEqual(changed.body.snapshotHash, available.body.snapshotHash,
    "A lineup edit changes the fingerprint even in the same epoch second");
  const createdRun = await call("POST", "/api/raid-history", token, {
    raidTeamId: created.body.id, scheduledAt: changed.body.scheduledAt, reason: "Preview occurrence",
    contents: { status: "UNVERIFIED", rosterGuids: [], benchGuids: [], loot: [] }
  });
  assert.equal(createdRun.status, 201, JSON.stringify(createdRun.body));
  assert.equal((await call("GET", url, token)).body.reason, "HISTORY_EXISTS");
  assert.equal((await call("GET", "/api/raid-history", token)).body.length, 1,
    "Previewing must not create extra history");
  await delay(1100);
  assert.equal((await call("DELETE", `/api/raid-history/${createdRun.body.id}`, token,
    { expectedRevision: 1, reason: "Duplicate run" })).status, 200);
  assert.equal((await call("GET", url, token)).body.reason, "HISTORY_EXISTS",
    "Deleted history must not be offered as a fresh occurrence");
});
