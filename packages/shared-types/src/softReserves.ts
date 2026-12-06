import { z } from "zod";
import { LootSessionDraftSchema } from "./lootSessions.js";
import { RaidTeamSchema } from "./raids.js";
import { LockedOverrideFields } from "./lockedOverride.js";

export const RaidPlanLinkInputSchema = z.object({
  raidTeamId: z.string().trim().min(1).max(80),
  expectedRevision: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER).nullable(),
  ...LockedOverrideFields
}).strict();
export const SoftReserveCreateSchema = z.object({
  characterGuid: z.string().trim().min(1).max(80),
  tierName: z.string().trim().min(1).max(40),
  itemId: z.number().int().positive().max(2147483647),
  ...LockedOverrideFields
}).strict();
export type SoftReserveCreate = z.infer<typeof SoftReserveCreateSchema>;
export const SoftReserveUpdateSchema = SoftReserveCreateSchema.omit({ characterGuid: true }).extend({
  expectedRevision: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER)
}).strict();
export type SoftReserveUpdate = z.infer<typeof SoftReserveUpdateSchema>;
export const SoftReserveRemoveSchema = z.object({
  expectedRevision: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
  ...LockedOverrideFields
}).strict();
export const SoftReserveSchema = z.object({
  id: z.string().uuid(),
  sessionId: z.string().uuid(),
  characterGuid: z.string().min(1),
  tierName: z.string().min(1),
  itemId: z.number().int().positive(),
  createdBy: z.string().min(1),
  createdByUsername: z.string().min(1),
  createdAt: z.number().int().nonnegative(),
  updatedAt: z.number().int().nonnegative(),
  revision: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER)
}).strict();
export type SoftReserve = z.infer<typeof SoftReserveSchema>;
export const SoftReserveSessionSchema = z.object({
  session: LootSessionDraftSchema,
  raidTeamId: z.string().min(1),
  raidPlanRevision: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
  raidTeam: RaidTeamSchema.nullable(),
  picks: z.array(SoftReserveSchema)
}).strict();
export type SoftReserveSession = z.infer<typeof SoftReserveSessionSchema>;
export const SoftReserveParamsSchema = z.object({
  id: z.string().uuid(), pickId: z.string().uuid()
}).strict();
