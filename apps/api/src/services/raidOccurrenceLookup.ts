import { and, eq } from "drizzle-orm";
import type { RaidOccurrencePreview, RaidOccurrenceQuery } from "@flocksync/shared-types";
import { db } from "../db/index.js";
import { raidHistory, raidTeams } from "../db/schema.js";
import { previewRaidOccurrence } from "./raidOccurrencePreview.js";
import { toTeam } from "./raids.service.js";

export const getRaidOccurrencePreview = (query: RaidOccurrenceQuery): RaidOccurrencePreview | undefined => {
  const row = db.select().from(raidTeams).where(eq(raidTeams.id, query.raidTeamId)).get();
  if (!row) return undefined;
  const exists = Boolean(db.select({ id: raidHistory.id }).from(raidHistory).where(and(
    eq(raidHistory.raidTeamId, query.raidTeamId), eq(raidHistory.localDate, query.localDate)
  )).get());
  return previewRaidOccurrence(toTeam(row), query.localDate, exists);
};
