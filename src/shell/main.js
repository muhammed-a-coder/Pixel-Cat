'use strict';
// Electron main process.
//
// The window is a transparent, always-on-top, frameless sheet covering the
// display's work area. It ignores the mouse everywhere by default, and the
// renderer flips that per-pixel: it hit-tests the sprite it just painted and
// tells us when the cursor is over the cat or the fish. With `forward: true`
// Windows keeps delivering mousemove to the window while it is ignoring the
// mouse, which is what lets the renderer notice the cursor arriving back over
// the cat.
const { app, BrowserWindow, screen, ipcMain, Tray, Menu, nativeImage } = require('electron');
const path = require('node:path');
const { computeWindowBounds } = require('./workarea');

const SCALE = Math.min(12, Math.max(1, Number(process.env.PET_SCALE) || 4));
const LOOKS = [
  ['ginger', 'Ginger Tabby'],
  ['tuxedo', 'Tuxedo'],
  ['calico', 'Cream Calico'],
  ['shadow', 'Shadow'],
  ['snow', 'Snow'],
];

let win = null;
let tray = null;
let interactive = false;
let currentLook = 'ginger';

function applyBounds() {
  if (!win || win.isDestroyed()) return;
  const bounds = computeWindowBounds(screen.getPrimaryDisplay());
  win.setBounds(bounds);
  win.webContents.send('pet:bounds');
}

function createWindow() {
  const bounds = computeWindowBounds(screen.getPrimaryDisplay());
  win = new BrowserWindow({
    ...bounds,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: false,
    focusable: false,
    acceptFirstMouse: true,
    alwaysOnTop: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });

  // above normal windows, including most full-screen apps
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.setMenuBarVisibility(false);
  // click-through until the renderer says the cursor is on the pet
  win.setIgnoreMouseEvents(true, { forward: true });

  win.loadFile(path.join(__dirname, '..', 'ui', 'index.html'), {
    query: { scale: String(SCALE) },
  });
  win.once('ready-to-show', () => win.showInactive());

  win.on('closed', () => { win = null; });
}

function setInteractive(value) {
  const next = !!value;
  if (next === interactive) return;
  interactive = next;
  if (!win || win.isDestroyed()) return;
  win.setIgnoreMouseEvents(!next, { forward: true });
}

function buildTray() {
  const iconPath = path.join(__dirname, '..', '..', 'assets', 'tray.png');
  let image = nativeImage.createFromPath(iconPath);
  if (image.isEmpty()) image = nativeImage.createEmpty();
  tray = new Tray(image);
  tray.setToolTip('Pixel Cat');
  const menu = Menu.buildFromTemplate([
    {
      label: 'Look',
      submenu: LOOKS.map(([id, label]) => ({
        label,
        type: 'radio',
        checked: id === currentLook,
        click: () => {
          currentLook = id;
          if (win && !win.isDestroyed()) win.webContents.send('pet:set-look', id);
        },
      })),
    },
    { type: 'separator' },
    {
      label: 'Quit Pixel Cat',
      click: () => { app.isQuitting = true; app.quit(); },
    },
  ]);
  tray.setContextMenu(menu);
}

ipcMain.on('pet:set-interactive', (_event, value) => setInteractive(value));

// `--selftest` boots the real app, reports what the window ended up with, grabs
// one frame of the live window and quits. Used to prove the shell runs end to end
// without a human at the keyboard.
const SELFTEST = process.argv.includes('--selftest');

function runSelfTest() {
  const out = { scale: SCALE, workArea: screen.getPrimaryDisplay().workArea, bounds: win.getBounds() };
  setTimeout(async () => {
    try {
      out.renderer = await win.webContents.executeJavaScript(
        'window.__pet ? { ok: true, state: window.__pet.state, floorY: window.__pet.floorY, width: window.__pet.width } : { ok: false }');
      out.ignoreMouse = interactive === false;
      const image = await win.capturePage();
      const png = image.toPNG();
      require('node:fs').writeFileSync(process.env.SELFTEST_OUT || '/tmp/electron-selftest.png', png);
      out.capturedBytes = png.length;
    } catch (err) {
      out.error = String(err && err.message || err);
    }
    console.log('SELFTEST ' + JSON.stringify(out));
    app.isQuitting = true;
    app.quit();
  }, 2500);
}

app.whenReady().then(() => {
  createWindow();
  buildTray();
  if (SELFTEST) win.webContents.once('did-finish-load', runSelfTest);

  screen.on('display-metrics-changed', applyBounds);
  screen.on('display-added', applyBounds);
  screen.on('display-removed', applyBounds);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => app.quit());
