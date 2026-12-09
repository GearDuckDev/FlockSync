import { RaidHistorySyncUploadSchema } from '@flocksync/shared-types';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const list = (value: unknown): unknown[] | undefined => {
  if (Array.isArray(value)) return value;
  if (!isRecord(value)) return undefined;
  const entries = Object.entries(value);
  if (entries.some(([key], index) => key !== String(index + 1))) return undefined;
  return entries.map(([, entry]) => entry);
};

export const raidHistoryFromLua = (
  db: Record<string, unknown>,
): { raidHistory?: ReturnType<typeof RaidHistorySyncUploadSchema.parse> } | { error: string } => {
  const stored = db.raidHistoryCapture;
  if (stored === undefined) return {};
  if (!isRecord(stored) || (stored.version !== 1 && stored.version !== 2)) {
    return { error: 'Local raid history is invalid; no data was uploaded.' };
  }
  const completed = list(stored.completed);
  if (!completed) return { error: 'Local raid history queue is invalid; no data was uploaded.' };
  const guild = db.collectorGuild;
  const pending: unknown[] = [];
  for (const run of completed) {
    if (!isRecord(run)) return { error: 'Local raid history contains an invalid run; no data was uploaded.' };
    if (run.synced === true) continue;
    if (!isRecord(guild) || typeof guild.name !== 'string' || run.guildName !== guild.name) {
      return { error: 'Pending raid history belongs to another or unknown guild; preserve it and review before syncing.' };
    }
    const loot = list(run.loot ?? []);
    if (!loot) return { error: 'Local raid loot queue is invalid; no data was uploaded.' };
    const common = {
      clientId: run.id,
      controllerGuid: run.controllerGuid,
      startedAt: run.startedAt,
      endedAt: run.endedAt,
      rosterGuids: list(run.rosterGuids),
      loot: loot.map((entry) => {
        if (!isRecord(entry)) return entry;
        return {
          clientId: entry.id,
          itemId: entry.itemId,
          itemLink: entry.itemLink,
          recipientGuid: entry.recipientGuid,
          recipientName: entry.recipientName,
          source: entry.source,
          timestamp: entry.timestamp,
        };
      }),
    };
    pending.push(run.kind === 'SCHEDULED'
      ? { ...common, kind: 'SCHEDULED', occurrence: run.occurrence }
      : { ...common, kind: 'MANUAL', instanceName: run.instanceName });
  }
  if (pending.length === 0) return {};
  const parsed = RaidHistorySyncUploadSchema.safeParse({ runs: pending.slice(0, 100) });
  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).slice(0, 5);
    return { error: `Local raid history validation failed; records were preserved: ${issues.join('; ')}` };
  }
  return { raidHistory: parsed.data };
};
