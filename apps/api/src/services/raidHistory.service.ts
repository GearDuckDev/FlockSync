import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, lt } from "drizzle-orm";
import { RaidHistorySchema, type AuthUser, type RaidHistory, type RaidHistoryCreate,
  type RaidHistoryDelete, type RaidHistoryListQuery, type RaidHistoryUpdate } from "@flocksync/shared-types";
import { db } from "../db/index.js";
import { raidHistory, raidHistoryAudit, raidTeams } from "../db/schema.js";
import { scheduledRaidDate } from "./raidOccurrence.js";
import { toTeam } from "./raids.service.js";

type Row = typeof raidHistory.$inferSelect;
type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Result = { ok: true; run: RaidHistory }
  | { ok: false; status: 400 | 404 | 409; error: string };

const toRun = ({ scheduleJson, contentsJson, ...row }: Row): RaidHistory =>
  RaidHistorySchema.parse({ ...row, schedule: JSON.parse(scheduleJson) as unknown,
    contents: JSON.parse(contentsJson) as unknown });

const audit = (tx: Transaction, actor: AuthUser, before: RaidHistory | null,
  after: RaidHistory, reason: string): void => {
  tx.insert(raidHistoryAudit).values({
    id: randomUUID(), runId: after.id, revision: after.revision,
    actorId: actor.id, actorUsername: actor.username,
    action: before === null ? "CREATED" : after.deleted ? "DELETED" : "UPDATED",
    reason, beforeJson: before ? JSON.stringify(before) : null,
    afterJson: JSON.stringify(after), timestamp: after.updatedAt
  }).run();
};

export const listRaidHistory = (query: RaidHistoryListQuery): RaidHistory[] =>
  db.select().from(raidHistory).where(eq(raidHistory.deleted, false))
    .orderBy(desc(raidHistory.scheduledAt), asc(raidHistory.id))
    .limit(query.limit).offset(query.offset).all().map(toRun);

export const listRaidHistoryAudit = (id: string, query: RaidHistoryListQuery) => {
  const found = db.select({ id: raidHistory.id }).from(raidHistory).where(eq(raidHistory.id, id)).get();
  if (!found) return undefined;
  return db.select().from(raidHistoryAudit).where(eq(raidHistoryAudit.runId, id))
    .orderBy(asc(raidHistoryAudit.revision)).limit(query.limit).offset(query.offset).all().map((row) => ({
      id: row.id, runId: row.runId, revision: row.revision, actorId: row.actorId,
      actorUsername: row.actorUsername, action: row.action, reason: row.reason, timestamp: row.timestamp,
      before: row.beforeJson === null ? null : RaidHistorySchema.parse(JSON.parse(row.beforeJson) as unknown),
      after: RaidHistorySchema.parse(JSON.parse(row.afterJson) as unknown)
    }));
};

export const createRaidHistory = (input: RaidHistoryCreate, actor: AuthUser): Result =>
  db.transaction((tx) => {
    const plan = tx.select().from(raidTeams).where(eq(raidTeams.id, input.raidTeamId)).get();
    if (!plan) return { ok: false, status: 404, error: "Raid plan not found." };
    const team = toTeam(plan);
    const localDate = scheduledRaidDate(team, input.scheduledAt);
    if (!localDate) return { ok: false, status: 400, error: "Occurrence must match the current raid schedule and time zone." };
    const now = Math.floor(Date.now() / 1000);
    if (input.contents.status === "VERIFIED" && input.scheduledAt > now) {
      return { ok: false, status: 400, error: "A future raid cannot be confirmed." };
    }
    if (tx.select({ id: raidHistory.id }).from(raidHistory).where(and(
      eq(raidHistory.raidTeamId, team.id), eq(raidHistory.localDate, localDate)
    )).get()) return { ok: false, status: 409, error: "This occurrence already exists or was deleted." };
    const schedule = { name: team.name, instanceName: team.instanceName, scheduledDay: team.scheduledDay,
      startTime: team.startTime, endTime: team.endTime, timezone: team.timezone };
    const row: Row = { id: randomUUID(), raidTeamId: team.id, scheduledAt: input.scheduledAt,
      localDate, scheduleJson: JSON.stringify(schedule), contentsJson: JSON.stringify(input.contents),
      revision: 1, createdAt: now, updatedAt: now, deleted: false };
    const run = toRun(row);
    tx.insert(raidHistory).values(row).run();
    audit(tx, actor, null, run, input.reason);
    return { ok: true, run };
  });

export const changeRaidHistory = (
  id: string, input: RaidHistoryUpdate | RaidHistoryDelete, actor: AuthUser, deleting: boolean
): Result => db.transaction((tx) => {
  const row = tx.select().from(raidHistory).where(eq(raidHistory.id, id)).get();
  if (!row) return { ok: false, status: 404, error: "Raid history not found." };
  if (row.deleted || row.revision !== input.expectedRevision) {
    return { ok: false, status: 409, error: "Raid history changed or was deleted. Reload before saving." };
  }
  const now = Math.floor(Date.now() / 1000);
  if (now <= row.updatedAt) return { ok: false, status: 409, error: "Retry after one second." };
  const contents = "contents" in input ? input.contents : undefined;
  if (!deleting && !contents) return { ok: false, status: 400, error: "Missing raid history contents." };
  if (contents?.status === "VERIFIED" && row.scheduledAt > now) {
    return { ok: false, status: 400, error: "A future raid cannot be confirmed." };
  }
  const next: Row = { ...row, contentsJson: contents ? JSON.stringify(contents) : row.contentsJson,
    deleted: deleting, revision: row.revision + 1, updatedAt: now };
  const result = tx.update(raidHistory).set(next).where(and(
    eq(raidHistory.id, id), eq(raidHistory.revision, input.expectedRevision), lt(raidHistory.updatedAt, now)
  )).run();
  if (result.changes === 0) return { ok: false, status: 409, error: "Raid history changed. Reload before saving." };
  const run = toRun(next);
  audit(tx, actor, toRun(row), run, input.reason);
  return { ok: true, run };
});
