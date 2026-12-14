(function () {
  var PRESETS = {
    fluido: { id: 'fluido', width: 1280, height: 720, fps: 30, maxBitrate: 4000000 },
    nitido: { id: 'nitido', width: 1920, height: 1080, fps: 30, maxBitrate: 8000000 },
  };

  function hasCandidate(candidate) {
    return Boolean(candidate && candidate.candidate);
  }

  function isLocalLanCandidate(candidate) {
    return hasCandidate(candidate) && candidate.candidate.indexOf('.local') === -1;
  }

  async function applyEncoding(sender, preset, track) {
    var params = sender.getParameters();
    if (!params.encodings || !params.encodings.length) params.encodings = [{}];
    var settings = track.getSettings ? track.getSettings() : {};
    var width = settings.width || preset.width;
    var height = settings.height || preset.height;
    var scale = Math.max(width / preset.width, height / preset.height, 1);
    params.degradationPreference = 'maintain-framerate';
    params.encodings[0].maxBitrate = preset.maxBitrate;
    params.encodings[0].maxFramerate = preset.fps;
    params.encodings[0].scaleResolutionDownBy = scale;
    params.encodings[0].priority = 'high';
    params.encodings[0].networkPriority = 'high';
    try {
      await sender.setParameters(params);
    } catch (error) {
      delete params.encodings[0].priority;
      delete params.encodings[0].networkPriority;
      await sender.setParameters(params);
    }
  }

  function createSender(options) {
    var ws = null;
    var pc = null;
    var stream = null;
    var stopped = true;
    var generation = 0;
    var pendingIce = [];
    var remoteReady = false;
    var bytesMark = null;
    var lastSdp = null;

    function emit(state, extra) {
      if (options.onState) options.onState(state, extra || null);
    }

    function send(message) {
      if (ws && ws.readyState === 1) ws.send(JSON.stringify(message));
    }

    function closePc() {
      generation += 1;
      pendingIce = [];
      remoteReady = false;
      bytesMark = null;
      if (pc) {
        pc.onconnectionstatechange = null;
        pc.onicecandidate = null;
        pc.close();
        pc = null;
      }
    }

    async function flushIce() {
      var queued = pendingIce;
      pendingIce = [];
      for (var i = 0; i < queued.length; i++) {
        try {
          await pc.addIceCandidate(queued[i]);
        } catch (error) {
          /* un candidato tardío no debe cortar la sesión */
        }
      }
    }

    async function offer() {
      if (!stream || stopped) return;
      var gen = generation + 1;
      generation = gen;
      pendingIce = [];
      remoteReady = false;
      if (pc) {
        pc.onconnectionstatechange = null;
        pc.onicecandidate = null;
        pc.close();
        pc = null;
      }

      var peer = new RTCPeerConnection({
        iceServers: [],
        bundlePolicy: 'max-bundle',
        rtcpMuxPolicy: 'require',
      });
      pc = peer;
      var track = stream.getVideoTracks()[0];
      if (!track) throw new Error('La captura no tiene video');
      try {
        track.contentHint = 'motion';
      } catch (error) {
        /* contentHint es opcional */
      }
      var rtp = peer.addTrack(track, stream);
      var transceivers = peer.getTransceivers();
      for (var t = 0; t < transceivers.length; t++) {
        if (transceivers[t].sender === rtp) transceivers[t].direction = 'sendonly';
      }
      await applyEncoding(rtp, options.preset, track);
      if (generation !== gen) return;

      peer.onicecandidate = function (event) {
        if (generation !== gen) return;
        if (isLocalLanCandidate(event.candidate)) send({ type: 'ice', candidate: event.candidate });
      };
      peer.onconnectionstatechange = function () {
        if (generation !== gen || !pc) return;
        if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') emit('reconnecting');
        if (pc.connectionState === 'connected') emit('live');
      };

      var created = await peer.createOffer();
      if (generation !== gen) return;
      var sdp = created.sdp;
      if (!options.allowAnyCodec) {
        sdp = MirrorSdp.preferH264(created.sdp, {
          maxBitrateKbps: Math.round(options.preset.maxBitrate / 1000),
        });
      }
      await peer.setLocalDescription({ type: 'offer', sdp: sdp });
      if (generation !== gen) return;
      send({ type: 'offer', sdp: peer.localDescription.sdp });
      lastSdp = peer.localDescription.sdp;
      emit('negotiating');
    }

    async function onMessage(message) {
      if (message.type === 'viewer-ready') {
        await offer();
      } else if (message.type === 'answer') {
        if (!pc) return;
        await pc.setRemoteDescription({ type: 'answer', sdp: message.sdp });
        remoteReady = true;
        await flushIce();
        emit('live');
      } else if (message.type === 'ice') {
        if (!hasCandidate(message.candidate)) return;
        if (!pc || !remoteReady) pendingIce.push(message.candidate);
        else {
          try {
            await pc.addIceCandidate(message.candidate);
          } catch (error) {
            /* igual que arriba */
          }
        }
      } else if (message.type === 'viewer-left') {
        closePc();
        emit('waiting');
      } else if (message.type === 'bye' || message.type === 'replaced') {
        closePc();
        emit(message.type === 'replaced' ? 'replaced' : 'waiting');
      }
    }

    return {
      start: async function () {
        stopped = false;
        stream = await options.getStream();
        ws = new WebSocket(options.wsUrl);
        ws.onmessage = function (event) {
          var message;
          try {
            message = JSON.parse(event.data);
          } catch (error) {
            return;
          }
          onMessage(message).catch(function (error) {
            emit('error', error && error.message ? error.message : 'No se pudo negociar el video');
          });
        };
        await new Promise(function (resolve, reject) {
          ws.addEventListener('open', function () { resolve(); });
          ws.addEventListener('error', function () { reject(new Error('No se pudo abrir la señalización')); });
        });
        if (stopped) return;
        ws.onclose = function () {
          if (!stopped) emit('disconnected');
        };
        send({ type: 'join', role: 'sender' });
        emit('waiting');
      },
      stop: function () {
        stopped = true;
        send({ type: 'bye' });
        closePc();
        if (stream) {
          stream.getTracks().forEach(function (track) { track.stop(); });
          stream = null;
        }
        if (ws) {
          ws.onmessage = null;
          ws.close();
          ws = null;
        }
      },
      stats: async function () {
        if (!pc) return null;
        var report = await pc.getStats();
        var snapshot = { fps: null, kilobits: null, rttMs: null, width: null, height: null };
        var bytesSent = null;
        report.forEach(function (row) {
          if (row.type === 'outbound-rtp' && row.kind === 'video' && !row.isRemote) {
            if (typeof row.framesPerSecond === 'number') snapshot.fps = Math.round(row.framesPerSecond);
            if (typeof row.frameWidth === 'number') snapshot.width = row.frameWidth;
            if (typeof row.frameHeight === 'number') snapshot.height = row.frameHeight;
            if (typeof row.bytesSent === 'number') bytesSent = row.bytesSent;
          }
          if (row.type === 'remote-inbound-rtp' && row.kind === 'video' && typeof row.roundTripTime === 'number') {
            snapshot.rttMs = Math.round(row.roundTripTime * 1000);
          }
        });
        var now = Date.now();
        if (bytesMark && bytesSent !== null) {
          var dt = (now - bytesMark.at) / 1000;
          if (dt > 0) snapshot.kilobits = Math.round(((bytesSent - bytesMark.bytes) * 8) / dt / 1000);
        }
        if (bytesSent !== null) bytesMark = { at: now, bytes: bytesSent };
        return snapshot;
      },
      localSdp: function () { return lastSdp; },
    };
  }

  function wsUrlFromLocation() {
    var path = location.pathname.replace(/\/control\/?$/, '');
    if (path.charAt(path.length - 1) === '/') path = path.slice(0, -1);
    var proto = location.protocol === 'https:' ? 'wss://' : 'ws://';
    return proto + location.host + path + '/ws';
  }

  function bindUi() {
    var api = window.espejo;
    var screenList = document.getElementById('screens');
    var startButton = document.getElementById('start');
    var statusEl = document.getElementById('status');
    var statsEl = document.getElementById('stats');
    var urlsEl = document.getElementById('urls');
    var accessEl = document.getElementById('access');
    var presetInputs = document.querySelectorAll('input[name="preset"]');
    var hideInput = document.getElementById('hide-window');
    var selectedId = null;
    var sender = null;
    var statsTimer = null;
    var live = false;

    function preset() {
      var chosen = 'fluido';
      for (var i = 0; i < presetInputs.length; i++) {
        if (presetInputs[i].checked) chosen = presetInputs[i].value;
      }
      return PRESETS[chosen] || PRESETS.fluido;
    }

    function setStatus(text) {
      statusEl.textContent = text;
    }

    function setLive(next) {
      live = next;
      startButton.textContent = next ? 'Detener' : 'Transmitir este monitor';
      startButton.className = next ? 'stop' : '';
      for (var i = 0; i < presetInputs.length; i++) presetInputs[i].disabled = next;
    }

    function stopStats() {
      if (statsTimer) clearInterval(statsTimer);
      statsTimer = null;
      statsEl.textContent = '';
    }

    function startStats() {
      stopStats();
      statsTimer = setInterval(function () {
        if (!sender) return;
        sender.stats().then(function (snapshot) {
          if (!snapshot) return;
          var parts = [];
          if (snapshot.width && snapshot.height) parts.push(snapshot.width + '×' + snapshot.height);
          if (snapshot.fps !== null) parts.push(snapshot.fps + ' fps');
          if (snapshot.kilobits !== null) parts.push(snapshot.kilobits + ' kbps');
          if (snapshot.rttMs !== null) parts.push(snapshot.rttMs + ' ms');
          statsEl.textContent = parts.join(' · ');
        }).catch(function () {});
      }, 1000);
    }

    async function refreshScreens() {
      var screens = await api.listScreens();
      screenList.textContent = '';
      if (!screens.length) {
        var empty = document.createElement('p');
        empty.className = 'empty';
        empty.textContent = 'No aparece ningún monitor. Revisa el permiso de Grabación de pantalla y vuelve a intentar.';
        screenList.appendChild(empty);
        return;
      }
      if (!selectedId || !screens.some(function (screen) { return screen.id === selectedId; })) {
        selectedId = screens[0].id;
      }
      screens.forEach(function (screen, index) {
        var button = document.createElement('button');
        button.type = 'button';
        button.className = 'screen' + (screen.id === selectedId ? ' selected' : '');
        button.addEventListener('click', function () {
          selectedId = screen.id;
          var buttons = screenList.querySelectorAll('.screen');
          for (var i = 0; i < buttons.length; i++) buttons[i].classList.toggle('selected', buttons[i] === button);
        });
        if (screen.thumbnail) {
          var img = document.createElement('img');
          img.alt = '';
          img.src = screen.thumbnail;
          button.appendChild(img);
        }
        var label = document.createElement('span');
        label.textContent = screen.name || ('Monitor ' + (index + 1));
        button.appendChild(label);
        screenList.appendChild(button);
      });
    }

    async function showAccess() {
      var access = await api.screenAccess();
      if (access === 'granted' || access === 'unknown') {
        accessEl.hidden = true;
        return;
      }
      accessEl.hidden = false;
      accessEl.textContent = 'macOS todavía no autoriza la captura. Abre Ajustes del Sistema → Privacidad y seguridad → Grabación de pantalla, y activa Electron o la terminal desde la que lo iniciaste. Después cierra y vuelve a abrir la app.';
    }

    function copyText(text) {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).catch(function () {});
        return;
      }
      var area = document.createElement('textarea');
      area.value = text;
      document.body.appendChild(area);
      area.select();
      document.execCommand('copy');
      area.remove();
    }

    async function showUrls() {
      var urls = await api.viewerUrls();
      urlsEl.textContent = '';
      if (!urls.length) {
        var none = document.createElement('p');
        none.className = 'empty';
        none.textContent = 'No hay una IP de la red local. Conecta el Mac a la misma red que la tele.';
        urlsEl.appendChild(none);
        return;
      }
      urls.forEach(function (url) {
        var row = document.createElement('div');
        row.className = 'url-row';
        var code = document.createElement('code');
        code.textContent = url;
        var button = document.createElement('button');
        button.type = 'button';
        button.className = 'ghost';
        button.textContent = 'Copiar';
        button.addEventListener('click', function () { copyText(url); button.textContent = 'Copiada'; });
        row.appendChild(code);
        row.appendChild(button);
        urlsEl.appendChild(row);
      });
    }

    async function start() {
      if (!selectedId) {
        setStatus('Elige un monitor.');
        return;
      }
      startButton.disabled = true;
      setStatus('Preparando la captura del monitor…');
      sender = createSender({
        wsUrl: wsUrlFromLocation(),
        preset: preset(),
        getStream: async function () {
          await api.setSource(selectedId);
          var chosen = preset();
          return navigator.mediaDevices.getDisplayMedia({
            video: {
              displaySurface: 'monitor',
              width: { ideal: chosen.width },
              height: { ideal: chosen.height },
              frameRate: { ideal: chosen.fps, max: chosen.fps },
            },
            audio: false,
          });
        },
        onState: function (state, extra) {
          if (state === 'waiting') setStatus('Monitor capturado. Esperando a que la tele abra la URL.');
          else if (state === 'negotiating' || state === 'reconnecting') setStatus('Conectando con la tele…');
          else if (state === 'live') {
            setStatus('Transmitiendo el monitor completo.');
            startStats();
            if (hideInput.checked && api.hideWindow) {
              Promise.resolve(api.setHiddenWhileLive(true)).then(function () {
                return api.hideWindow();
              }).catch(function () {});
            }
          } else if (state === 'replaced') setStatus('Otra app tomó el lugar de emisor.');
          else if (state === 'error') setStatus(extra || 'No se pudo negociar el video.');
          else if (state === 'disconnected') setStatus('Se cortó la señalización.');
        },
      });
      try {
        await sender.start();
        setLive(true);
      } catch (error) {
        if (sender) sender.stop();
        sender = null;
        setLive(false);
        var denied = error && error.name === 'NotAllowedError';
        setStatus(denied
          ? 'macOS bloqueó la captura. Autoriza Grabación de pantalla y vuelve a pulsar transmitir.'
          : (error && error.message ? error.message : 'No se pudo capturar el monitor.'));
      } finally {
        startButton.disabled = false;
      }
    }

    function stop() {
      if (sender) sender.stop();
      sender = null;
      setLive(false);
      stopStats();
      setStatus('Detenido. El monitor ya no se transmite.');
      if (api.setHiddenWhileLive) api.setHiddenWhileLive(false);
    }

    startButton.addEventListener('click', function () {
      if (live) stop();
      else start();
    });
    document.getElementById('refresh').addEventListener('click', function () {
      refreshScreens().catch(function (error) { setStatus(error.message); });
    });
    hideInput.addEventListener('change', function () {
      if (api.setHiddenWhileLive) api.setHiddenWhileLive(hideInput.checked && live);
      if (hideInput.checked && live && api.hideWindow) api.hideWindow();
    });

    showAccess().catch(function () {});
    showUrls().catch(function () {});
    refreshScreens().catch(function (error) { setStatus(error.message); });
  }

  window.MirrorSender = { createSender: createSender, PRESETS: PRESETS };

  if (document.getElementById('start') && window.espejo) {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', bindUi);
    } else {
      bindUi();
    }
  } else if (document.getElementById('start') && !window.espejo) {
    var statusEl = document.getElementById('status');
    if (statusEl) statusEl.textContent = 'Esta página es el control del Mac. En la tele abre la dirección que imprime la consola, sin /control.';
  }
})();
