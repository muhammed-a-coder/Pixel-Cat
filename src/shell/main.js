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

const SCALE = Math.min(12, Math.max(1, Number(process.env.PET_SCALE) || 2));
const LOOKS = [
  ['ginger', 'Ginger Tabby'],
  ['tuxedo', 'Tuxedo'],
  ['calico', 'Cream Calico'],
  ['shadow', 'Shadow'],
  ['snow', 'Snow'],
];

// The pet is drawn at an integer zoom; the tray's Size menu picks between these.
const SIZES = [['Small', 1], ['Medium', 2], ['Large', 4], ['Extra large', 6]];
let currentScale = SCALE;

let win = null;
let tray = null;
let interactive = false;
let currentLook = 'tuxedo';
// Off by default: the pet belongs on the desktop, not on top of whatever you are
// working in. The tray menu can put it back on top for anyone who wants that.
let alwaysOnTop = false;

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
    // The window stays activatable on purpose. A window Windows refuses to
    // activate is a window it can be unreliable about delivering clicks to, and
    // being clickable matters more than never taking focus. It is shown with
    // showInactive(), so it still does not steal focus just by appearing.
    acceptFirstMouse: true,
    alwaysOnTop,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });

  win.setAlwaysOnTop(alwaysOnTop, 'screen-saver');
  win.setVisibleOnAllWorkspaces(true);
  win.setMenuBarVisibility(false);
  // click-through until the renderer says the cursor is on the pet
  win.setIgnoreMouseEvents(true, { forward: true });

  win.loadFile(path.join(__dirname, '..', 'ui', 'index.html'), {
    query: { scale: String(currentScale) },
  });
  win.once('ready-to-show', () => win.showInactive());

  win.webContents.on('did-start-loading', () => setInteractive(false));
  win.webContents.on('console-message', (...args) => {
    // Electron 36+ passes one event object, older versions pass positional args
    const event = args[0];
    const level = typeof event === 'object' && event !== null && 'level' in event ? event.level : args[1];
    const message = typeof event === 'object' && event !== null && 'message' in event ? event.message : args[2];
    if (level === 'error' || level === 3) console.log('[renderer error]', message);
  });
  win.webContents.on('render-process-gone', (_event, details) => {
    console.log('[renderer gone]', JSON.stringify(details));
  });
  win.webContents.on('preload-error', (_event, preloadPath, error) => {
    console.log('[preload error]', preloadPath, String(error));
  });

  // The shell knows where the cursor is even when the window is ignoring the
  // mouse and Chromium has missed a move. Two numbers every 60 ms keep the
  // renderer's hover state honest, which is what makes a second pickup reliable.
  const cursorTimer = setInterval(() => {
    if (!win || win.isDestroyed() || win.webContents.isLoading()) return;
    const point = screen.getCursorScreenPoint();
    const area = win.getContentBounds();
    win.webContents.send('pet:cursor', { x: point.x - area.x, y: point.y - area.y });
  }, 60);
  win.on('closed', () => clearInterval(cursorTimer));

  win.on('closed', () => { win = null; });
}

// A normal window sits behind whatever else is on screen: another window covering
// that part of the desktop hides the cat, and it cannot be clicked through the
// window on top of it. That is the intended behaviour. Being genuinely *under*
// the desktop icons needs reparenting into the Windows desktop (WorkerW), which
// this app does not do; the toggle here is the honest version of "on top".
function setOnTop(value) {
  alwaysOnTop = !!value;
  if (!win || win.isDestroyed()) return;
  win.setAlwaysOnTop(alwaysOnTop, 'screen-saver');
}

// Changing the size reloads the renderer with the new zoom: the sprite scale is
// baked into the page's coordinate system, so a reload is the honest way to
// change it. The pet starts again from a fresh state.
function setScale(next) {
  if (!SIZES.some(([, value]) => value === next) || next === currentScale) return;
  currentScale = next;
  if (win && !win.isDestroyed()) {
    win.loadFile(path.join(__dirname, '..', 'ui', 'index.html'), {
      query: { scale: String(currentScale) },
    });
  }
  buildTray();   // rebuild so the tick matches the live scale
}

let interactiveAt = 0;

function setInteractive(value) {
  const next = !!value;
  if (next === interactive) {
    if (next) interactiveAt = Date.now();   // the renderer's heartbeat
    return;
  }
  interactive = next;
  interactiveAt = Date.now();
  if (!win || win.isDestroyed()) return;
  win.setIgnoreMouseEvents(!next, { forward: true });
}

// Fail safe. The renderer re-confirms every 200 ms while the cursor is on the pet.
// If that stops (a stall, a crash, a lost message) the window lets go of the mouse
// rather than keeping the desktop captured.
setInterval(() => {
  if (!interactive) return;
  if (Date.now() - interactiveAt <= 900) return;
  interactive = false;
  interactiveAt = 0;
  if (win && !win.isDestroyed()) win.setIgnoreMouseEvents(true, { forward: true });
}, 250);

function buildTray() {
  const iconPath = path.join(__dirname, '..', '..', 'assets', 'tray.png');
  let image = nativeImage.createFromPath(iconPath);
  if (image.isEmpty()) image = nativeImage.createEmpty();
  tray = new Tray(image);
  tray.setToolTip('Pixel Cat');
  const menu = Menu.buildFromTemplate([
    {
      label: 'Size',
      submenu: SIZES.map(([label, value]) => ({
        label: `${label} (${value}x)`,
        type: 'radio',
        checked: value === currentScale,
        click: () => setScale(value),
      })),
    },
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
    {
      label: 'Always on top',
      type: 'checkbox',
      checked: alwaysOnTop,
      click: (item) => setOnTop(item.checked),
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
      // the tray checkbox path, end to end
      setOnTop(true);
      out.onTopAfterEnable = win.isAlwaysOnTop();
      setOnTop(false);
      out.onTopAfterDisable = win.isAlwaysOnTop();
      out.scale = currentScale;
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

// One pet only. A second copy would stack another transparent window over the
// work area, and the two would fight over who owns the mouse: one ignoring it
// while the other captures it, which looks exactly like a dead desktop and a pet
// that cannot be clicked.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    // The first copy is the pet. A second launch changes nothing.
  });
  start();
}

function start() {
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
}
