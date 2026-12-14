import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseFlockSyncLua } from '../src/main/luaParser';

const item = '{ slotId = 7, itemId = 100, itemLink = "item:100" }';
const expectedItem = { slotId: 7, itemId: 100, itemLink: 'item:100' };
const savedVariables = (items: string): string => `FlockSyncDB = {
  addonVersion = "test", exportedAt = 100,
  officerCharacter = "Tester (Realm)",
  characters = {
    ["Player-Test"] = {
      guid = "Player-Test", name = "Tester", realm = "Realm",
      classId = 1, level = 60, isActive = true, lastSeenAt = 100,
      role = { primaryRole = "DPS", offSpecEnabled = false, updatedAt = 100 },
      gear = { updatedAt = 100, ${items} },
    },
  },
}`;

for (const [name, items] of [
  ['positional', `{ ${item} }`],
  ['explicit numeric keys', `{ [1] = ${item} }`],
  ['sparse numeric keys', `{ [7] = ${item} }`],
] as const) {
  test(`SavedVariables gear survives parsing with ${name}`, () => {
    const result = parseFlockSyncLua(savedVariables(`items = ${items}`));
    assert.equal(result.ok, true);
    if (!result.ok) assert.fail(result.error);
    assert.deepEqual(result.payload.characters[0]?.gear.items, [expectedItem]);
    assert.deepEqual(result.payload.officerCharacter.gear.items, [expectedItem]);
  });
}

test('an explicitly empty gear table still represents unequipping all items', () => {
  const result = parseFlockSyncLua(savedVariables('items = {}'));
  assert.equal(result.ok, true);
  if (!result.ok) assert.fail(result.error);
  assert.deepEqual(result.payload.officerCharacter.gear.items, []);
});

test('per-character addon reports survive parsing and malformed reports fail validation', () => {
  const source = savedVariables('items = {}').replace(
    'classId = 1, level = 60, isActive = true, lastSeenAt = 100,',
    'classId = 1, level = 60, isActive = true, lastSeenAt = 100, addonVersion = { version = "1.6.0", updatedAt = 90 },',
  );
  const result = parseFlockSyncLua(source);
  assert.equal(result.ok, true);
  if (!result.ok) assert.fail(result.error);
  assert.deepEqual(result.payload.characters[0]?.addonVersion, { version: '1.6.0', updatedAt: 90 });
  assert.equal(parseFlockSyncLua(source.replace('updatedAt = 90', 'updatedAt = 101')).ok, false);
  assert.equal(parseFlockSyncLua(source.replace('version = "1.6.0"', 'version = "invalid"')).ok, false);
});

test('empty saved guild award queues do not block sync without a collector guild', () => {
  const source = savedVariables('items = {}').replace(
    'officerCharacter = "Tester (Realm)",',
    'officerCharacter = "Tester (Realm)", lootAwardQueues = { ["Guild"] = {} },',
  );
  const result = parseFlockSyncLua(source);
  assert.equal(result.ok, true);
  if (!result.ok) assert.fail(result.error);
  assert.equal(result.payload.lootAwards, undefined);
  assert.equal(result.payload.collectorGuild, undefined);
});

test('missing or malformed gear items fail validation instead of clearing saved gear', () => {
  for (const items of ['', 'items = false', 'items = "invalid"', 'items = { [1] = false }']) {
    const result = parseFlockSyncLua(savedVariables(items));
    assert.equal(result.ok, false, items);
    if (result.ok) assert.fail('Invalid gear must not be uploaded');
    assert.match(result.error, /Validation failed: .*gear.items/);
  }
});

test('completed local raid runs are validated and included in officer sync uploads', () => {
  const source = savedVariables('items = {}').replace(
    'officerCharacter = "Tester (Realm)",',
    `officerCharacter = "Tester (Realm)",
    collectorGuild = { name = "Guild", realm = "Realm" },
    raidHistoryCapture = { version = 2, sequence = 1, completed = {
      { id = "controller:100:1", kind = "MANUAL", guildName = "Guild",
        controllerGuid = "Player-Test", instanceName = "Example",
        startedAt = 100, endedAt = 200, resetAt = 0, status = "COMPLETED",
        rosterGuids = { "Player-Test" }, loot = {} },
    } },`
  );
  const result = parseFlockSyncLua(source);
  assert.equal(result.ok, true);
  if (!result.ok) assert.fail(result.error);
  assert.deepEqual(result.payload.raidHistory, { runs: [{
    clientId: 'controller:100:1', kind: 'MANUAL', controllerGuid: 'Player-Test',
    instanceName: 'Example', startedAt: 100, endedAt: 200,
    rosterGuids: ['Player-Test'], loot: [],
  }] });
});

test('pending raid runs from another guild or malformed local queues are retained and rejected', () => {
  const source = savedVariables('items = {}').replace(
    'officerCharacter = "Tester (Realm)",',
    `officerCharacter = "Tester (Realm)", collectorGuild = { name = "Other", realm = "Realm" },
    raidHistoryCapture = { version = 2, sequence = 1, completed = {
      { id = "controller:100:1", kind = "MANUAL", guildName = "Guild",
        controllerGuid = "Player-Test", instanceName = "Example",
        startedAt = 100, endedAt = 200, resetAt = 0, status = "COMPLETED",
        rosterGuids = { "Player-Test" }, loot = {} },
    } },`
  );
  const result = parseFlockSyncLua(source);
  assert.equal(result.ok, false);
  if (result.ok) assert.fail('A different guild must never receive this queued run');
  assert.match(result.error, /another or unknown guild/u);
});

test('kill-list private data and local shared drafts never enter desktop uploads', () => {
  const source = savedVariables('items = {}').replace('FlockSyncDB = {', `FlockSyncDB = {
    killListCharacters = {
      ["Player-Test"] = { enabled = true, entries = {
        ["secret"] = { name = "PRIVATE_ENEMY", note = "PRIVATE_NOTE",
          history = { "PRIVATE_HISTORY" }, lastSeenZone = "PRIVATE_ZONE" },
      } },
    },
    killListGuilds = { ["guild"] = { ["draft"] = { name = "LOCAL_DRAFT" } } },
  `);
  const result = parseFlockSyncLua(source);
  assert.equal(result.ok, true);
  if (!result.ok) assert.fail(result.error);
  const upload = JSON.stringify(result.payload);
  for (const value of ['killListCharacters', 'killListGuilds', 'PRIVATE_ENEMY',
    'PRIVATE_NOTE', 'PRIVATE_HISTORY', 'PRIVATE_ZONE', 'LOCAL_DRAFT']) {
    assert.equal(upload.includes(value), false, value);
  }
});
