import { createHash } from "node:crypto";
import {
  RaidOccurrencePreviewSchema, type RaidOccurrencePreview, type RaidTeam
} from "@flocksync/shared-types";

const days = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"] as const;
const limit = 253402300799;

const utcDate = (date: string): number => {
  const [year, month, day] = date.split("-").map(Number);
  if (year === undefined || month === undefined || day === undefined) throw new Error("Invalid validated date");
  return Date.UTC(year, month - 1, day);
};

const resolveLocalTime = (formatter: Intl.DateTimeFormat, date: string, time: string): number[] => {
  const [hour, minute] = time.split(":").map(Number);
  if (hour === undefined || minute === undefined) throw new Error("Invalid validated time");
  const nominal = utcDate(date) / 1000 + hour * 3600 + minute * 60;
  const matches: number[] = [];
  // Search minute-aligned instants rather than guessing an offset across a clock change.
  for (let timestamp = Math.max(0, nominal - 86400); timestamp <= Math.min(limit, nominal + 86400); timestamp += 60) {
    const parts = formatter.formatToParts(new Date(timestamp * 1000));
    const field = (name: Intl.DateTimeFormatPartTypes): string | undefined =>
      parts.find((part) => part.type === name)?.value;
    if (`${field("year")}-${field("month")}-${field("day")}` === date
      && `${field("hour")}:${field("minute")}` === time && field("second") === "00") {
      matches.push(timestamp);
    }
  }
  return matches;
};

const nextDate = (date: string): string => new Date(utcDate(date) + 86400000).toISOString().slice(0, 10);

export const previewRaidOccurrence = (
  team: RaidTeam, localDate: string, exists: boolean
): RaidOccurrencePreview => {
  const base = { raidTeamId: team.id, localDate };
  const unavailable = (reason: Extract<RaidOccurrencePreview, { status: "UNAVAILABLE" }>["reason"]) =>
    RaidOccurrencePreviewSchema.parse({ ...base, status: "UNAVAILABLE", reason });
  if (exists) return unavailable("HISTORY_EXISTS");
  if (team.teamType !== "RAID") return unavailable("NOT_RAID");
  if (days[new Date(utcDate(localDate)).getUTCDay()] !== team.scheduledDay) return unavailable("NOT_SCHEDULED");
  if (team.startTime === team.endTime) return unavailable("INVALID_DURATION");
  const benchGuids = [...new Set(team.benchGuids)].sort();
  if (benchGuids.some((guid) => guid.trim() !== guid || guid.length > 80 || /[\u0000-\u001f\u007f|]/u.test(guid))) {
    return unavailable("INVALID_BENCH");
  }
  let formatter: Intl.DateTimeFormat;
  try {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone: team.timezone, calendar: "gregory", numberingSystem: "latn",
      year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit",
      minute: "2-digit", second: "2-digit", hourCycle: "h23"
    });
  } catch (error) {
    if (error instanceof RangeError) return unavailable("INVALID_TIMEZONE");
    throw error;
  }
  const start = resolveLocalTime(formatter, localDate, team.startTime);
  if (start.length === 0) return unavailable("UNRESOLVABLE_START");
  if (start.length !== 1) return unavailable("AMBIGUOUS_START");
  const endDate = team.endTime < team.startTime ? nextDate(localDate) : localDate;
  const end = resolveLocalTime(formatter, endDate, team.endTime);
  if (end.length === 0) return unavailable("UNRESOLVABLE_END");
  if (end.length !== 1) return unavailable("AMBIGUOUS_END");
  const scheduledAt = start[0], endsAt = end[0];
  if (scheduledAt === undefined || endsAt === undefined || endsAt <= scheduledAt) return unavailable("INVALID_DURATION");
  if (team.updatedAt >= scheduledAt) return unavailable("PLAN_CHANGED_AFTER_START");
  const schedule = { name: team.name, instanceName: team.instanceName, scheduledDay: team.scheduledDay,
    startTime: team.startTime, endTime: team.endTime, timezone: team.timezone };
  const snapshot = { ...base, scheduledAt, endsAt, planUpdatedAt: team.updatedAt, schedule, benchGuids };
  const snapshotHash = createHash("sha256").update(JSON.stringify(snapshot)).digest("hex");
  return RaidOccurrencePreviewSchema.parse({ ...snapshot, status: "AVAILABLE", snapshotHash });
};

