import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { test } from 'node:test';
import { syncFile } from '../src/main/syncService';

const oldAward = `{
  id = "old", sessionId = "00000000-0000-4000-8000-000000000001", snapshotRevision = 1,
  reservationId = "00000000-0000-4000-8000-000000000002", reservationRevision = 1,
  kind = "SOFT", itemId = 42, recipientGuid = "one", recipientName = "One Person",
  controllerGuid = "one", timestamp = 100
}`;
const freshAward = `{
  id = "fresh", sessionId = "00000000-0000-4000-8000-000000000001", snapshotRevision = 1,
  reservationId = "00000000-0000-4000-8000-000000000003", reservationRevision = 1,
  kind = "SOFT", itemId = 43, recipientGuid = "one", recipientName = "One Person",
  controllerGuid = "one", timestamp = 101
}`;
const source = `FlockSyncDB = {
  addonVersion = "test", exportedAt = 100, collectorGuild = { name = "Guild", realm = "Realm" },
  characters = {{ guid = "one", name = "One Person", realm = "Realm", classId = 1, level = 60,
    isActive = true, role = { primaryRole = "DPS", offSpecEnabled = false, updatedAt = 101 },
    gear = { items = {}, updatedAt = 101 }, lastSeenAt = 101 }},
  lootAwardQueues = { Guild = { ${oldAward}, ${freshAward} } },
  killListGuilds = { ["Realm\\031Guild"] = { ignored = { sharedLive = false } } }
}`;

test('reset retry keeps old records and requires the server to confirm the reset', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'flocksync-award-reset-'));
  const file = join(directory, 'FlockSync.lua');
  const helper = join(directory, 'FlockSync_AppHelper.lua');
  const oldFetch = globalThis.fetch;
  const sent: unknown[] = [];
  try {
    await writeFile(file, source);
    globalThis.fetch = async (_url, init) => {
      sent.push(JSON.parse(String(init?.body)) as unknown);
      if (sent.length === 1) return new Response(JSON.stringify({
        error: 'Reset conflict', code: 'LOOT_AWARDS_RESET', databaseResetAt: 100,
      }), { status: 409 });
      return new Response(JSON.stringify({
        culledCharacterGuids: [], serverTimestamp: 101, databaseResetAt: 100,
        lootAwardSync: { status: 'UNAVAILABLE', reason: 'GUILD_IDENTITY_REQUIRED' },
      }), { status: 200 });
    };
    const result = await syncFile(file, { apiBaseUrl: 'http://127.0.0.1', token: 'test' });
    assert.equal(result.status, 'ERROR');
    assert.match(result.message, /1 pre-reset loot award/);
    assert.equal(sent.length, 2);
    const retry = sent[1] as { lootAwards?: unknown; sharedKillList?: unknown };
    assert.equal(retry.lootAwards, undefined, 'No pending awards are uploaded before reset reconciliation');
    assert.equal(retry.sharedKillList, undefined, 'Pre-reset kill data cannot block the reset response');
    assert.equal(await readFile(file, 'utf8'), source);
    assert.match(await readFile(helper, 'utf8'), /databaseResetAt/);
    await unlink(helper);
    let attempts = 0;
    globalThis.fetch = async () => ++attempts === 1
      ? new Response(JSON.stringify({ error: 'Reset conflict', code: 'LOOT_AWARDS_RESET', databaseResetAt: 100 }),
        { status: 409 })
      : new Response(JSON.stringify({
        culledCharacterGuids: [], serverTimestamp: 101,
        lootAwardSync: { status: 'UNAVAILABLE', reason: 'GUILD_IDENTITY_REQUIRED' },
      }), { status: 200 });
    const unconfirmed = await syncFile(file, { apiBaseUrl: 'http://127.0.0.1', token: 'test' });
    assert.equal(unconfirmed.status, 'ERROR');
    assert.match(unconfirmed.message, /did not confirm the database reset/);
    await assert.rejects(readFile(helper, 'utf8'), { code: 'ENOENT' });
    assert.equal(await readFile(file, 'utf8'), source);
  } finally {
    globalThis.fetch = oldFetch;
    await rm(directory, { recursive: true, force: true });
  }
});

test('controller conflicts stay pending and never trigger a reset retry', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'flocksync-award-conflict-'));
  const file = join(directory, 'FlockSync.lua');
  const oldFetch = globalThis.fetch;
  let requests = 0;
  try {
    await writeFile(file, source);
    globalThis.fetch = async () => {
      requests++;
      return new Response(JSON.stringify({ error: 'Another loot controller; use /fs loot review.' }), { status: 409 });
    };
    const result = await syncFile(file, { apiBaseUrl: 'http://127.0.0.1', token: 'test' });
    assert.equal(result.status, 'ERROR');
    assert.match(result.message, /loot controller.*review/);
    assert.equal(requests, 1);
    assert.equal(await readFile(file, 'utf8'), source);
    await assert.rejects(readFile(join(directory, 'FlockSync_AppHelper.lua'), 'utf8'), { code: 'ENOENT' });
  } finally {
    globalThis.fetch = oldFetch;
    await rm(directory, { recursive: true, force: true });
  }
});
