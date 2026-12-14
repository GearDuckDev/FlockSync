import type {
  Character,
  AuthUser,
  OfficerSyncPayload,
  ServerReturnPayload
} from "@flocksync/shared-types";
import { db } from "../db/index.js";
import { characters, deletedCharacters, guildIdentity, raidTeams } from "../db/schema.js";
import { listKillObservations, upsertKillObservations } from "./killObservations.service.js";
import { and, eq } from "drizzle-orm";
import { upsertAttendance, upsertLoot } from "./ledgerSync.service.js";
import { buildGuildSnapshot } from "./snapshot.service.js";
import { readDatabaseAdminState } from "./databaseAdminState.js";
import { listSharedKills, upsertSharedKills } from "./killList.service.js";
import { toTeam } from "./raids.service.js";
import { linkedLoot } from "./raidLootLinks.service.js";
import { publishIfLocked } from "./lootLocks.service.js";
import { availableLootSync } from "./lootSync.service.js";
import { listLootAwards, uploadLootAwards } from "./lootAwards.service.js";
import { availableRaidOccurrenceSync } from "./raidOccurrenceSync.js";
import { RaidGuildConflict } from "./raidGuild.service.js";
import { syncRaidHistoryRuns } from "./raidHistorySync.service.js";
import type { RaidHistorySyncResponse } from "@flocksync/shared-types";

const attunementsEpoch = (character: Character): number =>
  Math.max(0, ...(character.attunements ?? []).map((chain) => chain.updatedAt));

export const STALE_AFTER_SECONDS = 30 * 24 * 60 * 60;

const isStale = (lastSeenAt: number, now: number): boolean =>
  lastSeenAt < now - STALE_AFTER_SECONDS;

// The addon reports isActive=false for characters idle 30+ days; the server
// re-checks the age so only genuinely idle characters are auto-staled.
const reportsStale = (character: Character, now: number): boolean =>
  !character.isActive && isStale(character.lastSeenAt, now);

const toCharacterValues = (character: Character, officerUserId: string, now: number) => ({
  guid: character.guid,
  name: character.name,
  realm: character.realm,
  classId: character.classId,
  level: character.level,
  mainCharacterGuid: character.mainCharacterGuid ?? null,
  mainCharacterName: character.mainCharacterName ?? null,
  isActive: !reportsStale(character, now),
  autoStale: reportsStale(character, now),
  primaryRole: character.role.primaryRole,
  offSpecEnabled: character.role.offSpecEnabled,
  offSpecRole: character.role.offSpecRole ?? null,
  roleUpdatedAt: character.role.updatedAt,
  gearJson: JSON.stringify(character.gear.items),
  gearUpdatedAt: character.gear.updatedAt,
  lastSeenAt: character.lastSeenAt,
  addonVersion: character.addonVersion?.version ?? null,
  addonVersionUpdatedAt: character.addonVersion?.updatedAt ?? null,
  availabilityJson: JSON.stringify(character.availability ?? null),
  availabilityUpdatedAt: character.availability?.updatedAt ?? 0,
  lockoutsJson: JSON.stringify(character.lockouts ?? null),
  lockoutsUpdatedAt: character.lockouts?.updatedAt ?? 0,
  professionsJson: JSON.stringify(character.professions ?? null),
  professionsUpdatedAt: character.professions?.updatedAt ?? 0,
  gearGoalsJson: JSON.stringify(character.gearGoals ?? null),
  gearGoalsUpdatedAt: character.gearGoals?.updatedAt ?? 0,
  attunementsJson: JSON.stringify(character.attunements ?? null),
  attunementsUpdatedAt: attunementsEpoch(character),
  updatedByOfficerId: officerUserId
});

const freshCharacterAfterReset = (character: Character, resetAt: number): Character => {
  const { availability, lockouts, professions, gearGoals, addonVersion, ...base } = character;
  return {
    ...base,
    role: character.role.updatedAt > resetAt
      ? character.role
      : { primaryRole: "DPS", offSpecEnabled: false, updatedAt: resetAt },
    gear: character.gear.updatedAt > resetAt
      ? character.gear : { items: [], updatedAt: resetAt },
    ...(availability?.updatedAt && availability.updatedAt > resetAt ? { availability } : {}),
    ...(lockouts?.updatedAt && lockouts.updatedAt > resetAt ? { lockouts } : {}),
    ...(professions?.updatedAt && professions.updatedAt > resetAt ? { professions } : {}),
    ...(gearGoals?.updatedAt && gearGoals.updatedAt > resetAt ? { gearGoals } : {}),
    ...(addonVersion && addonVersion.updatedAt > resetAt ? { addonVersion } : {}),
    ...(character.attunements ? {
      attunements: character.attunements.filter((chain) => chain.updatedAt > resetAt)
    } : {})
  };
};

export const processOfficerSync = async (
  payload: OfficerSyncPayload,
  actor: AuthUser,
  includeLootSnapshots: boolean,
  includeLootAwards: boolean,
  includeRaidOccurrences: boolean,
  includeRaidHistory: boolean
): Promise<ServerReturnPayload> => {
  const now = Math.floor(Date.now() / 1000);
  const { databaseResetAt } = await readDatabaseAdminState();
  let raidHistorySync: RaidHistorySyncResponse | undefined;
  db.transaction((transaction) => {
    const knownGuild = transaction.select().from(guildIdentity).get();
    if (knownGuild && payload.collectorGuild && knownGuild.name !== payload.collectorGuild.name) {
      throw new RaidGuildConflict("Collector guild does not match the server guild; no data was synced.");
    }
    uploadLootAwards(transaction, payload.lootAwards ?? [], payload.collectorGuild?.name, actor, databaseResetAt, now);
    const identityChanges = new Set<string>();
    if (payload.collectorGuild && payload.exportedAt > databaseResetAt) {
      const currentGuild = transaction.select().from(guildIdentity).get();
      if (!currentGuild || payload.exportedAt > currentGuild.updatedAt) {
        // The stored realm is informational; keep it so it does not flip between
        // collectors on different servers of the same connected realm.
        const realm = currentGuild?.name === payload.collectorGuild.name
          ? currentGuild.realm : payload.collectorGuild.realm;
        const identity = { name: payload.collectorGuild.name, realm, updatedAt: payload.exportedAt };
        transaction.insert(guildIdentity).values({ id: "server", ...identity })
          .onConflictDoUpdate({ target: guildIdentity.id, set: identity }).run();
      }
    }
    const incomingCharacters = new Map<string, Character>();
    const tombstones = new Map(
      transaction.select().from(deletedCharacters).all().map((t) => [t.guid, t.deletedAt])
    );
    for (const character of [payload.officerCharacter, ...payload.characters]) {
      if (databaseResetAt > 0 && character.lastSeenAt <= databaseResetAt) continue;
      const deletedAt = tombstones.get(character.guid);
      if (deletedAt !== undefined && character.lastSeenAt <= deletedAt) continue;
      incomingCharacters.set(character.guid, databaseResetAt > 0
        ? freshCharacterAfterReset(character, databaseResetAt) : character);
    }

    for (const character of incomingCharacters.values()) {
      const existing = transaction.select().from(characters)
        .where(eq(characters.guid, character.guid))
        .get();

      if (!existing) {
        transaction.insert(characters).values(toCharacterValues(character, actor.id, now)).run();
        identityChanges.add(character.guid);
        continue;
      }

      const updates: Partial<typeof characters.$inferInsert> = {};
      if (character.addonVersion
        && character.addonVersion.updatedAt > (existing.addonVersionUpdatedAt ?? -1)) {
        updates.addonVersion = character.addonVersion.version;
        updates.addonVersionUpdatedAt = character.addonVersion.updatedAt;
      }
      if (character.role.updatedAt > existing.roleUpdatedAt) {
        updates.primaryRole = character.role.primaryRole;
        updates.offSpecEnabled = character.role.offSpecEnabled;
        updates.offSpecRole = character.role.offSpecRole ?? null;
        updates.roleUpdatedAt = character.role.updatedAt;
      }
      if (character.gear.updatedAt > existing.gearUpdatedAt) {
        updates.gearJson = JSON.stringify(character.gear.items);
        updates.gearUpdatedAt = character.gear.updatedAt;
      }
      if (character.availability && character.availability.updatedAt > existing.availabilityUpdatedAt) {
        updates.availabilityJson = JSON.stringify(character.availability);
        updates.availabilityUpdatedAt = character.availability.updatedAt;
      }
      if (character.lockouts && character.lockouts.updatedAt > existing.lockoutsUpdatedAt) {
        updates.lockoutsJson = JSON.stringify(character.lockouts);
        updates.lockoutsUpdatedAt = character.lockouts.updatedAt;
      }
      if (character.professions && character.professions.updatedAt > existing.professionsUpdatedAt) {
        updates.professionsJson = JSON.stringify(character.professions);
        updates.professionsUpdatedAt = character.professions.updatedAt;
      }
      if (character.gearGoals && character.gearGoals.updatedAt > existing.gearGoalsUpdatedAt) {
        updates.gearGoalsJson = JSON.stringify(character.gearGoals);
        updates.gearGoalsUpdatedAt = character.gearGoals.updatedAt;
      }
      if (character.attunements && attunementsEpoch(character) > existing.attunementsUpdatedAt) {
        updates.attunementsJson = JSON.stringify(character.attunements);
        updates.attunementsUpdatedAt = attunementsEpoch(character);
      }
      if (character.lastSeenAt >= existing.lastSeenAt) {
        if (character.name !== existing.name || character.realm !== existing.realm) identityChanges.add(character.guid);
        updates.level = character.level;
        updates.name = character.name;
        updates.realm = character.realm;
        updates.mainCharacterGuid = character.mainCharacterGuid ?? null;
        updates.mainCharacterName = character.mainCharacterName ?? null;
        updates.lastSeenAt = character.lastSeenAt;
      }
      // Manual culls (isActive=false, autoStale=false) are never changed here.
      if (existing.autoStale && character.lastSeenAt > existing.lastSeenAt
        && !isStale(character.lastSeenAt, now)) {
        updates.isActive = true;
        updates.autoStale = false;
      } else if (existing.isActive && reportsStale(character, now)
        && character.lastSeenAt >= existing.lastSeenAt) {
        updates.isActive = false;
        updates.autoStale = true;
      }

      if (Object.keys(updates).length > 0) {
        transaction.update(characters).set(updates)
          .where(eq(characters.guid, character.guid))
          .run();
      }
    }

    if (identityChanges.size) {
      for (const row of transaction.select().from(raidTeams).all()) {
        const team = toTeam(row);
        if (!team.assignments.some((slot) => identityChanges.has(slot.characterGuid))
          && !team.benchGuids.some((guid) => identityChanges.has(guid))) continue;
        for (const link of linkedLoot(transaction, team.id)) {
          publishIfLocked(transaction, link.sessionId, actor, "Roster sync refreshed character identity.");
        }
      }
    }

    if (payload.collectorGuild && payload.exportedAt > databaseResetAt) {
      upsertSharedKills(transaction, payload.sharedKillList ?? [], payload.collectorGuild, databaseResetAt, now);
      upsertKillObservations(transaction, payload.sharedKillObservations ?? [], payload.collectorGuild, databaseResetAt, now);
    }
    upsertLoot(transaction, (payload.lootHistory ?? [])
      .filter((record) => databaseResetAt === 0 || record.timestamp > databaseResetAt));
    upsertAttendance(transaction, (payload.attendanceHistory ?? [])
      .filter((record) => databaseResetAt === 0 || record.timestamp > databaseResetAt));
    if (includeRaidHistory && payload.raidHistory) {
      raidHistorySync = syncRaidHistoryRuns(transaction, payload.raidHistory.runs,
        payload.collectorGuild?.name, actor, databaseResetAt, now);
    }
  });

  // Auto-staled characters are excluded: the addon revives them itself on login.
  const inactiveCharacters = db.select({ guid: characters.guid })
    .from(characters)
    .where(and(eq(characters.isActive, false), eq(characters.autoStale, false)))
    .all();

  const guild = db.select().from(guildIdentity).get();
  const sameGuild = guild && payload.collectorGuild && guild.name === payload.collectorGuild.name;
  const lootSync = includeLootSnapshots || includeLootAwards
    ? sameGuild && payload.collectorGuild ? availableLootSync(payload.collectorGuild.name) : {
      status: "UNAVAILABLE" as const,
      reason: !guild || !payload.collectorGuild ? "GUILD_IDENTITY_REQUIRED" as const : "GUILD_MISMATCH" as const
    } : undefined;
  return {
    isAuthorizedOfficer: true,
    culledCharacterGuids: inactiveCharacters.map((character) => character.guid),
    serverTimestamp: now,
    databaseResetAt,
    ...(sameGuild ? { sharedKillList: listSharedKills(true), sharedKillObservations: listKillObservations() } : {}),
    ...(includeLootSnapshots && lootSync ? { lootSync } : {}),
    ...(includeLootAwards && lootSync ? {
      lootAwardSync: lootSync.status === "AVAILABLE" && payload.collectorGuild
        ? { status: "AVAILABLE" as const, awards: listLootAwards(payload.collectorGuild.name) }
        : { status: "UNAVAILABLE" as const, reason: lootSync.status === "UNAVAILABLE"
          ? lootSync.reason : "GUILD_IDENTITY_REQUIRED" as const }
    } : {}),
    ...(includeRaidOccurrences ? { raidOccurrenceSync: sameGuild
      ? availableRaidOccurrenceSync(now, guild.name)
      : { status: "UNAVAILABLE" as const,
        reason: !guild || !payload.collectorGuild ? "GUILD_IDENTITY_REQUIRED" as const : "GUILD_MISMATCH" as const }
    } : {}),
    ...(includeRaidHistory && raidHistorySync ? { raidHistorySync } : {}),
    ...buildGuildSnapshot()
  };
};
