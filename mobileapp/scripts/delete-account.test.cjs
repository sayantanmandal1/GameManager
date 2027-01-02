const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

function loadAuth(fetchImpl) {
  const source = fs.readFileSync(path.join(__dirname, '../src/services/auth.ts'), 'utf8');
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  vm.runInNewContext(output, {
    exports,
    fetch: fetchImpl,
    AbortController,
    setTimeout,
    clearTimeout,
    require: (name) => {
      assert.equal(name, '../config');
      return { API_URL: 'https://api.example.test' };
    },
  });
  return exports;
}

test('deleteAccount sends an authenticated DELETE and maps outcomes', async () => {
  const calls = [];
  const statuses = [204, 409, 401];
  const auth = loadAuth(async (url, init) => {
    calls.push({ url, init });
    const status = statuses.shift();
    return { ok: status < 300, status };
  });

  assert.equal(await auth.deleteAccount('tok'), 'deleted');
  assert.equal(await auth.deleteAccount('tok'), 'in_game');
  assert.equal(await auth.deleteAccount('tok'), 'session_expired');
  assert.equal(calls[0].url, 'https://api.example.test/account');
  assert.equal(calls[0].init.method, 'DELETE');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer tok');
});

test('deleteAccount surfaces server failures', async () => {
  const auth = loadAuth(async () => ({ ok: false, status: 500 }));
  await assert.rejects(auth.deleteAccount('tok'), /Unable to delete your data/);
});
