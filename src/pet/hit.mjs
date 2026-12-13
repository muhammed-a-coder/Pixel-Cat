// Click-through hit testing.
//
// The window ignores the mouse everywhere; the shell flips it to interactive
// only while the cursor is over an opaque sprite pixel. This module answers that
// question straight from the same frame data the renderer paints, so a
// transparent pixel is always a pass-through and the cat's own outline is always
// clickable. No canvas readback is involved, which keeps it exact and cheap
// enough to run on every mouse move.
const FISH_RADIUS = 9;

function itemHit(item, x, y) {
  const dx = x - item.x;
  const dy = y - item.y;

  if (item.kind === 'fish' && item.rot) {
    // spinning in flight: a small circle is the honest target
    return Math.hypot(dx, dy) <= FISH_RADIUS;
  }

  // the sprite is blitted at integer offsets, so art pixel n covers [n, n+1)
  // and floor() is the exact inverse: a cursor anywhere inside that span is on
  // that pixel and nowhere else
  const lx = item.flip ? -dx : dx;
  const px = Math.floor(lx) + item.frame.anchor.x;
  const py = Math.floor(dy) + item.frame.anchor.y;
  if (px < 0 || py < 0 || px >= item.frame.w || py >= item.frame.h) return false;
  return item.frame.px[py * item.frame.w + px] !== 0;
}

// Scene coordinates are art pixels.
export function hitTest(scene, x, y) {
  // the fish wins ties: it is the small, deliberate target, and it can end up
  // lying under the cat's body
  for (const item of scene.items) {
    if (item.kind === 'fish' && itemHit(item, x, y)) return 'fish';
  }
  for (const item of scene.items) {
    if (item.kind === 'cat' && itemHit(item, x, y)) return 'cat';
  }
  return null;
}

export function isInteractive(scene, x, y) {
  return hitTest(scene, x, y) !== null;
}
