// Procedural pixel-art rasteriser for the pet.
//
// Every frame is built from a small set of hand-tuned vector parts (ellipses,
// capsules, triangles) rasterised onto a fixed pixel grid with 2x2
// supersampling, finished with a 1px outline ring and hand-placed detail pixels
// (eye, nose, ear inner, tabby stripes). The output is an index map into the
// palette slots in palette.mjs, so one set of frames serves every colour look,
// and the same frames feed both the canvas renderer and the click-through hit
// mask. A dog would be a second set of parts and poses in this file.
import { SLOT } from './palette.mjs';

export const SPRITE_W = 36;
export const SPRITE_H = 28;
// Ground-contact point of the cat inside the sprite grid. Scene code places the
// sprite so this lands on the cat's (x, floorY).
export const ANCHOR = { x: 20, y: 25 };

// Cat geometry in local space: origin at the ground contact point, y grows
// upward as a negative number, x positive is the way the cat faces.
const G = {
  body: { cx: -0.2, cy: -9.0, rx: 7.4, ry: 4.0 },
  haunch: { cx: -4.8, cy: -8.2, rx: 4.2, ry: 4.2 },
  chest: { cx: 4.6, cy: -9.2, rx: 3.7, ry: 3.9 },
  neck: { x0: 5.0, y0: -10.0, x1: 6.8, y1: -12.0, r0: 2.9, r1: 2.6 },
  head: { cx: 8.0, cy: -13.9, rx: 4.7, ry: 4.3 },
  muzzle: { cx: 11.9, cy: -13.0, rx: 2.1, ry: 1.6 },
  hips: {
    frontNear: [4.4, -7.4], frontFar: [5.9, -7.2],
    backNear: [-4.2, -7.2], backFar: [-5.6, -7.0],
  },
  tail: [[-6.0, -9.4], [-10.2, -10.0], [-12.8, -13.2], [-12.2, -16.4]],
};

const LAYERS = ['body', 'haunch', 'chest', 'neck', 'head', 'muzzle', 'earL', 'earR', 'tail', 'legNear', 'legFar'];
const BACK_LAYERS = new Set(['legFar']);

const SUB = [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]];
const gx = (lx) => ANCHOR.x + lx;
const gy = (ly) => ANCHOR.y + ly;

class Painter {
  constructor() {
    this.w = SPRITE_W;
    this.h = SPRITE_H;
    this.cov = {};
    for (const k of LAYERS) this.cov[k] = new Float32Array(SPRITE_W * SPRITE_H);
  }

  _splat(layer, bx0, by0, bx1, by1, inside) {
    const grid = this.cov[layer];
    const x0 = Math.max(0, Math.floor(bx0));
    const y0 = Math.max(0, Math.floor(by0));
    const x1 = Math.min(this.w - 1, Math.ceil(bx1));
    const y1 = Math.min(this.h - 1, Math.ceil(by1));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        let hits = 0;
        for (const [ox, oy] of SUB) if (inside(x + ox, y + oy)) hits++;
        if (!hits) continue;
        const c = hits / SUB.length;
        const i = y * this.w + x;
        if (c > grid[i]) grid[i] = c;
      }
    }
  }

  ellipse(layer, cx, cy, rx, ry) {
    this._splat(layer, cx - rx - 1, cy - ry - 1, cx + rx + 1, cy + ry + 1, (x, y) => {
      const dx = (x - cx) / rx;
      const dy = (y - cy) / ry;
      return dx * dx + dy * dy <= 1;
    });
  }

  capsule(layer, x0, y0, x1, y1, r0, r1 = r0) {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len2 = dx * dx + dy * dy || 1e-6;
    const rmax = Math.max(r0, r1);
    this._splat(layer, Math.min(x0, x1) - rmax - 1, Math.min(y0, y1) - rmax - 1,
      Math.max(x0, x1) + rmax + 1, Math.max(y0, y1) + rmax + 1, (x, y) => {
        let t = ((x - x0) * dx + (y - y0) * dy) / len2;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const px = x0 + dx * t;
        const py = y0 + dy * t;
        const r = r0 + (r1 - r0) * t;
        const ex = x - px;
        const ey = y - py;
        return ex * ex + ey * ey <= r * r;
      });
  }

  triangle(layer, ax, ay, bx, by, cx, cy) {
    const sign = (px, py, qx, qy, rx, ry) => (px - rx) * (qy - ry) - (qx - rx) * (py - ry);
    this._splat(layer, Math.min(ax, bx, cx) - 1, Math.min(ay, by, cy) - 1,
      Math.max(ax, bx, cx) + 1, Math.max(ay, by, cy) + 1, (x, y) => {
        const d1 = sign(x, y, ax, ay, bx, by);
        const d2 = sign(x, y, bx, by, cx, cy);
        const d3 = sign(x, y, cx, cy, ax, ay);
        const neg = d1 < 0 || d2 < 0 || d3 < 0;
        const pos = d1 > 0 || d2 > 0 || d3 > 0;
        return !(neg && pos);
      });
  }
}

// ---------------------------------------------------------------- poses ----
// A pose is plain data: where the parts sit, where the four feet are, how the
// tail hangs. Animation is a function of a phase 0..1, so the same pose builder
// drives the walk cycle, the run cycle and a still frame for screenshots.

function foot(hip, phase, stride, lift) {
  const s = Math.sin(2 * Math.PI * phase);
  const up = Math.max(0, Math.sin(2 * Math.PI * phase + Math.PI * 0.5));
  return [hip[0] + stride * s, -lift * up];
}

const IDLE_FEET = {
  frontNear: foot(G.hips.frontNear, 0.25, 0, 0),
  frontFar: foot(G.hips.frontFar, 0.75, 0, 0),
  backNear: foot(G.hips.backNear, 0.0, 0, 0),
  backFar: foot(G.hips.backFar, 0.5, 0, 0),
};

export function poseStand(over = {}) {
  return {
    curl: false, bodyDy: 0, headDx: 0, headDy: 0,
    ears: 'up', eyes: 'open', mouth: 'closed',
    tailPhase: 0, tailRaise: 0, tailWag: 1,
    feet: IDLE_FEET, ...over,
  };
}

export function poseWalk(phase, { run = false, stride, lift, bobAmt } = {}) {
  const stridePx = stride ?? (run ? 4.2 : 2.6);
  const liftPx = lift ?? (run ? 3.2 : 2.2);
  const bob = bobAmt ?? (run ? 1.4 : 0.9);
  return {
    curl: false,
    bodyDy: Math.round(Math.sin(2 * Math.PI * phase) * bob),
    headDx: 0,
    headDy: Math.round(Math.sin(2 * Math.PI * phase + 0.7)),
    ears: run ? 'back' : 'up',
    eyes: run ? 'wide' : 'open',
    mouth: run ? 'open' : 'closed',
    tailPhase: phase,
    tailRaise: run ? 3 : 1,
    tailWag: run ? 1.8 : 1,
    feet: {
      frontNear: foot(G.hips.frontNear, phase + 0.25, stridePx, liftPx),
      frontFar: foot(G.hips.frontFar, phase + 0.75, stridePx, liftPx),
      backNear: foot(G.hips.backNear, phase + 0.0, stridePx, liftPx),
      backFar: foot(G.hips.backFar, phase + 0.5, stridePx, liftPx),
    },
  };
}

export function poseSleep(breath = 0) {
  return {
    curl: true, bodyDy: Math.round(breath), headDx: 0, headDy: 0,
    ears: 'flat', eyes: 'closed', mouth: 'closed',
    tailPhase: 0, tailRaise: 0, tailWag: 0, feet: null,
  };
}

export function poseWake(twitch = 0) {
  return {
    curl: false, bodyDy: 0, headDx: 0, headDy: -1,
    ears: 'back', eyes: twitch ? 'angry' : 'wide', mouth: twitch ? 'open' : 'closed',
    tailPhase: 0, tailRaise: 5, tailWag: 2,
    feet: {
      frontNear: [5.4, 0], frontFar: [6.9, 0],
      backNear: [-3.6, 0], backFar: [-5.0, 0],
    },
  };
}

export function poseCatch(open = 1) {
  return {
    curl: false, bodyDy: 1, headDx: 1, headDy: 2,
    ears: 'up', eyes: 'wide', mouth: open ? 'open' : 'smile',
    tailPhase: 0, tailRaise: 6, tailWag: 2.4,
    feet: {
      frontNear: [6.8, 0], frontFar: [8.2, 0],
      backNear: [-3.2, 0], backFar: [-4.6, 0],
    },
  };
}

export function poseNuzzle(phase) {
  const p = poseWalk(phase, { stride: 0.6, lift: 0.8, bobAmt: 0.5 });
  p.ears = 'up';
  p.eyes = 'wide';
  p.headDx = 1;
  p.headDy = 1;
  p.mouth = 'smile';
  return p;
}

// ------------------------------------------------------------- compose ----

function drawTail(g, p, dy) {
  const pts = G.tail;
  const sway = Math.sin(2 * Math.PI * p.tailPhase) * (p.tailWag || 1);
  const raise = p.tailRaise || 0;
  const jitter = [0, sway * 0.5, sway * 1.1, sway * 1.8];
  const lift = [0, raise * 0.2, raise * 0.6, raise];
  let prev = null;
  for (let i = 0; i < pts.length; i++) {
    const x = gx(pts[i][0] + jitter[i]);
    const y = gy(pts[i][1] - lift[i] + dy);
    if (prev) {
      const r0 = 1.4 - (i - 1) * 0.24;
      const r1 = 1.4 - i * 0.24;
      g.capsule('tail', prev[0], prev[1], x, y, r0, Math.max(0.65, r1));
    }
    prev = [x, y];
  }
}

function composeStand(p) {
  const g = new Painter();
  const dy = p.bodyDy;
  const hx = p.headDx;
  const hy = p.headDy;

  drawTail(g, p, dy);

  if (p.feet) {
    g.capsule('legFar', gx(G.hips.frontFar[0]), gy(G.hips.frontFar[1] + dy), gx(p.feet.frontFar[0]), gy(p.feet.frontFar[1]), 0.95, 0.85);
    g.capsule('legFar', gx(G.hips.backFar[0]), gy(G.hips.backFar[1] + dy), gx(p.feet.backFar[0]), gy(p.feet.backFar[1]), 1.0, 0.9);
  }

  g.ellipse('body', gx(G.body.cx), gy(G.body.cy + dy), G.body.rx, G.body.ry);
  g.ellipse('haunch', gx(G.haunch.cx), gy(G.haunch.cy + dy), G.haunch.rx, G.haunch.ry);
  g.ellipse('chest', gx(G.chest.cx), gy(G.chest.cy + dy), G.chest.rx, G.chest.ry);
  g.capsule('neck', gx(G.neck.x0), gy(G.neck.y0 + dy), gx(G.neck.x1 + hx * 0.4), gy(G.neck.y1 + dy + hy * 0.4), G.neck.r0, G.neck.r1);

  const hcx = G.head.cx + hx;
  const hcy = G.head.cy + dy + hy;
  g.ellipse('head', gx(hcx), gy(hcy), G.head.rx, G.head.ry);
  g.ellipse('muzzle', gx(G.muzzle.cx + hx), gy(G.muzzle.cy + dy + hy), G.muzzle.rx, G.muzzle.ry);

  // ears: triangles rooted in the top of the skull
  const back = p.ears === 'back' ? 2.6 : 0;
  const flat = p.ears === 'flat' ? 2.2 : 0;
  g.triangle('earL',
    gx(hcx - 3.6), gy(hcy - 2.2),
    gx(hcx - 0.8), gy(hcy - 3.6),
    gx(hcx - 3.0 - back), gy(hcy - 7.8 + flat));
  g.triangle('earR',
    gx(hcx + 0.8), gy(hcy - 3.7),
    gx(hcx + 3.6), gy(hcy - 1.8),
    gx(hcx + 2.6 - back), gy(hcy - 7.6 + flat));

  if (p.feet) {
    g.capsule('legNear', gx(G.hips.frontNear[0]), gy(G.hips.frontNear[1] + dy), gx(p.feet.frontNear[0]), gy(p.feet.frontNear[1]), 1.05, 0.95);
    g.capsule('legNear', gx(G.hips.backNear[0]), gy(G.hips.backNear[1] + dy), gx(p.feet.backNear[0]), gy(p.feet.backNear[1]), 1.1, 1.0);
  }

  return { g, dy, hx, hy, hcx, hcy };
}

function composeCurl(p) {
  const g = new Painter();
  const dy = p.bodyDy;
  // curled loaf facing left: round rump on the right, head resting clear of the
  // body on the front left, tail wrapped around the paws
  g.ellipse('body', gx(1.2), gy(-5.2 + dy), 7.6, 4.6);
  g.ellipse('haunch', gx(3.6), gy(-4.8 + dy), 4.2, 4.2);
  g.ellipse('chest', gx(-2.6), gy(-5.4 + dy), 3.6, 3.9);
  const hcx = -6.0;
  const hcy = -7.0 + dy;
  g.ellipse('head', gx(hcx), gy(hcy), 4.3, 4.0);
  g.ellipse('muzzle', gx(hcx - 3.3), gy(hcy + 1.0), 1.9, 1.4);
  g.triangle('earL',
    gx(hcx - 1.4), gy(hcy - 2.4),
    gx(hcx + 0.7), gy(hcy - 3.4),
    gx(hcx - 0.5), gy(hcy - 6.6));
  g.triangle('earR',
    gx(hcx + 2.2), gy(hcy - 3.3),
    gx(hcx + 4.0), gy(hcy - 1.7),
    gx(hcx + 3.2), gy(hcy - 6.2));
  const pts = [
    [gx(7.4), gy(-3.8 + dy)],
    [gx(3.4), gy(-1.6 + dy)],
    [gx(-0.8), gy(-1.5 + dy)],
    [gx(-3.8), gy(-2.8 + dy)],
  ];
  for (let i = 0; i < pts.length - 1; i++) {
    g.capsule('tail', pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], 1.45 - i * 0.1, 1.35 - i * 0.1);
  }
  return { g, dy, hx: 0, hy: 0, hcx, hcy };
}

// -------------------------------------------------------------- shading ----

function layerAt(cov, i) {
  let best = null;
  let bestV = 0;
  for (const k of LAYERS) {
    const v = cov[k][i];
    if (v > bestV) { bestV = v; best = k; }
  }
  return bestV >= 0.5 ? best : null;
}

function shadePixel(layer, lx, ly, ctx) {
  const { dy, hcy, hcx, curl } = ctx;
  if (BACK_LAYERS.has(layer)) return SLOT.DARK;

  switch (layer) {
    case 'head': {
      if (ly < hcy - 2.2) return SLOT.LIGHT;
      if (ly > hcy + 2.4) return SLOT.BELLY;
      return SLOT.FUR;
    }
    case 'muzzle':
      return ly > hcy + 1.6 ? SLOT.BELLY : SLOT.FUR;
    case 'earL':
    case 'earR':
      return SLOT.FUR;
    case 'neck':
      return SLOT.FUR;
    case 'chest':
      return lx > 6.4 && ly > -9.4 + dy ? SLOT.BELLY : SLOT.FUR;
    case 'legNear':
      return ly > -1.6 ? SLOT.DARK : SLOT.FUR;
    case 'tail':
      return ly < -14.6 + dy ? SLOT.DARK : SLOT.FUR;
    case 'body':
    case 'haunch': {
      const band = curl ? 1.6 : 2.2;
      const top = (layer === 'body' ? G.body.cy : G.haunch.cy) + dy;
      if (ly < top - band) return SLOT.LIGHT;
      if (ly > top + band + 1.4) return SLOT.DARK;
      return SLOT.FUR;
    }
    default:
      return SLOT.FUR;
  }
}

// -------------------------------------------------------------- details ----

function setPx(px, lx, ly, slot) {
  const x = Math.round(gx(lx));
  const y = Math.round(gy(ly));
  if (x < 0 || y < 0 || x >= SPRITE_W || y >= SPRITE_H) return;
  px[y * SPRITE_W + x] = slot;
}

function drawEye(px, p, cx, cy) {
  switch (p.eyes) {
    case 'closed':
      setPx(px, cx - 0.5, cy, SLOT.OUT);
      setPx(px, cx + 0.5, cy, SLOT.OUT);
      return;
    case 'angry':
      setPx(px, cx - 0.5, cy, SLOT.EYE);
      setPx(px, cx + 0.5, cy, SLOT.PUPIL);
      setPx(px, cx - 0.5, cy - 1, SLOT.OUT);
      setPx(px, cx + 0.5, cy - 1, SLOT.OUT);
      return;
    case 'wide':
      setPx(px, cx - 0.5, cy - 1, SLOT.EYE);
      setPx(px, cx + 0.5, cy - 1, SLOT.EYE);
      setPx(px, cx - 0.5, cy, SLOT.EYE);
      setPx(px, cx + 0.5, cy, SLOT.PUPIL);
      setPx(px, cx - 0.5, cy + 1, SLOT.EYE);
      setPx(px, cx + 0.5, cy + 1, SLOT.EYE);
      return;
    case 'half':
      setPx(px, cx - 0.5, cy, SLOT.EYE);
      setPx(px, cx + 0.5, cy, SLOT.PUPIL);
      setPx(px, cx - 0.5, cy - 1, SLOT.OUT);
      setPx(px, cx + 0.5, cy - 1, SLOT.OUT);
      return;
    default:
      setPx(px, cx - 0.5, cy, SLOT.EYE);
      setPx(px, cx + 0.5, cy, SLOT.PUPIL);
  }
}

function drawFace(px, p, hcx, hcy, curl) {
  const face = curl ? -1 : 1;
  const eyeX = hcx + face * 1.8;
  const eyeY = hcy - 0.6;
  drawEye(px, p, eyeX, eyeY);

  const nx = curl ? hcx - 4.0 : hcx + 4.0;
  const ny = curl ? hcy + 1.3 : hcy + 1.1;
  setPx(px, nx, ny, SLOT.NOSE);
  if (p.mouth === 'open') {
    setPx(px, nx - 0.6, ny + 1, SLOT.OUT);
    setPx(px, nx + 0.4, ny + 1, SLOT.OUT);
    setPx(px, nx - 0.6, ny + 2, SLOT.OUT);
  } else if (p.mouth === 'smile') {
    setPx(px, nx - 0.6, ny + 1, SLOT.OUT);
    setPx(px, nx + 0.4, ny + 1, SLOT.OUT);
  } else {
    setPx(px, nx - 0.4, ny + 1, SLOT.OUT);
  }

  // ear inner
  const back = p.ears === 'back' ? 2.4 : 0;
  const flat = p.ears === 'flat' ? 2.0 : 0;
  setPx(px, hcx - 2.2 - back * 0.6, hcy - 5.2 + flat, SLOT.INNER);
  setPx(px, hcx + 2.1 - back * 0.6, hcy - 5.0 + flat, SLOT.INNER);
}

function drawStripes(px, p, dy) {
  if (p.curl) return;
  const body = G.body;
  for (const sx of [-3.6, -1.2, 1.2]) {
    const t = (sx - body.cx) / body.rx;
    const topY = body.cy + dy - body.ry * Math.sqrt(Math.max(0, 1 - t * t));
    setPx(px, sx, topY + 0.3, SLOT.STRIPE);
    setPx(px, sx, topY + 1.3, SLOT.STRIPE);
  }
  const sway = Math.sin(2 * Math.PI * p.tailPhase) * (p.tailWag || 1);
  setPx(px, G.tail[1][0] + sway * 0.6 + 0.4, G.tail[1][1] + dy, SLOT.STRIPE);
  setPx(px, G.tail[2][0] + sway * 1.1 + 0.4, G.tail[2][1] + dy + 1.2, SLOT.STRIPE);
}

// --------------------------------------------------------------- render ----

// Frames are cached, but the cache is bounded: an unbounded one grows by a
// kilobyte every time the tail moves, which is a slow memory leak and eventually
// a stutter every time the collector runs.
const CACHE_LIMIT = 512;
const cache = new Map();
let lastKey = null;
let lastFrame = null;
let nextUid = 1;

// A cheap signature of the pose. JSON.stringify of the whole object ran on every
// frame of the animation loop and showed up in the profile.
function poseKey(p) {
  const f = p.feet;
  const feet = f
    ? `${f.frontNear[0].toFixed(1)},${f.frontNear[1].toFixed(1)},${f.frontFar[0].toFixed(1)},${f.frontFar[1].toFixed(1)},` +
      `${f.backNear[0].toFixed(1)},${f.backNear[1].toFixed(1)},${f.backFar[0].toFixed(1)},${f.backFar[1].toFixed(1)}`
    : 'curl';
  return `${p.curl ? 1 : 0}|${p.bodyDy}|${p.headDx}|${p.headDy}|${p.ears}|${p.eyes}|${p.mouth}|` +
    `${p.tailPhase}|${p.tailRaise}|${p.tailWag}|${feet}`;
}

export function renderPose(p) {
  const key = poseKey(p);
  if (key === lastKey) return lastFrame;
  const hit = cache.get(key);
  if (hit) { lastKey = key; lastFrame = hit; return hit; }

  const { g, dy, hx, hy, hcx, hcy } = p.curl ? composeCurl(p) : composeStand(p);
  const n = SPRITE_W * SPRITE_H;
  const mask = new Uint8Array(n);
  const layerOf = new Array(n).fill(null);
  for (let i = 0; i < n; i++) {
    const lay = layerAt(g.cov, i);
    if (lay) { mask[i] = 1; layerOf[i] = lay; }
  }

  const ring = new Uint8Array(n);
  for (let y = 0; y < SPRITE_H; y++) {
    for (let x = 0; x < SPRITE_W; x++) {
      const i = y * SPRITE_W + x;
      if (mask[i]) continue;
      const nb = (x > 0 && mask[i - 1]) || (x < SPRITE_W - 1 && mask[i + 1]) ||
        (y > 0 && mask[i - SPRITE_W]) || (y < SPRITE_H - 1 && mask[i + SPRITE_W]);
      if (nb) ring[i] = 1;
    }
  }

  const px = new Uint8Array(n);
  const shade = { dy, hcy, hcx, curl: !!p.curl };
  for (let y = 0; y < SPRITE_H; y++) {
    for (let x = 0; x < SPRITE_W; x++) {
      const i = y * SPRITE_W + x;
      if (ring[i]) { px[i] = SLOT.OUT; continue; }
      if (!mask[i]) continue;
      px[i] = shadePixel(layerOf[i], x - ANCHOR.x, y - ANCHOR.y, shade);
    }
  }

  drawFace(px, p, hcx, hcy, !!p.curl);
  drawStripes(px, p, dy);

  const frame = { id: nextUid++, w: SPRITE_W, h: SPRITE_H, px, anchor: ANCHOR };
  if (cache.size >= CACHE_LIMIT) cache.clear();
  cache.set(key, frame);
  lastKey = key;
  lastFrame = frame;
  return frame;
}
