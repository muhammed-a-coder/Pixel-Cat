// The fish toy.
//
// Drawn procedurally from the same primitives as the cat, and designed at the
// default scale of 2: at that size the sprite is only about 44x28 screen pixels,
// so the shape has to carry it. Silhouette first: one chunky body, one clear
// forked tail, a readable dorsal fin, and a single dark eye with a light glint.
// The fins are painted in the outline colour, which is what makes the shape read
// at 2x, and the 1px outline keeps the fish visible on a light desktop while the
// bright back keeps it visible on a dark one.
import { SLOT } from './palette.mjs';

const W = 22;
const H = 14;
const SUB = [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]];

function raster() {
  const body = new Float32Array(W * H);
  const fins = new Float32Array(W * H);

  const splat = (grid, x0, y0, x1, y1, inside) => {
    for (let y = Math.max(0, Math.floor(y0)); y <= Math.min(H - 1, Math.ceil(y1)); y++) {
      for (let x = Math.max(0, Math.floor(x0)); x <= Math.min(W - 1, Math.ceil(x1)); x++) {
        let hits = 0;
        for (const [ox, oy] of SUB) if (inside(x + ox, y + oy)) hits++;
        if (!hits) continue;
        const i = y * W + x;
        const c = hits / SUB.length;
        if (c > grid[i]) grid[i] = c;
      }
    }
  };
  const ellipse = (grid, cx, cy, rx, ry) => splat(grid, cx - rx - 1, cy - ry - 1, cx + rx + 1, cy + ry + 1, (x, y) => {
    const dx = (x - cx) / rx;
    const dy = (y - cy) / ry;
    return dx * dx + dy * dy <= 1;
  });
  const tri = (grid, ax, ay, bx, by, cx, cy) => {
    const s = (px, py, qx, qy, rx, ry) => (px - rx) * (qy - ry) - (qx - rx) * (py - ry);
    splat(grid, Math.min(ax, bx, cx) - 1, Math.min(ay, by, cy) - 1, Math.max(ax, bx, cx) + 1, Math.max(ay, by, cy) + 1,
      (x, y) => {
        const d1 = s(x, y, ax, ay, bx, by);
        const d2 = s(x, y, bx, by, cx, cy);
        const d3 = s(x, y, cx, cy, ax, ay);
        return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
      });
  };

  // body: deep behind the head, then a second ellipse tapers it into a narrow
  // peduncle so the tail reads as a separate fin instead of a lump on the end
  ellipse(body, 7.2, 7.0, 6.0, 4.3);
  ellipse(body, 11.2, 7.0, 4.2, 3.2);

  // forked tail: two big lobes opening to the right, notch between them
  tri(fins, 14.0, 7.0, 21.0, 1.4, 17.8, 6.6);
  tri(fins, 14.0, 7.0, 21.0, 12.6, 17.8, 7.4);

  // dorsal fin on the back, belly fin underneath
  tri(fins, 5.4, 4.0, 11.4, 4.0, 8.2, 0.5);
  tri(fins, 6.0, 10.1, 10.6, 10.1, 8.2, 13.4);

  return { body, fins };
}

let cached = null;

export function fishFrame() {
  if (cached) return cached;
  const { body, fins } = raster();
  const inBody = new Uint8Array(W * H);
  const inFin = new Uint8Array(W * H);
  const mask = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) {
    inBody[i] = body[i] >= 0.5 ? 1 : 0;
    inFin[i] = fins[i] >= 0.5 ? 1 : 0;
    mask[i] = inBody[i] || inFin[i] ? 1 : 0;
  }

  const px = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (!mask[i]) {
        const nb = (x > 0 && mask[i - 1]) || (x < W - 1 && mask[i + 1]) ||
          (y > 0 && mask[i - W]) || (y < H - 1 && mask[i + W]);
        if (nb) px[i] = SLOT.OUT;
        continue;
      }
      if (!inBody[i]) { px[i] = SLOT.OUT; continue; }   // fins read as silhouette
      // three flat bands: bright back, mid body, darker belly
      if (y <= 4) px[i] = SLOT.LIGHT;
      else if (y >= 9) px[i] = SLOT.DARK;
      else px[i] = SLOT.FUR;
    }
  }

  // one dark eye with a light glint, set in from the snout
  px[5 * W + 4] = SLOT.GLINT;
  px[5 * W + 5] = SLOT.EYE;
  px[6 * W + 4] = SLOT.EYE;
  px[6 * W + 5] = SLOT.EYE;

  cached = { w: W, h: H, px, anchor: { x: 10, y: 7 } };
  return cached;
}
