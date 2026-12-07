import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { RaidHistoryListQuerySchema } from "@flocksync/shared-types";
import { listAttendance, listLoot } from "../services/ledger.service.js";
import { hideLegacyLedgerRecord, listLegacyLedgerDeletions } from "../services/legacyLedger.service.js";

const LedgerQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(5000).default(2000)
});

export const ledgerRoutes: FastifyPluginAsync = async (app) => {
  app.get("/ledger/loot", { preHandler: app.authenticate }, async (request, reply) => {
    const query = LedgerQuerySchema.safeParse(request.query);
    if (!query.success) return reply.code(400).send({ error: "Invalid query" });
    return listLoot(query.data.limit);
  });

  app.get("/ledger/attendance", { preHandler: app.authenticate }, async (request, reply) => {
    const query = LedgerQuerySchema.safeParse(request.query);
    if (!query.success) return reply.code(400).send({ error: "Invalid query" });
    return listAttendance(query.data.limit);
  });
  app.get("/ledger/legacy/deletions", {
    preHandler: [app.authenticate, app.requireOfficer]
  }, async (request, reply) => {
    const query = RaidHistoryListQuerySchema.safeParse(request.query);
    if (!query.success) return reply.code(400).send({ error: "Invalid legacy deletion query." });
    return listLegacyLedgerDeletions(query.data);
  });
  app.delete<{ Params: { kind: string; id: string } }>("/ledger/legacy/:kind/:id", {
    preHandler: [app.authenticate, app.requireOfficer]
  }, async (request, reply) => {
    const params = z.object({ kind: z.enum(["ATTENDANCE", "LOOT"]), id: z.string().min(1).max(128) })
      .strict().safeParse(request.params);
    const body = z.object({ reason: z.string().trim().min(3).max(500) }).strict().safeParse(request.body);
    if (!params.success || !body.success) return reply.code(400).send({ error: "Invalid legacy record deletion." });
    if (!hideLegacyLedgerRecord(params.data.kind, params.data.id, body.data.reason, request.user)) {
      return reply.code(404).send({ error: "Legacy record not found or already deleted." });
    }
    return reply.code(204).send();
  });
};
