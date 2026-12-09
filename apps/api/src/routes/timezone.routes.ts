import { eq } from "drizzle-orm";
import type { FastifyPluginAsync } from "fastify";
import { SetTimezoneSchema, TimezonePreferenceSchema } from "@flocksync/shared-types";
import { db } from "../db/index.js";
import { userTimezones } from "../db/schema.js";

export const timezoneRoutes: FastifyPluginAsync = async (app) => {
  const get = (userId: string) => TimezonePreferenceSchema.parse({
    timezone: db.select().from(userTimezones).where(eq(userTimezones.userId, userId)).get()?.timezone ?? null
  });
  app.get("/settings/timezone", { onRequest: app.authenticate }, async (request) => get(request.user.id));
  app.post("/settings/timezone/initialize", { onRequest: app.authenticate }, async (request, reply) => {
    const body = SetTimezoneSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: "Invalid time zone." });
    db.insert(userTimezones).values({ userId: request.user.id, timezone: body.data.timezone })
      .onConflictDoNothing().run();
    return get(request.user.id);
  });
  app.put("/settings/timezone", { onRequest: app.authenticate }, async (request, reply) => {
    const body = SetTimezoneSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: "Invalid time zone." });
    db.insert(userTimezones).values({ userId: request.user.id, timezone: body.data.timezone })
      .onConflictDoUpdate({ target: userTimezones.userId, set: { timezone: body.data.timezone } }).run();
    return get(request.user.id);
  });
};
