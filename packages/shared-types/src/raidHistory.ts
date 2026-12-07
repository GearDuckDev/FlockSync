import { z } from "zod";

const GuidSchema = z.string().trim().min(1).max(80);
const EpochSchema = z.number().int().nonnegative().max(9007199254740991);
const GuidsSchema = z.array(GuidSchema).max(300).refine(
  (values) => new Set(values).size === values.length, "Duplicate characters are not allowed"
);

export const RaidHistoryLootSchema = z.object({
  id: z.string().uuid(),
  itemId: z.number().int().positive().max(2147483647),
  itemLink: z.string().max(2048),
  recipientGuid: z.string().max(80),
  recipientName: z.string().trim().min(1).max(80),
  source: z.enum(["CONFIRMED_AWARD", "GAME_LOOT", "OFFICER"]),
  timestamp: EpochSchema
}).strict();

const RaidHistoryContentsSchema = z.object({
  status: z.enum(["UNVERIFIED", "VERIFIED"]),
  rosterGuids: GuidsSchema,
  benchGuids: GuidsSchema,
  loot: z.array(RaidHistoryLootSchema).max(1000).refine(
    (values) => new Set(values.map((value) => value.id)).size === values.length, "Duplicate loot IDs are not allowed"
  )
}).strict().refine(
  (value) => value.status === "VERIFIED"
    || (value.rosterGuids.length === 0 && value.benchGuids.length === 0 && value.loot.length === 0),
  "Unverified occurrences cannot contain confirmed attendance or loot"
);

const OfficerContentsSchema = RaidHistoryContentsSchema.refine(
  (value) => value.loot.every((loot) => loot.source === "OFFICER"),
  "Only manually recorded loot can be entered through this endpoint"
);

export const RaidHistoryCreateSchema = z.object({
  raidTeamId: z.string().uuid(),
  scheduledAt: EpochSchema,
  reason: z.string().trim().min(3).max(500),
  contents: OfficerContentsSchema
}).strict();

export const ManualRaidHistoryCreateSchema = z.object({
  id: z.string().uuid(),
  instanceName: z.string().trim().min(1).max(80),
  startedAt: EpochSchema,
  rosterGuids: GuidsSchema.refine((values) => values.length > 0, "A raid roster is required"),
  reason: z.string().trim().min(3).max(500)
}).strict();

export const RaidHistoryUpdateSchema = z.object({
  expectedRevision: z.number().int().positive(),
  reason: z.string().trim().min(3).max(500),
  contents: OfficerContentsSchema
}).strict();

export const RaidHistoryDeleteSchema = z.object({
  expectedRevision: z.number().int().positive(),
  reason: z.string().trim().min(3).max(500)
}).strict();

export const RaidHistoryListQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(5000).default(200),
  offset: z.coerce.number().int().nonnegative().default(0)
}).strict();

const commonFields = {
  id: z.string().uuid(),
  contents: RaidHistoryContentsSchema,
  revision: z.number().int().positive(),
  createdAt: EpochSchema,
  updatedAt: EpochSchema,
  deleted: z.boolean()
};

const ScheduledRaidHistorySchema = z.object({
    ...commonFields,
    kind: z.literal("SCHEDULED"),
    raidTeamId: z.string().uuid(),
    scheduledAt: EpochSchema,
    startedAt: z.null(),
    localDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    instanceName: z.null(),
    schedule: z.object({
    name: z.string().min(1).max(80),
    instanceName: z.string().min(1).max(80),
    scheduledDay: z.string().min(1),
    startTime: z.string().min(1),
    endTime: z.string().min(1),
    timezone: z.string().min(1).max(64)
    }).strict()
  }).strict();
export const LegacyRaidHistorySchema = ScheduledRaidHistorySchema.omit({
  kind: true, startedAt: true, instanceName: true
});

export const RaidHistorySchema = z.discriminatedUnion("kind", [
  ScheduledRaidHistorySchema,
  z.object({
    ...commonFields,
    kind: z.literal("MANUAL"),
    raidTeamId: z.null(),
    scheduledAt: z.null(),
    startedAt: EpochSchema,
    localDate: z.null(),
    instanceName: z.string().min(1).max(80),
    schedule: z.null()
  }).strict()
]);

export type RaidHistory = z.infer<typeof RaidHistorySchema>;
export type RaidHistoryCreate = z.infer<typeof RaidHistoryCreateSchema>;
export type ManualRaidHistoryCreate = z.infer<typeof ManualRaidHistoryCreateSchema>;
export type RaidHistoryUpdate = z.infer<typeof RaidHistoryUpdateSchema>;
export type RaidHistoryDelete = z.infer<typeof RaidHistoryDeleteSchema>;
export type RaidHistoryListQuery = z.infer<typeof RaidHistoryListQuerySchema>;
