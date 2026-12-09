import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { RaidTeamSchema } from "@flocksync/shared-types";
import type { AuthUser, RaidDeleteDecision, RaidLootLink, RaidTeam, RaidTeamInput } from "@flocksync/shared-types";
import { db } from "../db/index.js";
import { guildIdentity, raidGuildBindings, raidTeams } from "../db/schema.js";
import { lockRow, publishIfLocked } from "./lootLocks.service.js";
import { deleteLinkedRaid, linkedLoot } from "./raidLootLinks.service.js";

type RaidRow = typeof raidTeams.$inferSelect;

export const toTeam = (row: RaidRow): RaidTeam => RaidTeamSchema.parse({
  id: row.id,
  name: row.name,
  teamType: row.teamType,
  instanceName: row.instanceName,
  raidSize: row.raidSize,
  scheduledDay: row.scheduledDay,
  startTime: row.startTime,
  endTime: row.endTime,
  timezone: row.timezone,
  targetTanks: row.targetTanks,
  targetHealers: row.targetHealers,
  targetDps: row.targetDps,
  assignments: JSON.parse(row.assignmentsJson) as unknown,
  benchGuids: JSON.parse(row.benchGuidsJson) as unknown,
  updatedAt: row.updatedAt
});

const toValues = (input: RaidTeamInput) => ({
  name: input.name,
  teamType: input.teamType,
  instanceName: input.instanceName,
  raidSize: input.raidSize,
  scheduledDay: input.scheduledDay,
  startTime: input.startTime,
  endTime: input.endTime,
  timezone: input.timezone,
  targetTanks: input.targetTanks,
  targetHealers: input.targetHealers,
  targetDps: input.targetDps,
  assignmentsJson: JSON.stringify(input.assignments),
  benchGuidsJson: JSON.stringify(input.benchGuids),
  updatedAt: Math.floor(Date.now() / 1000)
});

export const listRaidTeams = (): RaidTeam[] => db.select().from(raidTeams).all().map(toTeam);

export const createRaidTeam = (input: RaidTeamInput, actor: AuthUser): RaidTeam => db.transaction((tx) => {
  const row = { id: randomUUID(), ...toValues(input) };
  tx.insert(raidTeams).values(row).run();
  const guild = tx.select().from(guildIdentity).get();
  if (guild) tx.insert(raidGuildBindings).values({ raidTeamId: row.id, guildName: guild.name,
    actorId: actor.id, actorUsername: actor.username, reason: "New plan created for server guild.",
    timestamp: row.updatedAt }).run();
  return toTeam(row);
});

export const getRaidLootLinks = (id: string) => db.transaction((tx) =>
  tx.select({ id: raidTeams.id }).from(raidTeams).where(eq(raidTeams.id, id)).get()
    ? linkedLoot(tx, id) : undefined);

export const updateRaidTeam = (id: string, input: RaidTeamInput, reason: string | undefined, expected: RaidLootLink[] | undefined, actor: AuthUser) =>
  db.transaction((tx) => {
    const row = tx.select().from(raidTeams).where(eq(raidTeams.id, id)).get();
    if (!row) return { ok: false as const, status: 404 as const, error: "Raid team not found" };
    const links = linkedLoot(tx, id);
    const locked = links.filter((link) => lockRow(tx, link.sessionId)?.status === "LOCKED");
    if (locked.length && input.teamType !== "RAID") {
      return { ok: false as const, status: 409 as const, error: "Reopen or move locked loot raids before changing the plan type." };
    }
    if (locked.length && !reason) {
      return { ok: false as const, status: 409 as const, error: "A reason is required to update a plan with locked loot raids." };
    }
    if ((locked.length || expected) && JSON.stringify(links) !== JSON.stringify(
      expected ? [...expected].sort((a, b) => a.sessionId.localeCompare(b.sessionId)) : undefined
    )) return { ok: false as const, status: 409 as const, error: "Linked loot raids changed. Reload before saving." };
    tx.update(raidTeams).set(toValues(input)).where(eq(raidTeams.id, id)).run();
    for (const link of locked) publishIfLocked(tx, link.sessionId, actor, reason ?? "");
    const updated = tx.select().from(raidTeams).where(eq(raidTeams.id, id)).get();
    if (!updated) throw new Error("Updated raid plan not found");
    return { ok: true as const, team: toTeam(updated) };
  });

export const deleteRaidTeam = (id: string, decision: RaidDeleteDecision | undefined, actor: AuthUser) =>
  db.transaction((tx) => deleteLinkedRaid(tx, id, decision, actor));
