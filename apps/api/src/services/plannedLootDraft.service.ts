import { eq } from "drizzle-orm";
import type { AuthUser, PlannedLootDraft } from "@flocksync/shared-types";
import { db } from "../db/index.js";
import { guildIdentity, raidTeams } from "../db/schema.js";
import { createHardReserve } from "./hardReserves.service.js";
import { createLootSession } from "./lootSessions.service.js";
import { RaidGuildConflict, requireRaidGuild } from "./raidGuild.service.js";
import { previewRaidOccurrence } from "./raidOccurrencePreview.js";
import { toTeam } from "./raids.service.js";
import { linkRaidPlan } from "./softReserves.service.js";

class DraftFailure extends Error {
  constructor(readonly status: 400 | 403 | 404 | 409, message: string) { super(message); }
}

export const createPlannedLootDraft = (input: PlannedLootDraft, actor: AuthUser) => {
  try {
    const session = db.transaction((tx) => {
      const row = tx.select().from(raidTeams).where(eq(raidTeams.id, input.raidTeamId)).get();
      if (!row) throw new DraftFailure(404, "Raid plan not found.");
      requireRaidGuild(tx, row.id, tx.select().from(guildIdentity).get()?.name);
      const occurrence = previewRaidOccurrence(toTeam(row), input.localDate, false);
      if (occurrence.status !== "AVAILABLE") {
        throw new DraftFailure(400, `Cannot use this raid occurrence: ${occurrence.reason}.`);
      }
      const created = createLootSession({
        name: input.name, tiers: input.tiers, instanceName: occurrence.schedule.instanceName,
        scheduledAt: occurrence.scheduledAt
      }, actor);
      const linked = linkRaidPlan(created.id, row.id, null, actor, {});
      if (!linked.ok) throw new DraftFailure(linked.status, linked.error);
      for (const reserve of input.hardReserves) {
        const result = createHardReserve(created.id, reserve, actor);
        if (!result.ok) throw new DraftFailure(result.status, result.error);
      }
      return created;
    });
    return { ok: true as const, session };
  } catch (error) {
    if (error instanceof DraftFailure) return { ok: false as const, status: error.status, error: error.message };
    if (error instanceof RaidGuildConflict) return { ok: false as const, status: 409 as const, error: error.message };
    throw error;
  }
};
