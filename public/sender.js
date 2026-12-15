(function () {
  var PRESETS = {
    fluido: { id: 'fluido', width: 1280, height: 720, fps: 30, maxBitrate: 4000000 },
    nitido: { id: 'nitido', width: 1920, height: 1080, fps: 30, maxBitrate: 8000000 },
  };

  var LOCALE_KEY = 'espejo.locale';

  function savedLocale() {
    try {
      return window.localStorage.getItem(LOCALE_KEY);
    } catch (error) {
      return null;
    }
  }

  function currentTranslator() {
    if (!window.MirrorI18n) return function (key) { return key; };
    var tag = window.navigator && window.navigator.language ? window.navigator.language : 'en';
    return window.MirrorI18n.createTranslator(window.MirrorI18n.resolveLocale(tag, savedLocale()));
  }

  function tr(key) {
    return currentTranslator()(key);
  }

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
    var codecChoice = null;

    function applyViewerReport(message) {
      if (message.error) {
        codecChoice = null;
        emit('notice', '');
        emit('tv-error', message.error);
        return false;
      }
      var receiver = message.unknown ? null : (message.codecs || []);
      var choice = window.MirrorSdp.chooseCodec(receiver, window.MirrorSdp.senderCodecs());
      if (choice.error) {
        codecChoice = null;
        send({ type: 'incompatible', error: choice.error });
        emit('notice', '');
        emit('tv-error', choice.error);
        return false;
      }
      codecChoice = choice;
      emit('notice', choice.warning || '');
      return true;
    }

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
      if (!track) throw new Error(tr('noVideo'));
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
        var choice = codecChoice || { codec: 'h264' };
        sdp = MirrorSdp.preferVideo(created.sdp, {
          codec: choice.codec,
          profiles: choice.profiles,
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
        if (!options.allowAnyCodec && !applyViewerReport(message)) {
          closePc();
          return;
        }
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
            emit('error', error && error.message ? error.message : tr('statusNegotiate'));
          });
        };
        await new Promise(function (resolve, reject) {
          ws.addEventListener('open', function () { resolve(); });
          ws.addEventListener('error', function () { reject(new Error(tr('statusSignaling'))); });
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
    var modeInputs = document.querySelectorAll('input[name="mode"]');
    var hideInput = document.getElementById('hide-window');
    var hideRow = document.getElementById('hide-row');
    var windowHint = document.getElementById('window-hint');
    var languageSelect = document.getElementById('language');
    var refreshButton = document.getElementById('refresh');
    var selectedId = null;
    var sender = null;
    var statsTimer = null;
    var live = false;
    var statusKey = 'statusIdle';
    var statusRaw = '';
    var noticeCode = '';
    var noticeEl = document.getElementById('notice');
    var TV_ERROR = {
      'no-webrtc': 'statusTvNoWebrtc',
      'no-codec': 'statusTvNoCodec',
      'no-profile': 'statusTvProfile',
    };
    var TV_NOTICE = {
      'vp8-fallback': 'statusTvVp8',
      'codecs-unknown': 'statusTvCodecsUnknown',
    };

    function setNotice(code) {
      noticeCode = code && TV_NOTICE[code] ? code : '';
      if (!noticeEl) return;
      noticeEl.hidden = !noticeCode;
      noticeEl.textContent = noticeCode ? t(TV_NOTICE[noticeCode]) : '';
    }
    var t = currentTranslator();

    function isMac() {
      return api && api.platform === 'darwin';
    }

    function shortcutLabel() {
      return isMac() ? 'Command+Shift+M' : 'Ctrl+Shift+M';
    }

    function mode() {
      var chosen = 'screen';
      for (var i = 0; i < modeInputs.length; i++) {
        if (modeInputs[i].checked) chosen = modeInputs[i].value;
      }
      return chosen === 'window' ? 'window' : 'screen';
    }

    function preset() {
      var chosen = 'fluido';
      for (var i = 0; i < presetInputs.length; i++) {
        if (presetInputs[i].checked) chosen = presetInputs[i].value;
      }
      return PRESETS[chosen] || PRESETS.fluido;
    }

    function applyStatic() {
      var nodes = document.querySelectorAll('[data-i18n]');
      for (var i = 0; i < nodes.length; i++) {
        var key = nodes[i].getAttribute('data-i18n');
        nodes[i].textContent = key === 'hideControl' ? t(key, { shortcut: shortcutLabel() }) : t(key);
      }
      document.title = t('title');
    }

    function setStatus(key, raw) {
      statusKey = key || '';
      statusRaw = raw || '';
      statusEl.textContent = statusRaw || (statusKey ? t(statusKey) : '');
    }

    function paintStatus() {
      setStatus(statusKey, statusRaw);
    }

    function setLive(next) {
      live = next;
      var windowMode = mode() === 'window';
      startButton.textContent = next ? t('stop') : t(windowMode ? 'startWindow' : 'startScreen');
      startButton.className = next ? 'stop' : '';
      for (var i = 0; i < presetInputs.length; i++) presetInputs[i].disabled = next;
      for (var m = 0; m < modeInputs.length; m++) modeInputs[m].disabled = next;
      if (refreshButton) refreshButton.disabled = next;
      var buttons = screenList.querySelectorAll('button');
      for (var b = 0; b < buttons.length; b++) buttons[b].disabled = next;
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

    function applyModeChrome() {
      var windowMode = mode() === 'window';
      if (windowHint) windowHint.hidden = !windowMode;
      if (hideRow) hideRow.hidden = windowMode;
      if (!live) startButton.textContent = t(windowMode ? 'startWindow' : 'startScreen');
    }

    async function refreshScreens() {
      var windowMode = mode() === 'window';
      var screens = await api.listSources(windowMode ? 'window' : 'screen');
      screenList.textContent = '';
      applyModeChrome();
      if (!screens.length) {
        selectedId = null;
        var empty = document.createElement('p');
        empty.className = 'empty';
        empty.textContent = windowMode
          ? t('emptyWindows')
          : t(isMac() ? 'emptyScreensMac' : 'emptyScreensOther');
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
        button.disabled = live;
        button.addEventListener('click', function () {
          if (live) return;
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
        var meta = document.createElement('span');
        meta.className = 'meta';
        if (screen.appIcon) {
          var icon = document.createElement('img');
          icon.className = 'app-icon';
          icon.alt = '';
          icon.src = screen.appIcon;
          meta.appendChild(icon);
        }
        var label = document.createElement('span');
        label.textContent = screen.name || t('monitorName', { n: index + 1 });
        meta.appendChild(label);
        button.appendChild(meta);
        screenList.appendChild(button);
      });
    }

    async function showAccess() {
      var access = await api.screenAccess();
      if (access === 'granted' || access === 'unknown' || !isMac()) {
        accessEl.hidden = true;
        return;
      }
      accessEl.hidden = false;
      accessEl.textContent = t('accessMac');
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
        none.textContent = t('emptyUrls');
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
        button.textContent = t('copy');
        button.addEventListener('click', function () { copyText(url); button.textContent = t('copied'); });
        row.appendChild(code);
        row.appendChild(button);
        urlsEl.appendChild(row);
      });
    }

    function captureConstraints(chosen, surface, withHints) {
      var video = {
        width: { ideal: chosen.width },
        height: { ideal: chosen.height },
        frameRate: { ideal: chosen.fps, max: chosen.fps },
      };
      if (withHints) {
        video.displaySurface = surface;
        video.cursor = 'always';
      }
      return { video: video, audio: false };
    }

    async function start() {
      var windowMode = mode() === 'window';
      if (!selectedId) {
        setStatus(windowMode ? 'statusChooseWindow' : 'statusChooseScreen');
        return;
      }
      startButton.disabled = true;
      setStatus(windowMode ? 'statusPreparingWindow' : 'statusPreparingScreen');
      sender = createSender({
        wsUrl: wsUrlFromLocation(),
        preset: preset(),
        getStream: async function () {
          await api.setSource(selectedId);
          var chosen = preset();
          var surface = selectedId.indexOf('window:') === 0 ? 'window' : 'monitor';
          try {
            return await navigator.mediaDevices.getDisplayMedia(captureConstraints(chosen, surface, true));
          } catch (error) {
            if (!error || error.name !== 'OverconstrainedError') throw error;
            return navigator.mediaDevices.getDisplayMedia(captureConstraints(chosen, surface, false));
          }
        },
        onState: function (state, extra) {
          var sharingWindow = selectedId.indexOf('window:') === 0;
          if (state === 'notice') {
            setNotice(extra);
            return;
          }
          if (state === 'tv-error') {
            setNotice('');
            setStatus(TV_ERROR[extra] || 'statusNegotiate');
            return;
          }
          if (state === 'waiting') setStatus(sharingWindow ? 'statusWaitingWindow' : 'statusWaitingScreen');
          else if (state === 'negotiating' || state === 'reconnecting') setStatus('statusConnecting');
          else if (state === 'live') {
            if (noticeCode === 'codecs-unknown') setNotice('');
            setStatus(sharingWindow ? 'statusLiveWindow' : 'statusLiveScreen');
            startStats();
            if (!sharingWindow && hideInput.checked && api.hideWindow) {
              Promise.resolve(api.setHiddenWhileLive(true)).then(function () {
                return api.hideWindow();
              }).catch(function () {});
            }
          } else if (state === 'replaced') setStatus('statusReplaced');
          else if (state === 'error') setStatus('', extra || t('statusNegotiate'));
          else if (state === 'disconnected') setStatus('statusSignalingDown');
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
        setStatus('', denied
          ? t(isMac() ? 'statusDeniedMac' : 'statusDeniedOther')
          : (error && error.message ? error.message : t('statusCaptureFail')));
      } finally {
        startButton.disabled = false;
      }
    }

    function stop() {
      var windowMode = mode() === 'window';
      if (sender) sender.stop();
      sender = null;
      setLive(false);
      stopStats();
      setNotice('');
      setStatus(windowMode ? 'statusStoppedWindow' : 'statusStoppedScreen');
      if (api.setHiddenWhileLive) api.setHiddenWhileLive(false);
    }

    function useLocale(locale) {
      t = window.MirrorI18n.createTranslator(locale);
      document.documentElement.lang = locale;
      if (languageSelect) languageSelect.value = locale;
      applyStatic();
      applyModeChrome();
      paintStatus();
      setNotice(noticeCode);
      if (live) setLive(true);
      showAccess().catch(function () {});
      showUrls().catch(function () {});
      refreshScreens().catch(function (error) { setStatus('', error.message); });
    }

    startButton.addEventListener('click', function () {
      if (live) stop();
      else start();
    });
    refreshButton.addEventListener('click', function () {
      refreshScreens().catch(function (error) { setStatus('', error.message); });
    });
    for (var m = 0; m < modeInputs.length; m++) {
      modeInputs[m].addEventListener('change', function () {
        if (live) return;
        selectedId = null;
        applyModeChrome();
        refreshScreens().catch(function (error) { setStatus('', error.message); });
      });
    }
    hideInput.addEventListener('change', function () {
      if (mode() === 'window') return;
      if (api.setHiddenWhileLive) api.setHiddenWhileLive(hideInput.checked && live);
      if (hideInput.checked && live && api.hideWindow) api.hideWindow();
    });
    if (languageSelect) {
      languageSelect.addEventListener('change', function () {
        var locale = languageSelect.value === 'es' ? 'es' : 'en';
        try { window.localStorage.setItem(LOCALE_KEY, locale); } catch (error) { /* la elección vive solo en esta sesión */ }
        useLocale(locale);
      });
    }

    if (api.version) {
      api.version().then(function (version) {
        var versionEl = document.getElementById('app-version');
        if (!versionEl || !version) return;
        versionEl.hidden = false;
        versionEl.textContent = version;
      }).catch(function () {});
    }

    api.locale().then(function (detected) {
      useLocale(window.MirrorI18n.resolveLocale(detected, savedLocale()));
    }).catch(function () {
      useLocale(window.MirrorI18n.resolveLocale(navigator.language, savedLocale()));
    });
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
    if (statusEl && window.MirrorI18n) {
      var locale = window.MirrorI18n.resolveLocale(navigator.language, savedLocale());
      statusEl.textContent = window.MirrorI18n.createTranslator(locale)('controlOnly');
    }
  }
})();
