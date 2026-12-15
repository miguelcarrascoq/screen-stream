(function (root) {
  var DICTIONARIES = {
    en: {
      title: 'Espejo',
      heading: 'Share this computer',
      lead: 'Send the whole screen or a single window. The TV only opens a full-screen player.',
      shareHeading: 'What to share',
      refresh: 'Refresh',
      modeScreen: 'Entire screen',
      modeScreenDetail: 'The desktop, every window, and the pointer.',
      modeWindow: 'One window',
      modeWindowDetail: 'Only that app. You can keep working in other apps on top.',
      windowHint: 'Leave that window open and not minimized. Other apps can cover it; they will not appear on the TV. The TV shows it full screen.',
      quality: 'Quality',
      fluido: 'Smooth',
      fluidoDetail: '1280×720 at 30 fps. The low-latency setting for the QM43C.',
      nitido: 'Sharp',
      nitidoDetail: '1920×1080 at 30 fps. More detail, more work for the decoder.',
      urlHeading: 'TV address',
      urlHint: 'Open it in the QM43C browser. This computer and the TV must be on the same network. The same address is printed in the console.',
      hideControl: 'Hide this window while sharing so it does not appear on the screen. {shortcut} brings it back.',
      startScreen: 'Share this screen',
      startWindow: 'Share this window',
      stop: 'Stop',
      statusIdle: 'Choose what to share. Capture has not started.',
      statusChooseScreen: 'Choose a screen.',
      statusChooseWindow: 'Choose a window.',
      statusPreparingScreen: 'Preparing the screen capture…',
      statusPreparingWindow: 'Preparing the window capture…',
      statusWaitingScreen: 'Screen captured. Waiting for the TV to open the address.',
      statusWaitingWindow: 'Window captured. Waiting for the TV to open the address.',
      statusConnecting: 'Connecting to the TV…',
      statusLiveScreen: 'Sharing the entire screen.',
      statusLiveWindow: 'Sharing this window. You can keep working in other apps.',
      statusReplaced: 'Another app took the sender slot.',
      statusNegotiate: 'Could not negotiate the video.',
      statusSignaling: 'Could not open signaling.',
      statusSignalingDown: 'Signaling disconnected.',
      statusDeniedMac: 'macOS blocked the capture. Allow Screen Recording and press share again.',
      statusDeniedOther: 'The system blocked the capture. Press share again.',
      statusCaptureFail: 'Could not capture.',
      statusStoppedScreen: 'Stopped. The screen is no longer shared.',
      statusStoppedWindow: 'Stopped. The window is no longer shared.',
      emptyScreensMac: 'No screen appeared. Check Screen Recording permission and try again.',
      emptyScreensOther: 'No screen appeared. Try again.',
      emptyWindows: 'No window appeared. Open the app you want to share and press Refresh.',
      emptyUrls: 'There is no local network address. Connect this computer to the same network as the TV.',
      accessMac: 'macOS has not allowed capture yet. Open System Settings → Privacy & Security → Screen Recording, and enable Electron or the terminal you started it from. Then quit and reopen the app.',
      copy: 'Copy',
      copied: 'Copied',
      monitorName: 'Screen {n}',
      language: 'Language',
      controlOnly: 'This page is the control on this computer. On the TV, open the address printed in the console, without /control.',
      noVideo: 'The capture has no video.',
      viewerTitle: 'Screen',
      viewerWaiting: 'Waiting for the screen',
      viewerNegotiate: 'Could not negotiate H.264 video',
      viewerReplaced: 'Another screen took this connection',
      viewerReconnect: 'Reconnecting…',
      viewerNoWebrtc: 'This browser does not expose WebRTC. The QM43C needs RTCPeerConnection in its Chromium engine.',
      consoleOpen: 'Open this URL on the TV:',
      consoleNoLan: '(no local IPv4; connect this computer to the same network as the TV)',
    },
    es: {
      title: 'Espejo',
      heading: 'Compartir este equipo',
      lead: 'Envía la pantalla completa o una sola ventana. La tele solo abre un reproductor a pantalla completa.',
      shareHeading: 'Qué compartir',
      refresh: 'Actualizar',
      modeScreen: 'Monitor completo',
      modeScreenDetail: 'El escritorio, las ventanas y el puntero.',
      modeWindow: 'Una ventana',
      modeWindowDetail: 'Solo esa app. Puedes seguir trabajando en otras encima.',
      windowHint: 'Deja esa ventana abierta y sin minimizar. Las demás apps pueden taparla: no salen en la tele. En la tele se ve a pantalla completa.',
      quality: 'Calidad',
      fluido: 'Fluido',
      fluidoDetail: '1280×720 a 30 fps. Es el ajuste de baja latencia para la QM43C.',
      nitido: 'Nítido',
      nitidoDetail: '1920×1080 a 30 fps. Más detalle, más trabajo para el decodificador.',
      urlHeading: 'URL de la tele',
      urlHint: 'Ábrela en el navegador de la QM43C. Este equipo y la tele tienen que estar en la misma red. La misma dirección sale en la consola.',
      hideControl: 'Ocultar esta ventana al transmitir, para que no salga en el monitor. {shortcut} la trae de vuelta.',
      startScreen: 'Transmitir este monitor',
      startWindow: 'Transmitir esta ventana',
      stop: 'Detener',
      statusIdle: 'Elige qué compartir. La captura todavía no empieza.',
      statusChooseScreen: 'Elige un monitor.',
      statusChooseWindow: 'Elige una ventana.',
      statusPreparingScreen: 'Preparando la captura del monitor…',
      statusPreparingWindow: 'Preparando la captura de la ventana…',
      statusWaitingScreen: 'Monitor capturado. Esperando a que la tele abra la URL.',
      statusWaitingWindow: 'Ventana capturada. Esperando a que la tele abra la URL.',
      statusConnecting: 'Conectando con la tele…',
      statusLiveScreen: 'Transmitiendo el monitor completo.',
      statusLiveWindow: 'Transmitiendo esta ventana. Puedes seguir trabajando en otras apps.',
      statusReplaced: 'Otra app tomó el lugar de emisor.',
      statusNegotiate: 'No se pudo negociar el video.',
      statusSignaling: 'No se pudo abrir la señalización.',
      statusSignalingDown: 'Se cortó la señalización.',
      statusDeniedMac: 'macOS bloqueó la captura. Autoriza Grabación de pantalla y vuelve a pulsar transmitir.',
      statusDeniedOther: 'El sistema bloqueó la captura. Vuelve a pulsar transmitir.',
      statusCaptureFail: 'No se pudo capturar.',
      statusStoppedScreen: 'Detenido. El monitor ya no se transmite.',
      statusStoppedWindow: 'Detenido. La ventana ya no se transmite.',
      emptyScreensMac: 'No aparece ningún monitor. Revisa el permiso de Grabación de pantalla y vuelve a intentar.',
      emptyScreensOther: 'No aparece ningún monitor. Vuelve a intentar.',
      emptyWindows: 'No aparece ninguna ventana. Abre la app que quieres compartir y pulsa Actualizar.',
      emptyUrls: 'No hay una IP de la red local. Conecta este equipo a la misma red que la tele.',
      accessMac: 'macOS todavía no autoriza la captura. Abre Ajustes del Sistema → Privacidad y seguridad → Grabación de pantalla, y activa Electron o la terminal desde la que lo iniciaste. Después cierra y vuelve a abrir la app.',
      copy: 'Copiar',
      copied: 'Copiada',
      monitorName: 'Monitor {n}',
      language: 'Idioma',
      controlOnly: 'Esta página es el control de este equipo. En la tele abre la dirección que imprime la consola, sin /control.',
      noVideo: 'La captura no tiene video.',
      viewerTitle: 'Pantalla',
      viewerWaiting: 'Esperando la pantalla',
      viewerNegotiate: 'No se pudo negociar el video H.264',
      viewerReplaced: 'Otra pantalla tomó esta conexión',
      viewerReconnect: 'Reconectando…',
      viewerNoWebrtc: 'Este navegador no expone WebRTC. La QM43C necesita RTCPeerConnection en su motor Chromium.',
      consoleOpen: 'Abre esta URL en la tele:',
      consoleNoLan: '(no hay una IPv4 de la red local; conecta este equipo a la misma red que la tele)',
    },
  };

  function detectLocale(tag) {
    var value = String(tag || '').toLowerCase().replace(/_/g, '-').replace(/^\s+|\s+$/g, '');
    if (value === 'es' || value.indexOf('es-') === 0) return 'es';
    return 'en';
  }

  function resolveLocale(tag, saved) {
    if (saved === 'en' || saved === 'es') return saved;
    return detectLocale(tag);
  }

  function createTranslator(locale) {
    var table = DICTIONARIES[locale] || DICTIONARIES.en;
    return function t(key, vars) {
      var text = table[key] || DICTIONARIES.en[key] || key;
      if (!vars) return text;
      return text.replace(/\{(\w+)\}/g, function (_match, name) {
        return vars[name] == null ? '' : String(vars[name]);
      });
    };
  }

  var api = {
    detectLocale: detectLocale,
    resolveLocale: resolveLocale,
    createTranslator: createTranslator,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.MirrorI18n = api;
})(typeof window !== 'undefined' ? window : global);
