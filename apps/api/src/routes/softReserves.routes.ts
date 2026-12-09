import type { FastifyPluginAsync } from "fastify";
import {
  LootSessionIdParamsSchema, LootSessionListQuerySchema, RaidPlanLinkInputSchema,
  SoftReserveCreateSchema, SoftReserveParamsSchema, SoftReserveRemoveSchema, SoftReserveUpdateSchema
} from "@flocksync/shared-types";
import {
  createSoftReserve, getSoftReserveSession, linkRaidPlan, listSoftReserveSessions, removeSoftReserve, updateSoftReserve
} from "../services/softReserves.service.js";

export const softReservesRoutes: FastifyPluginAsync = async (app) => {
  app.addHook("onRequest", app.authenticate);

  app.get("/soft-reserves/sessions", async (request, reply) => {
    const query = LootSessionListQuerySchema.safeParse(request.query);
    if (!query.success) return reply.code(400).send({ error: "Invalid loot session pagination" });
    return listSoftReserveSessions(query.data);
  });
  app.get("/soft-reserves/sessions/:id", async (request, reply) => {
    const params = LootSessionIdParamsSchema.safeParse(request.params);
    if (!params.success) return reply.code(400).send({ error: "Invalid loot session ID" });
    return getSoftReserveSession(params.data.id) ?? reply.code(404).send({ error: "Linked loot session not found." });
  });
  app.put("/loot/sessions/:id/raid-plan", { preHandler: app.requireOfficer }, async (request, reply) => {
    const params = LootSessionIdParamsSchema.safeParse(request.params);
    const body = RaidPlanLinkInputSchema.safeParse(request.body);
    if (!params.success || !body.success) return reply.code(400).send({ error: "Invalid raid plan link" });
    const result = linkRaidPlan(params.data.id, body.data.raidTeamId, body.data.expectedRevision, request.user, body.data);
    if (!result.ok) return reply.code(result.status).send({ error: result.error });
    request.log.info({ event: "loot_raid_plan_linked", sessionId: params.data.id, by: request.user.id });
    return reply.code(204).send();
  });
  app.post("/soft-reserves/sessions/:id", async (request, reply) => {
    const params = LootSessionIdParamsSchema.safeParse(request.params);
    const body = SoftReserveCreateSchema.safeParse(request.body);
    if (!params.success || !body.success) return reply.code(400).send({ error: "Invalid soft reserve" });
    const result = createSoftReserve(params.data.id, body.data, request.user);
    if (!result.ok) return reply.code(result.status).send({ error: result.error });
    request.log.info({ event: "soft_reserve_created", sessionId: params.data.id, by: request.user.id });
    return reply.code(201).send(result.pick);
  });
  app.put("/soft-reserves/sessions/:id/:pickId", async (request, reply) => {
    const params = SoftReserveParamsSchema.safeParse(request.params);
    const body = SoftReserveUpdateSchema.safeParse(request.body);
    if (!params.success || !body.success) return reply.code(400).send({ error: "Invalid soft reserve update" });
    const result = updateSoftReserve(params.data.id, params.data.pickId, body.data, request.user);
    if (!result.ok) return reply.code(result.status).send({ error: result.error });
    request.log.info({ event: "soft_reserve_updated", sessionId: params.data.id, by: request.user.id });
    return result.pick;
  });
  app.delete("/soft-reserves/sessions/:id/:pickId", async (request, reply) => {
    const params = SoftReserveParamsSchema.safeParse(request.params);
    const body = SoftReserveRemoveSchema.safeParse(request.body);
    if (!params.success || !body.success) return reply.code(400).send({ error: "Invalid soft reserve removal" });
    const result = removeSoftReserve(params.data.id, params.data.pickId, body.data.expectedRevision, request.user, body.data);
    if (!result.ok) return reply.code(result.status).send({ error: result.error });
    request.log.info({ event: "soft_reserve_removed", sessionId: params.data.id, by: request.user.id });
    return reply.code(204).send();
  });
};
