// The fish toy. Drawn procedurally from the same primitives as the cat (ellipse
// body, triangle tail and fins) so it shares the outline treatment and reads
// clearly at small size against a busy desktop.
import { SLOT } from './palette.mjs';

const W = 19;
const H = 12;
const SUB = [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]];

function raster() {
  const cov = new Float32Array(W * H);
  const splat = (x0, y0, x1, y1, inside) => {
    for (let y = Math.max(0, Math.floor(y0)); y <= Math.min(H - 1, Math.ceil(y1)); y++) {
      for (let x = Math.max(0, Math.floor(x0)); x <= Math.min(W - 1, Math.ceil(x1)); x++) {
        let hits = 0;
        for (const [ox, oy] of SUB) if (inside(x + ox, y + oy)) hits++;
        if (!hits) continue;
        const i = y * W + x;
        const c = hits / SUB.length;
        if (c > cov[i]) cov[i] = c;
      }
    }
  };
  const ellipse = (cx, cy, rx, ry) => splat(cx - rx - 1, cy - ry - 1, cx + rx + 1, cy + ry + 1, (x, y) => {
    const dx = (x - cx) / rx;
    const dy = (y - cy) / ry;
    return dx * dx + dy * dy <= 1;
  });
  const triangle = (ax, ay, bx, by, cx, cy) => {
    const s = (px, py, qx, qy, rx, ry) => (px - rx) * (qy - ry) - (qx - rx) * (py - ry);
    splat(Math.min(ax, bx, cx) - 1, Math.min(ay, by, cy) - 1, Math.max(ax, bx, cx) + 1, Math.max(ay, by, cy) + 1, (x, y) => {
      const d1 = s(x, y, ax, ay, bx, by);
      const d2 = s(x, y, bx, by, cx, cy);
      const d3 = s(x, y, cx, cy, ax, ay);
      return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
    });
  };

  // body, tail fork, top fin, belly fin  (fish faces left)
  ellipse(7.0, 6.0, 5.4, 3.2);
  triangle(11.4, 6.0, 16.4, 2.2, 15.2, 6.0);
  triangle(11.4, 6.0, 16.4, 9.8, 15.2, 6.0);
  triangle(5.0, 3.2, 7.4, 0.9, 8.6, 3.4);
  triangle(5.4, 8.6, 7.2, 10.9, 8.4, 8.6);
  return cov;
}

let cached = null;

export function fishFrame() {
  if (cached) return cached;
  const cov = raster();
  const body = new Uint8Array(W * H);
  for (let i = 0; i < cov.length; i++) if (cov[i] >= 0.5) body[i] = 1;

  const px = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (!body[i]) {
        const nb = (x > 0 && body[i - 1]) || (x < W - 1 && body[i + 1]) ||
          (y > 0 && body[i - W]) || (y < H - 1 && body[i + W]);
        if (nb) px[i] = SLOT.OUT;
        continue;
      }
      // flat two-tone body with a light back and a darker belly
      if (y < 4) px[i] = SLOT.LIGHT;
      else if (y > 7) px[i] = SLOT.DARK;
      else px[i] = SLOT.FUR;
    }
  }
  // eye, one pixel in from the snout
  px[4 * W + 3] = SLOT.OUT;
  px[4 * W + 4] = SLOT.EYE;
  cached = { w: W, h: H, px, anchor: { x: 9, y: 6 } };
  return cached;
}
