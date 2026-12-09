import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { test } from 'node:test';
import { LoginResponseSchema, LootSessionDraftSchema, RaidTeamSchema, ServerReturnPayloadSchema, SoftReserveSchema } from '@flocksync/shared-types';
import { syncFile } from '../src/main/syncService';
import { luaToJs, parseLuaAssignment } from '../src/main/luaTable';

test('real API and desktop transfer and clear locked loot in an isolated helper file', async () => {
  const root = await mkdtemp(join(tmpdir(), 'flocksync-loot-bridge-'));
  let child: ChildProcess | undefined;
  try {
    const listener = createServer();
    listener.listen(0, '127.0.0.1');
    await once(listener, 'listening');
    const address = listener.address();
    assert.ok(address && typeof address !== 'string');
    const port = address.port;
    await new Promise<void>((done, fail) => listener.close((error) => error ? fail(error) : done()));
    const backups = join(root, 'backups');
    await mkdir(backups);
    child = spawn(process.execPath, [resolve('apps', 'api', 'dist', 'server.js')], {
      cwd: resolve('apps', 'api'),
      env: {
        ...process.env, DATABASE_URL: join(root, 'test.db'), BACKUP_DIRECTORY: backups,
        BACKUP_STORAGE_ID: '', TRUSTED_PROXY_IP: '', PORT: String(port), HOST: '127.0.0.1',
        JWT_SECRET: 'test-only-isolated-loot-bridge-secret', INITIAL_ADMIN_EMAIL: 'admin@example.test',
        INITIAL_ADMIN_PASSWORD: 'temporary-test-password', PUBLIC_REGISTRATION_ENABLED: 'false',
        DOTENV_CONFIG_PATH: join(root, 'missing.env'),
      },
      stdio: 'ignore',
    });
    const origin = `http://127.0.0.1:${port}`;
    let ready = false;
    for (let attempt = 0; attempt < 100 && !ready && child.exitCode === null; attempt++) {
      try { ready = (await fetch(`${origin}/health`)).ok; } catch { await delay(100); }
    }
    assert.ok(ready, 'Disposable API did not become ready');
    const call = async (path: string, method: string, body: unknown, token?: string): Promise<unknown> => {
      const response = await fetch(`${origin}/api${path}`, {
        method, headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }),
          ...(token ? { authorization: `Bearer ${token}` } : {}) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      assert.ok(response.ok, `${path}: ${response.status} ${await response.clone().text()}`);
      return response.status === 204 ? undefined : await response.json() as unknown;
    };
    const { token } = LoginResponseSchema.parse(await call('/auth/login', 'POST', {
      email: 'admin@example.test', password: 'temporary-test-password',
    }));
    const now = Math.floor(Date.now() / 1000);
    const folder = join(root, 'WTF', 'Account', 'Test', 'SavedVariables');
    await mkdir(folder, { recursive: true });
    const file = join(folder, 'FlockSync.lua');
    const helper = join(folder, 'FlockSync_AppHelper.lua');
    await writeFile(file, `FlockSyncDB = {
      addonVersion = "test", exportedAt = ${now}, collectorGuild = { name = "Guild", realm = "Realm" },
      characters = {{ guid = "one", name = "One Person", realm = "Realm", classId = 1, level = 60,
        isActive = true, role = { primaryRole = "DPS", offSpecEnabled = false, updatedAt = ${now} },
        gear = { items = {}, updatedAt = ${now} }, lastSeenAt = ${now} }}
    }`);
    const team = RaidTeamSchema.parse(await call('/raids', 'POST', {
      teamType: 'RAID', name: 'Team', instanceName: 'Example', raidSize: 10, scheduledDay: 'MON',
      startTime: '20:00', endTime: '23:00', timezone: 'UTC', targetTanks: 1, targetHealers: 2, targetDps: 7,
      assignments: [], benchGuids: ['one'],
    }, token));
    const context = { apiBaseUrl: origin, token };
    const unbound = await syncFile(file, context);
    assert.equal(unbound.status, 'ERROR');
    assert.match(unbound.message, /raid plan binding needs administrator review/i);
    const unboundHelper = ServerReturnPayloadSchema.parse(luaToJs(parseLuaAssignment(await readFile(helper, 'utf8'), 'FlockSyncHelperDB')));
    assert.deepEqual(unboundHelper.raidOccurrenceSync, { status: 'UNAVAILABLE', reason: 'GUILD_IDENTITY_REQUIRED' });
    await call(`/raids/${team.id}/guild-binding`, 'POST', {
      expectedGuildName: 'Guild', reason: 'Reviewed existing raid plan',
    }, token);
    assert.equal((await syncFile(file, context)).status, 'SUCCESS');
    const raid = LootSessionDraftSchema.parse(await call('/loot/sessions', 'POST', {
      name: 'Raid', instanceName: 'Example', scheduledAt: 1800000000, tiers: [{ name: 'First', picks: 1 }],
    }, token));
    await call(`/loot/sessions/${raid.id}/raid-plan`, 'PUT', { raidTeamId: team.id, expectedRevision: null }, token);
    const pick = SoftReserveSchema.parse(await call(`/soft-reserves/sessions/${raid.id}`, 'POST', {
      characterGuid: 'one', tierName: 'First', itemId: 42,
    }, token));
    await call(`/loot-locks/${raid.id}/lock`, 'POST', { expectedRevision: 0, reason: 'Ready to lock' }, token);
    const sent = await syncFile(file, context);
    assert.match(sent.message, /1 locked loot raid/);
    const parseHelper = async () => ServerReturnPayloadSchema.parse(luaToJs(parseLuaAssignment(await readFile(helper, 'utf8'), 'FlockSyncHelperDB')));
    const dated = (await parseHelper()).raidOccurrenceSync;
    assert.equal(dated?.status, 'AVAILABLE');
    if (dated?.status !== 'AVAILABLE') assert.fail('Expected dated raid previews');
    assert.ok(dated.occurrences.some((occurrence) => occurrence.raidTeamId === team.id
      && occurrence.status === 'AVAILABLE' && occurrence.benchGuids.includes('one')));
    const first = (await parseHelper()).lootSync;
    assert.equal(first?.status, 'AVAILABLE');
    if (first?.status !== 'AVAILABLE') assert.fail('Expected locked raid');
    assert.equal(first.raids[0]?.snapshot.session.id, raid.id);
    const award = {
      id: 'controller:award:1', sessionId: raid.id, snapshotRevision: 1, reservationId: pick.id,
      reservationRevision: pick.revision, kind: 'SOFT', itemId: 42, recipientGuid: 'one',
      recipientName: 'One Person', controllerGuid: 'one', timestamp: now,
    };
    const source = await readFile(file, 'utf8');
    const pendingSource = source.replace('FlockSyncDB = {', `FlockSyncDB = {
      lootAwardQueues = { ["Guild"] = { {
        id = "${award.id}", sessionId = "${award.sessionId}", snapshotRevision = 1,
        reservationId = "${award.reservationId}", reservationRevision = ${award.reservationRevision},
        kind = "SOFT", itemId = 42, recipientGuid = "one", recipientName = "One Person",
        controllerGuid = "one", timestamp = ${now}
      } } },`);
    await writeFile(file, pendingSource);
    assert.equal((await syncFile(file, context)).status, 'SUCCESS');
    assert.deepEqual((await parseHelper()).lootAwardSync, { status: 'AVAILABLE', awards: [award] });
    assert.equal((await syncFile(file, context)).status, 'SUCCESS', 'Retry is idempotent');
    await writeFile(file, source);
    await call(`/loot-locks/${raid.id}/reopen`, 'POST', { expectedRevision: 1, reason: 'Reopen raid' }, token);
    assert.match((await syncFile(file, context)).message, /0 locked loot raid/);
    const next = (await parseHelper()).lootSync;
    assert.deepEqual(next, { status: 'AVAILABLE', raids: [] });
    await writeFile(file, pendingSource);
    await call('/admin/database/wipe', 'POST', undefined, token);
    const recovery = await syncFile(file, context);
    assert.equal(recovery.status, 'ERROR');
    assert.match(recovery.message, /pre-reset loot award.*remain saved for officer review/i);
    const resetHelper = await parseHelper();
    assert.ok(resetHelper.databaseResetAt && resetHelper.databaseResetAt >= now);
    assert.equal(await readFile(file, 'utf8'), pendingSource, 'Desktop must never remove pending awards');
  } finally {
    if (child && child.exitCode === null && child.signalCode === null) {
      const exited = once(child, 'exit');
      child.kill();
      await exited;
    }
    await rm(root, { recursive: true, force: true });
  }
});
