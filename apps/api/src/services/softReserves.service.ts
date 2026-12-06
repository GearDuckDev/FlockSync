import { randomUUID } from "node:crypto";
import { and, asc, eq, isNull, ne, or } from "drizzle-orm";
import {
  SoftReserveSchema, SoftReserveSessionSchema,
  type AuthUser, type LootSessionListQuery, type SoftReserveCreate, type SoftReserveUpdate
} from "@flocksync/shared-types";
import { db } from "../db/index.js";
import { characters, lootLockStates, lootRaidPlans, lootSessions, raidTeams, softReserveAudit, softReserves } from "../db/schema.js";
import { toSession } from "./lootSessions.service.js";
import { toTeam } from "./raids.service.js";
import { checkLootWrite, lockRow, publishIfLocked } from "./lootLocks.service.js";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Failure = { ok: false; status: 400 | 403 | 404 | 409; error: string };
const failure = (status: Failure["status"], error: string): Failure => ({ ok: false, status, error });

const getContext = (tx: Transaction, id: string) => {
  const sessionRow = tx.select().from(lootSessions).where(eq(lootSessions.id, id)).get();
  const link = tx.select().from(lootRaidPlans).where(eq(lootRaidPlans.sessionId, id)).get();
  if (!sessionRow || !link || lockRow(tx, id)?.status === "ARCHIVED") return undefined;
  const teamRow = tx.select().from(raidTeams).where(eq(raidTeams.id, link.raidTeamId)).get();
  return {
    session: toSession(sessionRow), raidTeamId: link.raidTeamId, raidPlanRevision: link.revision,
    raidTeam: teamRow?.teamType === "RAID" ? toTeam(teamRow) : null
  };
};

export const listSoftReserveSessions = (query: LootSessionListQuery) =>
  db.select({ session: lootSessions }).from(lootSessions)
    .innerJoin(lootRaidPlans, eq(lootRaidPlans.sessionId, lootSessions.id))
    .leftJoin(lootLockStates, eq(lootLockStates.sessionId, lootSessions.id))
    .where(or(isNull(lootLockStates.status), ne(lootLockStates.status, "ARCHIVED")))
    .orderBy(asc(lootSessions.scheduledAt), asc(lootSessions.id))
    .limit(query.limit).offset(query.offset).all().map(({ session }) => toSession(session));

export const getSoftReserveSession = (id: string) => db.transaction((tx) => {
  const context = getContext(tx, id);
  if (!context) return undefined;
  const picks = tx.select().from(softReserves).where(eq(softReserves.sessionId, id))
    .orderBy(asc(softReserves.createdAt), asc(softReserves.id)).all();
  return SoftReserveSessionSchema.parse({ ...context, picks });
});

export const linkRaidPlan = (
  id: string, raidTeamId: string, expectedRevision: number | null, actor: AuthUser,
  fields: { expectedLockRevision?: number | undefined; overrideReason?: string | undefined }
) => db.transaction((tx) => {
  if (!tx.select({ id: lootSessions.id }).from(lootSessions).where(eq(lootSessions.id, id)).get()) {
    return failure(404, "Loot session not found.");
  }
  const blocked = checkLootWrite(tx, id, actor, fields);
  if (blocked) return blocked;
  const team = tx.select().from(raidTeams).where(eq(raidTeams.id, raidTeamId)).get();
  if (!team || team.teamType !== "RAID") return failure(400, "Select an existing raid plan.");
  const current = tx.select().from(lootRaidPlans).where(eq(lootRaidPlans.sessionId, id)).get();
  if ((current?.revision ?? null) !== expectedRevision) {
    return failure(409, "The linked raid plan changed. Reload the draft.");
  }
  if (current && current.raidTeamId !== raidTeamId
    && tx.select({ id: softReserves.id }).from(softReserves).where(eq(softReserves.sessionId, id)).get()) {
    return failure(409, "Remove soft reserves before changing the linked raid plan.");
  }
  if (!current) tx.insert(lootRaidPlans).values({ sessionId: id, raidTeamId, revision: 1 }).run();
  else if (current.raidTeamId !== raidTeamId) {
    tx.update(lootRaidPlans).set({ raidTeamId, revision: current.revision + 1 })
      .where(and(eq(lootRaidPlans.sessionId, id), eq(lootRaidPlans.revision, current.revision))).run();
  }
  if (!current || current.raidTeamId !== raidTeamId) publishIfLocked(tx, id, actor, fields.overrideReason ?? "");
  return { ok: true as const };
});

export const createSoftReserve = (id: string, input: SoftReserveCreate, actor: AuthUser) => db.transaction((tx) => {
  const context = getContext(tx, id);
  if (!context) return failure(404, "Loot session or linked raid plan not found.");
  const blocked = checkLootWrite(tx, id, actor, input);
  if (blocked) return blocked;
  if (!context.raidTeam || context.raidTeam.teamType !== "RAID") {
    return failure(409, "The linked raid plan is unavailable. Ask an officer to update it.");
  }
  const allowed = context.raidTeam.assignments.some((slot) => slot.characterGuid === input.characterGuid)
    || context.raidTeam.benchGuids.includes(input.characterGuid);
  const character = tx.select({ guid: characters.guid }).from(characters).where(eq(characters.guid, input.characterGuid)).get();
  if (!allowed || !character) return failure(400, "Character is not on the current raid plan and roster.");
  const tier = context.session.tiers.find((value) => value.name === input.tierName);
  if (!tier) return failure(400, "Priority tier not found. Reload the raid.");
  const existing = tx.select().from(softReserves).where(and(
    eq(softReserves.sessionId, id), eq(softReserves.characterGuid, input.characterGuid)
  )).all();
  if (existing.some((pick) => pick.itemId === input.itemId)) {
    return failure(409, "This character already reserved that item in this raid.");
  }
  if (existing.filter((pick) => pick.tierName === tier.name).length >= tier.picks) {
    return failure(409, "This character has filled that tier.");
  }
  const timestamp = Math.floor(Date.now() / 1000);
  const { expectedLockRevision: _lock, overrideReason, ...fields } = input;
  const pick = SoftReserveSchema.parse({
    id: randomUUID(), sessionId: id, ...fields, createdBy: actor.id,
    createdByUsername: actor.username, createdAt: timestamp, updatedAt: timestamp, revision: 1
  });
  tx.insert(softReserves).values(pick).run();
  tx.insert(softReserveAudit).values({
    id: randomUUID(), sessionId: id, actorId: actor.id, actorUsername: actor.username,
    action: "CREATED", pickJson: JSON.stringify(pick), timestamp: pick.createdAt
  }).run();
  publishIfLocked(tx, id, actor, overrideReason ?? "");
  return { ok: true as const, pick };
});

export const updateSoftReserve = (id: string, pickId: string, input: SoftReserveUpdate, actor: AuthUser) =>
  db.transaction((tx) => {
    const pick = tx.select().from(softReserves).where(and(
      eq(softReserves.sessionId, id), eq(softReserves.id, pickId)
    )).get();
    if (!pick) return failure(404, "Soft reserve not found. Reload the raid.");
    const blocked = checkLootWrite(tx, id, actor, input);
    if (blocked) return blocked;
    if (pick.createdBy !== actor.id && actor.role === "MEMBER") return failure(403, "Only the author or an officer can change this pick.");
    if (pick.revision !== input.expectedRevision) return failure(409, "This pick changed. Reload the raid.");
    const timestamp = Math.floor(Date.now() / 1000);
    if (timestamp <= pick.updatedAt) return failure(409, "A newer server timestamp is required. Retry after one second.");
    const context = getContext(tx, id);
    if (!context?.raidTeam || context.raidTeam.teamType !== "RAID") return failure(409, "The linked raid plan is unavailable.");
    const allowed = context.raidTeam.assignments.some((slot) => slot.characterGuid === pick.characterGuid)
      || context.raidTeam.benchGuids.includes(pick.characterGuid);
    const character = tx.select({ guid: characters.guid }).from(characters).where(eq(characters.guid, pick.characterGuid)).get();
    if (!allowed || !character) return failure(409, "Character is not on the current raid plan and roster.");
    const tier = context.session.tiers.find((value) => value.name === input.tierName);
    if (!tier) return failure(400, "Priority tier not found. Reload the raid.");
    const others = tx.select().from(softReserves).where(and(
      eq(softReserves.sessionId, id), eq(softReserves.characterGuid, pick.characterGuid)
    )).all().filter((row) => row.id !== pickId);
    if (others.some((row) => row.itemId === input.itemId)) return failure(409, "This character already reserved that item in this raid.");
    if (others.filter((row) => row.tierName === tier.name).length >= tier.picks) return failure(409, "This character has filled that tier.");
    const next = SoftReserveSchema.parse({ ...pick, tierName: input.tierName, itemId: input.itemId, revision: pick.revision + 1, updatedAt: timestamp });
    const changed = tx.update(softReserves).set({ tierName: next.tierName, itemId: next.itemId, revision: next.revision, updatedAt: timestamp })
      .where(and(eq(softReserves.id, pickId), eq(softReserves.revision, input.expectedRevision))).run();
    if (!changed.changes) return failure(409, "This pick changed. Reload the raid.");
    tx.insert(softReserveAudit).values({
      id: randomUUID(), sessionId: id, actorId: actor.id, actorUsername: actor.username,
      action: "UPDATED", pickJson: JSON.stringify({ before: pick, after: next }), timestamp
    }).run();
    publishIfLocked(tx, id, actor, input.overrideReason ?? "");
    return { ok: true as const, pick: next };
  });

export const removeSoftReserve = (
  id: string, pickId: string, revision: number, actor: AuthUser,
  fields: { expectedLockRevision?: number | undefined; overrideReason?: string | undefined }
) => db.transaction((tx) => {
  const blocked = checkLootWrite(tx, id, actor, fields);
  if (blocked) return blocked;
  const pick = tx.select().from(softReserves).where(and(
    eq(softReserves.sessionId, id), eq(softReserves.id, pickId)
  )).get();
  if (!pick) return failure(404, "Soft reserve not found. Reload the raid.");
  if (pick.createdBy !== actor.id && actor.role === "MEMBER") return failure(403, "Only the author or an officer can remove this pick.");
  if (pick.revision !== revision) return failure(409, "This pick changed. Reload the raid.");
  tx.delete(softReserves).where(eq(softReserves.id, pickId)).run();
  tx.insert(softReserveAudit).values({
    id: randomUUID(), sessionId: id, actorId: actor.id, actorUsername: actor.username,
    action: "REMOVED", pickJson: JSON.stringify(SoftReserveSchema.parse(pick)), timestamp: Math.floor(Date.now() / 1000)
  }).run();
  publishIfLocked(tx, id, actor, fields.overrideReason ?? "");
  return { ok: true as const };
});
