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
    lookId: params.get('look') || 'ginger',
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

function render(target = pet) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (withBackdrop) paintBackdrop();

  const scene = buildScene(target, { scale });
  for (const item of scene.items) {
    if (item.kind === 'fish') {
      drawFish(ctx, item.x * scale, item.y * scale, scale, item.flip, item.rot);
    } else {
      const look = getLook(item.lookId);
      drawShadow(ctx, item.x * scale, item.y * scale, scale, 19);
      drawSprite(ctx, item.frame, look, item.x * scale, item.y * scale, scale, item.flip);
    }
  }
  if (target.asleep) {
    drawZzz(ctx, target.x, target.floorY, scale, target.t);
  }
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

window.addEventListener('pointermove', (ev) => {
  const p = toArt(ev);
  if (dragging) {
    moveFish(pet, p.x, p.y);
    rememberPointer(p);
    setInteractive(true);
    return;
  }
  const scene = buildScene(pet, { scale });
  const hit = hitTest(scene, p.x, p.y);
  setInteractive(hit !== null);
});

window.addEventListener('pointerdown', (ev) => {
  const p = toArt(ev);
  const scene = buildScene(pet, { scale });
  const hit = hitTest(scene, p.x, p.y);
  if (hit === 'fish' && pet.fish.state !== 'caught') {
    dragging = true;
    pointerTrail = [];
    rememberPointer(p);
    grabFish(pet);
    setInteractive(true);
    return;
  }
  if (hit === 'cat') {
    interact(pet, ev.button === 2 ? 'poke' : 'pet');
  }
});

window.addEventListener('pointerup', () => {
  if (!dragging) return;
  dragging = false;
  const { vx, vy } = pointerVelocity();
  throwFish(pet, vx, vy);
  pointerTrail = [];
});

window.addEventListener('pointercancel', () => {
  if (!dragging) return;
  dragging = false;
  throwFish(pet, 0, -120);
});

window.addEventListener('contextmenu', (ev) => ev.preventDefault());

// The shell can change the look from the tray menu and tells us when the work
// area changed (resolution change, taskbar moved, monitor unplugged).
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
  const loop = (now) => {
    const dt = Math.min(120, now - last);
    last = now;
    update(pet, dt);
    render();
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
