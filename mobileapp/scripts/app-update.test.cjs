const assert = require('node:assert/strict');
const { test } = require('node:test');
const { ANDROID_UPDATE_URL, hasAndroidUpdate } = require('../src/services/appUpdate.ts');

test('only installed builds below the released build code see an update', async (t) => {
  const signal = new AbortController().signal;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, `${ANDROID_UPDATE_URL}/latest`);
    assert.equal(options.signal, signal);
    return Response.json({ latestBuild: 42 });
  });
  assert.equal(await hasAndroidUpdate(41, signal), true);
  assert.equal(await hasAndroidUpdate(42, signal), false);
  assert.equal(await hasAndroidUpdate(43, signal), false);
});

test('a release with no comparable build code does not trigger a banner', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ latestBuild: null }));
  assert.equal(await hasAndroidUpdate(42, new AbortController().signal), false);
});

test('reports failure rather than treating invalid or unavailable metadata as a newer release', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 503 }));
  const signal = new AbortController().signal;
  await assert.rejects(hasAndroidUpdate(42, signal), /503/);
  globalThis.fetch.mock.mockImplementation(async () => Response.json({ latestBuild: '43' }));
  await assert.rejects(hasAndroidUpdate(42, signal), /Invalid Android release build/);
});
