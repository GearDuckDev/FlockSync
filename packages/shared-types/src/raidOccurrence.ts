import { z } from "zod";
import { DayOfWeekEnum, TimeOfDaySchema } from "./availability.js";

const LocalDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const [year, month, day] = value.split("-").map(Number);
  if (year === undefined || month === undefined || day === undefined || year < 1970 || year > 9998) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}, "Invalid local date");

export const RaidOccurrenceQuerySchema = z.object({
  raidTeamId: z.string().uuid(),
  localDate: LocalDateSchema
}).strict();

const fields = { raidTeamId: z.string().uuid(), localDate: LocalDateSchema };
export const RaidOccurrencePreviewSchema = z.discriminatedUnion("status", [
  z.object({
    ...fields,
    status: z.literal("AVAILABLE"),
    scheduledAt: z.number().int().nonnegative().max(253402300799),
    endsAt: z.number().int().nonnegative().max(253402300799),
    planUpdatedAt: z.number().int().nonnegative(),
    schedule: z.object({
      name: z.string().min(1).max(80),
      instanceName: z.string().min(1).max(80),
      scheduledDay: DayOfWeekEnum,
      startTime: TimeOfDaySchema,
      endTime: TimeOfDaySchema,
      timezone: z.string().min(1).max(64)
    }).strict(),
    benchGuids: z.array(z.string().min(1).max(80)).max(300),
    snapshotHash: z.string().regex(/^[0-9a-f]{64}$/)
  }).strict(),
  z.object({
    ...fields,
    status: z.literal("UNAVAILABLE"),
    reason: z.enum([
      "NOT_RAID", "NOT_SCHEDULED", "INVALID_TIMEZONE", "INVALID_BENCH",
      "AMBIGUOUS_START", "UNRESOLVABLE_START", "AMBIGUOUS_END", "UNRESOLVABLE_END",
      "INVALID_DURATION", "PLAN_CHANGED_AFTER_START", "HISTORY_EXISTS"
    ])
  }).strict()
]);

export type RaidOccurrenceQuery = z.infer<typeof RaidOccurrenceQuerySchema>;
export type RaidOccurrencePreview = z.infer<typeof RaidOccurrencePreviewSchema>;
