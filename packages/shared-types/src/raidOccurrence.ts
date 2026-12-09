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

export const RaidGuildBindSchema = z.object({
  expectedGuildName: z.string().trim().min(1).max(100),
  reason: z.string().trim().min(3).max(500)
}).strict();
export const RaidGuildBindingStatusSchema = z.object({
  serverGuildName: z.string().min(1).nullable(),
  binding: z.object({
    guildName: z.string().min(1),
    actorId: z.string().min(1),
    actorUsername: z.string().min(1),
    reason: z.string().min(1),
    timestamp: z.number().int().nonnegative()
  }).strict().nullable()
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

export const RaidOccurrenceSyncSchema = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("AVAILABLE"),
    occurrences: z.array(RaidOccurrencePreviewSchema).max(300),
    issues: z.array(z.object({
      raidTeamId: z.string().uuid(),
      reason: z.literal("INVALID_TIMEZONE")
    }).strict()).max(100)
  }).strict().superRefine((value, context) => {
    const occurrences = new Set<string>();
    for (const occurrence of value.occurrences) {
      const key = `${occurrence.raidTeamId}:${occurrence.localDate}`;
      if (occurrences.has(key)) context.addIssue({ code: "custom", message: "Duplicate occurrence" });
      occurrences.add(key);
    }
    const issues = new Set<string>();
    for (const issue of value.issues) {
      if (issues.has(issue.raidTeamId) || value.occurrences.some((occurrence) => occurrence.raidTeamId === issue.raidTeamId)) {
        context.addIssue({ code: "custom", message: "Conflicting raid plan issue" });
      }
      issues.add(issue.raidTeamId);
    }
  }),
  z.object({
    status: z.literal("UNAVAILABLE"),
    reason: z.enum(["GUILD_IDENTITY_REQUIRED", "GUILD_MISMATCH", "TOO_MANY_RAID_TEAMS"])
  }).strict()
]);

export type RaidOccurrenceQuery = z.infer<typeof RaidOccurrenceQuerySchema>;
export type RaidOccurrencePreview = z.infer<typeof RaidOccurrencePreviewSchema>;
export type RaidOccurrenceSync = z.infer<typeof RaidOccurrenceSyncSchema>;
