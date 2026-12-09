import { createHash, randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import {
  RaidHistorySchema, RaidHistorySyncResponseSchema, type AuthUser, type RaidHistory,
  type RaidHistorySyncRun, type RaidHistorySyncResponse
} from "@flocksync/shared-types";
import { db } from "../db/index.js";
import { guildIdentity, raidHistory, raidHistoryAudit } from "../db/schema.js";
import { RaidGuildConflict, requireRaidGuild } from "./raidGuild.service.js";
import { findIssuedRaidOccurrence } from "./raidOccurrenceIssuance.js";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Row = typeof raidHistory.$inferSelect;

const deterministicUuid = (value: string): string => {
  const bytes = createHash("sha256").update(value).digest().subarray(0, 16);
  bytes[6] = (bytes[6]! & 0x0f) | 0x50;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
};

const canonicalRun = ({ scheduleJson, contentsJson, ...row }: Row): RaidHistory =>
  RaidHistorySchema.parse({
    ...row,
    schedule: scheduleJson === null ? null : JSON.parse(scheduleJson) as unknown,
    contents: JSON.parse(contentsJson) as unknown
  });

const auditCreate = (tx: Transaction, actor: AuthUser, run: RaidHistory, now: number): void => {
  tx.insert(raidHistoryAudit).values({
    id: randomUUID(), runId: run.id, revision: 1, actorId: actor.id, actorUsername: actor.username,
    action: "CREATED", reason: "Captured by authorized in-game raid tracking.",
    beforeJson: null, afterJson: JSON.stringify(run), timestamp: now
  }).run();
};

const contentsFor = (run: RaidHistorySyncRun, benchGuids: string[]) => ({
  status: "VERIFIED" as const,
  rosterGuids: run.rosterGuids,
  benchGuids,
  loot: run.loot.map((loot) => ({
    id: deterministicUuid(`flocksync-raid-history-loot-v1:${run.clientId}:${loot.clientId}`),
    itemId: loot.itemId, itemLink: loot.itemLink, recipientGuid: loot.recipientGuid,
    recipientName: loot.recipientName, source: loot.source, timestamp: loot.timestamp
  }))
});

const sameCapturedRecord = (original: RaidHistory, incoming: RaidHistory): boolean =>
  original.kind === incoming.kind && original.raidTeamId === incoming.raidTeamId
  && original.scheduledAt === incoming.scheduledAt && original.startedAt === incoming.startedAt
  && original.localDate === incoming.localDate && original.instanceName === incoming.instanceName
  && JSON.stringify(original.schedule) === JSON.stringify(incoming.schedule)
  && JSON.stringify(original.contents) === JSON.stringify(incoming.contents);

const conflict = (clientId: string, message: string) => ({ clientId, status: "CONFLICT" as const, message });

const syncOne = (
  tx: Transaction, source: RaidHistorySyncRun, guildName: string | undefined,
  actor: AuthUser, resetAt: number, now: number
) => {
  const guild = tx.select().from(guildIdentity).get();
  if (!guildName || guild?.name !== guildName) return conflict(source.clientId, "Current guild identity is required.");
  if (source.startedAt <= resetAt || source.endedAt > now + 300) {
    return conflict(source.clientId, "Run predates the database reset or has an invalid clock.");
  }
  const id = deterministicUuid(`flocksync-raid-history-run-v1:${guildName}:${source.clientId}`);
  const existing = tx.select().from(raidHistory).where(eq(raidHistory.id, id)).get();
  if (existing) {
    if (existing.deleted) return { clientId: source.clientId, status: "DELETED" as const };
    const first = tx.select().from(raidHistoryAudit).where(and(
      eq(raidHistoryAudit.runId, id), eq(raidHistoryAudit.revision, 1)
    )).get();
    if (!first) return conflict(source.clientId, "Run history has no original audit record.");
    const original = RaidHistorySchema.parse(JSON.parse(first.afterJson) as unknown);
    const current = canonicalRun(existing);
    const expected = RaidHistorySchema.parse({
      ...original,
      contents: contentsFor(source, source.kind === "SCHEDULED" && source.occurrence.status === "AVAILABLE"
        ? source.occurrence.benchGuids : [])
    });
    if (!sameCapturedRecord(original, expected)) {
      return conflict(source.clientId, "Run ID was already used with different data.");
    }
    return { clientId: source.clientId, status: "ALREADY_SYNCED" as const };
  }

  let teamId: string | null = null;
  let scheduledAt: number | null = null;
  let localDate: string | null = null;
  let schedule: RaidHistory["schedule"] = null;
  let instanceName: string | null = source.kind === "MANUAL" ? source.instanceName : null;
  let benchGuids: string[] = [];
  if (source.kind === "SCHEDULED") {
    const occurrence = source.occurrence;
    if (occurrence.status !== "AVAILABLE") return conflict(source.clientId, "Scheduled occurrence snapshot is unavailable.");
    try {
      requireRaidGuild(tx, occurrence.raidTeamId, guildName);
    } catch (error) {
      if (error instanceof RaidGuildConflict) return conflict(source.clientId, error.message);
      throw error;
    }
    const issued = findIssuedRaidOccurrence(tx, occurrence);
    if (!issued || JSON.stringify(issued) !== JSON.stringify(occurrence)) {
      return conflict(source.clientId, "Scheduled occurrence was not issued by this server or is stale.");
    }
    if (source.startedAt > occurrence.endsAt || source.endedAt < occurrence.scheduledAt) {
      return conflict(source.clientId, "Run times do not overlap the selected scheduled occurrence.");
    }
    const duplicate = tx.select().from(raidHistory).where(and(
      eq(raidHistory.raidTeamId, occurrence.raidTeamId), eq(raidHistory.localDate, occurrence.localDate)
    )).get();
    if (duplicate) return duplicate.deleted
      ? { clientId: source.clientId, status: "DELETED" as const }
      : conflict(source.clientId, "This scheduled occurrence already has history.");
    teamId = occurrence.raidTeamId;
    scheduledAt = occurrence.scheduledAt;
    localDate = occurrence.localDate;
    schedule = occurrence.schedule;
    instanceName = null;
    benchGuids = occurrence.benchGuids;
  }
  const contents = contentsFor(source, benchGuids);
  const row: Row = {
    id, kind: source.kind, raidTeamId: teamId, scheduledAt, startedAt: source.kind === "MANUAL" ? source.startedAt : null,
    localDate, scheduleJson: schedule === null ? null : JSON.stringify(schedule), instanceName,
    contentsJson: JSON.stringify(contents), revision: 1, createdAt: now, updatedAt: now, deleted: false
  };
  const run = canonicalRun(row);
  tx.insert(raidHistory).values(row).run();
  auditCreate(tx, actor, run, now);
  return { clientId: source.clientId, status: "ACCEPTED" as const };
};

export const syncRaidHistoryRuns = (
  tx: Transaction, runs: RaidHistorySyncRun[], guildName: string | undefined,
  actor: AuthUser, resetAt: number, now: number
): RaidHistorySyncResponse => RaidHistorySyncResponseSchema.parse({
  results: runs.map((run) => syncOne(tx, run, guildName, actor, resetAt, now))
});
