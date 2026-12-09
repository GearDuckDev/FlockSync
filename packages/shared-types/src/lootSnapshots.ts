import { z } from "zod";
import { HardReserveSchema } from "./hardReserves.js";
import { LootSessionDraftSchema } from "./lootSessions.js";
import { RaidTeamSchema } from "./raids.js";
import { SoftReserveSchema } from "./softReserves.js";
import { GuildIdentitySchema } from "./guild.js";

export const LootSnapshotSchema = z.object({
  session: LootSessionDraftSchema,
  guild: GuildIdentitySchema.optional(),
  raidTeam: RaidTeamSchema,
  characters: z.array(z.object({
    guid: z.string().min(1), name: z.string().min(1), realm: z.string().min(1)
  }).strict()),
  softReserves: z.array(SoftReserveSchema),
  excludedSoftReserveIds: z.array(z.string().uuid()),
  hardReserves: z.array(HardReserveSchema)
}).strict();
export type LootSnapshot = z.infer<typeof LootSnapshotSchema>;
export const LootSyncSchema = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("AVAILABLE"),
    raids: z.array(z.object({
      revision: z.number().int().positive(),
      snapshot: LootSnapshotSchema
    }).strict())
  }).strict(),
  z.object({
    status: z.literal("UNAVAILABLE"),
    reason: z.enum(["GUILD_IDENTITY_REQUIRED", "GUILD_MISMATCH", "SNAPSHOT_GUILD_UNKNOWN", "SNAPSHOT_GUILD_MISMATCH"])
  }).strict()
]);
export type LootSync = z.infer<typeof LootSyncSchema>;
export const LootLockStateSchema = z.object({
  status: z.enum(["DRAFT", "LOCKED", "ARCHIVED"]),
  revision: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  snapshot: LootSnapshotSchema.nullable()
}).strict();
export type LootLockState = z.infer<typeof LootLockStateSchema>;
export const LootLockHistorySchema = z.object({
  id: z.string().uuid(), sessionId: z.string().uuid(), revision: z.number().int().positive(),
  action: z.enum(["LOCKED", "UPDATED", "REOPENED", "ARCHIVED"]),
  actorId: z.string(), actorUsername: z.string(), reason: z.string(),
  snapshot: LootSnapshotSchema.nullable(), timestamp: z.number().int().nonnegative()
}).strict();
export const LootLockActionSchema = z.object({
  expectedRevision: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  reason: z.string().trim().min(3).max(500)
}).strict();
