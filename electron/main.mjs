import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { app, BrowserWindow, dialog, Menu, shell } from 'electron';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const isDev = process.env.VYAPAR_ELECTRON_DEV === '1' || process.argv.includes('--dev');

let mainWindow = null;
let httpServer = null;
let dbClient = null;

function parseAndApplyEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return false;
  const raw = fs.readFileSync(filePath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    let value = trimmed.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
  return true;
}

function loadDesktopEnv() {
  const candidates = [
    path.join(app.getPath('userData'), '.env'),
    process.resourcesPath ? path.join(process.resourcesPath, '.env') : '',
    path.join(app.getAppPath(), '.env'),
    path.resolve(__dirname, '..', '.env'),
    path.resolve(process.cwd(), '.env'),
  ].filter(Boolean);

  for (const candidate of candidates) {
    parseAndApplyEnvFile(candidate);
  }

  if (!process.env.DATABASE_URL) {
    process.env.DATABASE_URL = `file:${path.join(app.getPath('userData'), 'vyaparcloud.db')}`;
  }
  if (!process.env.JWT_SECRET) {
    process.env.JWT_SECRET = 'vyaparcloud-desktop-local-jwt-secret-change-me';
  }
}

function listenOnPort(expressApp, port) {
  return new Promise((resolve, reject) => {
    const server = http.createServer(expressApp);
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      server.removeListener('error', reject);
      const addr = server.address();
      const boundPort = typeof addr === 'object' && addr ? addr.port : port;
      resolve({ server, port: boundPort });
    });
  });
}

async function startEmbeddedBackend() {
  loadDesktopEnv();

  const appRoot = app.getAppPath();
  if (!process.env.VYAPAR_CLIENT_DIST) {
    const distCandidate = path.join(appRoot, 'client', 'dist');
    if (fs.existsSync(path.join(distCandidate, 'index.html'))) {
      process.env.VYAPAR_CLIENT_DIST = distCandidate;
    }
  }

  const [{ createApp }, { createDbClient }, { runMigrations }] = await Promise.all([
    import('../server/dist/server/src/app.js'),
    import('../server/dist/server/src/db.js'),
    import('../server/dist/server/src/schema.js'),
  ]);

  dbClient = await createDbClient();
  await runMigrations(dbClient);

  const expressApp = createApp(dbClient);
  const preferredPort = Number(process.env.VYAPAR_DESKTOP_PORT || 41234);

  let bound;
  try {
    bound = await listenOnPort(expressApp, preferredPort);
  } catch (err) {
    if (err && typeof err === 'object' && err.code === 'EADDRINUSE') {
      bound = await listenOnPort(expressApp, 0);
    } else {
      throw err;
    }
  }

  httpServer = bound.server;
  const serverUrl = `http://127.0.0.1:${bound.port}`;
  console.log(`VyaparCloud Desktop backend ready at ${serverUrl} (db: ${dbClient.dialect})`);
  return serverUrl;
}

function createAppMenu(windowRef, baseUrl) {
  const template = [
    {
      label: 'File',
      submenu: [
        {
          label: 'Print Page',
          accelerator: 'CmdOrCtrl+P',
          click: () => windowRef.webContents.print(),
        },
        {
          label: 'Open Data Folder',
          click: () => shell.openPath(app.getPath('userData')),
        },
        { type: 'separator' },
        { role: 'quit', label: 'Exit Prime Kishan' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        {
          label: 'Home',
          click: () => windowRef.loadURL(baseUrl),
        },
        { role: 'reload' },
        { role: 'forceReload' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
        ...(isDev ? [{ role: 'toggleDevTools' }] : []),
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function resolveIconPath() {
  const candidates = [
    path.join(__dirname, 'icon.png'),
    path.join(app.getAppPath(), 'electron', 'icon.png'),
  ];
  return candidates.find((p) => fs.existsSync(p));
}

function createWindow(targetUrl) {
  const iconPath = resolveIconPath();
  mainWindow = new BrowserWindow({
    width: 1366,
    height: 860,
    minWidth: 1024,
    minHeight: 680,
    title: 'Prime Kishan — GST Billing & Invoicing',
    backgroundColor: '#f8fafc',
    show: false,
    ...(iconPath ? { icon: iconPath } : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  createAppMenu(mainWindow, targetUrl);

  const localOrigin = new URL(targetUrl).origin;
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    try {
      const parsed = new URL(url);
      if (parsed.origin === localOrigin) {
        return { action: 'allow' };
      }
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:' || parsed.protocol === 'mailto:') {
        shell.openExternal(url);
      }
    } catch {
      // Ignore malformed external URLs
    }
    return { action: 'deny' };
  });

  mainWindow.once('ready-to-show', () => {
    if (!mainWindow) return;
    mainWindow.maximize();
    mainWindow.show();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.loadURL(targetUrl);
}

async function shutdownBackend() {
  if (httpServer) {
    await new Promise((resolve) => httpServer.close(() => resolve()));
    httpServer = null;
  }
  if (dbClient) {
    try {
      await dbClient.close();
    } catch {
      // Ignore DB close error on exit
    }
    dbClient = null;
  }
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    try {
      const targetUrl = isDev
        ? process.env.VYAPAR_DEV_URL || 'http://localhost:5173'
        : await startEmbeddedBackend();

      if (process.env.VYAPAR_SMOKE_TEST === '1') {
        const res = await fetch(`${targetUrl}/api/health`);
        const health = await res.json();
        console.log('SMOKE_HEALTH:', JSON.stringify(health));
        await shutdownBackend();
        app.quit();
        return;
      }

      createWindow(targetUrl);
    } catch (err) {
      const msg = err instanceof Error ? err.stack || err.message : String(err);
      console.error('Prime Kishan startup failure:', msg);
      dialog.showErrorBox(
        'Prime Kishan Startup Error',
        `Could not start Prime Kishan Desktop.\n\n${msg}`,
      );
      await shutdownBackend();
      app.quit();
    }
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });

  app.on('before-quit', async (event) => {
    if (httpServer || dbClient) {
      event.preventDefault();
      await shutdownBackend();
      app.exit(0);
    }
  });
}
