const { app, BrowserWindow, desktopCapturer, session, ipcMain, systemPreferences, globalShortcut, powerSaveBlocker } = require('electron');
const path = require('path');
const { createApp, listen } = require('../src/signaling');
const { viewerUrls } = require('../src/lan');

const PORT = 9477;

// La QM43C no resuelve candidatos *.local. Sin esta flag el ICE de la LAN no conecta.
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

function printUrls(urls) {
  console.log('');
  console.log('Abre esta URL en la tele:');
  if (!urls.length) {
    console.log('  (no hay una IPv4 de la red local; conecta el Mac a la misma red que la tele)');
  }
  for (const url of urls) console.log('  ' + url);
  console.log('');
}

async function listScreens() {
  const sources = await desktopCapturer.getSources({
    types: ['screen'],
    thumbnailSize: { width: 320, height: 180 },
    fetchWindowIcons: false,
  });
  return sources.map((source) => ({
    id: source.id,
    name: source.name,
    thumbnail: source.thumbnail && !source.thumbnail.isEmpty() ? source.thumbnail.toDataURL() : '',
  }));
}

function createWindow(controlUrl) {
  const win = new BrowserWindow({
    width: 460,
    height: 760,
    minWidth: 380,
    minHeight: 640,
    title: 'Espejo QM43C',
    backgroundColor: '#121417',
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
  powerSaveBlocker.start('prevent-app-suspension');

  session.defaultSession.setDisplayMediaRequestHandler(async (request, callback) => {
    try {
      const sources = await desktopCapturer.getSources({ types: ['screen'] });
      const source = sources.find((item) => item.id === selectedSourceId) || sources[0];
      if (!source) {
        callback(null);
        return;
      }
      // Solo el monitor completo. Sin audio: la sincronía A/V infla el buffer en la tele.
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

  ipcMain.handle('list-screens', () => listScreens());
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
