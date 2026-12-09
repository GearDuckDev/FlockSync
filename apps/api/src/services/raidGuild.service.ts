import { eq } from "drizzle-orm";
import { RaidGuildBindingStatusSchema, type AuthUser } from "@flocksync/shared-types";
import { db } from "../db/index.js";
import { guildIdentity, raidGuildBindings, raidTeams } from "../db/schema.js";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export class RaidGuildConflict extends Error {}

export const requireRaidGuild = (tx: Transaction, teamId: string, guildName: string | undefined): void => {
  const binding = tx.select().from(raidGuildBindings).where(eq(raidGuildBindings.raidTeamId, teamId)).get();
  if (!guildName || !binding || binding.guildName !== guildName) {
    throw new RaidGuildConflict("Raid plan guild ownership is unknown or does not match; an administrator must review it.");
  }
};

export const getRaidGuildBinding = (id: string) => db.transaction((tx) => {
  if (!tx.select({ id: raidTeams.id }).from(raidTeams).where(eq(raidTeams.id, id)).get()) return undefined;
  const binding = tx.select().from(raidGuildBindings).where(eq(raidGuildBindings.raidTeamId, id)).get();
  return RaidGuildBindingStatusSchema.parse({
    serverGuildName: tx.select().from(guildIdentity).get()?.name ?? null,
    binding: binding ? { guildName: binding.guildName, actorId: binding.actorId,
      actorUsername: binding.actorUsername, reason: binding.reason, timestamp: binding.timestamp } : null
  });
});

export const bindRaidGuild = (id: string, expectedGuildName: string, reason: string, actor: AuthUser) =>
  db.transaction((tx) => {
    const team = tx.select().from(raidTeams).where(eq(raidTeams.id, id)).get();
    if (!team) return { ok: false as const, status: 404 as const, error: "Raid plan not found." };
    const guild = tx.select().from(guildIdentity).get();
    if (!guild || guild.name !== expectedGuildName) {
      return { ok: false as const, status: 409 as const, error: "Server guild is unavailable or changed; reload before confirming." };
    }
    const current = tx.select().from(raidGuildBindings).where(eq(raidGuildBindings.raidTeamId, id)).get();
    if (current) {
      return { ok: false as const, status: 409 as const, error: "Raid plan is already bound; ownership cannot be replaced." };
    }
    tx.insert(raidGuildBindings).values({ raidTeamId: id, guildName: guild.name,
      actorId: actor.id, actorUsername: actor.username, reason, timestamp: Math.floor(Date.now() / 1000) }).run();
    return { ok: true as const, guildName: guild.name };
  });
