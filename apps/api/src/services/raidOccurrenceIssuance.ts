import { and, eq } from "drizzle-orm";
import type { RaidOccurrencePreview } from "@flocksync/shared-types";
import { RaidOccurrencePreviewSchema } from "@flocksync/shared-types";
import { raidOccurrenceIssued } from "../db/schema.js";
import { db } from "../db/index.js";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export const rememberRaidOccurrence = (
  tx: Transaction, preview: RaidOccurrencePreview, issuedAt: number
): void => {
  if (preview.status !== "AVAILABLE") return;
  tx.insert(raidOccurrenceIssued).values({
    raidTeamId: preview.raidTeamId, localDate: preview.localDate,
    snapshotHash: preview.snapshotHash, snapshotJson: JSON.stringify(preview), issuedAt
  }).onConflictDoNothing().run();
};

export const findIssuedRaidOccurrence = (
  tx: Transaction, preview: RaidOccurrencePreview
): RaidOccurrencePreview | undefined => {
  if (preview.status !== "AVAILABLE") return undefined;
  const row = tx.select().from(raidOccurrenceIssued).where(and(
    eq(raidOccurrenceIssued.raidTeamId, preview.raidTeamId),
    eq(raidOccurrenceIssued.localDate, preview.localDate),
    eq(raidOccurrenceIssued.snapshotHash, preview.snapshotHash)
  )).get();
  if (!row) return undefined;
  return RaidOccurrencePreviewSchema.parse(JSON.parse(row.snapshotJson) as unknown);
};
