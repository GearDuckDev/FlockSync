import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const raidHistory = sqliteTable("raid_history", {
  id: text("id").primaryKey(),
  kind: text("kind", { enum: ["SCHEDULED", "MANUAL"] }).notNull().default("SCHEDULED"),
  raidTeamId: text("raid_team_id"),
  scheduledAt: integer("scheduled_at"),
  startedAt: integer("started_at"),
  localDate: text("local_date"),
  scheduleJson: text("schedule_json"),
  instanceName: text("instance_name"),
  contentsJson: text("contents_json").notNull(),
  revision: integer("revision").notNull(),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
  deleted: integer("deleted", { mode: "boolean" }).notNull().default(false)
}, (table) => [
  uniqueIndex("raid_history_occurrence_idx").on(table.raidTeamId, table.localDate),
  index("raid_history_time_idx").on(table.scheduledAt)
]);

export const raidHistoryAudit = sqliteTable("raid_history_audit", {
  id: text("id").primaryKey(),
  runId: text("run_id").notNull().references(() => raidHistory.id),
  revision: integer("revision").notNull(),
  actorId: text("actor_id").notNull(),
  actorUsername: text("actor_username").notNull(),
  action: text("action", { enum: ["CREATED", "UPDATED", "DELETED"] }).notNull(),
  reason: text("reason").notNull(),
  beforeJson: text("before_json"),
  afterJson: text("after_json").notNull(),
  timestamp: integer("timestamp").notNull()
}, (table) => [uniqueIndex("raid_history_audit_revision_idx").on(table.runId, table.revision)]);

export const legacyLedgerTombstones = sqliteTable("raid_legacy_tombstones", {
  id: text("id").primaryKey(),
  kind: text("kind", { enum: ["LOOT", "ATTENDANCE"] }).notNull(),
  recordId: text("record_id").notNull(),
  actorId: text("actor_id").notNull(),
  actorUsername: text("actor_username").notNull(),
  reason: text("reason").notNull(),
  recordJson: text("record_json").notNull(),
  timestamp: integer("timestamp").notNull()
}, (table) => [uniqueIndex("raid_legacy_tombstone_record_idx").on(table.kind, table.recordId)]);
