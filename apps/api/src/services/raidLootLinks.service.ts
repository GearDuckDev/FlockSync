import { eq } from "drizzle-orm";
import { RaidLootLinkSchema, type AuthUser, type RaidDeleteDecision } from "@flocksync/shared-types";
import { lootLockStates, lootRaidPlans, lootSessions, raidTeams } from "../db/schema.js";
import { lockRow, publishLootState, type Transaction } from "./lootLocks.service.js";

export const linkedLoot = (tx: Transaction, teamId: string) =>
  tx.select({
    sessionId: lootRaidPlans.sessionId, name: lootSessions.name,
    linkRevision: lootRaidPlans.revision, lockRevision: lootLockStates.revision
  }).from(lootRaidPlans)
    .innerJoin(lootSessions, eq(lootSessions.id, lootRaidPlans.sessionId))
    .leftJoin(lootLockStates, eq(lootLockStates.sessionId, lootRaidPlans.sessionId))
    .where(eq(lootRaidPlans.raidTeamId, teamId)).all()
    .map((row) => RaidLootLinkSchema.parse({ ...row, lockRevision: row.lockRevision ?? 0 }))
    .sort((a, b) => a.sessionId.localeCompare(b.sessionId));

export const deleteLinkedRaid = (
  tx: Transaction, teamId: string, decision: RaidDeleteDecision | undefined, actor: AuthUser
) => {
  if (!tx.select({ id: raidTeams.id }).from(raidTeams).where(eq(raidTeams.id, teamId)).get()) {
    return { ok: false as const, status: 404 as const, error: "Raid plan not found." };
  }
  const links = linkedLoot(tx, teamId);
  if (links.length && !decision) {
    return { ok: false as const, status: 409 as const, error: "Choose whether to move or archive the linked loot raids." };
  }
  if (decision) {
    const expected = [...decision.links].sort((a, b) => a.sessionId.localeCompare(b.sessionId));
    if (JSON.stringify(links) !== JSON.stringify(expected)) {
      return { ok: false as const, status: 409 as const, error: "Linked loot raids changed. Reload before deleting." };
    }
    if (decision.action === "MOVE") {
      const destination = decision.destinationId && tx.select().from(raidTeams)
        .where(eq(raidTeams.id, decision.destinationId)).get();
      if (!destination || destination.id === teamId || destination.teamType !== "RAID") {
        return { ok: false as const, status: 400 as const, error: "Select a different existing raid plan." };
      }
      for (const link of links) {
        tx.update(lootRaidPlans).set({ raidTeamId: destination.id, revision: link.linkRevision + 1 })
          .where(eq(lootRaidPlans.sessionId, link.sessionId)).run();
        const status = lockRow(tx, link.sessionId)?.status;
        if (status !== "ARCHIVED" && !publishLootState(
          tx, link.sessionId, status === "LOCKED" ? "LOCKED" : "DRAFT", "UPDATED", actor, decision.reason
        )) throw new Error("Unable to refresh moved loot raid");
      }
    } else {
      for (const link of links) {
        if (lockRow(tx, link.sessionId)?.status !== "ARCHIVED") {
          publishLootState(tx, link.sessionId, "ARCHIVED", "ARCHIVED", actor, decision.reason);
        }
      }
    }
  }
  tx.delete(raidTeams).where(eq(raidTeams.id, teamId)).run();
  return { ok: true as const };
};
