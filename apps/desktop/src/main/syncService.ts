import { readFile, writeFile } from 'node:fs/promises';
import { apiSync } from './apiClient';
import { helperPathFor } from './discovery';
import { parseFlockSyncLua, serializeServerReturnToLua } from './luaParser';
import type { SyncLogEvent } from '../shared/ipc';

export interface SyncContext {
  isAuthorizedOfficer?: boolean;
  apiBaseUrl: string;
  token: string;
}

const log = (status: SyncLogEvent['status'], characterCount: number, message: string): SyncLogEvent => ({
  timestamp: Date.now(),
  status,
  characterCount,
  message,
});

/** Parse one SavedVariables file, push it to the API, and write the return payload next to it. */
export const syncFile = async (file: string, ctx: SyncContext): Promise<SyncLogEvent> => {
  let source: string;
  try {
    source = await readFile(file, 'utf8');
  } catch (err) {
    return log('ERROR', 0, `Cannot read ${file}: ${err instanceof Error ? err.message : String(err)}`);
  }

  const parsed = parseFlockSyncLua(source);
  if (!parsed.ok) return log('ERROR', 0, parsed.error);
  const count = parsed.payload.characters.length;

  let res = await apiSync(ctx.apiBaseUrl, ctx.token, parsed.payload);
  let retainedAwards = 0;
  if (!res.ok && res.databaseResetAt && parsed.payload.lootAwards?.length) {
    const resetAt = res.databaseResetAt;
    retainedAwards = parsed.payload.lootAwards.filter((award) => award.timestamp <= resetAt).length;
    if (retainedAwards > 0) {
      const { lootAwards: _oldAwards, sharedKillList, sharedKillObservations, ...rest } = parsed.payload;
      res = await apiSync(ctx.apiBaseUrl, ctx.token, {
        ...rest,
        ...(parsed.payload.exportedAt > resetAt ? {
          ...(sharedKillList === undefined ? {} : { sharedKillList }),
          ...(sharedKillObservations === undefined ? {} : { sharedKillObservations }),
        } : {}),
      });
      if (res.ok && (res.data.databaseResetAt === undefined || res.data.databaseResetAt < resetAt
        || res.data.serverTimestamp < res.data.databaseResetAt)) {
        return log('ERROR', count, 'Server did not confirm the database reset; pending loot awards remain untouched.');
      }
    }
  }
  if (!res.ok) return log('ERROR', count, res.error);

  try {
    await writeFile(helperPathFor(file), serializeServerReturnToLua(res.data), 'utf8');
  } catch (err) {
    return log('ERROR', count, `Synced, but failed to write helper file: ${err instanceof Error ? err.message : String(err)}`);
  }
  if (retainedAwards) {
    return log('ERROR', count, `Reset response received; ${retainedAwards} pre-reset loot award(s) remain saved for officer review. No loot awards were uploaded during recovery. Log in to move them to the review queue, then log out and sync again.`);
  }
  const historyConflicts = res.data.raidHistorySync?.results.filter((result) => result.status === 'CONFLICT') ?? [];
  const culled = res.data.culledCharacterGuids.length;
  const { craftersIndex, upcomingRaids, goalMatches } = res.data;
  const missing = [
    craftersIndex === undefined ? 'craftersIndex' : undefined,
    upcomingRaids === undefined ? 'upcomingRaids' : undefined,
    goalMatches === undefined ? 'goalMatches' : undefined,
  ].filter((field) => field !== undefined);
  const snapshot = missing.length > 0
    ? `Server omitted snapshot fields (${missing.join(', ')}). Redeploy the API with the latest deployment package.`
    : `Snapshot: ${craftersIndex?.length} crafter recipes, ${upcomingRaids?.length} raid teams, ${goalMatches?.length} goal items.`;
  const loot = res.data.lootSync === undefined
    ? 'Server does not support locked loot snapshots yet.'
    : res.data.lootSync.status === 'UNAVAILABLE'
      ? `Locked loot snapshots unavailable: ${{
        GUILD_MISMATCH: 'collector guild does not match the server.',
        GUILD_IDENTITY_REQUIRED: 'guild identity is missing.',
        SNAPSHOT_GUILD_UNKNOWN: 'a locked raid has no guild identity; an officer must reopen and lock it again.',
        SNAPSHOT_GUILD_MISMATCH: 'a locked raid belongs to a different guild.',
      }[res.data.lootSync.reason]}`
      : `${res.data.lootSync.raids.length} locked loot raid(s) written to the helper; log in to load them.`;
  const awards = res.data.lootAwardSync === undefined
    ? 'Server does not support confirmed loot awards yet.'
    : res.data.lootAwardSync.status === 'UNAVAILABLE'
      ? `Confirmed loot awards unavailable: ${res.data.lootAwardSync.reason}.`
      : `${res.data.lootAwardSync.awards.length} confirmed loot award(s) returned.`;
  const occurrenceSync = res.data.raidOccurrenceSync;
  const blocked = occurrenceSync?.status === 'AVAILABLE'
    ? occurrenceSync.occurrences.filter((entry) => entry.status === 'UNAVAILABLE') : [];
  const reasons = [...new Set(blocked.map((entry) => entry.reason))].join(', ');
  const planChanged = blocked.some((entry) => entry.reason === 'PLAN_CHANGED_AFTER_START')
    ? ' Some occurrences began before the plan was last saved; those dates cannot be reconstructed safely.'
    : '';
  const occurrences = occurrenceSync === undefined
    ? 'Server does not support dated raid previews yet.'
    : occurrenceSync.status === 'UNAVAILABLE'
      ? `Dated raid previews unavailable: ${occurrenceSync.reason}.`
        + (occurrenceSync.reason === 'GUILD_IDENTITY_REQUIRED'
          ? ' The collector/server guild or a raid plan binding needs administrator review.' : '')
      : `${occurrenceSync.occurrences.length - blocked.length} dated raid preview(s) saved; `
        + `${blocked.length} unavailable${reasons ? ` (${reasons})` : ''}; `
        + `${occurrenceSync.issues.length} plan(s) have an invalid time zone. Log in to load available previews.${planChanged}`;
  const previewError = occurrenceSync?.status === 'UNAVAILABLE'
    || (occurrenceSync?.status === 'AVAILABLE' && occurrenceSync.issues.length > 0);
  return log(previewError ? 'ERROR' : 'SUCCESS', count,
    `Synced ${count} character(s); ${culled} culled. Helper file updated. ${snapshot} ${loot} ${awards} ${occurrences}`
    + (historyConflicts.length
      ? ` Raid history: ${historyConflicts.length} conflict(s); local records remain queued for review.`
      : res.data.raidHistorySync
        ? ` Raid history: ${res.data.raidHistorySync.results.filter((result) => result.status === 'ACCEPTED').length} uploaded, `
          + `${res.data.raidHistorySync.results.filter((result) => result.status === 'ALREADY_SYNCED').length} already synced, `
          + `${res.data.raidHistorySync.results.filter((result) => result.status === 'DELETED').length} removed on server.`
        : ''));
};
