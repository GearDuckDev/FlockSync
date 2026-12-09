import { randomUUID } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import type { AuthUser, RaidHistoryListQuery } from "@flocksync/shared-types";
import { db } from "../db/index.js";
import { attendance, lootHistory, legacyLedgerTombstones } from "../db/schema.js";

export const listLegacyLedgerDeletions = (query: RaidHistoryListQuery) =>
  db.select().from(legacyLedgerTombstones)
    .orderBy(desc(legacyLedgerTombstones.timestamp), desc(legacyLedgerTombstones.id))
    .limit(query.limit).offset(query.offset).all().map(({ recordJson, ...entry }) => ({
      ...entry, record: JSON.parse(recordJson) as unknown
    }));

export const hideLegacyLedgerRecord = (
  kind: "ATTENDANCE" | "LOOT", id: string, reason: string, actor: AuthUser
): boolean => db.transaction((tx) => {
  const record = kind === "LOOT"
    ? tx.select().from(lootHistory).where(eq(lootHistory.id, id)).get()
    : tx.select().from(attendance).where(eq(attendance.id, id)).get();
  if (!record || tx.select().from(legacyLedgerTombstones).where(and(
    eq(legacyLedgerTombstones.kind, kind), eq(legacyLedgerTombstones.recordId, id)
  )).get()) return false;
  tx.insert(legacyLedgerTombstones).values({
    id: randomUUID(), kind, recordId: id, actorId: actor.id, actorUsername: actor.username,
    reason, recordJson: JSON.stringify(record), timestamp: Math.floor(Date.now() / 1000)
  }).run();
  return true;
});
