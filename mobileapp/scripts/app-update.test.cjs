const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');
const { ANDROID_UPDATE_URL, allowsDirectApkUpdates, hasAndroidUpdate } = require('../src/services/appUpdate.ts');

test('only explicitly configured direct distributions enable APK updates', () => {
  assert.equal(allowsDirectApkUpdates('direct'), true);
  assert.equal(allowsDirectApkUpdates('play'), false);
  assert.equal(allowsDirectApkUpdates(undefined), false);
  assert.equal(allowsDirectApkUpdates('DIRECT'), false);
});

test('Play and default Android builds do not check for external APK updates', () => {
  const source = fs.readFileSync(path.join(__dirname, '../src/components/AndroidUpdateBanner.tsx'), 'utf8');
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  for (const [distribution, expected] of [[undefined, 0], ['play', 0], ['direct', 1]]) {
    let checks = 0;
    let cleanup;
    const exports = {};
    const mocks = {
      'expo-application': { nativeBuildVersion: '42' },
      react: { useState: () => [false, () => {}], useEffect: (effect) => { cleanup = effect(); } },
      'react/jsx-runtime': {},
      'react-native': {
        Platform: { OS: 'android' },
        AppState: { addEventListener: () => ({ remove() {} }) },
        StyleSheet: { create: (styles) => styles },
      },
      '../services/appUpdate': {
        ANDROID_UPDATE_URL, allowsDirectApkUpdates,
        hasAndroidUpdate: async () => { checks++; return false; },
      },
      '../theme': { colors: {} },
    };
    vm.runInNewContext(output, {
      exports, __DEV__: false, process: { env: { EXPO_PUBLIC_ANDROID_DISTRIBUTION: distribution } },
      AbortController, setTimeout: () => 1, clearTimeout() {}, setInterval: () => 1, clearInterval() {},
      require: (name) => {
        assert(name in mocks, `Unexpected banner dependency: ${name}`);
        return mocks[name];
      },
    });
    exports.AndroidUpdateBanner();
    assert.equal(checks, expected, `distribution: ${distribution}`);
    cleanup?.();
  }
});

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
