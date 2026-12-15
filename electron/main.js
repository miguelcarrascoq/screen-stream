const { app, BrowserWindow, desktopCapturer, session, ipcMain, systemPreferences, globalShortcut, powerSaveBlocker } = require('electron');
const fs = require('fs');
const path = require('path');
const { createApp, listen } = require('../src/signaling');
const { viewerUrls } = require('../src/lan');
const { presentableSources, pickSource, sourceKind } = require('../src/sources');
const { detectLocale, createTranslator } = require('../public/i18n');

const PORT = 9477;

// Muchas teles no resuelven candidatos *.local. Sin esta flag el ICE de la LAN no conecta.
app.commandLine.appendSwitch('disable-features', 'WebRtcHideLocalIpsWithMdns');
app.commandLine.appendSwitch(
  'force-fieldtrials',
  'WebRTC-ZeroPlayoutDelay/Enabled/WebRTC-ForceSendPlayoutDelay/min_ms:0,max_ms:0/'
);
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');

let selectedSourceId = null;
let mainWindow = null;
let hideWhileLive = false;
let sessionInfo = { port: PORT, token: '', urls: [] };

function screenAccess() {
  if (process.platform !== 'darwin') return 'granted';
  try {
    return systemPreferences.getMediaAccessStatus('screen');
  } catch (error) {
    return 'unknown';
  }
}

function appLocale() {
  try {
    return app.getLocale();
  } catch (error) {
    return 'en';
  }
}

function printUrls(urls) {
  const t = createTranslator(detectLocale(appLocale()));
  console.log('');
  console.log(t('consoleOpen'));
  if (!urls.length) console.log('  ' + t('consoleNoLan'));
  for (const url of urls) console.log('  ' + url);
  console.log('');
}

function ownWindowIds() {
  if (!mainWindow || mainWindow.isDestroyed()) return [];
  try {
    const ownId = mainWindow.getMediaSourceId();
    return ownId ? [ownId] : [];
  } catch (error) {
    return [];
  }
}

async function listCaptureSources(kind) {
  const wanted = kind === 'window' ? 'window' : 'screen';
  const sources = await desktopCapturer.getSources({
    types: [wanted],
    thumbnailSize: { width: 320, height: 180 },
    fetchWindowIcons: wanted === 'window',
  });
  return presentableSources(sources, { kind: wanted, ownIds: ownWindowIds() }).map((source) => ({
    id: source.id,
    name: source.name,
    kind: sourceKind(source.id),
    thumbnail: source.thumbnail && !source.thumbnail.isEmpty() ? source.thumbnail.toDataURL() : '',
    appIcon: source.appIcon && !source.appIcon.isEmpty() ? source.appIcon.toDataURL() : '',
  }));
}

const iconPath = path.join(__dirname, '../build/icon.png');

function createWindow(controlUrl) {
  const win = new BrowserWindow({
    width: 980,
    height: 620,
    minWidth: 800,
    minHeight: 520,
    title: 'Espejo ' + app.getVersion(),
    backgroundColor: '#121417',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });
  win.webContents.setBackgroundThrottling(false);
  win.loadURL(controlUrl);
  return win;
}

app.whenReady().then(async () => {
  if (!app.isPackaged && process.platform === 'darwin' && fs.existsSync(iconPath)) {
    app.dock.setIcon(iconPath);
  }
  powerSaveBlocker.start('prevent-app-suspension');

  session.defaultSession.setDisplayMediaRequestHandler(async (request, callback) => {
    try {
      const kind = sourceKind(selectedSourceId);
      if (kind !== 'screen' && kind !== 'window') {
        callback(null);
        return;
      }
      const sources = await desktopCapturer.getSources({
        types: [kind],
        thumbnailSize: { width: 1, height: 1 },
        fetchWindowIcons: false,
      });
      const source = pickSource(sources, selectedSourceId);
      if (!source) {
        callback(null);
        return;
      }
      // Sin audio: la sincronía A/V infla el buffer en la tele.
      callback({ video: source });
    } catch (error) {
      callback(null);
    }
  });

  const mirror = createApp();
  let port;
  try {
    port = await listen(mirror, PORT, '0.0.0.0');
  } catch (error) {
    console.error('No se pudo abrir el puerto ' + PORT + '. ' + error.message);
    app.quit();
    return;
  }

  const urls = viewerUrls(port, mirror.token);
  sessionInfo = { port, token: mirror.token, urls };
  printUrls(urls);

  ipcMain.handle('list-sources', (_event, kind) => listCaptureSources(kind));
  ipcMain.handle('app-locale', () => appLocale());
  ipcMain.handle('app-version', () => app.getVersion());
  ipcMain.handle('set-source', (_event, id) => {
    selectedSourceId = typeof id === 'string' ? id : null;
    return true;
  });
  ipcMain.handle('screen-access', () => screenAccess());
  ipcMain.handle('viewer-urls', () => sessionInfo.urls);
  ipcMain.handle('set-hidden-while-live', (_event, hidden) => {
    hideWhileLive = Boolean(hidden);
    if (!hideWhileLive && mainWindow && !mainWindow.isDestroyed()) mainWindow.show();
    return hideWhileLive;
  });

  const controlUrl = 'http://127.0.0.1:' + port + '/v/' + mirror.token + '/control';
  mainWindow = createWindow(controlUrl);

  globalShortcut.register('CommandOrControl+Shift+M', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (mainWindow.isVisible()) mainWindow.hide();
    else {
      mainWindow.show();
      mainWindow.focus();
    }
  });

  ipcMain.handle('hide-if-live', () => {
    if (hideWhileLive && mainWindow && !mainWindow.isDestroyed()) mainWindow.hide();
    return true;
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
    mirror.close();
  });
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
});

app.on('window-all-closed', () => {
  app.quit();
});
