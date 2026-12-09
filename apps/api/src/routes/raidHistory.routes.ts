import type { FastifyPluginAsync } from "fastify";
import { ManualRaidHistoryCreateSchema, RaidHistoryCreateSchema, RaidHistoryDeleteSchema,
  RaidHistoryListQuerySchema, RaidHistoryOccurrenceConfirmSchema, RaidHistoryUpdateSchema,
  RaidOccurrenceQuerySchema } from "@flocksync/shared-types";
import { changeRaidHistory, createManualRaidHistory, createRaidHistory, listRaidHistory,
  listRaidHistoryAudit } from "../services/raidHistory.service.js";
import { getRaidOccurrencePreview } from "../services/raidOccurrenceLookup.js";
import { confirmUnrecordedRaidOccurrence, listUnrecordedRaidOccurrences } from "../services/raidHistoryOccurrence.service.js";
import { RaidGuildConflict } from "../services/raidGuild.service.js";

export const raidHistoryRoutes: FastifyPluginAsync = async (app) => {
  app.get("/raid-history/occurrence", { preHandler: [app.authenticate, app.requireOfficer] }, async (request, reply) => {
    const query = RaidOccurrenceQuerySchema.safeParse(request.query);
    if (!query.success) return reply.code(400).send({ error: "Invalid raid occurrence query." });
    try {
      return getRaidOccurrencePreview(query.data)
        ?? reply.code(404).send({ error: "Raid plan not found." });
    } catch (error) {
      if (!(error instanceof RaidGuildConflict)) throw error;
      return reply.code(409).send({ error: error.message });
    }
  });
  app.get("/raid-history", { preHandler: app.authenticate }, async (request, reply) => {
    const query = RaidHistoryListQuerySchema.safeParse(request.query);
    if (!query.success) return reply.code(400).send({ error: "Invalid raid history query." });
    return listRaidHistory(query.data);
  });
  app.get("/raid-history/unrecorded", {
    preHandler: [app.authenticate, app.requireOfficer]
  }, async (request, reply) => {
    const query = RaidHistoryListQuerySchema.safeParse(request.query);
    if (!query.success) return reply.code(400).send({ error: "Invalid unrecorded occurrence query." });
    return listUnrecordedRaidOccurrences(query.data.limit, query.data.offset);
  });
  app.post("/raid-history/occurrence", {
    preHandler: [app.authenticate, app.requireOfficer]
  }, async (request, reply) => {
    const input = RaidHistoryOccurrenceConfirmSchema.safeParse(request.body);
    if (!input.success) return reply.code(400).send({ error: "Invalid occurrence confirmation." });
    const result = confirmUnrecordedRaidOccurrence(input.data, request.user);
    if (!result.ok) return reply.code(result.status).send({ error: result.error });
    return reply.code(201).send(result.run);
  });
  app.get<{ Params: { id: string } }>("/raid-history/:id/audit", {
    preHandler: [app.authenticate, app.requireOfficer]
  }, async (request, reply) => {
    const query = RaidHistoryListQuerySchema.safeParse(request.query);
    if (!query.success) return reply.code(400).send({ error: "Invalid audit query." });
    return listRaidHistoryAudit(request.params.id, query.data)
      ?? reply.code(404).send({ error: "Raid history not found." });
  });
  app.post("/raid-history", { preHandler: [app.authenticate, app.requireOfficer] }, async (request, reply) => {
    const input = RaidHistoryCreateSchema.safeParse(request.body);
    if (!input.success) return reply.code(400).send({ error: "Invalid raid history." });
    const result = createRaidHistory(input.data, request.user);
    if (!result.ok) return reply.code(result.status).send({ error: result.error });
    return reply.code(201).send(result.run);
  });
  app.post("/raid-history/manual", { preHandler: [app.authenticate, app.requireOfficer] }, async (request, reply) => {
    const input = ManualRaidHistoryCreateSchema.safeParse(request.body);
    if (!input.success) return reply.code(400).send({ error: "Invalid manual raid history." });
    const result = createManualRaidHistory(input.data, request.user);
    if (!result.ok) return reply.code(result.status).send({ error: result.error });
    return reply.code(201).send(result.run);
  });
  app.put<{ Params: { id: string } }>("/raid-history/:id", {
    preHandler: [app.authenticate, app.requireOfficer]
  }, async (request, reply) => {
    const input = RaidHistoryUpdateSchema.safeParse(request.body);
    if (!input.success) return reply.code(400).send({ error: "Invalid raid history update." });
    const result = changeRaidHistory(request.params.id, input.data, request.user, false);
    if (!result.ok) return reply.code(result.status).send({ error: result.error });
    return result.run;
  });
  app.delete<{ Params: { id: string } }>("/raid-history/:id", {
    preHandler: [app.authenticate, app.requireOfficer]
  }, async (request, reply) => {
    const input = RaidHistoryDeleteSchema.safeParse(request.body);
    if (!input.success) return reply.code(400).send({ error: "Invalid raid history deletion." });
    const result = changeRaidHistory(request.params.id, input.data, request.user, true);
    if (!result.ok) return reply.code(result.status).send({ error: result.error });
    return result.run;
  });
};
