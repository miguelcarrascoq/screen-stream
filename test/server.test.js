const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { WebSocket } = require('ws');
const { createApp, listen } = require('../src/signaling');

async function read(url, options) {
  return new Promise((resolve, reject) => {
    const req = http.request(url, options || {}, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => {
        resolve({
          status: res.statusCode,
          location: res.headers.location,
          body: Buffer.concat(chunks).toString('utf8'),
        });
      });
    });
    req.on('error', reject);
    req.end();
  });
}

async function withServer(fn) {
  const app = createApp({ token: 'test-token' });
  const port = await listen(app, 0, '127.0.0.1');
  try {
    await fn(port);
  } finally {
    await app.close();
  }
}

test('the default session code is six digits', async () => {
  const app = createApp();
  try {
    assert.match(app.token, /^\d{6}$/);
  } finally {
    await app.close();
  }
});

test('the viewer requires the session token and the player page is served', async () => {
  await withServer(async (port) => {
    const root = await read('http://127.0.0.1:' + port + '/');
    assert.equal(root.status, 200);
    assert.match(root.body, /Waiting for the screen/);
    assert.match(root.body, /i18n\.js/);
    assert.match(root.body, /<video/);
    const dictionary = await read('http://127.0.0.1:' + port + '/i18n.js');
    assert.equal(dictionary.status, 200);
    assert.match(dictionary.body, /Waiting for the screen/);

    const wrong = await read('http://127.0.0.1:' + port + '/v/other/');
    assert.equal(wrong.status, 404);

    const redirect = await read('http://127.0.0.1:' + port + '/v/test-token');
    assert.equal(redirect.status, 302);
    assert.equal(redirect.location, '/v/test-token/');

    const page = await read('http://127.0.0.1:' + port + '/v/test-token/');
    assert.equal(page.status, 200);
    assert.match(page.body, /Waiting for the screen/);
    assert.match(page.body, /<video/);
    const viewerDictionary = await read('http://127.0.0.1:' + port + '/v/test-token/i18n.js');
    assert.equal(viewerDictionary.status, 200);
    assert.match(viewerDictionary.body, /Waiting for the screen/);
  });
});

test('state-changing requests from another site are refused', async () => {
  await withServer(async (port) => {
    const blocked = await read('http://127.0.0.1:' + port + '/v/test-token/', {
      method: 'POST',
      headers: { 'Sec-Fetch-Site': 'cross-site' },
    });
    assert.equal(blocked.status, 403);

    const untagged = await read('http://127.0.0.1:' + port + '/v/test-token/', { method: 'POST' });
    assert.equal(untagged.status, 405);
  });
});

test('signaling relays the offer to the viewer and rejects a cross-site socket', async () => {
  await withServer(async (port) => {
    const url = 'ws://127.0.0.1:' + port + '/v/test-token/ws';
    const sender = new WebSocket(url);
    const viewer = new WebSocket(url);
    await Promise.all([opened(sender), opened(viewer)]);

    const readyPromise = onceMessage(sender, (message) => message.type === 'viewer-ready');
    const offerPromise = onceMessage(viewer, (message) => message.type === 'offer');
    sender.send(JSON.stringify({ type: 'join', role: 'sender' }));
    viewer.send(JSON.stringify({ type: 'join', role: 'viewer' }));
    const ready = await readyPromise;
    assert.equal(ready.type, 'viewer-ready');
    assert.equal(ready.unknown, true);
    assert.deepEqual(ready.codecs, []);

    sender.send(JSON.stringify({ type: 'offer', sdp: 'v=0' }));
    assert.equal((await offerPromise).sdp, 'v=0');

    const reported = onceMessage(sender, (message) => message.type === 'viewer-ready' && message.unknown === false);
    const blockedViewer = new WebSocket(url);
    await opened(blockedViewer);
    blockedViewer.send(JSON.stringify({
      type: 'join',
      role: 'viewer',
      codecs: [{ name: 'h264', profile: '42e01f' }, { name: 'vp8' }, { name: 'av1' }, { name: 'bogus' }],
    }));
    const report = await reported;
    assert.deepEqual(report.codecs, [{ name: 'h264', profile: '42e01f' }, { name: 'vp8' }]);
    assert.equal(report.error, '');

    const incompatible = onceMessage(blockedViewer, (message) => message.type === 'incompatible');
    sender.send(JSON.stringify({ type: 'incompatible', error: 'no-codec' }));
    assert.equal((await incompatible).error, 'no-codec');

    sender.close();
    viewer.close();
    blockedViewer.close();

    const blocked = new WebSocket(url, { headers: { 'Sec-Fetch-Site': 'cross-site' } });
    const error = await new Promise((resolve) => {
      blocked.on('unexpected-response', (_req, res) => resolve(res.statusCode));
      blocked.on('error', () => resolve('error'));
    });
    assert.equal(error, 403);
  });
});

function opened(socket) {
  return new Promise((resolve, reject) => {
    socket.once('open', resolve);
    socket.once('error', reject);
  });
}

function onceMessage(socket, predicate) {
  return new Promise((resolve) => {
    socket.on('message', (data) => {
      const message = JSON.parse(data.toString());
      if (predicate(message)) resolve(message);
    });
  });
}
