import { integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const raidOccurrenceIssued = sqliteTable("raid_occurrence_issued", {
  raidTeamId: text("raid_team_id").notNull(),
  localDate: text("local_date").notNull(),
  snapshotHash: text("snapshot_hash").notNull(),
  snapshotJson: text("snapshot_json").notNull(),
  issuedAt: integer("issued_at").notNull()
}, (table) => [primaryKey({ columns: [table.raidTeamId, table.localDate, table.snapshotHash] })]);
