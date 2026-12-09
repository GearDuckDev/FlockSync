import { eq } from "drizzle-orm";
import type { FastifyPluginAsync } from "fastify";
import { LootLockActionSchema, LootLockHistorySchema, LootSessionIdParamsSchema } from "@flocksync/shared-types";
import { db } from "../db/index.js";
import { guildIdentity, lootLockHistory, lootRaidPlans } from "../db/schema.js";
import { changeLootLock, getLootLock } from "../services/lootLocks.service.js";
import { listLootAwards } from "../services/lootAwards.service.js";

export const lootLocksRoutes: FastifyPluginAsync = async (app) => {
  app.addHook("onRequest", app.authenticate);
  app.get("/loot-locks/:id", async (request, reply) => {
    const params = LootSessionIdParamsSchema.safeParse(request.params);
    if (!params.success) return reply.code(400).send({ error: "Invalid loot session ID" });
    const state = getLootLock(params.data.id);
    if (!state || (request.user.role === "MEMBER" && (
      state.status === "ARCHIVED" || !db.select().from(lootRaidPlans).where(eq(lootRaidPlans.sessionId, params.data.id)).get()
    ))) return reply.code(404).send({ error: "Loot raid not found." });
    return state;
  });
  app.get("/loot-locks/:id/history", { preHandler: app.requireOfficer }, async (request, reply) => {
    const params = LootSessionIdParamsSchema.safeParse(request.params);
    if (!params.success) return reply.code(400).send({ error: "Invalid loot session ID" });
    if (!getLootLock(params.data.id)) return reply.code(404).send({ error: "Loot raid not found." });
    return db.select().from(lootLockHistory).where(eq(lootLockHistory.sessionId, params.data.id))
      .orderBy(lootLockHistory.revision).all().map(({ snapshotJson, ...row }) => LootLockHistorySchema.parse({
        ...row, snapshot: snapshotJson ? JSON.parse(snapshotJson) as unknown : null
      }));
  });
  app.get("/loot-locks/:id/awards", async (request, reply) => {
    const params = LootSessionIdParamsSchema.safeParse(request.params);
    if (!params.success) return reply.code(400).send({ error: "Invalid loot session ID" });
    const state = getLootLock(params.data.id);
    if (!state || (request.user.role === "MEMBER" && (
      state.status === "ARCHIVED" || !db.select().from(lootRaidPlans).where(eq(lootRaidPlans.sessionId, params.data.id)).get()
    ))) return reply.code(404).send({ error: "Loot raid not found." });
    const guild = db.select().from(guildIdentity).get();
    if (!guild) return reply.code(409).send({ error: "Guild identity is required to view loot awards." });
    return listLootAwards(guild.name, params.data.id);
  });
  for (const [path, action] of [
    ["lock", "LOCKED"], ["reopen", "REOPENED"], ["archive", "ARCHIVED"]
  ] as const) {
    app.post(`/loot-locks/:id/${path}`, { preHandler: app.requireOfficer }, async (request, reply) => {
      const params = LootSessionIdParamsSchema.safeParse(request.params);
      const body = LootLockActionSchema.safeParse(request.body);
      if (!params.success || !body.success) return reply.code(400).send({ error: "Invalid loot lock request" });
      const result = changeLootLock(params.data.id, action, body.data.expectedRevision, body.data.reason, request.user);
      if (!result.ok) return reply.code(result.status).send({ error: result.error });
      request.log.info({ event: `loot_${path}`, sessionId: params.data.id, by: request.user.id });
      return result.state;
    });
  }
};
