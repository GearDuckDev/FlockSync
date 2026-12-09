import assert from 'node:assert/strict';
import { test } from 'node:test';
import { searchForeverItems } from '../src/lib/foreverItems';

test('Forever item search uses the published dataset and validates search results', async () => {
  const original = globalThis.fetch;
  const urls: string[] = [];
  try {
    globalThis.fetch = async (input) => {
      const url = String(input);
      urls.push(url);
      if (url.endsWith('/manifest')) return new Response(JSON.stringify({
        defaultChannel: 'live', channels: { live: { datasets: { items: 'gamedata-1234' } } }
      }));
      return new Response(JSON.stringify({
        schemaVersion: 1, resource: 'items', data: [
          { id: 19019, name: 'Thunderfury' }, { id: 42, name: null }
        ]
      }));
    };
    assert.deepEqual(await searchForeverItems('thunder & fury'), [{ id: 19019, name: 'Thunderfury' }]);
    assert.match(urls[1] ?? '', /gamedata-1234\/enUS\/items\?query=thunder\+%26\+fury&limit=15/u);
    globalThis.fetch = async () => new Response('unavailable', { status: 503 });
    await assert.rejects(searchForeverItems('other'), /HTTP 503/u);
    globalThis.fetch = async () => new Response(JSON.stringify({
      schemaVersion: 1, resource: 'items', data: [{ id: 'bad', name: 'Invalid' }]
    }));
    await assert.rejects(searchForeverItems('other'));
  } finally {
    globalThis.fetch = original;
  }
});
