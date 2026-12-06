import { eq } from "drizzle-orm";
import { LootSyncSchema, type LootSync } from "@flocksync/shared-types";
import { db } from "../db/index.js";
import { lootLockStates } from "../db/schema.js";
import { lockState } from "./lootLocks.service.js";

export const availableLootSync = (guildName: string): LootSync => db.transaction((tx) => {
  const states = tx.select().from(lootLockStates)
    .where(eq(lootLockStates.status, "LOCKED")).all()
    .sort((a, b) => a.sessionId.localeCompare(b.sessionId));
  const raids = states.map(({ sessionId }) => {
    const state = lockState(tx, sessionId);
    if (state.status !== "LOCKED" || !state.snapshot) throw new Error("Locked loot snapshot is missing");
    return { revision: state.revision, snapshot: state.snapshot };
  });
  if (raids.some(({ snapshot }) => !snapshot.guild)) {
    return { status: "UNAVAILABLE", reason: "SNAPSHOT_GUILD_UNKNOWN" };
  }
  if (raids.some(({ snapshot }) => snapshot.guild?.name !== guildName)) {
    return { status: "UNAVAILABLE", reason: "SNAPSHOT_GUILD_MISMATCH" };
  }
  return LootSyncSchema.parse({ status: "AVAILABLE", raids });
});
