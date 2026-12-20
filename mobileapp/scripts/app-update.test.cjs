const assert = require('node:assert/strict');
const { test } = require('node:test');
const { ANDROID_UPDATE_URL, requiresAndroidUpdate } = require('../src/services/appUpdate.ts');

test('only installed builds below the released build code must update', async (t) => {
  const signal = new AbortController().signal;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, `${ANDROID_UPDATE_URL}/version`);
    assert.equal(options.signal, signal);
    return Response.json({ minimumBuild: 42 });
  });
  assert.equal(await requiresAndroidUpdate(41, signal), true);
  assert.equal(await requiresAndroidUpdate(42, signal), false);
  assert.equal(await requiresAndroidUpdate(43, signal), false);
});

test('a failed or invalid check never authorizes gameplay', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 503 }));
  const signal = new AbortController().signal;
  await assert.rejects(requiresAndroidUpdate(42, signal), /503/);
  globalThis.fetch.mock.mockImplementation(async () => Response.json({}));
  await assert.rejects(requiresAndroidUpdate(42, signal), /Invalid Android update policy/);
});
