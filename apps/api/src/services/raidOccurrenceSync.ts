import { and, gte, inArray, lte } from "drizzle-orm";
import type { RaidOccurrenceSync } from "@flocksync/shared-types";
import { db } from "../db/index.js";
import { raidGuildBindings, raidHistory } from "../db/schema.js";
import { addOccurrenceDays, buildRaidOccurrenceSync } from "./raidOccurrenceWindow.js";
import { listRaidTeams } from "./raids.service.js";

export const availableRaidOccurrenceSync = (now: number, guildName: string): RaidOccurrenceSync => {
  const teams = listRaidTeams().filter((team) => team.teamType === "RAID");
  if (teams.length > 100) return { status: "UNAVAILABLE", reason: "TOO_MANY_RAID_TEAMS" };
  if (teams.length === 0) return { status: "AVAILABLE", occurrences: [], issues: [] };
  const bindings = db.select().from(raidGuildBindings).where(
    inArray(raidGuildBindings.raidTeamId, teams.map((team) => team.id))
  ).all();
  if (teams.some((team) => !bindings.some((binding) =>
    binding.raidTeamId === team.id && binding.guildName === guildName))) {
    return { status: "UNAVAILABLE", reason: "GUILD_IDENTITY_REQUIRED" };
  }
  const utcToday = new Date(now * 1000).toISOString().slice(0, 10);
  const rows = db.select({ raidTeamId: raidHistory.raidTeamId, localDate: raidHistory.localDate })
    .from(raidHistory).where(and(
      inArray(raidHistory.raidTeamId, teams.map((team) => team.id)),
      gte(raidHistory.localDate, addOccurrenceDays(utcToday, -2)),
      lte(raidHistory.localDate, addOccurrenceDays(utcToday, 15))
    )).all();
  return buildRaidOccurrenceSync(teams, new Set(rows.map((row) => `${row.raidTeamId}:${row.localDate}`)), now);
};
