import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RaidHistorySchema, type RaidHistory } from '@flocksync/shared-types';
import { summarizeVerifiedRaidHistory } from '../src/lib/raidHistoryAttendance';

const now = 1_800_000_000;
const uuid = (digit: string): string => `00000000-0000-4000-8000-00000000000${digit}`;
const run = (id: string, timestamp: number, status: 'VERIFIED' | 'UNVERIFIED'): RaidHistory =>
  RaidHistorySchema.parse({
    id: uuid(id), kind: 'SCHEDULED', raidTeamId: uuid('9'), scheduledAt: timestamp,
    startedAt: null, localDate: '2026-01-01', instanceName: null,
    schedule: { name: 'Team', instanceName: 'Example', scheduledDay: 'MON',
      startTime: '20:00', endTime: '23:00', timezone: 'UTC' },
    contents: { status, rosterGuids: status === 'VERIFIED' ? ['member'] : [],
      benchGuids: status === 'VERIFIED' ? ['bench'] : [], loot: [] },
    revision: 1, createdAt: timestamp, updatedAt: timestamp, deleted: false,
  });

test('only verified dated runs count toward attendance totals', () => {
  const summary = summarizeVerifiedRaidHistory([], [
    run('1', now - 5 * 86400, 'VERIFIED'),
    run('2', now - 35 * 86400, 'VERIFIED'),
    run('3', now - 1 * 86400, 'UNVERIFIED'),
  ], now);
  assert.equal(summary.totals[30], 1);
  assert.equal(summary.totals[60], 2);
  assert.equal(summary.totals[90], 2);
});
