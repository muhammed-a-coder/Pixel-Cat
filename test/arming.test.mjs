// The arming rules. These exist because the window covers the whole desktop: a
// wrong "true" makes the desktop unclickable, a wrong "false" makes the pet dead.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createArming, ARMING_DEFAULTS } from '../src/shell/arming.mjs';

const tick = 16;

test('arms when the cursor is on the pet and lets go when it is not', () => {
  const a = createArming();
  a.cursor(0);
  assert.equal(a.evaluate({ hit: true, now: 0 }), true);
  // a single missed frame does not flap the window
  assert.equal(a.evaluate({ hit: false, now: tick }), true);
  // a sustained miss does let go
  assert.equal(a.evaluate({ hit: false, now: tick + ARMING_DEFAULTS.graceMs + 1 }), false);
});

test('never stays interactive when cursor positions stop arriving', () => {
  const a = createArming();
  let now = 0;
  a.cursor(now);
  assert.equal(a.evaluate({ hit: true, now }), true);
  // the poll stops: no more cursor updates, the pet must release the mouse
  now += ARMING_DEFAULTS.staleMs + tick;
  assert.equal(a.evaluate({ hit: true, now }), false, 'a stale cursor must fail safe to click-through');
});

test('a drag keeps the window interactive only while positions keep coming', () => {
  const a = createArming();
  let now = 0;
  a.cursor(now);
  a.setDragging(true, now);
  assert.equal(a.evaluate({ hit: true, now }), true);
  // dragging off the sprite stays interactive: the pointerup must still land here
  now += tick;
  a.cursor(now);
  assert.equal(a.evaluate({ hit: false, now }), true, 'a drag outside the sprite stays armed');

  // the pointerup never arrives and the cursor feed dies: disarm, so a lost
  // release can never leave the desktop captured
  now += ARMING_DEFAULTS.staleMs + tick;
  assert.equal(a.evaluate({ hit: false, now }), false, 'a stuck drag must release the desktop');
  assert.equal(a.snapshot().dragging, false, 'and it clears the drag');
});

test('after a stale disarm the window arms again as soon as positions resume', () => {
  const a = createArming();
  let now = 0;
  a.cursor(now);
  a.evaluate({ hit: true, now });
  now += 1000;
  assert.equal(a.evaluate({ hit: true, now }), false);
  a.cursor(now + 60);
  assert.equal(a.evaluate({ hit: true, now: now + 60 }), true);
});

test('a cursor that keeps missing never leaves the window armed', () => {
  const a = createArming();
  let now = 0;
  let armedFrames = 0;
  for (let i = 0; i < 600; i++) {
    now += tick;
    a.cursor(now);
    if (a.evaluate({ hit: false, now })) armedFrames++;
  }
  assert.equal(armedFrames, 0, 'never armed while the cursor is off the pet');
});

test('a cursor resting on the pet stays armed for as long as the feed is alive', () => {
  const a = createArming();
  let now = 0;
  let armedFrames = 0;
  for (let i = 0; i < 600; i++) {
    now += tick;
    a.cursor(now);
    if (a.evaluate({ hit: true, now })) armedFrames++;
  }
  assert.equal(armedFrames, 600, 'the pet stays clickable while the mouse sits on it');
});
