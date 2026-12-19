import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGameBrowser } from '../engine/core/GameLoader.js';

test('browser loading retries a temporary Snowbound discoveries outage', async t => {
  const requests = [];
  const base = 'games/snowbound/';
  const discoveries = { discoveries: [{ id: 'test-discovery' }] };
  t.mock.method(globalThis, 'fetch', async (path, options) => {
    requests.push([path, options?.cache]);
    if (path === base + 'game.json') {
      return Response.json({ id: 'snowbound', definitions: { discoveries: './discoveries.json' } });
    }
    assert.equal(path, base + 'discoveries.json');
    return options?.cache === 'reload' ? Response.json(discoveries) : new Response(null, { status: 503 });
  });
  const { bundle } = await loadGameBrowser(base);
  assert.deepEqual(bundle.discoveries, discoveries);
  assert.deepEqual(requests, [
    [base + 'game.json', undefined],
    [base + 'discoveries.json', undefined],
    [base + 'discoveries.json', 'reload'],
  ]);
});
