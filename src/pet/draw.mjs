// Canvas painter. Sprites are rasterised once per (frame, look) into a tiny
// offscreen canvas at 1 art-pixel per canvas pixel, then blitted at an integer
// scale with smoothing off. That keeps every pixel square and crisp at any zoom
// and keeps per-frame cost to a few drawImage calls.
import { SLOT_NAME, FISH_PALETTE } from './palette.mjs';
import { fishFrame } from './fish.mjs';

// Keyed by frame identity (art.mjs caches frame objects per pose) then by look,
// so every distinct pose gets its own bitmap instead of sharing the first one.
const spriteCache = new WeakMap();

export function spriteCanvas(frame, look) {
  let byLook = spriteCache.get(frame);
  if (!byLook) { byLook = new Map(); spriteCache.set(frame, byLook); }
  const hit = byLook.get(look.id);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = frame.w;
  c.height = frame.h;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(frame.w, frame.h);
  for (let i = 0; i < frame.px.length; i++) {
    const slot = frame.px[i];
    if (!slot) continue;
    const hex = look[SLOT_NAME[slot]] || look.fur || '#ff00ff';
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    img.data[i * 4] = r;
    img.data[i * 4 + 1] = g;
    img.data[i * 4 + 2] = b;
    img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  byLook.set(look.id, c);
  return c;
}

export function drawSprite(ctx, frame, look, x, y, scale, flip = false) {
  const c = spriteCanvas(frame, look);
  const dx = Math.round(x) - frame.anchor.x * scale;
  const dy = Math.round(y) - frame.anchor.y * scale;
  if (!flip) {
    ctx.drawImage(c, dx, dy, frame.w * scale, frame.h * scale);
    return;
  }
  ctx.save();
  ctx.translate(Math.round(x), 0);
  ctx.scale(-1, 1);
  ctx.drawImage(c, -frame.anchor.x * scale, dy, frame.w * scale, frame.h * scale);
  ctx.restore();
}

// ------------------------------------------------------------------ fish ---

export function drawFish(ctx, x, y, scale, flip, rot = 0) {
  const frame = fishFrame();
  const c = spriteCanvas(frame, FISH_PALETTE);
  const ax = frame.anchor.x;
  const ay = frame.anchor.y;
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  if (rot) ctx.rotate(rot);
  if (flip) ctx.scale(-1, 1);
  ctx.drawImage(c, -ax * scale, -ay * scale, frame.w * scale, frame.h * scale);
  ctx.restore();
}

// ---------------------------------------------------------------- shadow ---

export function drawShadow(ctx, x, floorY, scale, widthArt = 20) {
  ctx.save();
  ctx.globalAlpha = 0.22;
  ctx.fillStyle = '#000000';
  const w = widthArt * scale;
  const h = Math.max(2, scale * 1.4);
  ctx.beginPath();
  ctx.ellipse(Math.round(x), Math.round(floorY) + scale * 0.4, w / 2, h / 2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// ------------------------------------------------------------------- zzz ---
// Little pixel Zs drifting up from a sleeping cat. Coordinates are art pixels,
// same space as the pet, so they scale with everything else.
export function drawZzz(ctx, artX, floorY, scale, t) {
  ctx.save();
  ctx.fillStyle = '#d7e0f0';
  const cells = [[0, 0], [1, 0], [2, 0], [2, 1], [1, 2], [0, 3], [0, 4], [1, 4], [2, 4]];
  for (let i = 0; i < 3; i++) {
    const phase = (t * 0.42 + i / 3) % 1;
    const alpha = Math.sin(Math.PI * phase) * 0.9;
    if (alpha <= 0.03) continue;
    const gx = artX + 7 + i * 3.4 + Math.sin(phase * Math.PI * 2) * 1.2;
    const gy = floorY - 11 - phase * 9 - i * 1.2;
    ctx.globalAlpha = alpha;
    for (const [cx, cy] of cells) {
      ctx.fillRect(Math.round((gx + cx) * scale), Math.round((gy + cy) * scale), scale, scale);
    }
  }
  ctx.restore();
}
