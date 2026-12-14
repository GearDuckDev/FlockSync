import type { FastifyPluginAsync } from "fastify";
import type { Character } from "@flocksync/shared-types";
import {
  OfficerSyncPayloadSchema,
  GuildStateSchema,
  RosterQuerySchema,
  RosterStatusUpdateSchema,
  RosterPurgeSchema,
  ServerReturnPayloadSchema
} from "@flocksync/shared-types";
import { listRoster, setCharacterActive } from "../services/roster.service.js";
import { processOfficerSync } from "../services/sync.service.js";
import { getPurgeLootLinks, purgeCharacter } from "../services/purge.service.js";
import { releaseCatalog } from "../services/releases.service.js";
import { db } from "../db/index.js";
import { guildIdentity } from "../db/schema.js";
import { KillSyncConflict } from "../services/killList.service.js";
import { normalizeSyncRealms } from "../services/realmIdentity.js";
import { LootAwardConflict, LootAwardResetConflict } from "../services/lootAwards.service.js";
import { RaidGuildConflict } from "../services/raidGuild.service.js";

const rosterForRole = (character: Character, role: string): Character => {
  if (role === "ADMIN") return character;
  const { addonVersion: _addonVersion, ...rest } = character;
  return rest;
};

export const syncRoutes: FastifyPluginAsync = async (app) => {
  app.get("/guild", { preHandler: app.authenticate }, async () => {
    const guild = db.select().from(guildIdentity).get();
    return GuildStateSchema.parse({
      guild: guild ? { name: guild.name, realm: guild.realm } : null
    });
  });

  app.post("/sync", {
    onRequest: [app.authenticate, app.requireOfficer],
    bodyLimit: 10 * 1024 * 1024
  }, async (request, reply) => {
    const parsed = OfficerSyncPayloadSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid officer sync payload" });
    }
    const data = normalizeSyncRealms(parsed.data);
    const includeLootAwards = request.headers["x-flocksync-loot-awards"] === "1";
    const includeRaidOccurrences = request.headers["x-flocksync-raid-occurrences"] === "1";
    const includeRaidHistory = request.headers["x-flocksync-raid-history"] === "1";
    if (data.lootAwards?.length && !includeLootAwards) {
      return reply.code(400).send({ error: "Award sync capability is required when uploading awards." });
    }
    if (data.raidHistory?.runs.length && !includeRaidHistory) {
      return reply.code(400).send({ error: "Raid history sync capability is required when uploading runs." });
    }
    const now = Math.floor(Date.now() / 1000);
    // Guild data is matched by guild name; entries may come from any server of a connected realm.
    if (data.sharedKillList?.length && (!data.collectorGuild
      || data.sharedKillList.some((entry) => entry.updatedAt > now + 30))) {
      return reply.code(400).send({ error: "Shared kills require collector guild identity and valid clock" });
    }
    if (data.sharedKillObservations?.length && (!data.collectorGuild
      || data.sharedKillObservations.some((entry) => entry.timestamp > now + 30))) {
      return reply.code(400).send({ error: "Observations require collector guild identity and valid clock" });
    }

    let result: Awaited<ReturnType<typeof processOfficerSync>>;
    try {
      result = await processOfficerSync(data, request.user,
        request.headers["x-flocksync-loot-snapshots"] === "1", includeLootAwards,
        includeRaidOccurrences, includeRaidHistory);
    } catch (error) {
      if (!(error instanceof KillSyncConflict) && !(error instanceof LootAwardConflict)
        && !(error instanceof RaidGuildConflict)) throw error;
      request.log.warn({ by: request.user.id, error: error.message }, "Sync upload conflict");
      if (error instanceof LootAwardResetConflict) {
        return reply.code(409).send({ error: error.message, code: "LOOT_AWARDS_RESET",
          databaseResetAt: error.databaseResetAt });
      }
      return reply.code(409).send({ error: error.message });
    }
    const addonReleases = releaseCatalog.cachedAddonReleases((error) => {
      app.log.warn({ err: error }, "Addon release metadata unavailable; sync remains successful");
    });
    const helperReleases = data.includeHelperReleases
      ? releaseCatalog.cachedHelperReleases((error) => {
        app.log.warn({ err: error }, "AppHelper release metadata unavailable; sync remains successful");
      }) : undefined;
    return ServerReturnPayloadSchema.parse({
      ...result, ...(addonReleases === undefined ? {} : { addonReleases }),
      ...(data.collectorGuild === undefined ? {} : {
        authorizedCollectorGuild: data.collectorGuild
      }),
      ...(helperReleases === undefined ? {} : { helperReleases })
    });
  });

  app.get("/roster", { preHandler: app.authenticate }, async (request, reply) => {
    const query = RosterQuerySchema.safeParse(request.query);
    if (!query.success) {
      return reply.code(400).send({ error: "Invalid roster query" });
    }
    return listRoster(query.data.includeInactive === "true")
      .map((character) => rosterForRole(character, request.user.role));
  });

  app.get<{ Params: { guid: string } }>("/roster/:guid/loot-links", {
    preHandler: [app.authenticate, app.requireOfficer]
  }, async (request, reply) => {
    const links = getPurgeLootLinks(request.params.guid);
    return links ?? reply.code(404).send({ error: "Character not found" });
  });

  app.delete<{ Params: { guid: string } }>("/roster/:guid", {
    preHandler: [app.authenticate, app.requireOfficer]
  }, async (request, reply) => {
    const body = RosterPurgeSchema.optional().safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: "Invalid character removal request" });
    const result = purgeCharacter(request.params.guid, body.data?.lootOverrideReason, body.data?.expectedLootLinks, request.user);
    if (!result.ok) return reply.code(result.status).send({ error: result.error });
    return reply.code(204).send();
  });

  app.patch<{ Params: { guid: string } }>("/roster/:guid/status", {
    preHandler: [app.authenticate, app.requireOfficer]
  }, async (request, reply) => {
    const body = RosterStatusUpdateSchema.safeParse(request.body);
    if (!body.success) {
      return reply.code(400).send({ error: "Body must be { isActive: boolean }" });
    }
    const updated = setCharacterActive(request.params.guid, body.data.isActive);
    if (!updated) {
      return reply.code(404).send({ error: "Character not found" });
    }
    return rosterForRole(updated, request.user.role);
  });
};
