(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MirrorSdp = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  function linePt(line, kind) {
    var prefix = 'a=' + kind + ':';
    if (line.indexOf(prefix) !== 0) return null;
    var n = parseInt(line.slice(prefix.length), 10);
    return isNaN(n) ? null : n;
  }

  function splitSections(sdp) {
    var lines = sdp.replace(/\r\n/g, '\n').trim().split('\n');
    var sections = [];
    var current = [];
    for (var i = 0; i < lines.length; i++) {
      if (lines[i].indexOf('m=') === 0 && current.length) {
        sections.push(current);
        current = [];
      }
      current.push(lines[i]);
    }
    if (current.length) sections.push(current);
    return sections;
  }

  function modeRank(fmtp) {
    var mode = /packetization-mode=(\d+)/.exec(fmtp || '');
    if (mode && mode[1] === '1') return 0;
    return 1;
  }

  function profileRank(fmtp) {
    var match = /profile-level-id=([0-9a-fA-F]+)/.exec(fmtp || '');
    if (!match) return 50;
    var id = match[1].toLowerCase();
    if (id.indexOf('42e0') === 0) return 0;
    if (id.indexOf('4200') === 0) return 1;
    if (id.indexOf('4d00') === 0) return 2;
    if (id.indexOf('6400') === 0) return 3;
    return 10;
  }

  function withBitrate(fmtp, minKbps, startKbps, maxKbps) {
    var base = String(fmtp || '')
      .replace(/;?x-google-min-bitrate=\d+/g, '')
      .replace(/;?x-google-start-bitrate=\d+/g, '')
      .replace(/;?x-google-max-bitrate=\d+/g, '')
      .replace(/^;+/, '')
      .replace(/;+$/, '');
    var extra =
      'x-google-min-bitrate=' + minKbps +
      ';x-google-start-bitrate=' + startKbps +
      ';x-google-max-bitrate=' + maxKbps;
    return base ? base + ';' + extra : extra;
  }

  function mungeVideo(lines, options) {
    var rtpmap = {};
    var fmtp = {};
    var rtxFor = {};

    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      var mapPt = linePt(line, 'rtpmap');
      if (mapPt !== null) {
        var codec = line.split(' ')[1] || '';
        rtpmap[mapPt] = codec.split('/')[0].toLowerCase();
      }
      var fmtPt = linePt(line, 'fmtp');
      if (fmtPt !== null) {
        var value = line.slice(line.indexOf(' ') + 1);
        fmtp[fmtPt] = value;
        var apt = /(?:^|;)apt=(\d+)/.exec(value);
        if (apt) rtxFor[fmtPt] = parseInt(apt[1], 10);
      }
    }

    var h264 = [];
    for (var pt in rtpmap) {
      if (rtpmap[pt] === 'h264') h264.push(parseInt(pt, 10));
    }
    if (!h264.length) {
      throw new Error('La oferta no incluye H.264');
    }

    h264.sort(function (a, b) {
      var byProfile = profileRank(fmtp[a]) - profileRank(fmtp[b]);
      if (byProfile) return byProfile;
      return modeRank(fmtp[a]) - modeRank(fmtp[b]);
    });

    var kept = {};
    var ordered = [];
    for (var h = 0; h < h264.length; h++) {
      var videoPt = h264[h];
      kept[videoPt] = true;
      ordered.push(videoPt);
      for (var rtxPt in rtxFor) {
        var rtx = parseInt(rtxPt, 10);
        if (rtxFor[rtx] === videoPt && rtpmap[rtx] === 'rtx' && !kept[rtx]) {
          kept[rtx] = true;
          ordered.push(rtx);
        }
      }
    }

    var maxKbps = options.maxBitrateKbps || 4000;
    var minKbps = options.minBitrateKbps || Math.max(800, Math.round(maxKbps / 2));
    var startKbps = options.startBitrateKbps || maxKbps;

    var out = [];
    var sawDelay = false;
    for (var j = 0; j < lines.length; j++) {
      var current = lines[j];
      if (current.indexOf('m=') === 0) {
        var parts = current.split(' ');
        out.push(parts.slice(0, 3).join(' ') + ' ' + ordered.join(' '));
        continue;
      }
      var referenced = linePt(current, 'rtpmap');
      if (referenced === null) referenced = linePt(current, 'fmtp');
      if (referenced === null) referenced = linePt(current, 'rtcp-fb');
      if (referenced !== null && !kept[referenced]) continue;
      if (current.indexOf('a=playout-delay:') === 0) {
        sawDelay = true;
        out.push('a=playout-delay:0 0');
        continue;
      }
      if (linePt(current, 'fmtp') !== null && rtpmap[linePt(current, 'fmtp')] === 'h264') {
        var pt = linePt(current, 'fmtp');
        out.push('a=fmtp:' + pt + ' ' + withBitrate(fmtp[pt], minKbps, startKbps, maxKbps));
        continue;
      }
      out.push(current);
    }

    for (var k = 0; k < h264.length; k++) {
      if (fmtp[h264[k]] == null) {
        out.push('a=fmtp:' + h264[k] + ' ' + withBitrate('', minKbps, startKbps, maxKbps));
      }
    }
    // Chromium quita a=playout-delay al hacer setLocalDescription.
    // La extensión extmap y playoutDelayHint=0 en la tele son las que aplican.
    if (!sawDelay) out.push('a=playout-delay:0 0');
    return out;
  }

  function preferH264(sdp, options) {
    options = options || {};
    var sections = splitSections(sdp);
    var found = false;
    for (var i = 0; i < sections.length; i++) {
      if (sections[i][0].indexOf('m=video') === 0) {
        sections[i] = mungeVideo(sections[i], options);
        found = true;
      }
    }
    if (!found) throw new Error('La oferta no incluye video');
    return sections.map(function (lines) { return lines.join('\r\n'); }).join('\r\n') + '\r\n';
  }

  return { preferH264: preferH264 };
});
