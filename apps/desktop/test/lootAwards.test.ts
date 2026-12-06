import assert from 'node:assert/strict';
import { test } from 'node:test';
import { OfficerSyncPayloadSchema } from '@flocksync/shared-types';
import { apiSync } from '../src/main/apiClient';
import { lootAwardsFromLua } from '../src/main/luaLootAwards';

const award = {
  id: 'controller:1', sessionId: '00000000-0000-4000-8000-000000000001', snapshotRevision: 1,
  reservationId: '00000000-0000-4000-8000-000000000002', reservationRevision: 1,
  kind: 'SOFT', itemId: 42, recipientGuid: 'one', recipientName: 'One Person',
  controllerGuid: 'one', timestamp: 100,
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

test('pending awards require complete exact server acknowledgement', async () => {
  const character = {
    guid: 'one', name: 'One Person', realm: 'Realm', classId: 1, level: 60, isActive: true,
    role: { primaryRole: 'DPS', offSpecEnabled: false, updatedAt: 100 },
    gear: { items: [], updatedAt: 100 }, lastSeenAt: 100,
  };
  const payload = OfficerSyncPayloadSchema.parse({
    addonVersion: 'test', exportedAt: 100, officerCharacter: character, characters: [character],
    collectorGuild: { name: 'Guild', realm: 'Realm' }, lootAwards: [award],
  });
  const oldFetch = globalThis.fetch;
  try {
    let response: unknown = { culledCharacterGuids: [], serverTimestamp: 100 };
    globalThis.fetch = async () => new Response(JSON.stringify(response), { status: 200 });
    assert.equal((await apiSync('http://127.0.0.1', 'test', payload)).ok, false);
    response = { ...response as object, lootAwardSync: { status: 'AVAILABLE', awards: [] } };
    assert.equal((await apiSync('http://127.0.0.1', 'test', payload)).ok, false);
    response = { ...response as object, lootAwardSync: { status: 'AVAILABLE', awards: [{ ...award, itemId: 43 }] } };
    assert.equal((await apiSync('http://127.0.0.1', 'test', payload)).ok, false);
    response = { ...response as object, lootAwardSync: { status: 'AVAILABLE', awards: [award] } };
    assert.equal((await apiSync('http://127.0.0.1', 'test', payload)).ok, true);
  } finally {
    globalThis.fetch = oldFetch;
  }
});
