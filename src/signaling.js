const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const SDP_FILE = path.join(__dirname, 'sdp.js');

const FILES = {
  '/': { file: path.join(PUBLIC_DIR, 'viewer.html'), type: 'text/html; charset=utf-8' },
  '/viewer.js': { file: path.join(PUBLIC_DIR, 'viewer.js'), type: 'text/javascript; charset=utf-8' },
  '/sdp.js': { file: SDP_FILE, type: 'text/javascript; charset=utf-8' },
  '/control': { file: path.join(PUBLIC_DIR, 'sender.html'), type: 'text/html; charset=utf-8' },
  '/sender.js': { file: path.join(PUBLIC_DIR, 'sender.js'), type: 'text/javascript; charset=utf-8' },
  '/i18n.js': { file: path.join(PUBLIC_DIR, 'i18n.js'), type: 'text/javascript; charset=utf-8' },
};

function blockedCrossSite(req) {
  const site = req.headers['sec-fetch-site'];
  if (!site) return false;
  const value = String(site).toLowerCase();
  return value !== 'same-origin' && value !== 'none';
}

function sendFile(res, file, type) {
  fs.readFile(file, (error, body) => {
    if (error) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end('not found');
      return;
    }
    res.writeHead(200, {
      'Content-Type': type,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy':
        "default-src 'self'; connect-src 'self' ws: wss:; media-src 'self' blob:; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'",
    });
    res.end(body);
  });
}

function sendText(res, status, body) {
  res.writeHead(status, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(body);
}

function sessionCode() {
  return String(crypto.randomInt(0, 1000000)).padStart(6, '0');
}

function createApp(options) {
  const opts = options || {};
  const token = opts.token || sessionCode();
  const peers = { sender: null, viewer: null };
  let viewerReport = { codecs: [], unknown: true, error: '' };

  function sanitizeCodecs(value) {
    if (!Array.isArray(value)) return [];
    const out = [];
    for (const item of value.slice(0, 16)) {
      if (!item || typeof item !== 'object') continue;
      const name = item.name === 'vp8' ? 'vp8' : item.name === 'h264' ? 'h264' : '';
      if (!name) continue;
      const entry = { name };
      if (name === 'h264' && typeof item.profile === 'string' && /^[0-9a-f]{4,8}$/i.test(item.profile)) {
        entry.profile = item.profile.toLowerCase();
      }
      out.push(entry);
    }
    return out;
  }

  function sanitizeError(value) {
    if (value === 'no-webrtc' || value === 'no-codec' || value === 'no-profile') return value;
    return '';
  }

  function viewerReady() {
    return {
      type: 'viewer-ready',
      codecs: viewerReport.codecs,
      unknown: viewerReport.unknown,
      error: viewerReport.error,
    };
  }

  function send(ws, message) {
    if (ws && ws.readyState === 1) ws.send(JSON.stringify(message));
  }

  const server = http.createServer((req, res) => {
    const method = req.method || 'GET';
    if (method !== 'GET' && method !== 'HEAD') {
      if (blockedCrossSite(req)) {
        sendText(res, 403, 'cross-site');
        return;
      }
      sendText(res, 405, 'method');
      return;
    }

    let url;
    try {
      url = new URL(req.url, 'http://127.0.0.1');
    } catch (error) {
      sendText(res, 400, 'bad request');
      return;
    }

    if (url.pathname === '/' || url.pathname === '/index.html' || url.pathname === '/viewer.js' || url.pathname === '/sdp.js' || url.pathname === '/i18n.js') {
      const asset = url.pathname === '/viewer.js'
        ? FILES['/viewer.js']
        : url.pathname === '/sdp.js'
          ? FILES['/sdp.js']
          : url.pathname === '/i18n.js'
            ? FILES['/i18n.js']
            : FILES['/'];
      if (method === 'HEAD') {
        res.writeHead(200, { 'Content-Type': asset.type, 'Cache-Control': 'no-store' });
        res.end();
        return;
      }
      sendFile(res, asset.file, asset.type);
      return;
    }

    const match = url.pathname.match(/^\/v\/([^/]+)(\/.*)?$/);
    if (!match || match[1] !== token) {
      sendText(res, 404, 'not found');
      return;
    }

    const rest = match[2] || '';
    if (rest === '') {
      res.writeHead(302, {
        Location: '/v/' + token + '/',
        'Cache-Control': 'no-store',
      });
      res.end();
      return;
    }

    const asset = FILES[rest];
    if (!asset) {
      sendText(res, 404, 'not found');
      return;
    }
    if (method === 'HEAD') {
      res.writeHead(200, { 'Content-Type': asset.type, 'Cache-Control': 'no-store' });
      res.end();
      return;
    }
    sendFile(res, asset.file, asset.type);
  });

  const wss = new WebSocketServer({ noServer: true, perMessageDeflate: false });

  server.on('upgrade', (req, socket, head) => {
    let url;
    try {
      url = new URL(req.url, 'http://127.0.0.1');
    } catch (error) {
      socket.destroy();
      return;
    }
    const match = url.pathname.match(/^\/v\/([^/]+)\/ws$/);
    if (!match || match[1] !== token) {
      socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }
    if (blockedCrossSite(req)) {
      socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  });

  wss.on('connection', (ws) => {
    let role = null;

    ws.on('message', (data) => {
      let message;
      try {
        message = JSON.parse(data.toString());
      } catch (error) {
        return;
      }
      if (!message || typeof message.type !== 'string') return;

      if (message.type === 'join') {
        if (message.role === 'sender') {
          if (peers.sender && peers.sender !== ws) {
            send(peers.sender, { type: 'replaced' });
            peers.sender.close();
          }
          peers.sender = ws;
          role = 'sender';
          console.log('Sender connected');
          if (peers.viewer && peers.viewer.readyState === 1) send(ws, viewerReady());
        } else if (message.role === 'viewer') {
          if (peers.viewer && peers.viewer !== ws) {
            send(peers.viewer, { type: 'replaced' });
            peers.viewer.close();
          }
          peers.viewer = ws;
          role = 'viewer';
          const error = sanitizeError(message.error);
          const hasCodecs = Array.isArray(message.codecs);
          viewerReport = {
            codecs: error ? [] : (hasCodecs ? sanitizeCodecs(message.codecs) : []),
            unknown: error ? false : (!hasCodecs || message.unknown === true),
            error,
          };
          console.log('Viewer connected');
          if (peers.sender && peers.sender.readyState === 1) send(peers.sender, viewerReady());
        }
        return;
      }

      if (role !== 'sender' && role !== 'viewer') return;
      const target = role === 'sender' ? peers.viewer : peers.sender;
      if (message.type === 'offer' || message.type === 'answer' || message.type === 'ice' || message.type === 'bye' || message.type === 'incompatible') {
        send(target, message);
      }
    });

    ws.on('close', () => {
      if (role === 'sender' && peers.sender === ws) {
        peers.sender = null;
        console.log('Sender disconnected');
        send(peers.viewer, { type: 'bye' });
      }
      if (role === 'viewer' && peers.viewer === ws) {
        peers.viewer = null;
        viewerReport = { codecs: [], unknown: true, error: '' };
        console.log('Viewer disconnected');
        send(peers.sender, { type: 'viewer-left' });
      }
    });
  });

  function close() {
    for (const client of wss.clients) client.close();
    return new Promise((resolve) => server.close(() => resolve()));
  }

  return { server, wss, token, close };
}

function listen(app, port, host) {
  const bindHost = host || '0.0.0.0';
  return new Promise((resolve, reject) => {
    const onError = (error) => {
      app.server.off('listening', onListening);
      reject(error);
    };
    const onListening = () => {
      app.server.off('error', onError);
      const address = app.server.address();
      resolve(typeof address === 'object' && address ? address.port : port);
    };
    app.server.once('error', onError);
    app.server.once('listening', onListening);
    app.server.listen(port, bindHost);
  });
}

module.exports = { createApp, listen, blockedCrossSite };
