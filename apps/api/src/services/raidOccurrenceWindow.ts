import {
  RaidOccurrenceSyncSchema, type RaidOccurrenceSync, type RaidTeam
} from "@flocksync/shared-types";
import { previewRaidOccurrence } from "./raidOccurrencePreview.js";

const days = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"] as const;
export const addOccurrenceDays = (date: string, count: number): string =>
  new Date(Date.parse(`${date}T00:00:00Z`) + count * 86400000).toISOString().slice(0, 10);

const localDate = (timezone: string, now: number): string | undefined => {
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat("en-US", {
      timeZone: timezone, calendar: "gregory", numberingSystem: "latn",
      year: "numeric", month: "2-digit", day: "2-digit"
    }).formatToParts(new Date(now * 1000));
  } catch (error) {
    if (error instanceof RangeError) return undefined;
    throw error;
  }
  const field = (name: Intl.DateTimeFormatPartTypes): string | undefined =>
    parts.find((part) => part.type === name)?.value;
  const year = field("year"), month = field("month"), day = field("day");
  if (!year || !month || !day) throw new Error("Cannot determine raid local date");
  return `${year}-${month}-${day}`;
};

export const buildRaidOccurrenceSync = (
  teams: RaidTeam[], existing: Set<string>, now: number
): RaidOccurrenceSync => {
  const raids = teams.filter((team) => team.teamType === "RAID");
  if (raids.length > 100) return { status: "UNAVAILABLE", reason: "TOO_MANY_RAID_TEAMS" };
  const occurrences: Extract<RaidOccurrenceSync, { status: "AVAILABLE" }>["occurrences"] = [];
  const issues: Extract<RaidOccurrenceSync, { status: "AVAILABLE" }>["issues"] = [];
  for (const team of raids) {
    const today = localDate(team.timezone, now);
    if (!today) {
      issues.push({ raidTeamId: team.id, reason: "INVALID_TIMEZONE" });
      continue;
    }
    for (let offset = -1; offset <= 14; offset++) {
      const date = addOccurrenceDays(today, offset);
      if (days[new Date(`${date}T00:00:00Z`).getUTCDay()] !== team.scheduledDay) continue;
      occurrences.push(previewRaidOccurrence(team, date, existing.has(`${team.id}:${date}`)));
    }
  }
  return RaidOccurrenceSyncSchema.parse({ status: "AVAILABLE", occurrences, issues });
};
