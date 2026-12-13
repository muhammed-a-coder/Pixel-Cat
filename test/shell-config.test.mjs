// The shell's defaults are the two things that decide what the pet looks like on
// someone's screen, and neither can be imported without Electron. Reading the
// source is the honest way to lock them down.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const main = readFileSync(new URL('../src/shell/main.js', import.meta.url), 'utf8');
const app = readFileSync(new URL('../src/ui/app.mjs', import.meta.url), 'utf8');

test('the default pixel scale is 2, with PET_SCALE overriding and a 1-12 clamp', () => {
  assert.match(main, /const SCALE = Math\.min\(12, Math\.max\(1, Number\(process\.env\.PET_SCALE\) \|\| 2\)\);/);
  assert.match(app, /const scale = Math\.max\(1, Math\.floor\(Number\(params\.get\('scale'\)\) \|\| 2\)\);/);
});

test('the pet is not always-on-top by default, and the tray can turn it on', () => {
  assert.match(main, /let alwaysOnTop = false;/, 'default is off');
  assert.match(main, /alwaysOnTop,\n\s+show: false,/, 'the window is created with that default');
  assert.doesNotMatch(main, /setAlwaysOnTop\(true, 'screen-saver'\);\n\s+win\.setVisibleOnAllWorkspaces/,
    'nothing forces it on top at startup');
  assert.match(main, /label: 'Always on top',\s+type: 'checkbox',/, 'the tray has the toggle');
  assert.match(main, /function setOnTop\(value\)/, 'and a helper that applies it');
});
