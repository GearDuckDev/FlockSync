import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { LootLockStateSchema, type AuthUser, type LootLockState } from "@flocksync/shared-types";
import { db } from "../db/index.js";
import { guildIdentity, lootLockHistory, lootLockStates, lootSessions } from "../db/schema.js";
import { buildLootSnapshot } from "./lootSnapshotBuilder.js";

export type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
export type LockFailure = { ok: false; status: 403 | 404 | 409; error: string };
const failure = (status: LockFailure["status"], error: string): LockFailure => ({ ok: false, status, error });

export const lockRow = (tx: Transaction, id: string) =>
  tx.select().from(lootLockStates).where(eq(lootLockStates.sessionId, id)).get();

export const lockState = (tx: Transaction, id: string): LootLockState => {
  const row = lockRow(tx, id);
  if (!row) return { status: "DRAFT", revision: 0, snapshot: null };
  const record = row.status === "LOCKED" ? tx.select().from(lootLockHistory).where(and(
    eq(lootLockHistory.sessionId, id), eq(lootLockHistory.revision, row.revision)
  )).get() : undefined;
  if (row.status === "LOCKED" && !record?.snapshotJson) throw new Error("Locked loot snapshot is missing");
  return LootLockStateSchema.parse({
    status: row.status, revision: row.revision,
    snapshot: record?.snapshotJson ? JSON.parse(record.snapshotJson) as unknown : null
  });
};

export const checkLootWrite = (
  tx: Transaction, id: string, actor: AuthUser,
  fields: { expectedLockRevision?: number | undefined; overrideReason?: string | undefined }
): LockFailure | undefined => {
  const state = lockRow(tx, id);
  if (state?.status === "ARCHIVED") return failure(404, "Loot raid is archived.");
  if (state?.status !== "LOCKED") {
    if (fields.expectedLockRevision !== undefined) return failure(409, "Loot lock changed. Reload the raid.");
    return undefined;
  }
  if (actor.role === "MEMBER") return failure(403, "Only officers can change a locked loot raid.");
  if (fields.expectedLockRevision !== state.revision) return failure(409, "Loot snapshot changed. Reload the raid.");
  if (!fields.overrideReason || fields.overrideReason.trim().length < 3) {
    return failure(409, "A reason is required to change locked loot.");
  }
  return undefined;
};

export const publishLootState = (
  tx: Transaction, id: string, status: "DRAFT" | "LOCKED" | "ARCHIVED",
  action: "LOCKED" | "UPDATED" | "REOPENED" | "ARCHIVED",
  actor: AuthUser, reason: string
): boolean => {
  const previous = lockRow(tx, id);
  const built = status === "LOCKED" ? buildLootSnapshot(tx, id) : undefined;
  const currentGuild = tx.select().from(guildIdentity).get();
  const boundGuild = previous?.status === "LOCKED"
    ? lockState(tx, id).snapshot?.guild
    : currentGuild ? { name: currentGuild.name, realm: currentGuild.realm } : undefined;
  const snapshot = built && { ...built, ...(boundGuild ? { guild: boundGuild } : {}) };
  if (status === "LOCKED" && !snapshot) return false;
  const revision = (previous?.revision ?? 0) + 1;
  tx.insert(lootLockStates).values({ sessionId: id, status, revision }).onConflictDoUpdate({
    target: lootLockStates.sessionId, set: { status, revision }
  }).run();
  tx.insert(lootLockHistory).values({
    id: randomUUID(), sessionId: id, revision, action,
    actorId: actor.id, actorUsername: actor.username, reason,
    snapshotJson: snapshot ? JSON.stringify(snapshot) : null,
    timestamp: Math.floor(Date.now() / 1000)
  }).run();
  return true;
};

export const getLootLock = (id: string): LootLockState | undefined => db.transaction((tx) =>
  tx.select({ id: lootSessions.id }).from(lootSessions).where(eq(lootSessions.id, id)).get()
    ? lockState(tx, id) : undefined);

export const changeLootLock = (
  id: string, action: "LOCKED" | "REOPENED" | "ARCHIVED", expectedRevision: number, reason: string, actor: AuthUser
) => db.transaction((tx) => {
  if (!tx.select({ id: lootSessions.id }).from(lootSessions).where(eq(lootSessions.id, id)).get()) return failure(404, "Loot raid not found.");
  const state = lockState(tx, id);
  if (state.revision !== expectedRevision) return failure(409, "Loot lock changed. Reload the raid.");
  if (state.status === "ARCHIVED") return failure(404, "Loot raid is archived.");
  if ((action === "LOCKED" && state.status === "LOCKED") || (action === "REOPENED" && state.status !== "LOCKED")) {
    return failure(409, "Loot raid is already in that state.");
  }
  const nextStatus = action === "LOCKED" ? "LOCKED" : action === "ARCHIVED" ? "ARCHIVED" : "DRAFT";
  if (!publishLootState(tx, id, nextStatus, action, actor, reason)) return failure(409, "Link an available raid plan before locking.");
  return { ok: true as const, state: lockState(tx, id) };
});

export const publishIfLocked = (tx: Transaction, id: string, actor: AuthUser, reason: string): void => {
  if (lockRow(tx, id)?.status === "LOCKED" && !publishLootState(tx, id, "LOCKED", "UPDATED", actor, reason)) {
    throw new Error("Unable to refresh locked loot snapshot");
  }
};
