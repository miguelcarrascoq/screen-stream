const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { detectLocale, resolveLocale, createTranslator } = require('../public/i18n');

test('Spanish locales are detected and everything else stays English', () => {
  assert.equal(detectLocale('es'), 'es');
  assert.equal(detectLocale('es-CL'), 'es');
  assert.equal(detectLocale('es-419'), 'es');
  assert.equal(detectLocale('ES_cl'), 'es');
  assert.equal(detectLocale('en-US'), 'en');
  assert.equal(detectLocale('fr-FR'), 'en');
  assert.equal(detectLocale(''), 'en');
});

test('a saved choice wins over detection', () => {
  assert.equal(resolveLocale('en-US', 'es'), 'es');
  assert.equal(resolveLocale('es-CL', 'en'), 'en');
  assert.equal(resolveLocale('es-419', ''), 'es');
  assert.equal(resolveLocale('fr-FR', null), 'en');
  assert.equal(resolveLocale('en-US', 'fr'), 'en');
});

test('compatibility messages exist in English and Spanish', () => {
  const keys = [
    'viewerNoWebrtc',
    'viewerNoCodec',
    'viewerProfile',
    'viewerVp8',
    'viewerCodecsUnknown',
    'statusTvNoWebrtc',
    'statusTvNoCodec',
    'statusTvProfile',
    'statusTvVp8',
    'statusTvCodecsUnknown',
  ];
  const en = createTranslator('en');
  const es = createTranslator('es');
  for (const key of keys) {
    assert.notEqual(en(key), key);
    assert.notEqual(es(key), key);
    assert.notEqual(en(key), es(key));
  }
  const source = fs.readFileSync(path.join(__dirname, '../public/i18n.js'), 'utf8');
  assert.equal(source.toLowerCase().includes('qm43'), false);
});

test('each locale reads its own strings and unknown locales fall back to English', () => {
  assert.equal(createTranslator('es')('viewerWaiting'), 'Esperando la pantalla');
  assert.equal(createTranslator('en')('viewerWaiting'), 'Waiting for the screen');
  assert.equal(createTranslator('fr')('viewerWaiting'), 'Waiting for the screen');
  assert.match(createTranslator('es')('hideControl', { shortcut: 'Ctrl+Shift+M' }), /Ctrl\+Shift\+M/);
});
