const test = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { createApp, listen } = require('../src/signaling');

test('a canvas stream reaches the viewer through the signaling server', { timeout: 60000 }, async () => {
  const app = createApp({ token: 'loop' });
  const port = await listen(app, 0, '127.0.0.1');
  const browser = await chromium.launch({
    headless: true,
    args: [
      '--disable-features=WebRtcHideLocalIpsWithMdns',
      '--autoplay-policy=no-user-gesture-required',
    ],
  });

  try {
    const viewer = await browser.newPage();
    const sender = await browser.newPage();
    await viewer.goto('http://127.0.0.1:' + port + '/v/loop/', { waitUntil: 'domcontentloaded' });
    await sender.goto('http://127.0.0.1:' + port + '/v/loop/control', { waitUntil: 'domcontentloaded' });

    const hasH264 = await sender.evaluate(() => {
      if (!window.RTCRtpSender || !RTCRtpSender.getCapabilities) return false;
      return RTCRtpSender.getCapabilities('video').codecs.some(function (codec) {
        return codec.mimeType.toLowerCase() === 'video/h264';
      });
    });

    await sender.evaluate(async (allowAnyCodec) => {
      const canvas = document.createElement('canvas');
      canvas.width = 320;
      canvas.height = 180;
      document.body.appendChild(canvas);
      const context = canvas.getContext('2d');
      let tick = 0;
      setInterval(function () {
        tick += 1;
        context.fillStyle = tick % 2 ? '#143044' : '#d7e26a';
        context.fillRect(0, 0, 320, 180);
        context.fillStyle = '#fff';
        context.font = '40px sans-serif';
        context.fillText(String(tick), 24, 100);
      }, 50);
      const stream = canvas.captureStream(30);
      const senderPeer = MirrorSender.createSender({
        wsUrl: 'ws://' + location.host + '/v/loop/ws',
        preset: MirrorSender.PRESETS.fluido,
        allowAnyCodec: allowAnyCodec,
        getStream: async function () { return stream; },
      });
      window.__sender = senderPeer;
      await senderPeer.start();
    }, !hasH264);

    await viewer.waitForFunction(() => {
      const video = document.querySelector('video');
      return video && video.videoWidth > 0;
    }, null, { timeout: 20000 });

    const width = await viewer.evaluate(() => document.querySelector('video').videoWidth);
    assert.ok(width > 0);

    if (hasH264) {
      const sdp = await sender.evaluate(() => window.__sender.localSdp());
      assert.match(sdp, /H264\/90000/);
      assert.equal(sdp.includes('VP8'), false);
      assert.match(sdp, /x-google-max-bitrate=4000/);
      assert.match(sdp, /rtp-hdrext\/playout-delay/);
      assert.match(sdp, /a=sendonly/);
    }

    const hint = await viewer.evaluate(() => {
      const video = document.querySelector('video');
      return video && video.srcObject ? 'playing' : 'empty';
    });
    assert.equal(hint, 'playing');
  } finally {
    await browser.close();
    await app.close();
  }
});
