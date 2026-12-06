import type { FastifyPluginAsync } from "fastify";
import {
  HardReserveCreateSchema, HardReserveParamsSchema, HardReserveRemoveSchema, LootSessionIdParamsSchema
} from "@flocksync/shared-types";
import {
  createHardReserve, listHardReserveHistory, listHardReserves, removeHardReserve
} from "../services/hardReserves.service.js";

export const hardReservesRoutes: FastifyPluginAsync = async (app) => {
  app.addHook("onRequest", app.authenticate);
  app.addHook("onRequest", app.requireOfficer);

  app.get("/loot/sessions/:id/hard-reserves", async (request, reply) => {
    const params = LootSessionIdParamsSchema.safeParse(request.params);
    if (!params.success) return reply.code(400).send({ error: "Invalid loot session ID" });
    const rows = listHardReserves(params.data.id);
    return rows ?? reply.code(404).send({ error: "Loot session not found" });
  });
  app.get("/loot/sessions/:id/hard-reserves/history", async (request, reply) => {
    const params = LootSessionIdParamsSchema.safeParse(request.params);
    if (!params.success) return reply.code(400).send({ error: "Invalid loot session ID" });
    const rows = listHardReserveHistory(params.data.id);
    return rows ?? reply.code(404).send({ error: "Loot session not found" });
  });
  app.post("/loot/sessions/:id/hard-reserves", async (request, reply) => {
    const params = LootSessionIdParamsSchema.safeParse(request.params);
    const body = HardReserveCreateSchema.safeParse(request.body);
    if (!params.success || !body.success) return reply.code(400).send({ error: "Invalid hard reserve" });
    const result = createHardReserve(params.data.id, body.data, request.user);
    if (!result.ok) return reply.code(result.status).send({ error: result.error });
    request.log.info({ event: "hard_reserve_created", sessionId: params.data.id, by: request.user.id });
    return reply.code(201).send(result.reserve);
  });
  app.delete("/loot/sessions/:id/hard-reserves/:reserveId", async (request, reply) => {
    const params = HardReserveParamsSchema.safeParse(request.params);
    const body = HardReserveRemoveSchema.safeParse(request.body);
    if (!params.success || !body.success) return reply.code(400).send({ error: "Invalid hard reserve removal" });
    const result = removeHardReserve(params.data.id, params.data.reserveId, body.data.reason, request.user, body.data);
    if (!result.ok) return reply.code(result.status).send({ error: result.error });
    request.log.info({ event: "hard_reserve_removed", sessionId: params.data.id, by: request.user.id });
    return reply.code(204).send();
  });
};
