import assert from 'node:assert/strict';
import { test } from 'node:test';
import { OfficerSyncPayloadSchema, RaidHistorySyncUploadSchema } from '@flocksync/shared-types';
import { apiSync } from '../src/main/apiClient';
import { lootAwardsFromLua } from '../src/main/luaLootAwards';

const award = {
  id: 'controller:1', sessionId: '00000000-0000-4000-8000-000000000001', snapshotRevision: 1,
  reservationId: '00000000-0000-4000-8000-000000000002', reservationRevision: 1,
  kind: 'SOFT', itemId: 42, recipientGuid: 'one', recipientName: 'One Person',
  controllerGuid: 'one', timestamp: 100,
};

const character = {
  guid: 'one', name: 'One Person', realm: 'Realm', classId: 1, level: 60, isActive: true,
  role: { primaryRole: 'DPS', offSpecEnabled: false, updatedAt: 100 },
  gear: { items: [], updatedAt: 100 }, lastSeenAt: 100,
};

test('Lua award queues reject malformed and sparse current-guild lists without dropping data', () => {
  const db = { collectorGuild: { name: 'Guild', realm: 'Realm' } };
  assert.deepEqual(lootAwardsFromLua({ ...db, lootAwardQueues: { Guild: { 1: award } } }),
    { ok: true, awards: [award] });
  assert.deepEqual(lootAwardsFromLua({ ...db, lootAwardQueues: { Other: [award] } }), { ok: true });
  assert.equal(lootAwardsFromLua({ ...db, lootAwardQueues: { Guild: { 2: award } } }).ok, false);
  assert.equal(lootAwardsFromLua({ ...db, lootAwardQueues: { Guild: 'broken' } }).ok, false);
  assert.equal(lootAwardsFromLua({ lootAwardQueues: { Guild: [award] } }).ok, false);
});

test('empty guild queues do not require a collector identity, but pending or malformed queues do', () => {
  assert.deepEqual(lootAwardsFromLua({ lootAwardQueues: { Guild: [], Other: {} } }), { ok: true });
  assert.equal(lootAwardsFromLua({ lootAwardQueues: { Guild: [award] } }).ok, false);
  assert.equal(lootAwardsFromLua({ lootAwardQueues: { Guild: 'broken' } }).ok, false);
});

test('raid-history acknowledgements are required even when there are no pending loot awards', async () => {
  const run = {
    clientId: 'controller:100:1', controllerGuid: 'one', startedAt: 100, endedAt: 200,
    rosterGuids: ['one'], loot: [], kind: 'MANUAL', instanceName: 'Example',
  };
  const payload = OfficerSyncPayloadSchema.parse({
    addonVersion: 'test', exportedAt: 200, officerCharacter: character, characters: [character],
    collectorGuild: { name: 'Guild', realm: 'Realm' },
    raidHistory: RaidHistorySyncUploadSchema.parse({ runs: [run] }),
  });
  const oldFetch = globalThis.fetch;
  try {
    let response: Record<string, unknown> = { culledCharacterGuids: [], serverTimestamp: 200 };
    globalThis.fetch = async () => new Response(JSON.stringify(response), { status: 200 });
    const missing = await apiSync('http://127.0.0.1', 'test', payload);
    assert.equal(missing.ok, false);
    if (!missing.ok) assert.match(missing.error, /acknowledge every raid history run/u);
    response = { ...response, raidHistorySync: { results: [
      { clientId: run.clientId, status: 'ACCEPTED' },
    ] } };
    const acknowledged = await apiSync('http://127.0.0.1', 'test', payload);
    assert.equal(acknowledged.ok, true, JSON.stringify(acknowledged));
  } finally {
    globalThis.fetch = oldFetch;
  }
});

test('pending awards require complete exact server acknowledgement', async () => {
  const payload = OfficerSyncPayloadSchema.parse({
    addonVersion: 'test', exportedAt: 100, officerCharacter: character, characters: [character],
    collectorGuild: { name: 'Guild', realm: 'Realm' }, lootAwards: [award],
  });
  const oldFetch = globalThis.fetch;
  try {
    let response: Record<string, unknown> = { culledCharacterGuids: [], serverTimestamp: 100 };
    globalThis.fetch = async () => new Response(JSON.stringify(response), { status: 200 });
    assert.equal((await apiSync('http://127.0.0.1', 'test', payload)).ok, false);
    response = { ...response, lootAwardSync: { status: 'AVAILABLE', awards: [] } };
    assert.equal((await apiSync('http://127.0.0.1', 'test', payload)).ok, false);
    response = { ...response, lootAwardSync: { status: 'AVAILABLE', awards: [{ ...award, itemId: 43 }] } };
    assert.equal((await apiSync('http://127.0.0.1', 'test', payload)).ok, false);
    response = { ...response, lootAwardSync: { status: 'AVAILABLE', awards: [award] } };
    assert.equal((await apiSync('http://127.0.0.1', 'test', payload)).ok, true);
  } finally {
    globalThis.fetch = oldFetch;
  }
});
