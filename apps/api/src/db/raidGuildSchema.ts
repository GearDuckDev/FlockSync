import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const raidGuildBindings = sqliteTable("raid_guild_bindings", {
  raidTeamId: text("raid_team_id").primaryKey(),
  guildName: text("guild_name").notNull(),
  actorId: text("actor_id").notNull(),
  actorUsername: text("actor_username").notNull(),
  reason: text("reason").notNull(),
  timestamp: integer("timestamp").notNull()
});
