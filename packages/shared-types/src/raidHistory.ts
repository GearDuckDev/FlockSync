import { z } from "zod";
import { RaidOccurrencePreviewSchema } from "./raidOccurrence.js";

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

export const RaidHistoryContentsSchema = z.object({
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

export const RaidHistoryOccurrenceConfirmSchema = z.object({
  occurrence: RaidOccurrencePreviewSchema,
  reason: z.string().trim().min(3).max(500),
  contents: RaidHistoryContentsSchema.refine(
    (value) => value.status === "VERIFIED",
    "An officer must provide verified attendance before confirming an occurrence"
  )
}).strict().refine(
  (value) => value.occurrence.status === "AVAILABLE",
  "Only a server-issued available occurrence can be confirmed"
);

export const ManualRaidHistoryCreateSchema = z.object({
  id: z.string().uuid(),
  instanceName: z.string().trim().min(1).max(80),
  startedAt: EpochSchema,
  rosterGuids: GuidsSchema.refine((values) => values.length > 0, "A raid roster is required"),
  reason: z.string().trim().min(3).max(500)
}).strict();

const ClientIdSchema = z.string().trim().min(1).max(128).refine(
  (value) => !/[\u0000-\u001f\u007f|]/u.test(value), "Unsupported client record ID"
);
const RaidHistorySyncLootSchema = z.object({
  clientId: ClientIdSchema,
  itemId: z.number().int().positive().max(2147483647),
  itemLink: z.string().max(2048),
  recipientGuid: z.string().max(80),
  recipientName: z.string().trim().min(1).max(80),
  source: z.enum(["CONFIRMED_AWARD", "GAME_LOOT"]),
  timestamp: EpochSchema
}).strict();
const RaidHistorySyncFields = {
  clientId: ClientIdSchema,
  controllerGuid: GuidSchema,
  startedAt: EpochSchema,
  endedAt: EpochSchema,
  rosterGuids: GuidsSchema.refine((values) => values.length > 0, "A raid roster is required"),
  loot: z.array(RaidHistorySyncLootSchema).max(1000).refine(
    (values) => new Set(values.map((value) => value.clientId)).size === values.length,
    "Duplicate local loot IDs are not allowed"
  )
};
export const RaidHistorySyncRunSchema = z.discriminatedUnion("kind", [
  z.object({
    ...RaidHistorySyncFields,
    kind: z.literal("MANUAL"),
    instanceName: z.string().trim().min(1).max(80)
  }).strict(),
  z.object({
    ...RaidHistorySyncFields,
    kind: z.literal("SCHEDULED"),
    occurrence: RaidOccurrencePreviewSchema
  }).strict()
]).superRefine((run, context) => {
  if (run.endedAt < run.startedAt) {
    context.addIssue({ code: "custom", path: ["endedAt"], message: "Raid end cannot precede its start" });
  }
  for (const [index, loot] of run.loot.entries()) {
    if (loot.timestamp < run.startedAt || loot.timestamp > run.endedAt) {
      context.addIssue({ code: "custom", path: ["loot", index, "timestamp"], message: "Loot must be within the run" });
    }
  }
  if (run.kind === "SCHEDULED" && run.occurrence.status !== "AVAILABLE") {
    context.addIssue({ code: "custom", path: ["occurrence"], message: "Scheduled run needs a valid occurrence snapshot" });
  }
});

export const RaidHistorySyncUploadSchema = z.object({
  runs: z.array(RaidHistorySyncRunSchema).max(100)
}).strict().superRefine((value, context) => {
  const ids = new Set<string>();
  for (const [index, run] of value.runs.entries()) {
    if (ids.has(run.clientId)) context.addIssue({
      code: "custom", path: ["runs", index, "clientId"], message: "Duplicate local run IDs are not allowed"
    });
    ids.add(run.clientId);
  }
});

export const RaidHistorySyncResultSchema = z.object({
  clientId: ClientIdSchema,
  status: z.enum(["ACCEPTED", "ALREADY_SYNCED", "DELETED", "CONFLICT"]),
  message: z.string().min(1).max(300).optional()
}).strict();
export const RaidHistorySyncResponseSchema = z.object({
  results: z.array(RaidHistorySyncResultSchema).max(100)
}).strict();

export const RaidHistoryUpdateSchema = z.object({
  expectedRevision: z.number().int().positive(),
  reason: z.string().trim().min(3).max(500),
  contents: RaidHistoryContentsSchema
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
export type RaidHistoryContents = z.infer<typeof RaidHistoryContentsSchema>;
export type RaidHistoryCreate = z.infer<typeof RaidHistoryCreateSchema>;
export type RaidHistoryOccurrenceConfirm = z.infer<typeof RaidHistoryOccurrenceConfirmSchema>;
export type ManualRaidHistoryCreate = z.infer<typeof ManualRaidHistoryCreateSchema>;
export type RaidHistorySyncRun = z.infer<typeof RaidHistorySyncRunSchema>;
export type RaidHistorySyncUpload = z.infer<typeof RaidHistorySyncUploadSchema>;
export type RaidHistorySyncResponse = z.infer<typeof RaidHistorySyncResponseSchema>;
export type RaidHistoryUpdate = z.infer<typeof RaidHistoryUpdateSchema>;
export type RaidHistoryDelete = z.infer<typeof RaidHistoryDeleteSchema>;
export type RaidHistoryListQuery = z.infer<typeof RaidHistoryListQuerySchema>;
