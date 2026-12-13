// The renderer: a plain HTML page and a canvas, driven by plain modules. It runs
// three ways with the same code path:
//   - inside the Electron shell (window.petShell is present, the window is
//     click-through and covers the desktop work area)
//   - opened directly in a browser for development (?demo=1)
//   - headless with ?stage=<name>, which freezes one state so the screenshot
//     harness can capture the app's own frames
import {
  createPet, update, snapshot, setLook, interact,
  grabFish, moveFish, throwFish, poseFor,
} from '../pet/engine.mjs';
import { buildScene } from '../pet/scene.mjs';
import { createArming } from '../shell/arming.mjs';
import { hitTest } from '../pet/hit.mjs';
import { drawSprite, drawFish, drawShadow, drawZzz } from '../pet/draw.mjs';
import { LOOKS, LOOK_IDS, getLook } from '../pet/palette.mjs';

const params = new URLSearchParams(location.search);
const scale = Math.max(1, Math.floor(Number(params.get('scale')) || 2));
const stageName = params.get('stage');
const withBackdrop = params.get('backdrop') === '1';
const shell = window.petShell || null;

const canvas = document.getElementById('stage');
const ctx = canvas.getContext('2d');
ctx.imageSmoothingEnabled = false;

let artW = 0;
let artH = 0;
let pet = null;
let lastInteractive = null;
let dragging = false;
let pointerTrail = [];

function measure() {
  const cssW = Math.max(1, window.innerWidth);
  const cssH = Math.max(1, window.innerHeight);
  canvas.width = cssW;
  canvas.height = cssH;
  canvas.style.width = `${cssW}px`;
  canvas.style.height = `${cssH}px`;
  artW = Math.floor(cssW / scale);
  artH = Math.floor(cssH / scale);
  ctx.imageSmoothingEnabled = false;
}

function newPet() {
  return createPet({
    width: artW,
    height: artH,
    floorY: artH - 2,
    nowMs: Date.now(),
    lookId: params.get('look') || 'tuxedo',
  });
}

// ---------------------------------------------------------------- drawing ---

function paintBackdrop() {
  // Stand-in for the desktop in screenshots only: a flat two-tone gradient, no
  // taskbar, no icons, nothing pretending to be a Windows desktop.
  const g = ctx.createLinearGradient(0, 0, 0, canvas.height);
  g.addColorStop(0, '#1b2130');
  g.addColorStop(0.7, '#2a3244');
  g.addColorStop(1, '#333c50');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
}

// --------------------------------------------------------------- painting ---
// Painting is the expensive part: the window is transparent, so every repaint
// costs a full composite of a desktop-sized surface. Two things keep that down:
// only the box that actually changed is cleared and redrawn, and a frame that
// would look identical to the last one is not painted at all.
function boxOf(item) {
  const f = item.frame;
  const pad = 4;
  if (item.rot) {
    const r = Math.max(f.w, f.h) * 0.8 + pad;
    return { x: (item.x - r) * scale, y: (item.y - r) * scale, w: r * 2 * scale, h: r * 2 * scale };
  }
  return {
    x: (item.x - f.anchor.x - pad) * scale,
    y: (item.y - f.anchor.y - pad) * scale,
    w: (f.w + pad * 2) * scale,
    h: (f.h + pad * 2) * scale,
  };
}

function drawItem(item) {
  if (item.kind === 'fish') {
    drawFish(ctx, item.x * scale, item.y * scale, scale, item.flip, item.rot);
    return;
  }
  drawShadow(ctx, item.x * scale, item.y * scale, scale, 19);
  drawSprite(ctx, item.frame, getLook(item.lookId), item.x * scale, item.y * scale, scale, item.flip);
}

// What a paint would look like, cheaply: sprite identity plus rounded position.
// Frames are cached per pose, so the same pose is literally the same object.
function sceneSig(scene, target) {
  let sig = target.asleep ? `z${Math.round(target.t * 2)}|` : '';
  for (const it of scene.items) {
    sig += it.kind === 'cat'
      ? `c${it.frame.id}|${Math.round(it.x)}|${Math.round(it.y)}|${it.flip ? 1 : 0}|${it.lookId};`
      : `f${Math.round(it.x)}|${Math.round(it.y)}|${it.flip ? 1 : 0}|${Math.round(it.rot * 100)};`;
  }
  return sig;
}

let paintedBoxes = [];
let paintedSig = null;
let lastScene = null;

function paint(scene, target) {
  const boxes = scene.items.map(boxOf);
  if (target.asleep) {
    boxes.push({ x: (target.x - 3) * scale, y: (target.floorY - 26) * scale, w: 26 * scale, h: 26 * scale });
  }
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const b of boxes.concat(paintedBoxes)) {
    if (b.x < x0) x0 = b.x;
    if (b.y < y0) y0 = b.y;
    if (b.x + b.w > x1) x1 = b.x + b.w;
    if (b.y + b.h > y1) y1 = b.y + b.h;
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const full = withBackdrop || !Number.isFinite(x0);
  if (full) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (withBackdrop) paintBackdrop();
  } else {
    x0 = Math.max(0, Math.floor(x0));
    y0 = Math.max(0, Math.floor(y0));
    x1 = Math.min(canvas.width, Math.ceil(x1));
    y1 = Math.min(canvas.height, Math.ceil(y1));
    ctx.clearRect(x0, y0, x1 - x0, y1 - y0);
  }
  for (const it of scene.items) {
    if (!full) {
      const b = boxOf(it);
      if (b.x + b.w < x0 || b.x > x1 || b.y + b.h < y0 || b.y > y1) continue;
    }
    drawItem(it);
  }
  if (target.asleep) drawZzz(ctx, target.x, target.floorY, scale, target.t);
  paintedBoxes = boxes;
  paintedSig = sceneSig(scene, target);
  lastScene = scene;
}

// Full repaint. Used by the frozen screenshot states and by a resize.
function render(target = pet) {
  const scene = buildScene(target, { scale });
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (withBackdrop) paintBackdrop();
  for (const item of scene.items) drawItem(item);
  if (target.asleep) drawZzz(ctx, target.x, target.floorY, scale, target.t);
  paintedBoxes = scene.items.map(boxOf);
  paintedSig = sceneSig(scene, target);
  lastScene = scene;
  return scene;
}

// ------------------------------------------------------------------ input ---

function toArt(ev) {
  return { x: ev.clientX / scale, y: ev.clientY / scale };
}

function setInteractive(value) {
  if (value === lastInteractive) return;
  lastInteractive = value;
  if (shell) shell.setInteractive(value);
  else document.body.style.cursor = value ? 'pointer' : 'default';
}

function rememberPointer(p) {
  const now = performance.now();
  pointerTrail.push({ ...p, t: now });
  while (pointerTrail.length > 2 && now - pointerTrail[0].t > 90) pointerTrail.shift();
}

function pointerVelocity() {
  if (pointerTrail.length < 2) return { vx: 0, vy: 0 };
  const a = pointerTrail[0];
  const b = pointerTrail[pointerTrail.length - 1];
  const dt = Math.max(0.016, (b.t - a.t) / 1000);
  return { vx: (b.x - a.x) / dt, vy: (b.y - a.y) / dt };
}

// Where the cursor is, in window pixels. Two sources feed this: real pointer
// events, and a position the shell polls from the OS. The poll matters because a
// click-through window can miss a move event.
//
// Whether the window takes the mouse is decided by createArming, which fails
// safe: no fresh cursor position means click-through, and a drag only stays armed
// while positions keep arriving. A transparent window that latches on makes the
// desktop unusable, so every path out of this code prefers letting go.
const arming = createArming();
let cursor = null;
let lastSentAt = -Infinity;
let dragStartedAt = 0;

function noteCursor(x, y, now) {
  cursor = { x, y };
  arming.cursor(now);
}

function applyInteractive(want, now) {
  if (!want) {
    setInteractive(false);
    return;
  }
  // Re-send while armed. The shell disarms a window that stops hearing from the
  // renderer, so this doubles as a heartbeat against a stalled page.
  if (lastInteractive !== true || now - lastSentAt > 200) {
    lastSentAt = now;
    setInteractive(true);
  }
}

function updateHover(now = performance.now()) {
  // self-heal: if the fish is no longer in our hand there is no drag to hold open
  if (dragging && pet.fish.state !== 'held') {
    dragging = false;
    arming.setDragging(false, now);
  }
  if (dragging && now - dragStartedAt > 15000) {
    // a release we never saw: end it rather than hold the desktop hostage
    endDrag(true, 0, -120);
  }
  let hit = false;
  if (lastScene && cursor) hit = hitTest(lastScene, cursor.x / scale, cursor.y / scale) !== null;
  applyInteractive(arming.evaluate({ hit, now }), now);
}

function endDrag(throwIt, vx = 0, vy = -120) {
  if (!dragging) return;
  dragging = false;
  arming.setDragging(false, performance.now());
  if (throwIt && pet.fish.state === 'held') throwFish(pet, vx, vy);
  pointerTrail = [];
}

window.addEventListener('pointermove', (ev) => {
  sawPointerEvent = true;
  const p = toArt(ev);
  noteCursor(ev.clientX, ev.clientY, performance.now());
  if (dragging) {
    moveFish(pet, p.x, p.y);
    rememberPointer(p);
    setInteractive(true);
    return;
  }
  updateHover();
});

// Pointer events are the primary path, mouse events the fallback: on Windows a
// click-through window forwards raw mouse messages, and if the browser does not
// turn them into pointer events for any reason, the pet would never arm.
let sawPointerEvent = false;

function handlePress(ev) {
  const p = toArt(ev);
  noteCursor(ev.clientX, ev.clientY, performance.now());
  // a press is rare: rebuild the scene so the hit test is exact, not a frame old
  const scene = buildScene(pet, { scale });
  lastScene = scene;
  const hit = hitTest(scene, p.x, p.y);
  if (hit === 'fish' && pet.fish.state !== 'caught') {
    dragging = true;
    dragStartedAt = performance.now();
    arming.setDragging(true, dragStartedAt);
    pointerTrail = [];
    rememberPointer(p);
    grabFish(pet);
    setInteractive(true);
    // keep receiving moves and the release even if the cursor slips off the window
    if (ev.pointerId !== undefined) {
      try { ev.target.setPointerCapture(ev.pointerId); } catch { /* not fatal */ }
    }
    return;
  }
  if (hit === 'cat') {
    interact(pet, ev.button === 2 ? 'poke' : 'pet');
  }
}

function handleRelease() {
  if (!dragging) return;
  const { vx, vy } = pointerVelocity();
  endDrag(true, vx, vy);
}

window.addEventListener('pointerdown', (ev) => {
  sawPointerEvent = true;
  handlePress(ev);
});

window.addEventListener('pointerup', () => handleRelease());

window.addEventListener('mousemove', (ev) => {
  noteCursor(ev.clientX, ev.clientY, performance.now());
  if (!sawPointerEvent) updateHover();
});
window.addEventListener('mousedown', (ev) => { if (!sawPointerEvent) handlePress(ev); });
window.addEventListener('mouseup', () => { if (!sawPointerEvent) handleRelease(); });

window.addEventListener('pointercancel', () => endDrag(true, 0, -120));
window.addEventListener('lostpointercapture', () => endDrag(true, 0, -120));
window.addEventListener('blur', () => endDrag(true, 0, -120));
document.addEventListener('mouseleave', () => endDrag(true, 0, -120));
document.addEventListener('visibilitychange', () => { if (document.hidden) endDrag(true, 0, -120); });

// The shell pushes the OS cursor position, changes the look from the tray, and
// tells us when the work area changed. This block was dropped by a bad edit once
// already; there is a test that it is present.
if (shell && shell.onCursor) {
  shell.onCursor((pos) => {
    noteCursor(pos.x, pos.y, performance.now());
    updateHover();
  });
}
if (shell && shell.onLook) shell.onLook((id) => { if (LOOKS[id]) setLook(pet, id); });
if (shell && shell.onBounds) {
  shell.onBounds(() => {
    measure();
    pet.width = artW;
    pet.height = artH;
    pet.floorY = artH - 2;
    pet.x = Math.min(pet.x, artW - 16);
    pet.targetX = Math.min(pet.targetX, artW - 16);
    pet.fish.x = Math.min(pet.fish.x, artW - 8);
    pet.fish.y = Math.min(pet.fish.y, pet.floorY - 4);
    render();
  });
}
window.addEventListener('resize', () => {
  if (shell) return;
  measure();
  pet.width = artW;
  pet.height = artH;
  pet.floorY = artH - 2;
  pet.x = Math.min(pet.x, artW - 16);
  render();
});

window.addEventListener('keydown', (ev) => {
  const idx = Number(ev.key) - 1;
  if (idx >= 0 && idx < LOOK_IDS.length) setLook(pet, LOOK_IDS[idx]);
});

// ------------------------------------------------------------------ stages ---
// Frozen states for the screenshot harness. Each one is the real pet object and
// the real renderer: only the state fields are set instead of waiting for them.
function setupStage(name) {
  const p = newPet();
  const mid = Math.round(artW * 0.45);
  p.x = mid;
  p.facing = 1;
  switch (name) {
    case 'walking':
      p.state = 'walk';
      p.walkFor = 30;
      p.targetX = artW - 24;
      p.phase = 0.28;
      p.fish.x = artW * 0.86;
      p.fish.y = p.floorY - 4;
      break;
    case 'chasing':
      p.state = 'chase';
      p.x = Math.round(artW * 0.30);
      p.facing = 1;
      p.phase = 0.62;
      p.fish.state = 'flying';
      p.fish.x = Math.round(artW * 0.64);
      p.fish.y = p.floorY - 21;
      p.fish.vx = 40;
      p.fish.vy = -10;
      p.fish.rot = 0.3;
      p.fish.lastActionT = 0;
      break;
    case 'catching':
      p.state = 'catch';
      p.stateT = 0.05;
      p.x = Math.round(artW * 0.52);
      p.facing = 1;
      p.fish.state = 'resting';
      p.fish.x = p.x + 12;
      p.fish.y = p.floorY - 8;
      break;
    case 'asleep':
      p.nowMs = new Date('2026-12-13T23:42:00').getTime();
      p.state = 'sleep';
      p.asleep = true;
      p.sleepReason = 'night';
      p.t = 4;
      p.x = Math.round(artW * 0.42);
      p.fish.x = artW * 0.72;
      p.fish.y = p.floorY - 4;
      break;
    case 'napping':
      p.nowMs = new Date('2026-12-13T14:20:00').getTime();
      p.state = 'sleep';
      p.asleep = true;
      p.sleepReason = 'nap';
      p.t = 2.4;
      p.x = Math.round(artW * 0.55);
      p.fish.state = 'flying';
      p.fish.x = artW * 0.30;
      p.fish.y = p.floorY - 22;
      p.fish.rot = -0.4;
      break;
    case 'annoyed':
      p.state = 'wake';
      p.stateT = 0.4;
      p.asleep = false;
      p.annoyance = 5;
      p.t = 3;
      p.x = Math.round(artW * 0.5);
      p.fish.x = artW * 0.78;
      p.fish.y = p.floorY - 4;
      break;
    default:
      break;
  }
  return p;
}

function setupLooksStage() {
  // one row of cats, one per look, for the palette screenshot
  const pets = LOOK_IDS.map((id, i) => {
    const p = createPet({ width: artW, height: artH, floorY: artH - 2, nowMs: Date.now(), lookId: id });
    p.x = Math.round(artW * ((i + 0.5) / LOOK_IDS.length));
    p.state = 'idle';
    p.phase = i * 0.4;
    p.fish.state = 'gone';
    return p;
  });
  return pets;
}

// ------------------------------------------------------------------- boot ---

measure();
document.body.classList.toggle('demo', !shell && !stageName);

if (stageName === 'looks') {
  const pets = setupLooksStage();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (withBackdrop) paintBackdrop();
  for (const p of pets) {
    drawShadow(ctx, p.x * scale, p.floorY * scale, scale, 19);
    drawSprite(ctx, poseFrame(p), getLook(p.lookId), p.x * scale, p.floorY * scale, scale, false);
  }
  window.__ready = true;
} else if (stageName) {
  pet = setupStage(stageName);
  render();
  window.__ready = true;
} else {
  pet = newPet();
  let last = performance.now();
  let lastSceneAt = 0;
  const loop = (now) => {
    const dt = Math.min(120, now - last);
    last = now;
    update(pet, dt);
    // The scene is rebuilt and painted at about 30 Hz; the state machine still
    // ticks every frame. Painting faster than that buys nothing for pixel art.
    if (now - lastSceneAt >= 32) {
      lastSceneAt = now;
      const scene = buildScene(pet, { scale });
      if (sceneSig(scene, pet) !== paintedSig) paint(scene, pet);
      else lastScene = scene;
    }
    if (!shell) arming.cursor(now);
    updateHover();
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  window.__ready = true;
}

function poseFrame(p) {
  // tiny helper so the looks row uses the exact same frame pipeline
  return buildScene(p, { scale }).items.find((i) => i.kind === 'cat').frame;
}

window.__pet = pet;
window.__api = { snapshot, update, render, LOOKS, LOOK_IDS, setLook, interact, grabFish, moveFish, throwFish, poseFor, buildScene, hitTest };
