(function () {
  var video = document.getElementById('v');
  var statusEl = document.getElementById('status');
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
        /* el viewport de la QM43C ya ocupa la pantalla */
      }
    }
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
      var munged = MirrorSdp.preferH264(answer.sdp, { maxBitrateKbps: 4000 });
      return pc.setLocalDescription({ type: 'answer', sdp: munged });
    }).then(function () {
      send({ type: 'answer', sdp: pc.localDescription.sdp });
    }).catch(function () {
      setStatus('No se pudo negociar el video H.264');
    });
  }

  function connect() {
    if (retry) clearTimeout(retry);
    retry = null;
    replaced = false;
    ws = new WebSocket(socketUrl());
    ws.onopen = function () {
      send({ type: 'join', role: 'viewer' });
      setStatus('Esperando la pantalla del Mac');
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
        setStatus('Esperando la pantalla del Mac');
      } else if (message.type === 'replaced') {
        replaced = true;
        closePc();
        setStatus('Otra pantalla tomó esta conexión');
        ws.close();
      }
    };
    ws.onclose = function () {
      closePc();
      if (replaced) return;
      setStatus('Reconectando…');
      retry = setTimeout(connect, 2000);
    };
  }

  if (typeof RTCPeerConnection !== 'function' || typeof WebSocket !== 'function') {
    setStatus('Este navegador no expone WebRTC. La QM43C necesita RTCPeerConnection en su motor Chromium.');
    return;
  }

  document.addEventListener('click', goFullscreen);
  document.addEventListener('keydown', goFullscreen);
  connect();
})();
