import type { RaidTeam } from "@flocksync/shared-types";

const days: Record<string, string> = {
  Mon: "MON", Tue: "TUE", Wed: "WED", Thu: "THU", Fri: "FRI", Sat: "SAT", Sun: "SUN"
};

export const scheduledRaidDate = (team: RaidTeam, timestamp: number): string | undefined => {
  if (team.teamType !== "RAID" || timestamp % 60 !== 0 || timestamp > 253402300799) return undefined;
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat("en-US", {
      timeZone: team.timezone, year: "numeric", month: "2-digit", day: "2-digit",
      weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23"
    }).formatToParts(new Date(timestamp * 1000));
  } catch (error) {
    if (error instanceof RangeError) return undefined;
    throw error;
  }
  const field = (name: Intl.DateTimeFormatPartTypes): string | undefined =>
    parts.find((part) => part.type === name)?.value;
  const weekday = field("weekday");
  const year = field("year"), month = field("month"), day = field("day");
  if (!weekday || !year || !month || !day || days[weekday] !== team.scheduledDay
    || `${field("hour")}:${field("minute")}` !== team.startTime) return undefined;
  return `${year}-${month}-${day}`;
};
