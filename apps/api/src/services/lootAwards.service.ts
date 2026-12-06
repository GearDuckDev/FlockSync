import { and, eq } from "drizzle-orm";
import { LootAwardSchema, LootSnapshotSchema, type AuthUser, type LootAward } from "@flocksync/shared-types";
import { db } from "../db/index.js";
import { guildIdentity, lootAwards, lootLockHistory } from "../db/schema.js";
import type { Transaction } from "./lootLocks.service.js";

export class LootAwardConflict extends Error {}
export class LootAwardResetConflict extends LootAwardConflict {
  constructor(readonly databaseResetAt: number) {
    super("Pending loot awards predate the database reset and must be retained for officer review.");
  }
}

const conflict = (message: string): never => { throw new LootAwardConflict(message); };
const toAward = (row: typeof lootAwards.$inferSelect): LootAward => LootAwardSchema.parse({
  id: row.id, sessionId: row.sessionId, snapshotRevision: row.snapshotRevision,
  reservationId: row.reservationId, reservationRevision: row.reservationRevision, kind: row.kind, itemId: row.itemId,
  recipientGuid: row.recipientGuid, recipientName: row.recipientName,
  controllerGuid: row.controllerGuid, timestamp: row.timestamp
});

export const uploadLootAwards = (
  tx: Transaction, awards: LootAward[], guildName: string | undefined,
  actor: AuthUser, resetAt: number, now: number
): void => {
  if (!awards.length) return;
  for (const award of awards) {
    if (resetAt > 0 && award.timestamp <= resetAt
      && !tx.select().from(lootAwards).where(eq(lootAwards.id, award.id)).get()) {
      throw new LootAwardResetConflict(resetAt);
    }
  }
  const guild = tx.select().from(guildIdentity).get();
  if (!guildName || guild?.name !== guildName) {
    throw new LootAwardConflict("Confirmed loot awards require the current server guild. No awards were uploaded.");
  }
  for (const award of awards) {
    const existing = tx.select().from(lootAwards).where(eq(lootAwards.id, award.id)).get();
    if (existing) {
      if (existing.guildName !== guildName || JSON.stringify(toAward(existing)) !== JSON.stringify(award)) {
        conflict("An award ID was reused with different data. No awards were uploaded.");
      }
      continue;
    }
    if ((resetAt > 0 && award.timestamp <= resetAt) || award.timestamp > now + 300) {
      conflict("An award is older than the database reset or has an invalid clock. No awards were uploaded.");
    }
    const history = tx.select().from(lootLockHistory).where(and(
      eq(lootLockHistory.sessionId, award.sessionId),
      eq(lootLockHistory.revision, award.snapshotRevision)
    )).get();
    if (!history?.snapshotJson) {
      throw new LootAwardConflict("The award's locked snapshot is unavailable. No awards were uploaded.");
    }
    const snapshot = LootSnapshotSchema.parse(JSON.parse(history.snapshotJson) as unknown);
    if (!snapshot.guild || snapshot.guild.name !== guildName) {
      conflict("The award's snapshot belongs to another or unknown guild. No awards were uploaded.");
    }
    const matching = award.kind === "SOFT"
      ? snapshot.softReserves.some((pick) => pick.id === award.reservationId
        && pick.revision === award.reservationRevision && pick.itemId === award.itemId
        && pick.characterGuid === award.recipientGuid)
      : snapshot.hardReserves.some((reserve) => reserve.id === award.reservationId && reserve.itemId === award.itemId
        && (reserve.recipient.kind === "ROSTER" ? reserve.recipient.characterGuid === award.recipientGuid
          : reserve.recipient.name.toLowerCase() === award.recipientName.toLowerCase()));
    if (!matching) conflict("The award does not match its locked reservation. No awards were uploaded.");
    const duplicate = tx.select().from(lootAwards).where(and(
      eq(lootAwards.sessionId, award.sessionId), eq(lootAwards.reservationId, award.reservationId),
      eq(lootAwards.reservationRevision, award.reservationRevision)
    )).get();
    if (duplicate) conflict("A reservation was already consumed by another award. No awards were uploaded.");
    const controller = tx.select().from(lootAwards).where(eq(lootAwards.sessionId, award.sessionId)).get();
    if (controller && controller.controllerGuid !== award.controllerGuid) {
      conflict("Another loot controller has already uploaded awards for this raid. No awards were uploaded; use /fs loot review and contact an officer.");
    }
    tx.insert(lootAwards).values({ ...award, guildName, uploadedBy: actor.id }).run();
  }
};

export const listLootAwards = (guildName: string, sessionId?: string): LootAward[] =>
  db.select().from(lootAwards)
    .where(sessionId ? and(eq(lootAwards.guildName, guildName), eq(lootAwards.sessionId, sessionId))
      : eq(lootAwards.guildName, guildName))
    .all().map(toAward);
