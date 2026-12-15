const test = require('node:test');
const assert = require('node:assert/strict');
const { preferH264, preferVideo, chooseCodec } = require('../src/sdp');

const SAMPLE = [
  'v=0',
  'o=- 1 1 IN IP4 127.0.0.1',
  's=-',
  't=0 0',
  'a=group:BUNDLE 0 1',
  'm=video 9 UDP/TLS/RTP/SAVPF 96 97 98 99 100 101 102 103 104 105',
  'c=IN IP4 0.0.0.0',
  'a=mid:0',
  'a=sendonly',
  'a=rtcp-mux',
  'a=rtpmap:96 VP8/90000',
  'a=rtcp-fb:96 goog-remb',
  'a=rtcp-fb:96 nack pli',
  'a=rtpmap:97 rtx/90000',
  'a=fmtp:97 apt=96',
  'a=rtpmap:98 VP9/90000',
  'a=fmtp:98 profile-id=0',
  'a=rtpmap:99 rtx/90000',
  'a=fmtp:99 apt=98',
  'a=rtpmap:100 H264/90000',
  'a=rtcp-fb:100 ccm fir',
  'a=rtcp-fb:100 nack pli',
  'a=fmtp:100 level-asymmetry-allowed=1;packetization-mode=1;profile-level-id=640c1f',
  'a=rtpmap:101 rtx/90000',
  'a=fmtp:101 apt=100',
  'a=rtpmap:102 H264/90000',
  'a=rtcp-fb:102 ccm fir',
  'a=fmtp:102 level-asymmetry-allowed=1;packetization-mode=1;profile-level-id=42e01f',
  'a=rtpmap:103 rtx/90000',
  'a=fmtp:103 apt=102',
  'a=rtpmap:104 red/90000',
  'a=rtpmap:105 ulpfec/90000',
  'a=extmap:4 http://www.webrtc.org/experiments/rtp-hdrext/playout-delay',
  'm=audio 9 UDP/TLS/RTP/SAVPF 111',
  'a=mid:1',
  'a=rtpmap:111 opus/48000/2',
].join('\r\n') + '\r\n';

test('preferH264 keeps H.264 and its RTX, and drops the other video codecs', () => {
  const sdp = preferH264(SAMPLE, { maxBitrateKbps: 4000 });
  const video = sdp.split('m=audio')[0];
  assert.match(video, /^[\s\S]*m=video 9 UDP\/TLS\/RTP\/SAVPF 102 103 100 101\r\n/);
  assert.equal(video.includes('VP8'), false);
  assert.equal(video.includes('VP9'), false);
  assert.equal(video.includes('red/90000'), false);
  assert.equal(video.includes('ulpfec'), false);
  assert.match(video, /a=fmtp:102 [^ \r]*profile-level-id=42e01f;x-google-min-bitrate=2000;x-google-start-bitrate=4000;x-google-max-bitrate=4000/);
  assert.match(video, /a=playout-delay:0 0/);
  assert.match(video, /a=extmap:4 http:\/\/www\.webrtc\.org\/experiments\/rtp-hdrext\/playout-delay/);
  assert.match(sdp, /m=audio 9 UDP\/TLS\/RTP\/SAVPF 111/);
  assert.match(sdp, /a=rtpmap:111 opus\/48000\/2/);
});

test('preferH264 rejects an offer without H.264', () => {
  const vp8 = 'v=0\r\no=- 0 0 IN IP4 127.0.0.1\r\ns=-\r\nt=0 0\r\nm=video 9 UDP/TLS/RTP/SAVPF 96\r\na=rtpmap:96 VP8/90000\r\n';
  assert.throws(() => preferH264(vp8), /H\.264/);
});

test('packetization-mode 1 is listed before mode 0', () => {
  const sdp = [
    'v=0',
    'm=video 9 UDP/TLS/RTP/SAVPF 96 98',
    'a=rtpmap:96 H264/90000',
    'a=fmtp:96 packetization-mode=0;profile-level-id=42e01f',
    'a=rtpmap:98 H264/90000',
    'a=fmtp:98 packetization-mode=1;profile-level-id=42e01f',
  ].join('\r\n');
  assert.match(preferH264(sdp), /m=video 9 UDP\/TLS\/RTP\/SAVPF 98 96\r\n/);
});

test('preferH264 drops profiles the TV did not announce', () => {
  const sdp = preferH264(SAMPLE, { profiles: ['42e0'], maxBitrateKbps: 4000 });
  assert.match(sdp, /m=video 9 UDP\/TLS\/RTP\/SAVPF 102 103\r\n/);
  assert.equal(sdp.includes('profile-level-id=640c1f'), false);
});

test('preferVideo keeps VP8 and drops H.264', () => {
  const sdp = preferVideo(SAMPLE, { codec: 'vp8', maxBitrateKbps: 4000 });
  const video = sdp.split('m=audio')[0];
  assert.match(video, /m=video 9 UDP\/TLS\/RTP\/SAVPF 96 97\r\n/);
  assert.equal(video.includes('H264'), false);
  assert.match(video, /a=fmtp:96 x-google-min-bitrate=2000;x-google-start-bitrate=4000;x-google-max-bitrate=4000/);
  assert.match(video, /a=playout-delay:0 0/);
});

test('chooseCodec prefers a shared H.264 profile, then VP8, and reports a dead end', () => {
  const sender = [
    { name: 'h264', profile: '42e01f' },
    { name: 'h264', profile: '640c1f' },
    { name: 'vp8' },
  ];
  assert.deepEqual(
    chooseCodec([{ name: 'h264', profile: '42e01f' }, { name: 'vp8' }], sender),
    { codec: 'h264', profiles: ['42e0'] },
  );
  assert.deepEqual(
    chooseCodec([{ name: 'vp8' }], sender),
    { codec: 'vp8', warning: 'vp8-fallback' },
  );
  assert.deepEqual(
    chooseCodec([{ name: 'h264', profile: '640c1f' }], [{ name: 'h264', profile: '42e01f' }, { name: 'vp8' }]),
    { error: 'no-profile' },
  );
  assert.deepEqual(chooseCodec([], sender), { error: 'no-codec' });
  assert.deepEqual(chooseCodec(null, [{ name: 'h264', profile: '42e01f' }]), {
    codec: 'h264',
    warning: 'codecs-unknown',
  });
});

test('preferH264 adds an fmtp line when H.264 has none', () => {
  const bare = 'v=0\r\nm=video 9 UDP/TLS/RTP/SAVPF 102\r\na=rtpmap:102 H264/90000\r\n';
  const sdp = preferH264(bare, { maxBitrateKbps: 8000, minBitrateKbps: 4000, startBitrateKbps: 8000 });
  assert.match(sdp, /a=fmtp:102 x-google-min-bitrate=4000;x-google-start-bitrate=8000;x-google-max-bitrate=8000/);
});
