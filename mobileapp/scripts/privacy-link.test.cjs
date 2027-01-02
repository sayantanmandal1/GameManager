const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');
const { WEB_URL } = require('../src/config.ts');

function renderPrivacyLink(openURL, alert) {
  const mocks = {
    'react/jsx-runtime': { jsx: (type, props) => ({ type, props }) },
    'react-native': {
      Alert: { alert },
      Linking: { openURL },
      Pressable: 'Pressable',
      Text: 'Text',
      StyleSheet: { create: (styles) => styles },
    },
    '../config': { WEB_URL },
    '../theme': { colors: {} },
  };
  const source = fs.readFileSync(path.join(__dirname, '../src/components/PrivacyLink.tsx'), 'utf8');
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const exports = {};
  vm.runInNewContext(output, {
    exports,
    require: (name) => {
      assert(name in mocks, `Unexpected privacy link dependency: ${name}`);
      return mocks[name];
    },
  });
  return exports.PrivacyLink();
}

test('privacy link opens the HTTPS policy and reports failures', async () => {
  let url;
  let shown;
  const link = renderPrivacyLink((value) => {
    url = value;
    return Promise.reject(new Error('unavailable'));
  }, (title) => { shown = title; });
  assert.equal(link.props.accessibilityRole, 'link');
  link.props.onPress();
  await Promise.resolve();
  assert.equal(url, `${WEB_URL}/privacy`);
  assert.equal(shown, 'Could not open privacy information');
});
