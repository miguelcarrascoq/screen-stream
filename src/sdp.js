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

  function profilePrefix(fmtp) {
    var match = /profile-level-id=([0-9a-fA-F]+)/.exec(fmtp || '');
    if (!match) return '';
    return match[1].toLowerCase().slice(0, 4);
  }

  function profileAllowed(fmtp, profiles) {
    var prefix = profilePrefix(fmtp);
    if (!prefix) return false;
    for (var i = 0; i < profiles.length; i++) {
      if (String(profiles[i]).toLowerCase().slice(0, 4) === prefix) return true;
    }
    return false;
  }

  function mungeVideo(lines, options) {
    var rtpmap = {};
    var fmtp = {};
    var rtxFor = {};
    var codecName = options.codec === 'vp8' ? 'vp8' : 'h264';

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

    var selected = [];
    for (var pt in rtpmap) {
      if (rtpmap[pt] !== codecName) continue;
      if (codecName === 'h264' && options.profiles && options.profiles.length && !profileAllowed(fmtp[pt], options.profiles)) continue;
      selected.push(parseInt(pt, 10));
    }
    if (!selected.length) {
      throw new Error(codecName === 'vp8' ? 'La oferta no incluye VP8' : 'La oferta no incluye H.264');
    }

    if (codecName === 'h264') {
      selected.sort(function (a, b) {
        var byProfile = profileRank(fmtp[a]) - profileRank(fmtp[b]);
        if (byProfile) return byProfile;
        return modeRank(fmtp[a]) - modeRank(fmtp[b]);
      });
    }

    var kept = {};
    var ordered = [];
    for (var h = 0; h < selected.length; h++) {
      var videoPt = selected[h];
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
      if (linePt(current, 'fmtp') !== null && rtpmap[linePt(current, 'fmtp')] === codecName) {
        var pt = linePt(current, 'fmtp');
        out.push('a=fmtp:' + pt + ' ' + withBitrate(fmtp[pt], minKbps, startKbps, maxKbps));
        continue;
      }
      out.push(current);
    }

    for (var k = 0; k < selected.length; k++) {
      if (fmtp[selected[k]] == null) {
        out.push('a=fmtp:' + selected[k] + ' ' + withBitrate('', minKbps, startKbps, maxKbps));
      }
    }
    // Chromium quita a=playout-delay al hacer setLocalDescription.
    // La extensión extmap y playoutDelayHint=0 en la tele son las que aplican.
    if (!sawDelay) out.push('a=playout-delay:0 0');
    return out;
  }

  function preferVideo(sdp, options) {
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

  function preferH264(sdp, options) {
    var next = {};
    var source = options || {};
    for (var key in source) next[key] = source[key];
    next.codec = 'h264';
    return preferVideo(sdp, next);
  }

  function codecNameOf(entry) {
    return entry && (entry.name === 'h264' || entry.name === 'vp8') ? entry.name : '';
  }

  function namesOf(list) {
    var names = [];
    for (var i = 0; i < list.length; i++) {
      var name = codecNameOf(list[i]);
      if (name && names.indexOf(name) === -1) names.push(name);
    }
    return names;
  }

  function prefixesOf(list, name) {
    var prefixes = [];
    for (var i = 0; i < list.length; i++) {
      if (codecNameOf(list[i]) !== name || !list[i].profile) continue;
      var prefix = String(list[i].profile).toLowerCase().replace(/[^0-9a-f]/g, '').slice(0, 4);
      if (prefix.length === 4 && prefixes.indexOf(prefix) === -1) prefixes.push(prefix);
    }
    return prefixes;
  }

  function chooseCodec(receiver, sender) {
    var senderList = Array.isArray(sender) ? sender : [{ name: 'h264' }, { name: 'vp8' }];
    var senderNames = namesOf(senderList);
    if (!Array.isArray(receiver)) {
      if (senderNames.indexOf('h264') !== -1) return { codec: 'h264', warning: 'codecs-unknown' };
      if (senderNames.indexOf('vp8') !== -1) return { codec: 'vp8', warning: 'codecs-unknown' };
      return { error: 'no-codec' };
    }
    var receiverNames = namesOf(receiver);
    if (receiverNames.indexOf('h264') !== -1 && senderNames.indexOf('h264') !== -1) {
      var recvProfiles = prefixesOf(receiver, 'h264');
      var sendProfiles = prefixesOf(senderList, 'h264');
      if (recvProfiles.length && sendProfiles.length) {
        var shared = [];
        for (var i = 0; i < recvProfiles.length; i++) {
          if (sendProfiles.indexOf(recvProfiles[i]) !== -1) shared.push(recvProfiles[i]);
        }
        if (!shared.length) return { error: 'no-profile' };
        return { codec: 'h264', profiles: shared };
      }
      if (recvProfiles.length) return { codec: 'h264', profiles: recvProfiles };
      return { codec: 'h264' };
    }
    if (receiverNames.indexOf('vp8') !== -1 && senderNames.indexOf('vp8') !== -1) {
      return { codec: 'vp8', warning: 'vp8-fallback' };
    }
    return { error: 'no-codec' };
  }

  function codecsFromCapabilities(caps) {
    if (!caps || !Array.isArray(caps.codecs) || !caps.codecs.length) return null;
    var found = [];
    for (var i = 0; i < caps.codecs.length; i++) {
      var codec = caps.codecs[i] || {};
      var mime = String(codec.mimeType || '').toLowerCase();
      var name = mime.indexOf('video/') === 0 ? mime.slice(6) : '';
      if (name !== 'h264' && name !== 'vp8') continue;
      var entry = { name: name };
      if (name === 'h264') {
        var match = /profile-level-id=([0-9a-fA-F]+)/.exec(codec.sdpFmtpLine || '');
        if (match) entry.profile = match[1].toLowerCase();
      }
      found.push(entry);
    }
    return found;
  }

  function browserCodecs(rtp) {
    if (!rtp || typeof rtp.getCapabilities !== 'function') return null;
    try {
      return codecsFromCapabilities(rtp.getCapabilities('video'));
    } catch (error) {
      return null;
    }
  }

  return {
    preferH264: preferH264,
    preferVideo: preferVideo,
    chooseCodec: chooseCodec,
    codecsFromCapabilities: codecsFromCapabilities,
    receiverCodecs: function () {
      return browserCodecs(typeof RTCRtpReceiver !== 'undefined' ? RTCRtpReceiver : null);
    },
    senderCodecs: function () {
      return browserCodecs(typeof RTCRtpSender !== 'undefined' ? RTCRtpSender : null);
    },
  };
});
