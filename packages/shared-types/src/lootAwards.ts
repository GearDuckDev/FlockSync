import { z } from "zod";

export const LootAwardSchema = z.object({
  id: z.string().min(1).max(128),
  sessionId: z.string().uuid(),
  snapshotRevision: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  reservationId: z.string().uuid(),
  reservationRevision: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  kind: z.enum(["HARD", "SOFT"]),
  itemId: z.number().int().positive().max(2147483647),
  recipientGuid: z.string().min(1).max(80),
  recipientName: z.string().min(1).max(80),
  controllerGuid: z.string().min(1).max(80),
  timestamp: z.number().int().nonnegative().max(253402300799)
}).strict().refine((award) => award.kind === "HARD"
  ? award.reservationRevision === 0 : award.reservationRevision > 0, {
  message: "Hard reserves use revision zero; soft reserves require a positive revision",
  path: ["reservationRevision"]
});
export type LootAward = z.infer<typeof LootAwardSchema>;
export const LootAwardsSchema = z.array(LootAwardSchema);
export const LootAwardResetConflictSchema = z.object({
  error: z.string().min(1),
  code: z.literal("LOOT_AWARDS_RESET"),
  databaseResetAt: z.number().int().positive().max(253402300799)
}).strict();

export const LootAwardSyncSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("AVAILABLE"), awards: LootAwardsSchema }).strict(),
  z.object({
    status: z.literal("UNAVAILABLE"),
    reason: z.enum(["GUILD_IDENTITY_REQUIRED", "GUILD_MISMATCH", "SNAPSHOT_GUILD_UNKNOWN", "SNAPSHOT_GUILD_MISMATCH"])
  }).strict()
]);
export type LootAwardSync = z.infer<typeof LootAwardSyncSchema>;
