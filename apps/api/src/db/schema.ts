import { relations } from "drizzle-orm";
export { raidHistory, raidHistoryAudit, legacyLedgerTombstones } from "./raidHistorySchema.js";
export { raidGuildBindings } from "./raidGuildSchema.js";
export { raidOccurrenceIssued } from "./raidOccurrenceSchema.js";
export {
  lootSessions, lootSessionAudit, hardReserves, hardReserveAudit, lootRaidPlans, softReserves, softReserveAudit,
  lootLockStates, lootLockHistory, lootAwards
} from "./lootSchema.js";
import {
  integer,
  primaryKey,
  sqliteTable,
  text
} from "drizzle-orm/sqlite-core";

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  username: text("username").notNull(),
  passwordHash: text("password_hash").notNull(),
  role: text("role", { enum: ["MEMBER", "OFFICER", "ADMIN"] }).notNull(),
  createdAt: integer("created_at").notNull()
});

export const guildIdentity = sqliteTable("guild_identity", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  realm: text("realm").notNull(),
  updatedAt: integer("updated_at").notNull()
});

export const themeDefaults = sqliteTable("theme_defaults", {
  id: text("id").primaryKey(),
  themeJson: text("theme_json").notNull()
});

export const userThemes = sqliteTable("user_themes", {
  userId: text("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  themeJson: text("theme_json").notNull()
});

export const userTimezones = sqliteTable("user_timezones", {
  userId: text("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  timezone: text("timezone").notNull()
});

export const characters = sqliteTable("characters", {
  guid: text("guid").primaryKey(),
  name: text("name").notNull(),
  realm: text("realm").notNull(),
  classId: integer("class_id").notNull(),
  level: integer("level").notNull(),
  mainCharacterGuid: text("main_character_guid"),
  mainCharacterName: text("main_character_name"),
  isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
  // True only when isActive was cleared by the 30-day inactivity rule (not a manual cull).
  autoStale: integer("auto_stale", { mode: "boolean" }).notNull().default(false),
  primaryRole: text("primary_role", { enum: ["TANK", "HEALER", "DPS"] }).notNull(),
  offSpecEnabled: integer("off_spec_enabled", { mode: "boolean" }).notNull(),
  offSpecRole: text("off_spec_role", { enum: ["TANK", "HEALER", "DPS"] }),
  roleUpdatedAt: integer("role_updated_at").notNull(),
  gearJson: text("gear_json").notNull(),
  gearUpdatedAt: integer("gear_updated_at").notNull(),
  lastSeenAt: integer("last_seen_at").notNull(),
  addonVersion: text("addon_version"),
  addonVersionUpdatedAt: integer("addon_version_updated_at"),
  availabilityJson: text("availability_json").notNull().default("null"),
  availabilityUpdatedAt: integer("availability_updated_at").notNull().default(0),
  lockoutsJson: text("lockouts_json").notNull().default("null"),
  lockoutsUpdatedAt: integer("lockouts_updated_at").notNull().default(0),
  professionsJson: text("professions_json").notNull().default("null"),
  professionsUpdatedAt: integer("professions_updated_at").notNull().default(0),
  gearGoalsJson: text("gear_goals_json").notNull().default("null"),
  gearGoalsUpdatedAt: integer("gear_goals_updated_at").notNull().default(0),
  attunementsJson: text("attunements_json").notNull().default("null"),
  attunementsUpdatedAt: integer("attunements_updated_at").notNull().default(0),
  updatedByOfficerId: text("updated_by_officer_id")
    .notNull()
    .references(() => users.id)
});

export const raidTeams = sqliteTable("raid_teams", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  teamType: text("team_type", { enum: ["PVP", "DUNGEON", "RAID"] }).notNull().default("RAID"),
  instanceName: text("instance_name").notNull(),
  raidSize: integer("raid_size").notNull(),
  scheduledDay: text("scheduled_day").notNull(),
  startTime: text("start_time").notNull(),
  endTime: text("end_time").notNull(),
  timezone: text("timezone").notNull(),
  targetTanks: integer("target_tanks").notNull(),
  targetHealers: integer("target_healers").notNull(),
  targetDps: integer("target_dps").notNull(),
  assignmentsJson: text("assignments_json").notNull().default("[]"),
  benchGuidsJson: text("bench_guids_json").notNull().default("[]"),
  updatedAt: integer("updated_at").notNull()
});

export const playerAliases = sqliteTable("player_aliases", {
  key: text("key").primaryKey(),
  alias: text("alias").notNull()
});

// Permanently deleted characters; sync ignores them unless seen again after deletion.
export const deletedCharacters = sqliteTable("deleted_characters", {
  guid: text("guid").primaryKey(),
  deletedAt: integer("deleted_at").notNull()
});

export const lootHistory = sqliteTable("loot_history", {
  id: text("id").primaryKey(),
  itemId: integer("item_id").notNull(),
  itemLink: text("item_link").notNull(),
  recipientGuid: text("recipient_guid").notNull(),
  recipientName: text("recipient_name").notNull(),
  instanceName: text("instance_name").notNull(),
  bossName: text("boss_name"),
  timestamp: integer("timestamp").notNull()
});

export const attendance = sqliteTable("attendance", {
  id: text("id").primaryKey(),
  instanceName: text("instance_name").notNull(),
  timestamp: integer("timestamp").notNull(),
  rosterGuidsJson: text("roster_guids_json").notNull().default("[]"),
  benchGuidsJson: text("bench_guids_json").notNull().default("[]")
});

export const officerTasks = sqliteTable("officer_tasks", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  description: text("description"),
  assignedOfficerId: text("assigned_officer_id"),
  relatedCharacterGuid: text("related_character_guid"),
  status: text("status", { enum: ["OPEN", "IN_PROGRESS", "COMPLETED"] }).notNull().default("OPEN"),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull()
});

export const usersRelations = relations(users, ({ many }) => ({
  updatedCharacters: many(characters)
}));

export const characterOwnerships = sqliteTable("character_ownerships", {
  characterGuid: text("character_guid").primaryKey().references(() => characters.guid, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  guildName: text("guild_name").notNull(),
  guildRealm: text("guild_realm").notNull(),
  revision: text("revision").notNull(),
  updatedAt: integer("updated_at").notNull()
});

export const groupOwnerships = sqliteTable("group_ownerships", {
  guildKey: text("guild_key").notNull(),
  groupKey: text("group_key").notNull(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  revision: text("revision").notNull(),
  updatedAt: integer("updated_at").notNull()
}, (table) => [primaryKey({ columns: [table.guildKey, table.groupKey] })]);

// Audit identity snapshots deliberately outlive account/character deletion and renaming.
export const characterOwnershipAudit = sqliteTable("character_ownership_audit", {
  id: text("id").primaryKey(),
  characterGuid: text("character_guid").notNull(),
  characterName: text("character_name").notNull(),
  guildName: text("guild_name").notNull(),
  guildRealm: text("guild_realm").notNull(),
  previousUserId: text("previous_user_id"),
  previousUsername: text("previous_username"),
  userId: text("user_id"),
  username: text("username"),
  actorId: text("actor_id").notNull(),
  actorUsername: text("actor_username").notNull(),
  changedAt: integer("changed_at").notNull(),
  reason: text("reason", {
    enum: ["ASSIGNED", "REASSIGNED", "REVOKED", "USER_DELETED", "CHARACTER_DELETED",
      "GROUP_ASSIGNED", "GROUP_REASSIGNED", "GROUP_REVOKED"]
  }).notNull()
});

export const charactersRelations = relations(characters, ({ one }) => ({
  updatedByOfficer: one(users, {
    fields: [characters.updatedByOfficerId],
    references: [users.id]
  })
}));

export const sharedKillTargets = sqliteTable("shared_kill_targets", {
  guildKey: text("guild_key").notNull(),
  targetKey: text("target_key").notNull(),
  name: text("name").notNull(),
  realm: text("realm").notNull(),
  note: text("note").notNull(),
  author: text("author").notNull(),
  authorGuid: text("author_guid").notNull(),
  actorGuid: text("actor_guid").notNull(),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
  deleted: integer("deleted", { mode: "boolean" }).notNull()
}, (table) => [primaryKey({ columns: [table.guildKey, table.targetKey] })]);

export const killObservations = sqliteTable("kill_observations", {
  guildKey: text("guild_key").notNull(),
  id: text("id").notNull(),
  targetKey: text("target_key").notNull(),
  kind: text("kind").notNull(),
  timestamp: integer("timestamp").notNull(),
  payload: text("payload").notNull()
}, (table) => [primaryKey({ columns: [table.guildKey, table.id] })]);
