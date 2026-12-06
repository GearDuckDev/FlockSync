import { eq, inArray } from "drizzle-orm";
import {
  HardReserveSchema, LootSessionDraftSchema, LootSnapshotSchema, RaidTeamSchema,
  type LootSnapshot
} from "@flocksync/shared-types";
import { db } from "../db/index.js";
import { characters, hardReserves, lootRaidPlans, lootSessions, raidTeams, softReserves } from "../db/schema.js";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export const buildLootSnapshot = (tx: Transaction, id: string): LootSnapshot | undefined => {
  const sessionRow = tx.select().from(lootSessions).where(eq(lootSessions.id, id)).get();
  const link = tx.select().from(lootRaidPlans).where(eq(lootRaidPlans.sessionId, id)).get();
  if (!sessionRow || !link) return undefined;
  const teamRow = tx.select().from(raidTeams).where(eq(raidTeams.id, link.raidTeamId)).get();
  if (!teamRow || teamRow.teamType !== "RAID") return undefined;
  const { tiersJson, ...sessionFields } = sessionRow;
  const session = LootSessionDraftSchema.parse({ ...sessionFields, tiers: JSON.parse(tiersJson) as unknown });
  const {
    assignmentsJson, benchGuidsJson, ...teamFields
  } = teamRow;
  const raidTeam = RaidTeamSchema.parse({
    ...teamFields, assignments: JSON.parse(assignmentsJson) as unknown,
    benchGuids: JSON.parse(benchGuidsJson) as unknown
  });
  const guids = [...new Set([...raidTeam.assignments.map((slot) => slot.characterGuid), ...raidTeam.benchGuids])].sort();
  const roster = guids.length ? tx.select({
    guid: characters.guid, name: characters.name, realm: characters.realm
  }).from(characters).where(inArray(characters.guid, guids)).all() : [];
  roster.sort((a, b) => a.guid.localeCompare(b.guid));
  const eligible = new Set(roster.map((character) => character.guid));
  const picks = tx.select().from(softReserves).where(eq(softReserves.sessionId, id)).all()
    .sort((a, b) => a.id.localeCompare(b.id));
  const reserves = tx.select().from(hardReserves).where(eq(hardReserves.sessionId, id)).all()
    .sort((a, b) => a.itemId - b.itemId).map(({ recipientJson, ...row }) =>
      HardReserveSchema.parse({ ...row, recipient: JSON.parse(recipientJson) as unknown }));
  return LootSnapshotSchema.parse({
    session, raidTeam, characters: roster,
    softReserves: picks.filter((pick) => eligible.has(pick.characterGuid)),
    excludedSoftReserveIds: picks.filter((pick) => !eligible.has(pick.characterGuid)).map((pick) => pick.id),
    hardReserves: reserves
  });
};
