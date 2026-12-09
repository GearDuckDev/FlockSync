const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export const lootAwardsFromLua = (
  db: Record<string, unknown>,
): { ok: true; awards?: unknown[] } | { ok: false; error: string } => {
  const queues = db.lootAwardQueues;
  if (queues === undefined || (Array.isArray(queues) && queues.length === 0)) return { ok: true };
  if (!isRecord(queues)) return { ok: false, error: 'Local loot award queues are invalid; no data was uploaded.' };
  const guild = db.collectorGuild;
  if (!isRecord(guild) || typeof guild.name !== 'string' || guild.name === '') {
    const empty = Object.values(queues).every((queue) =>
      (Array.isArray(queue) && queue.length === 0) || (isRecord(queue) && Object.keys(queue).length === 0));
    if (empty) return { ok: true };
    return { ok: false, error: 'Pending loot awards require the collector guild identity.' };
  }
  const raw = queues[guild.name];
  if (raw === undefined) return { ok: true };
  if (Array.isArray(raw)) return raw.length ? { ok: true, awards: raw } : { ok: true };
  if (!isRecord(raw)) return { ok: false, error: 'Local loot award queue is invalid; no data was uploaded.' };
  const entries = Object.entries(raw);
  if (entries.some(([key], index) => key !== String(index + 1))) {
    return { ok: false, error: 'Local loot award queue is not a continuous list; no data was uploaded.' };
  }
  return entries.length ? { ok: true, awards: entries.map(([, value]) => value) } : { ok: true };
};
