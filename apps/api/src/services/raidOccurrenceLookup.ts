import { and, eq } from "drizzle-orm";
import type { RaidOccurrencePreview, RaidOccurrenceQuery } from "@flocksync/shared-types";
import { db } from "../db/index.js";
import { guildIdentity, raidHistory, raidTeams } from "../db/schema.js";
import { previewRaidOccurrence } from "./raidOccurrencePreview.js";
import { requireRaidGuild } from "./raidGuild.service.js";
import { rememberRaidOccurrence } from "./raidOccurrenceIssuance.js";
import { toTeam } from "./raids.service.js";

export const getRaidOccurrencePreview = (query: RaidOccurrenceQuery): RaidOccurrencePreview | undefined => {
  return db.transaction((tx) => {
    const row = tx.select().from(raidTeams).where(eq(raidTeams.id, query.raidTeamId)).get();
    if (!row) return undefined;
    requireRaidGuild(tx, row.id, tx.select().from(guildIdentity).get()?.name);
    const exists = Boolean(tx.select({ id: raidHistory.id }).from(raidHistory).where(and(
      eq(raidHistory.raidTeamId, query.raidTeamId), eq(raidHistory.localDate, query.localDate)
    )).get());
    const preview = previewRaidOccurrence(toTeam(row), query.localDate, exists);
    rememberRaidOccurrence(tx, preview, Math.floor(Date.now() / 1000));
    return preview;
  });
};
