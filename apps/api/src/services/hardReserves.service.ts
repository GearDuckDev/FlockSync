import { randomUUID } from "node:crypto";
import { and, asc, eq, sql } from "drizzle-orm";
import {
  HardReserveAuditSchema, HardReserveSchema,
  type AuthUser, type HardReserve, type HardReserveCreate
} from "@flocksync/shared-types";
import { db } from "../db/index.js";
import { characters, hardReserveAudit, hardReserves, lootSessions } from "../db/schema.js";
import { checkLootWrite, publishIfLocked } from "./lootLocks.service.js";

type Row = typeof hardReserves.$inferSelect;
const toReserve = ({ recipientJson, ...row }: Row): HardReserve =>
  HardReserveSchema.parse({ ...row, recipient: JSON.parse(recipientJson) as unknown });
const exists = (id: string): boolean =>
  Boolean(db.select({ id: lootSessions.id }).from(lootSessions).where(eq(lootSessions.id, id)).get());

export const listHardReserves = (id: string) => exists(id)
  ? db.select().from(hardReserves).where(eq(hardReserves.sessionId, id))
    .orderBy(asc(hardReserves.itemId)).all().map(toReserve)
  : undefined;

export const listHardReserveHistory = (id: string) => exists(id)
  ? db.select().from(hardReserveAudit).where(eq(hardReserveAudit.sessionId, id))
    .orderBy(sql`${hardReserveAudit}.rowid`).all().map(({ reserveJson, ...row }) =>
      HardReserveAuditSchema.parse({ ...row, reserve: JSON.parse(reserveJson) as unknown }))
  : undefined;

export const createHardReserve = (id: string, input: HardReserveCreate, actor: AuthUser) =>
  db.transaction((tx) => {
    if (!tx.select({ id: lootSessions.id }).from(lootSessions).where(eq(lootSessions.id, id)).get()) {
      return { ok: false as const, status: 404 as const, error: "Loot session not found" };
    }
    const blocked = checkLootWrite(tx, id, actor, input);
    if (blocked) return blocked;
    if (tx.select({ id: hardReserves.id }).from(hardReserves).where(and(
      eq(hardReserves.sessionId, id), eq(hardReserves.itemId, input.itemId)
    )).get()) return { ok: false as const, status: 409 as const, error: "This item already has a hard reserve for this raid." };
    let recipient: HardReserve["recipient"];
    if (input.recipient.kind === "ROSTER") {
      const character = tx.select({ guid: characters.guid, name: characters.name, realm: characters.realm })
        .from(characters).where(eq(characters.guid, input.recipient.characterGuid)).get();
      if (!character) return { ok: false as const, status: 400 as const, error: "Roster character not found." };
      recipient = { kind: "ROSTER", characterGuid: character.guid, name: character.name, realm: character.realm };
    } else recipient = input.recipient;
    const reserve = HardReserveSchema.parse({
      id: randomUUID(), sessionId: id, itemId: input.itemId, recipient,
      createdAt: Math.floor(Date.now() / 1000)
    });
    tx.insert(hardReserves).values({
      id: reserve.id, sessionId: id, itemId: reserve.itemId,
      recipientJson: JSON.stringify(recipient), createdAt: reserve.createdAt
    }).run();
    tx.insert(hardReserveAudit).values({
      id: randomUUID(), sessionId: id, actorId: actor.id, actorUsername: actor.username,
      action: "CREATED", reason: input.reason, reserveJson: JSON.stringify(reserve), timestamp: reserve.createdAt
    }).run();
    publishIfLocked(tx, id, actor, input.overrideReason ?? input.reason);
    return { ok: true as const, reserve };
  });

export const removeHardReserve = (
  id: string, reserveId: string, reason: string, actor: AuthUser,
  fields: { expectedLockRevision?: number | undefined; overrideReason?: string | undefined }
) =>
  db.transaction((tx) => {
    const blocked = checkLootWrite(tx, id, actor, fields);
    if (blocked) return blocked;
    const row = tx.select().from(hardReserves).where(and(
      eq(hardReserves.sessionId, id), eq(hardReserves.id, reserveId)
    )).get();
    if (!row) return { ok: false as const, status: 404 as const, error: "Hard reserve not found. Reload the list." };
    const reserve = toReserve(row);
    tx.delete(hardReserves).where(eq(hardReserves.id, reserveId)).run();
    tx.insert(hardReserveAudit).values({
      id: randomUUID(), sessionId: id, actorId: actor.id, actorUsername: actor.username,
      action: "REMOVED", reason, reserveJson: JSON.stringify(reserve), timestamp: Math.floor(Date.now() / 1000)
    }).run();
    publishIfLocked(tx, id, actor, fields.overrideReason ?? reason);
    return { ok: true as const };
  });
