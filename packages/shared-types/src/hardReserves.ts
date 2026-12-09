import { z } from "zod";
import { LockedOverrideFields } from "./lockedOverride.js";

const ReasonSchema = z.string().trim().min(3).max(500);
const GuestNameSchema = z.string().trim().min(3).max(80)
  .regex(/^\S+ +\S+$/u, "Enter the guest character's first and last name");
const RecipientSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("ROSTER"), characterGuid: z.string().trim().min(1).max(80) }).strict(),
  z.object({ kind: z.literal("GUEST"), name: GuestNameSchema }).strict()
]);

export const HardReserveCreateSchema = z.object({
  itemId: z.number().int().positive().max(2147483647),
  recipient: RecipientSchema,
  reason: ReasonSchema,
  ...LockedOverrideFields
}).strict();
export type HardReserveCreate = z.infer<typeof HardReserveCreateSchema>;

export const HardReserveRemoveSchema = z.object({ reason: ReasonSchema, ...LockedOverrideFields }).strict();
export const HardReserveParamsSchema = z.object({ id: z.string().uuid(), reserveId: z.string().uuid() }).strict();
export const HardReserveSchema = z.object({
  id: z.string().uuid(),
  sessionId: z.string().uuid(),
  itemId: z.number().int().positive().max(2147483647),
  recipient: z.discriminatedUnion("kind", [
    z.object({
      kind: z.literal("ROSTER"), characterGuid: z.string().min(1),
      name: z.string().min(1), realm: z.string().min(1)
    }).strict(),
    z.object({ kind: z.literal("GUEST"), name: GuestNameSchema }).strict()
  ]),
  createdAt: z.number().int().nonnegative()
}).strict();
export type HardReserve = z.infer<typeof HardReserveSchema>;
export const HardReserveAuditSchema = z.object({
  id: z.string().uuid(), sessionId: z.string().uuid(),
  actorId: z.string().min(1), actorUsername: z.string().min(1),
  action: z.enum(["CREATED", "REMOVED"]), reason: ReasonSchema,
  reserve: HardReserveSchema, timestamp: z.number().int().nonnegative()
}).strict();
