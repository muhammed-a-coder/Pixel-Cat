// The shell's defaults are the two things that decide what the pet looks like on
// someone's screen, and neither can be imported without Electron. Reading the
// source is the honest way to lock them down.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const main = readFileSync(new URL('../src/shell/main.js', import.meta.url), 'utf8');
const app = readFileSync(new URL('../src/ui/app.mjs', import.meta.url), 'utf8');
const preload = readFileSync(new URL('../src/shell/preload.js', import.meta.url), 'utf8');

test('the default pixel scale is 2, with PET_SCALE overriding and a 1-12 clamp', () => {
  assert.match(main, /const SCALE = Math\.min\(12, Math\.max\(1, Number\(process\.env\.PET_SCALE\) \|\| 2\)\);/);
  assert.match(app, /const scale = Math\.max\(1, Math\.floor\(Number\(params\.get\('scale'\)\) \|\| 2\)\);/);
});

test('the tray offers four sizes and the tick follows the live scale', () => {
  assert.match(main, /const SIZES = \[\['Small', 1\], \['Medium', 2\], \['Large', 4\], \['Extra large', 6\]\];/);
  assert.match(main, /label: 'Size',\s+submenu:/, 'there is a Size submenu');
  assert.match(main, /function setScale\(next\)/, 'and a setScale');
  assert.match(main, /checked: value === currentScale/, 'the radio tick follows the live scale');
  assert.match(main, /let currentScale = SCALE;/, 'it starts on the default scale');
});

test('the shell feeds the renderer a polled cursor position', () => {
  assert.match(main, /screen\.getCursorScreenPoint\(\)/, 'main polls the OS cursor');
  assert.match(main, /'pet:cursor'/, 'and sends it to the renderer');
  assert.match(readFileSync(new URL('../src/shell/preload.js', import.meta.url), 'utf8'),
    /onCursor:/, 'the renderer can subscribe to it');
});

test('the pet is not always-on-top by default, and the tray can turn it on', () => {
  assert.match(main, /let alwaysOnTop = false;/, 'default is off');
  assert.match(main, /alwaysOnTop,\n\s+show: false,/, 'the window is created with that default');
  assert.doesNotMatch(main, /setAlwaysOnTop\(true, 'screen-saver'\);\n\s+win\.setVisibleOnAllWorkspaces/,
    'nothing forces it on top at startup');
  assert.match(main, /label: 'Always on top',\s+type: 'checkbox',/, 'the tray has the toggle');
  assert.match(main, /function setOnTop\(value\)/, 'and a helper that applies it');
});

// These exist because a bad edit once deleted the shell integration from the
// renderer: the tray stopped changing the look, the cursor feed went nowhere, and
// nothing failed, because nothing checked.
test('the renderer still talks to the shell', () => {
  for (const hook of ['shell.onCursor(', 'shell.onLook(', 'shell.onBounds(', 'shell.setInteractive(']) {
    assert.ok(app.includes(hook), `app.mjs lost ${hook}`);
  }
  for (const channel of ['onCursor:', 'onLook:', 'onBounds:', 'setInteractive:']) {
    assert.ok(preload.includes(channel), `preload lost ${channel}`);
  }
  assert.match(main, /'pet:cursor'/, 'main still sends the cursor');
  assert.match(main, /'pet:set-interactive'/, 'and still receives the arming state');
});

test('only one copy of the pet can run', () => {
  assert.match(main, /app\.requestSingleInstanceLock\(\)/, 'there is a single instance lock');
  assert.match(main, /app\.on\('second-instance'/, 'and a second-instance handler');
});

test('the window is activatable, so Windows delivers its clicks', () => {
  assert.ok(!/focusable:\s*false/.test(main), 'focusable:false makes clicks unreliable on Windows');
});

test('a renderer that stops confirming releases the mouse', () => {
  assert.match(main, /interactiveAt/, 'main tracks when it last heard from the renderer');
  assert.match(main, /setIgnoreMouseEvents\(true, \{ forward: true \}\)/, 'and forces click-through when it goes quiet');
  assert.match(app, /now - lastSentAt > 200/, 'the renderer re-confirms while armed');
});

test('pointer events have a mouse-event fallback', () => {
  assert.match(app, /sawPointerEvent/, 'there is a fallback path');
  assert.match(app, /addEventListener\('mousemove'/, 'mousemove is handled');
  assert.match(app, /addEventListener\('mousedown'/, 'mousedown is handled');
});
