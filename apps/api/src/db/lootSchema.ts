import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const lootSessions = sqliteTable("loot_sessions", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  instanceName: text("instance_name").notNull(),
  scheduledAt: integer("scheduled_at").notNull(),
  tiersJson: text("tiers_json").notNull(),
  status: text("status", { enum: ["DRAFT"] }).notNull(),
  revision: integer("revision").notNull(),
  // Keep provenance after an account is deleted; these are historical actor IDs, not ownership.
  createdBy: text("created_by").notNull(),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull()
}, (table) => [index("loot_sessions_schedule_idx").on(table.scheduledAt, table.id)]);

export const lootSessionAudit = sqliteTable("loot_session_audit", {
  id: text("id").primaryKey(),
  sessionId: text("session_id").notNull().references(() => lootSessions.id),
  revision: integer("revision").notNull(),
  actorId: text("actor_id").notNull(),
  actorUsername: text("actor_username").notNull(),
  action: text("action", { enum: ["CREATED", "UPDATED"] }).notNull(),
  reason: text("reason").notNull(),
  beforeJson: text("before_json"),
  afterJson: text("after_json").notNull(),
  timestamp: integer("timestamp").notNull()
}, (table) => [uniqueIndex("loot_session_audit_revision_idx").on(table.sessionId, table.revision)]);

export const hardReserves = sqliteTable("loot_hard_reserves", {
  id: text("id").primaryKey(),
  sessionId: text("session_id").notNull().references(() => lootSessions.id),
  itemId: integer("item_id").notNull(),
  recipientJson: text("recipient_json").notNull(),
  createdAt: integer("created_at").notNull()
}, (table) => [uniqueIndex("loot_hard_reserves_session_item_idx").on(table.sessionId, table.itemId)]);

export const hardReserveAudit = sqliteTable("loot_hard_reserve_audit", {
  id: text("id").primaryKey(),
  sessionId: text("session_id").notNull().references(() => lootSessions.id),
  actorId: text("actor_id").notNull(),
  actorUsername: text("actor_username").notNull(),
  action: text("action", { enum: ["CREATED", "REMOVED"] }).notNull(),
  reason: text("reason").notNull(),
  reserveJson: text("reserve_json").notNull(),
  timestamp: integer("timestamp").notNull()
}, (table) => [index("loot_hard_reserve_audit_session_idx").on(table.sessionId)]);

export const lootRaidPlans = sqliteTable("loot_raid_plans", {
  sessionId: text("session_id").primaryKey().references(() => lootSessions.id),
  raidTeamId: text("raid_team_id").notNull(),
  revision: integer("revision").notNull().default(1)
});

export const softReserves = sqliteTable("loot_soft_reserves", {
  id: text("id").primaryKey(),
  sessionId: text("session_id").notNull().references(() => lootSessions.id),
  characterGuid: text("character_guid").notNull(),
  tierName: text("tier_name").notNull(),
  itemId: integer("item_id").notNull(),
  createdBy: text("created_by").notNull(),
  createdByUsername: text("created_by_username").notNull(),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
  revision: integer("revision").notNull().default(1)
}, (table) => [
  uniqueIndex("loot_soft_reserves_character_item_idx").on(table.sessionId, table.characterGuid, table.itemId)
]);

export const softReserveAudit = sqliteTable("loot_soft_reserve_audit", {
  id: text("id").primaryKey(),
  sessionId: text("session_id").notNull().references(() => lootSessions.id),
  actorId: text("actor_id").notNull(),
  actorUsername: text("actor_username").notNull(),
  action: text("action", { enum: ["CREATED", "REMOVED", "UPDATED"] }).notNull(),
  pickJson: text("pick_json").notNull(),
  timestamp: integer("timestamp").notNull()
}, (table) => [index("loot_soft_reserve_audit_session_idx").on(table.sessionId)]);

export const lootLockStates = sqliteTable("loot_lock_states", {
  sessionId: text("session_id").primaryKey().references(() => lootSessions.id),
  status: text("status", { enum: ["DRAFT", "LOCKED", "ARCHIVED"] }).notNull(),
  revision: integer("revision").notNull()
});

export const lootLockHistory = sqliteTable("loot_lock_history", {
  id: text("id").primaryKey(),
  sessionId: text("session_id").notNull().references(() => lootSessions.id),
  revision: integer("revision").notNull(),
  action: text("action", { enum: ["LOCKED", "UPDATED", "REOPENED", "ARCHIVED"] }).notNull(),
  actorId: text("actor_id").notNull(),
  actorUsername: text("actor_username").notNull(),
  reason: text("reason").notNull(),
  snapshotJson: text("snapshot_json"),
  timestamp: integer("timestamp").notNull()
}, (table) => [uniqueIndex("loot_lock_history_revision_idx").on(table.sessionId, table.revision)]);

export const lootAwards = sqliteTable("loot_awards", {
  id: text("id").primaryKey(),
  sessionId: text("session_id").notNull().references(() => lootSessions.id),
  snapshotRevision: integer("snapshot_revision").notNull(),
  reservationId: text("reservation_id").notNull(),
  reservationRevision: integer("reservation_revision").notNull(),
  kind: text("kind", { enum: ["HARD", "SOFT"] }).notNull(),
  itemId: integer("item_id").notNull(),
  recipientGuid: text("recipient_guid").notNull(),
  recipientName: text("recipient_name").notNull(),
  controllerGuid: text("controller_guid").notNull(),
  timestamp: integer("timestamp").notNull(),
  guildName: text("guild_name").notNull(),
  uploadedBy: text("uploaded_by").notNull()
}, (table) => [
  uniqueIndex("loot_awards_reservation_idx").on(table.sessionId, table.reservationId, table.reservationRevision),
  index("loot_awards_guild_idx").on(table.guildName, table.sessionId)
]);
