import assert from 'node:assert/strict';
import test from 'node:test';
import { getPlayers } from '../lib/sleeper';

test('loads the NFL player catalog once per process without Next data caching', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  let requestOptions: RequestInit | undefined;
  globalThis.fetch = async (_input, init) => {
    calls += 1;
    requestOptions = init;
    return new Response(JSON.stringify({ 'player-1': { player_id: 'player-1' } }), {
      headers: { 'Content-Type': 'application/json' },
    });
  };

  try {
    const firstRequest = getPlayers();
    const secondRequest = getPlayers();
    assert.strictEqual(firstRequest, secondRequest);

    const [first, second] = await Promise.all([firstRequest, secondRequest]);
    assert.equal(calls, 1);
    assert.deepEqual(requestOptions, { cache: 'no-store' });
    assert.strictEqual(first, second);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
