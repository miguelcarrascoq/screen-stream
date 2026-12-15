const test = require('node:test');
const assert = require('node:assert/strict');
const { presentableSources, pickSource } = require('../src/sources');

const MIXED = [
  { id: 'screen:0:0', name: 'Screen 1' },
  { id: 'window:42:0', name: 'Espejo' },
  { id: 'window:7:0', name: 'Dock' },
  { id: 'window:8:0', name: 'Centro de control' },
  { id: 'window:9:0', name: 'Item-3' },
  { id: 'window:11:0', name: '   ' },
  { id: 'window:12:0', name: 'Program Manager' },
  { id: 'window:13:0', name: 'Windows Input Experience' },
  { id: 'window:14:0', name: 'Microsoft Text Input Application' },
  { id: 'window:15:0', name: 'Keynote' },
  { id: 'window:16:0', name: 'Figma' },
];

test('windows omit the app itself and system chrome on macOS and Windows', () => {
  const windows = presentableSources(MIXED, { kind: 'window', ownIds: ['window:42:1'] });
  assert.deepEqual(windows.map((source) => source.name), ['Keynote', 'Figma']);
});

test('a screen list does not include windows', () => {
  const screens = presentableSources(MIXED, { kind: 'screen', ownIds: ['window:42:1'] });
  assert.deepEqual(screens.map((source) => source.id), ['screen:0:0']);
});

test('a missing window is not replaced by the desktop', () => {
  assert.equal(pickSource(MIXED, 'window:99:0'), null);
  assert.equal(pickSource(MIXED, 'not-an-id'), null);
  assert.equal(pickSource(MIXED, 'window:15:0').name, 'Keynote');
  assert.equal(pickSource(MIXED, 'screen:0:0').id, 'screen:0:0');
});
