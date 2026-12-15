(function () {
  var video = document.getElementById('v');
  var statusEl = document.getElementById('status');
  var i18n = window.MirrorI18n;
  var locale = i18n
    ? i18n.resolveLocale(navigator.language || navigator.userLanguage || '', null)
    : 'en';
  var t = i18n ? i18n.createTranslator(locale) : function (key) { return key; };
  document.documentElement.lang = locale;
  document.title = t('viewerTitle');
  var pc = null;
  var ws = null;
  var retry = null;
  var replaced = false;
  var pendingIce = [];
  var remoteReady = false;

  function setStatus(text) {
    statusEl.textContent = text;
    if (text) statusEl.className = 'show';
    else statusEl.className = '';
  }

  function socketUrl() {
    var path = location.pathname;
    if (path.charAt(path.length - 1) === '/') path = path.slice(0, -1);
    var proto = location.protocol === 'https:' ? 'wss://' : 'ws://';
    return proto + location.host + path + '/ws';
  }

  function closePc() {
    pendingIce = [];
    remoteReady = false;
    if (pc) {
      pc.ontrack = null;
      pc.onicecandidate = null;
      pc.close();
      pc = null;
    }
    video.srcObject = null;
  }

  function send(message) {
    if (ws && ws.readyState === 1) ws.send(JSON.stringify(message));
  }

  function addCandidate(candidate) {
    if (!candidate || !pc) return;
    pc.addIceCandidate(candidate).catch(function () {});
  }

  function goFullscreen() {
    var root = document.documentElement;
    var request = root.requestFullscreen || root.webkitRequestFullscreen;
    if (request) {
      try {
        var pending = request.call(root);
        if (pending && pending.catch) pending.catch(function () {});
      } catch (error) {
        /* el viewport de la tele ya ocupa la pantalla */
      }
    }
  }

  function viewerStatus(error) {
    if (error === 'no-webrtc') return t('viewerNoWebrtc');
    if (error === 'no-profile') return t('viewerProfile');
    if (error === 'no-codec') return t('viewerNoCodec');
    return t('viewerNegotiate');
  }

  function compatibility() {
    if (typeof RTCPeerConnection !== 'function') return { error: 'no-webrtc' };
    if (!window.MirrorSdp) return { unknown: true, codecs: [] };
    var codecs = window.MirrorSdp.receiverCodecs();
    if (codecs === null) return { unknown: true, codecs: [] };
    var choice = window.MirrorSdp.chooseCodec(codecs, [{ name: 'h264' }, { name: 'vp8' }]);
    if (choice.error) return { error: choice.error, codecs: codecs };
    if (choice.warning === 'vp8-fallback') return { codecs: codecs, warning: 'vp8-fallback' };
    return { codecs: codecs };
  }

  var compat = compatibility();

  function joinMessage() {
    var message = { type: 'join', role: 'viewer' };
    if (compat.error) message.error = compat.error;
    if (compat.unknown) message.unknown = true;
    if (compat.codecs) message.codecs = compat.codecs;
    return message;
  }

  function showCompat() {
    if (compat.error) setStatus(viewerStatus(compat.error));
    else if (compat.warning === 'vp8-fallback') setStatus(t('viewerVp8'));
    else if (compat.unknown) setStatus(t('viewerCodecsUnknown'));
  }

  function onOffer(sdp) {
    closePc();
    pc = new RTCPeerConnection({
      iceServers: [],
      bundlePolicy: 'max-bundle',
      rtcpMuxPolicy: 'require',
    });
    pc.ontrack = function (event) {
      var stream = event.streams && event.streams[0];
      video.srcObject = stream || new MediaStream([event.track]);
      try {
        if (event.receiver && 'playoutDelayHint' in event.receiver) {
          event.receiver.playoutDelayHint = 0;
        }
      } catch (error) {
        /* M94 lo admite; un firmware raro puede ignorarlo */
      }
      var play = video.play();
      if (play && play.catch) play.catch(function () {});
      setStatus('');
    };
    pc.onicecandidate = function (event) {
      if (event.candidate) send({ type: 'ice', candidate: event.candidate });
    };

    pc.setRemoteDescription({ type: 'offer', sdp: sdp }).then(function () {
      remoteReady = true;
      var queued = pendingIce;
      pendingIce = [];
      for (var i = 0; i < queued.length; i++) addCandidate(queued[i]);
      return pc.createAnswer();
    }).then(function (answer) {
      var offeredH264 = /a=rtpmap:\d+ H264\/90000/i.test(sdp);
      var munged = MirrorSdp.preferVideo(answer.sdp, {
        codec: offeredH264 ? 'h264' : 'vp8',
        maxBitrateKbps: 4000,
      });
      return pc.setLocalDescription({ type: 'answer', sdp: munged });
    }).then(function () {
      send({ type: 'answer', sdp: pc.localDescription.sdp });
    }).catch(function () {
      setStatus(t('viewerNegotiate'));
    });
  }

  function connect() {
    if (retry) clearTimeout(retry);
    retry = null;
    replaced = false;
    ws = new WebSocket(socketUrl());
    ws.onopen = function () {
      send(joinMessage());
      if (compat.error || compat.warning || compat.unknown) showCompat();
      else setStatus(t('viewerWaiting'));
    };
    ws.onmessage = function (event) {
      var message;
      try {
        message = JSON.parse(event.data);
      } catch (error) {
        return;
      }
      if (message.type === 'offer') onOffer(message.sdp);
      else if (message.type === 'ice') {
        if (!remoteReady || !pc) pendingIce.push(message.candidate);
        else addCandidate(message.candidate);
      } else if (message.type === 'bye') {
        closePc();
        setStatus(t('viewerWaiting'));
      } else if (message.type === 'incompatible') {
        closePc();
        compat = { error: message.error || 'no-codec' };
        showCompat();
      } else if (message.type === 'replaced') {
        replaced = true;
        closePc();
        setStatus(t('viewerReplaced'));
        ws.close();
      }
    };
    ws.onclose = function () {
      closePc();
      if (replaced) return;
      setStatus(t('viewerReconnect'));
      retry = setTimeout(connect, 2000);
    };
  }

  if (compat.error === 'no-webrtc' && typeof WebSocket !== 'function') {
    setStatus(t('viewerNoWebrtc'));
    return;
  }
  if (compat.error || compat.warning || compat.unknown) showCompat();

  document.addEventListener('click', goFullscreen);
  document.addEventListener('keydown', goFullscreen);
  connect();
})();
