// The window placement rule: take the work area the OS reports (it already
// excludes the taskbar wherever it is docked) and stand the cat on its bottom
// edge. No taskbar detection anywhere in this codebase.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { computeWindowBounds, artSize, floorFor } = require('../src/shell/workarea.js');

test('the window is exactly the work area, for every taskbar position', () => {
  const cases = [
    { name: 'taskbar at the bottom', workArea: { x: 0, y: 0, width: 1920, height: 1040 } },
    { name: 'taskbar at the top', workArea: { x: 0, y: 40, width: 1920, height: 1040 } },
    { name: 'taskbar on the left', workArea: { x: 62, y: 0, width: 1858, height: 1080 } },
    { name: 'taskbar on the right', workArea: { x: 0, y: 0, width: 1858, height: 1080 } },
    { name: 'second monitor, offset origin', workArea: { x: 1920, y: -200, width: 2560, height: 1400 } },
    { name: 'scaled display', workArea: { x: 0, y: 0, width: 1280, height: 680 } },
  ];
  for (const c of cases) {
    const bounds = computeWindowBounds({ workArea: c.workArea });
    assert.deepEqual(bounds, c.workArea, c.name);
  }
});

test('the cat stands on the bottom edge of the work area', () => {
  const bounds = computeWindowBounds({ workArea: { x: 0, y: 0, width: 1920, height: 1040 } });
  for (const scale of [3, 4, 5]) {
    const art = artSize(bounds, scale);
    const floor = floorFor(art.height);
    const gap = (art.height - floor) * scale;
    assert.ok(gap >= 0 && gap <= 2 * scale, `scale ${scale}: feet ${gap}px above the bottom`);
    assert.ok(Math.abs(art.width * scale - bounds.width) < scale, 'art width covers the work area');
  }
});

test('a display without a work area is rejected instead of guessed at', () => {
  assert.throws(() => computeWindowBounds({}), /workArea/);
  assert.throws(() => computeWindowBounds(null), /workArea/);
});
