import type { FastifyPluginAsync } from "fastify";
import { RaidDeleteDecisionSchema, RaidGuildBindSchema, RaidTeamInputSchema, RaidTeamUpdateSchema } from "@flocksync/shared-types";
import { bindRaidGuild, getRaidGuildBinding } from "../services/raidGuild.service.js";
import {
  createRaidTeam,
  deleteRaidTeam,
  getRaidLootLinks,
  listRaidTeams,
  updateRaidTeam
} from "../services/raids.service.js";

export const raidsRoutes: FastifyPluginAsync = async (app) => {
  app.get("/raids", { preHandler: app.authenticate }, async () => listRaidTeams());
  app.get<{ Params: { id: string } }>("/raids/:id/loot-links", {
    preHandler: [app.authenticate, app.requireOfficer]
  }, async (request, reply) => {
    const links = getRaidLootLinks(request.params.id);
    return links ?? reply.code(404).send({ error: "Raid plan not found" });
  });

  app.post("/raids", {
    preHandler: [app.authenticate, app.requireOfficer]
  }, async (request, reply) => {
    const body = RaidTeamInputSchema.safeParse(request.body);
    if (!body.success) {
      return reply.code(400).send({ error: "Invalid raid team" });
    }
    return reply.code(201).send(createRaidTeam(body.data, request.user));
  });

  app.get<{ Params: { id: string } }>("/raids/:id/guild-binding", {
    preHandler: [app.authenticate, app.requireAdmin]
  }, async (request, reply) => getRaidGuildBinding(request.params.id)
    ?? reply.code(404).send({ error: "Raid plan not found." }));

  app.post<{ Params: { id: string } }>("/raids/:id/guild-binding", {
    preHandler: [app.authenticate, app.requireAdmin]
  }, async (request, reply) => {
    const body = RaidGuildBindSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: "Invalid guild binding confirmation." });
    const result = bindRaidGuild(request.params.id, body.data.expectedGuildName, body.data.reason, request.user);
    if (!result.ok) return reply.code(result.status).send({ error: result.error });
    return { guildName: result.guildName };
  });

  app.put<{ Params: { id: string } }>("/raids/:id", {
    preHandler: [app.authenticate, app.requireOfficer]
  }, async (request, reply) => {
    const body = RaidTeamUpdateSchema.safeParse(request.body);
    if (!body.success) {
      return reply.code(400).send({ error: "Invalid raid team" });
    }
    const { lootOverrideReason, expectedLootLinks, ...team } = body.data;
    const result = updateRaidTeam(request.params.id, team, lootOverrideReason, expectedLootLinks, request.user);
    if (!result.ok) return reply.code(result.status).send({ error: result.error });
    return result.team;
  });

  app.delete<{ Params: { id: string } }>("/raids/:id", {
    preHandler: [app.authenticate, app.requireOfficer]
  }, async (request, reply) => {
    const body = RaidDeleteDecisionSchema.optional().safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: "Invalid raid deletion decision" });
    const result = deleteRaidTeam(request.params.id, body.data, request.user);
    if (!result.ok) return reply.code(result.status).send({ error: result.error });
    return reply.code(204).send();
  });
};
