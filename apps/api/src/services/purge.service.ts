import { eq } from "drizzle-orm";
import { RaidSlotAssignmentSchema, type AuthUser, type RaidLootLink } from "@flocksync/shared-types";
import { z } from "zod";
import { db } from "../db/index.js";
import {
  attendance,
  characters,
  deletedCharacters,
  lootHistory,
  officerTasks,
  playerAliases,
  raidTeams
} from "../db/schema.js";
import { lockRow, publishIfLocked, type Transaction } from "./lootLocks.service.js";
import { linkedLoot } from "./raidLootLinks.service.js";

const parseArray = (text: string): unknown[] => {
  try {
    const value = JSON.parse(text) as unknown;
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
};

const GuidList = z.array(z.string());

const affectedTeams = (tx: Transaction, guid: string) => tx.select().from(raidTeams).all().filter((team) =>
  parseArray(team.assignmentsJson).some((assignment) => {
    const parsed = RaidSlotAssignmentSchema.safeParse(assignment);
    return parsed.success && parsed.data.characterGuid === guid;
  }) || GuidList.catch([]).parse(parseArray(team.benchGuidsJson)).includes(guid));

const affectedLinks = (tx: Transaction, guid: string) => affectedTeams(tx, guid)
  .flatMap((team) => linkedLoot(tx, team.id)).sort((a, b) => a.sessionId.localeCompare(b.sessionId));

export const getPurgeLootLinks = (guid: string) => db.transaction((tx) =>
  tx.select({ guid: characters.guid }).from(characters).where(eq(characters.guid, guid)).get()
    ? affectedLinks(tx, guid) : undefined);

export const purgeCharacter = (guid: string, reason: string | undefined, expected: RaidLootLink[] | undefined, actor: AuthUser) =>
  db.transaction((tx) => {
    const existing = tx.select().from(characters).where(eq(characters.guid, guid)).get();
    if (!existing) return { ok: false as const, status: 404 as const, error: "Character not found" };
    const affected = affectedTeams(tx, guid);
    const links = affected.flatMap((team) => linkedLoot(tx, team.id)).sort((a, b) => a.sessionId.localeCompare(b.sessionId));
    const locked = links.filter((link) => lockRow(tx, link.sessionId)?.status === "LOCKED");
    if (locked.length && !reason) {
      return { ok: false as const, status: 409 as const, error: "A reason is required to remove a character from locked loot raids." };
    }
    if ((locked.length || expected) && JSON.stringify(links) !== JSON.stringify(
      expected ? [...expected].sort((a, b) => a.sessionId.localeCompare(b.sessionId)) : undefined
    )) return { ok: false as const, status: 409 as const, error: "Linked loot raids changed. Reload before removing this character." };

    tx.insert(deletedCharacters).values({ guid, deletedAt: Math.floor(Date.now() / 1000) })
      .onConflictDoUpdate({ target: deletedCharacters.guid, set: { deletedAt: Math.floor(Date.now() / 1000) } })
      .run();

    // Alts linked to this main fall back to being unlinked orphans by name only.
    tx.update(characters).set({ mainCharacterGuid: null }).where(eq(characters.mainCharacterGuid, guid)).run();
    tx.delete(playerAliases).where(eq(playerAliases.key, guid)).run();
    tx.delete(lootHistory).where(eq(lootHistory.recipientGuid, guid)).run();
    tx.delete(officerTasks).where(eq(officerTasks.relatedCharacterGuid, guid)).run();

    for (const row of tx.select().from(attendance).all()) {
      const roster = GuidList.catch([]).parse(parseArray(row.rosterGuidsJson));
      const bench = GuidList.catch([]).parse(parseArray(row.benchGuidsJson));
      if (!roster.includes(guid) && !bench.includes(guid)) continue;
      tx.update(attendance).set({
        rosterGuidsJson: JSON.stringify(roster.filter((g) => g !== guid)),
        benchGuidsJson: JSON.stringify(bench.filter((g) => g !== guid))
      }).where(eq(attendance.id, row.id)).run();
    }

    for (const team of affected) {
      const assignments = parseArray(team.assignmentsJson).filter((a) => {
        const parsed = RaidSlotAssignmentSchema.safeParse(a);
        return !(parsed.success && parsed.data.characterGuid === guid);
      });
      const bench = GuidList.catch([]).parse(parseArray(team.benchGuidsJson)).filter((g) => g !== guid);
      tx.update(raidTeams).set({
        assignmentsJson: JSON.stringify(assignments),
        benchGuidsJson: JSON.stringify(bench)
      }).where(eq(raidTeams.id, team.id)).run();
    }

    tx.delete(characters).where(eq(characters.guid, guid)).run();
    for (const link of locked) publishIfLocked(tx, link.sessionId, actor, reason ?? "");
    return { ok: true as const };
  });
