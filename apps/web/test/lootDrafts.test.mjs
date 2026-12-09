import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { transformWithOxc } from 'vite';

const draftUrl = new URL('../src/lib/lootDraft.ts', import.meta.url);
const timezoneUrl = new URL('../src/lib/timezone.ts', import.meta.url);
const formUrl = new URL('../src/components/loot/LootDraftForm.tsx', import.meta.url);
const navUrl = new URL('../src/components/DashboardNav.tsx', import.meta.url);
const optionsUrl = new URL('../src/components/loot/HardReserveCharacterOptions.tsx', import.meta.url);
const selectUrl = new URL('../src/components/TimezoneSelect.tsx', import.meta.url);
const transformed = new Map(await Promise.all([draftUrl, formUrl, navUrl, timezoneUrl, optionsUrl, selectUrl].map(async (url) =>
  [url.href, (await transformWithOxc(readFileSync(url, 'utf8'), url.pathname, { jsx: { runtime: 'automatic' } })).code])));
const hook = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === '../../lib/lootDraft') return { url: draftUrl.href, shortCircuit: true };
    if (specifier === './timezone') return { url: timezoneUrl.href, shortCircuit: true };
    if (specifier === '../../TimezoneContext') return { url: 'test:timezone-context', shortCircuit: true };
    return next(specifier, context);
  },
  load(input, context, next) {
    if (input === 'test:timezone-context') return { format: 'module', shortCircuit: true, source: "export const useTimezone = () => ({ timezone: 'UTC' });" };
    return transformed.has(input) ? { format: 'module', shortCircuit: true, source: transformed.get(input) } : next(input, context);
  }
});
const { newLootDraft, editLootDraft, parseLootDraft } = await import(draftUrl.href);
const { LootDraftForm } = await import(formUrl.href);
const { TABS } = await import(navUrl.href);
const { HardReserveCharacterOptions } = await import(optionsUrl.href);
const { TimezoneSelect } = await import(selectUrl.href);
hook.deregister();

test('hard reserve options put alphabetized raid and bench characters before other characters', () => {
  const person = (guid, name) => ({ guid, name, realm: 'Realm' });
  const roster = [person('z', 'Zara'), person('b', 'ben'), person('a', 'Alice'), person('o', 'Aaron')];
  const props = { roster, plan: { assignments: [{ characterGuid: 'z' }], benchGuids: ['b'] } };
  const html = renderToStaticMarkup(createElement('select', null, createElement(HardReserveCharacterOptions, props)));
  assert.ok(html.indexOf('ben (Realm)') < html.indexOf('Zara (Realm)'));
  assert.ok(html.indexOf('Zara (Realm)') < html.indexOf('Aaron (Realm)'));
  assert.ok(html.indexOf('Aaron (Realm)') < html.indexOf('Alice (Realm)'));
  assert.match(html, /<option disabled="">-+<\/option>/);
  assert.match(html, /optgroup label="Raid roster \(including bench\)"/);
  assert.deepEqual(roster.map((person) => person.guid), ['z', 'b', 'a', 'o']);
  const noPlan = renderToStaticMarkup(createElement(HardReserveCharacterOptions, { roster, plan: null }));
  assert.ok(noPlan.indexOf('Aaron (Realm)') < noPlan.indexOf('Alice (Realm)'));
  assert.doesNotMatch(noPlan, /<option disabled/);
});

test('time zone selector is a dropdown that preserves saved aliases and uncommon zones', () => {
  const html = renderToStaticMarkup(createElement(TimezoneSelect, { value: 'EST', onChange: () => {} }));
  assert.match(html, /^<select/);
  assert.match(html, /<option value="EST" selected="">EST<\/option>/);
  assert.match(html, /value="Asia\/Kat(?:h)?mandu"/);
  assert.doesNotMatch(html, /<input|<datalist/);
});

test('new drafts start with the approved 1/2/2 tiers and UTC scheduling', () => {
  const draft = newLootDraft();
  assert.deepEqual(draft.tiers.map((tier) => tier.picks), ['1', '2', '2']);
  const parsed = parseLootDraft({ ...draft, name: ' Raid ', instanceName: ' Example ', scheduledUtc: '2026-12-06T15:22:30' });
  assert.equal(parsed.name, 'Raid');
  assert.equal(parsed.instanceName, 'Example');
  assert.equal(parsed.scheduledAt, Date.parse('2026-12-06T15:22:30Z') / 1000);
  const edited = editLootDraft({ ...parsed, id: 'd', status: 'DRAFT', revision: 1, createdBy: 'o', createdAt: 1, updatedAt: 1 });
  assert.equal(edited.scheduledUtc, '2026-12-06T15:22:30');
  assert.equal(parseLootDraft(edited).scheduledAt, parsed.scheduledAt);
});

test('draft form rejects invalid dates, names, duplicate tiers and pick counts', () => {
  const valid = { ...newLootDraft(), name: 'Raid', instanceName: 'Instance', scheduledUtc: '2026-12-06T15:22' };
  for (const change of [
    { scheduledUtc: '' }, { scheduledUtc: '2026-02-31T15:22' }, { name: ' ' },
    { tiers: [{ name: 'A', picks: '0' }] }, { tiers: [{ name: 'A', picks: '' }] },
    { tiers: [{ name: 'A', picks: '1' }, { name: ' a ', picks: '2' }] },
  ]) assert.throws(() => parseLootDraft({ ...valid, ...change }));
});

test('draft dates use the account zone and reject ambiguous or missing clock-change times', () => {
  const valid = { ...newLootDraft(), name: 'Raid', instanceName: 'Instance', scheduledUtc: '2026-07-12T20:30' };
  assert.equal(parseLootDraft(valid, 'America/New_York').scheduledAt, Date.parse('2026-07-13T00:30:00Z') / 1000);
  assert.throws(() => parseLootDraft({ ...valid, scheduledUtc: '2026-03-08T02:30' }, 'America/New_York'), /does not exist/);
  assert.throws(() => parseLootDraft({ ...valid, scheduledUtc: '2026-11-01T01:30' }, 'America/New_York'), /occurs twice/);
});

test('officer-only draft form shows draft restrictions and edit reason', () => {
  assert.equal(TABS.find((tab) => tab.id === 'lootDrafts')?.access, 'officer');
  const props = { saving: false, onDirty: () => {}, onSave: async () => {} };
  const html = renderToStaticMarkup(createElement(LootDraftForm, { ...props, session: null }));
  assert.match(html, /Raid date and time \(UTC\)/);
  assert.match(html, /First choice/);
  assert.match(html, /Second choice/);
  assert.match(html, /Third choice/);
  const session = {
    id: 'session', name: 'Raid', instanceName: 'Instance', scheduledAt: 1800000000,
    tiers: [{ name: 'Tier', picks: 1 }], status: 'DRAFT', revision: 2, createdBy: 'officer', createdAt: 1, updatedAt: 2
  };
  const editing = renderToStaticMarkup(createElement(LootDraftForm, { ...props, session }));
  assert.match(editing, /revision 2/);
  assert.match(editing, /Reason for changes/);
});
