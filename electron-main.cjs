// Electron főfolyamat — natív ablak + beépített Express szerver
// .cjs kiterjesztés szükséges, mert a package.json "type":"module"-t használ
'use strict';

const { app, BrowserWindow, Menu, dialog } = require('electron');
const path = require('path');
const { spawn } = require('child_process');
const http = require('http');

let mainWindow = null;
let serverProcess = null;
const PORT = 3001;
const SERVER_URL = `http://127.0.0.1:${PORT}`;

// Szerver indítása (Express + Vite production build)
function startServer() {
  return new Promise((resolve, reject) => {
    // Az app.asar-on belül vagy fejlesztői mappában keressük a fájlokat
    const appRoot = app.isPackaged
      ? path.join(process.resourcesPath, 'app')
      : __dirname;

    const serverScript = path.join(appRoot, 'server.ts');
    const tsxPath = path.join(appRoot, 'node_modules', 'tsx', 'dist', 'cli.mjs');

    // Ellenőrzés: létezik-e tsx
    const fs = require('fs');
    if (!fs.existsSync(tsxPath)) {
      return reject(new Error(`tsx nem található: ${tsxPath}`));
    }
    if (!fs.existsSync(serverScript)) {
      return reject(new Error(`server.ts nem található: ${serverScript}`));
    }

    // Felhasználói adatkönyvtár
    const userDataDir = path.join(app.getPath('userData'), 'StoryAlive-data');

    const env = {
      ...process.env,
      NODE_ENV: 'production',
      HOST: '127.0.0.1',
      PORT: String(PORT),
      STORYALIVE_ROOT_DIR: appRoot,
      STORYALIVE_DIST_DIR: path.join(appRoot, 'dist'),
      STORYALIVE_DATA_DIR: userDataDir,
      // 4. kör (3. rész): a process.execPath Electron-alatt az Electron
      // bináris. Enélkül a gyerekként indított "node" egy ÚJ Electron-ablakot
      // nyitna a szerver helyett. ELECTRON_RUN_AS_NODE=1 esetén az Electron
      // bináris Node-ként fut, így a tsx/server.ts helyesen elindul.
      ELECTRON_RUN_AS_NODE: '1'
    };

    // Node.exe elérési útja (csomagolt appban is a beépített Node-ot használjuk)
    const nodeExec = process.execPath;

    serverProcess = spawn(nodeExec, [tsxPath, serverScript], {
      cwd: appRoot,
      env,
      stdio: ['ignore', 'pipe', 'pipe']
    });

    let ready = false;

    const checkHealth = () => {
      http.get(`${SERVER_URL}/api/desktop-health`, (res) => {
        if (res.statusCode === 200 && !ready) {
          ready = true;
          clearInterval(healthInterval);
          clearTimeout(timeoutHandle);
          resolve();
        }
      }).on('error', () => { /* szerver még nem indult */ });
    };

    // Health check minden 500ms, 30 mp timeout
    const healthInterval = setInterval(checkHealth, 500);
    const timeoutHandle = setTimeout(() => {
      clearInterval(healthInterval);
      if (!ready) reject(new Error('A szerver nem állt készen 30 másodpercen belül.'));
    }, 30000);

    serverProcess.stdout.on('data', (data) => {
      const msg = data.toString().trim();
      console.log(`[Server] ${msg}`);
      // Azonnal ellenőrzünk ha a szerver "listening" üzenetet küld
      if (msg.includes('listening') || msg.includes('ready') || msg.includes('3001')) {
        setTimeout(checkHealth, 100);
      }
    });

    serverProcess.stderr.on('data', (data) => {
      console.error(`[Server Error] ${data.toString().trim()}`);
    });

    serverProcess.on('close', (code) => {
      console.log(`[Server] Leállt (exit code: ${code})`);
      clearInterval(healthInterval);
      clearTimeout(timeoutHandle);
      if (!ready) {
        reject(new Error(`Szerver korai leállás (exit code: ${code})`));
      }
    });
  });
}

// Főablak létrehozása
function createWindow() {
  const iconPath = path.join(
    app.isPackaged ? process.resourcesPath : __dirname,
    'public', 'icon.png'
  );

  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1024,
    minHeight: 768,
    icon: iconPath,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      webSecurity: true,
      // 2. kör (2026-12-12): böngésző-szintű homokozás. Az app nem használ
      // preloadot és nem igényel Node-ot a renderelőben, ezért biztonságos.
      sandbox: true,
      spellcheck: false
    },
    backgroundColor: '#0f172a', // Tailwind slate-900
    show: false
  });

  Menu.setApplicationMenu(null);

  // ─── 2. kör: Electron megerősítés ─────────────────────────────────────
  // 1) Semmilyen új ablak/popup nem nyílhat (az app mindent a saját UI-jában
  //    kezel); a külső linkeket sem engedjük eltéríteni az ablakot.
  // 2) A főablak csak a saját szerverünkre navigálhat.
  // 3) Engedélykérések: alapból tiltunk, csak a hangfelvétel (mikrofon) és a
  //    vágólap-írás marad engedélyezett.
  // 4) CSP Report-Only: nem töri el a meglévő inline/CDN szkripteket, de a
  //    megsértéseket a konzol jelzi — alap a szigorítás következő köréhez.
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith(SERVER_URL)) {
      event.preventDefault();
      console.warn('[Electron] Blokkolt navigáció:', url);
    }
  });
  mainWindow.webContents.on('will-attach-webview', (event) => {
    event.preventDefault();
  });

  const appSession = mainWindow.webContents.session;
  appSession.setPermissionRequestHandler((_wc, permission, callback) => {
    const allowed = permission === 'media' || permission === 'clipboard-sanitized-write';
    callback(allowed);
  });

  const CSP_REPORT_ONLY = [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://cdnjs.cloudflare.com https://unpkg.com",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    "img-src 'self' data: blob: https:",
    "media-src 'self' data: blob:",
    "worker-src 'self' blob:",
    "frame-src 'self' blob: data:",
    "connect-src 'self' http://127.0.0.1:3001 ws://127.0.0.1:3001 https:"
  ].join('; ');

  appSession.webRequest.onHeadersReceived((details, callback) => {
    if (details.url.startsWith(SERVER_URL)) {
      callback({
        responseHeaders: {
          ...details.responseHeaders,
          'Content-Security-Policy-Report-Only': [CSP_REPORT_ONLY]
        }
      });
    } else {
      callback({ responseHeaders: details.responseHeaders });
    }
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  mainWindow.loadURL(SERVER_URL);

  if (process.env.ELECTRON_DEV === '1') {
    mainWindow.webContents.openDevTools();
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// App indítása
app.whenReady().then(async () => {
  try {
    console.log('[Electron] Szerver indítása...');
    await startServer();
    console.log('[Electron] Szerver kész, ablak megnyitása...');
    createWindow();
  } catch (error) {
    console.error('[Electron] Indítási hiba:', error.message);
    dialog.showErrorBox(
      'StoryAlive – Indítási hiba',
      `A szerver nem tudott elindulni:\n\n${error.message}\n\nEllenőrizd, hogy a 3001-es port szabad-e.`
    );
    app.quit();
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

// Leállítás
app.on('window-all-closed', () => {
  if (serverProcess) {
    serverProcess.kill('SIGTERM');
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', () => {
  if (serverProcess) {
    serverProcess.kill('SIGTERM');
  }
});
