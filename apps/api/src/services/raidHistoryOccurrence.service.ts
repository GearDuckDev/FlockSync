import { randomUUID } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import {
  RaidHistorySchema, RaidOccurrencePreviewSchema, type AuthUser, type RaidHistory, type RaidOccurrencePreview,
  type RaidHistoryOccurrenceConfirm
} from "@flocksync/shared-types";
import { db } from "../db/index.js";
import { guildIdentity, raidHistory, raidHistoryAudit, raidOccurrenceIssued } from "../db/schema.js";
import { findIssuedRaidOccurrence } from "./raidOccurrenceIssuance.js";
import { RaidGuildConflict, requireRaidGuild } from "./raidGuild.service.js";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Result = { ok: true; run: RaidHistory }
  | { ok: false; status: 400 | 404 | 409; error: string };

const occurrenceKey = (teamId: string, localDate: string): string => `${teamId}:${localDate}`;

export const listUnrecordedRaidOccurrences = (limit: number, offset: number) => db.transaction((tx) => {
  const history = tx.select({ raidTeamId: raidHistory.raidTeamId, localDate: raidHistory.localDate })
    .from(raidHistory).all();
  const existing = new Set(history.filter((row) => row.raidTeamId && row.localDate)
    .map((row) => occurrenceKey(row.raidTeamId!, row.localDate!)));
  const seen = new Set<string>();
  const now = Math.floor(Date.now() / 1000);
  const result: RaidOccurrencePreview[] = [];
  const required = limit + offset;
  const pageSize = 100;
  let scanned = 0;
  while (result.length < required) {
    const issued = tx.select().from(raidOccurrenceIssued)
      .orderBy(desc(raidOccurrenceIssued.localDate), desc(raidOccurrenceIssued.issuedAt),
        desc(raidOccurrenceIssued.raidTeamId), desc(raidOccurrenceIssued.snapshotHash))
      .limit(pageSize).offset(scanned).all();
    if (issued.length === 0) break;
    scanned += issued.length;
    for (const row of issued) {
      const key = occurrenceKey(row.raidTeamId, row.localDate);
      if (existing.has(key) || seen.has(key)) continue;
      const occurrence = RaidOccurrencePreviewSchema.parse(JSON.parse(row.snapshotJson) as unknown);
      seen.add(key);
      if (occurrence.status !== "AVAILABLE" || occurrence.endsAt > now) continue;
      result.push(occurrence);
      if (result.length >= required) break;
    }
    if (issued.length < pageSize) break;
  }
  return result.slice(offset, offset + limit);
});

const recordAudit = (tx: Transaction, actor: AuthUser, run: RaidHistory, reason: string): void => {
  tx.insert(raidHistoryAudit).values({
    id: randomUUID(), runId: run.id, revision: 1, actorId: actor.id, actorUsername: actor.username,
    action: "CREATED", reason, beforeJson: null, afterJson: JSON.stringify(run), timestamp: run.createdAt
  }).run();
};

export const confirmUnrecordedRaidOccurrence = (
  input: RaidHistoryOccurrenceConfirm, actor: AuthUser
): Result => db.transaction((tx) => {
  const occurrence = input.occurrence;
  if (occurrence.status !== "AVAILABLE") {
    return { ok: false, status: 400, error: "Only an available scheduled occurrence can be confirmed." };
  }
  if (occurrence.endsAt > Math.floor(Date.now() / 1000)) {
    return { ok: false, status: 400, error: "A scheduled occurrence cannot be confirmed before it ends." };
  }
  const guildName = tx.select().from(guildIdentity).get()?.name;
  try {
    requireRaidGuild(tx, occurrence.raidTeamId, guildName);
  } catch (error) {
    if (error instanceof RaidGuildConflict) return { ok: false, status: 409, error: error.message };
    throw error;
  }
  const issued = findIssuedRaidOccurrence(tx, occurrence);
  if (!issued || JSON.stringify(issued) !== JSON.stringify(occurrence)) {
    return { ok: false, status: 409, error: "The scheduled occurrence was not issued by this server or is stale." };
  }
  if (tx.select({ id: raidHistory.id }).from(raidHistory).where(and(
    eq(raidHistory.raidTeamId, occurrence.raidTeamId), eq(raidHistory.localDate, occurrence.localDate)
  )).get()) {
    return { ok: false, status: 409, error: "This occurrence already has history or was deleted." };
  }
  const now = Math.floor(Date.now() / 1000);
  const row = {
    id: randomUUID(), kind: "SCHEDULED" as const, raidTeamId: occurrence.raidTeamId,
    scheduledAt: occurrence.scheduledAt, startedAt: null, instanceName: null,
    localDate: occurrence.localDate, scheduleJson: JSON.stringify(occurrence.schedule),
    contentsJson: JSON.stringify(input.contents), revision: 1, createdAt: now, updatedAt: now, deleted: false
  };
  const { scheduleJson, contentsJson, ...base } = row;
  const run = RaidHistorySchema.parse({
    ...base, schedule: JSON.parse(scheduleJson) as unknown, contents: JSON.parse(contentsJson) as unknown
  });
  tx.insert(raidHistory).values(row).run();
  recordAudit(tx, actor, run, input.reason);
  return { ok: true, run };
});
