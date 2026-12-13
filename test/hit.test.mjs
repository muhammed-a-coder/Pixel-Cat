// Click-through tests: the promise is that the mouse passes through every
// transparent pixel and lands on the cat and the fish.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPet, grabFish, moveFish, throwFish } from '../src/pet/engine.mjs';
import { buildScene } from '../src/pet/scene.mjs';
import { hitTest, isInteractive } from '../src/pet/hit.mjs';
import { renderPose, poseStand, poseSleep, SPRITE_W, SPRITE_H } from '../src/pet/art.mjs';

function pet() {
  return createPet({ width: 480, height: 140, nowMs: new Date('2026-12-13T12:00:00').getTime(), seed: 3 });
}

test('the cat body is hittable and empty space is not', () => {
  const p = pet();
  p.facing = 1;
  const scene = buildScene(p, { scale: 4 });
  assert.equal(hitTest(scene, p.x, p.floorY - 8), 'cat', 'body centre');
  assert.equal(hitTest(scene, p.x - 3, p.floorY - 11), 'cat', 'back');
  assert.equal(hitTest(scene, p.x + 6, p.floorY - 14), 'cat', 'head');
  assert.equal(hitTest(scene, p.x + 60, p.floorY - 8), null, 'empty desktop');
  assert.equal(hitTest(scene, p.x, p.floorY - 40), null, 'above the cat');
  assert.equal(hitTest(scene, p.x - 18, p.floorY - 24), null, 'the empty corner beside the tail');
  assert.equal(isInteractive(scene, p.x + 60, p.floorY - 8), false);
});

test('transparent sprite pixels pass the mouse through', () => {
  const p = pet();
  const scene = buildScene(p, { scale: 4 });
  const cat = scene.items.find((i) => i.kind === 'cat');
  let transparent = 0;
  let opaque = 0;
  for (let gy = 0; gy < cat.frame.h; gy++) {
    for (let gx = 0; gx < cat.frame.w; gx++) {
      const slot = cat.frame.px[gy * cat.frame.w + gx];
      const wx = p.x + (gx - cat.frame.anchor.x) + 0.5;
      const wy = p.floorY + (gy - cat.frame.anchor.y) + 0.5;
      const hit = hitTest(scene, wx, wy);
      if (slot === 0) {
        if (hit === 'cat') assert.fail(`transparent pixel at grid ${gx},${gy} was hittable`);
        transparent++;
      } else {
        assert.equal(hit, 'cat', `opaque pixel at grid ${gx},${gy} should be hittable`);
        opaque++;
      }
    }
  }
  assert.ok(opaque > 200, `sprite should be mostly solid, got ${opaque} opaque pixels`);
  assert.ok(transparent > 100, `sprite should have empty corners, got ${transparent}`);
});

test('mirroring moves the hit area with the sprite', () => {
  const p = pet();
  const points = [[-10, -6], [-4, -12], [2, -8], [7, -14], [11, -12], [-13, -12]];
  p.facing = 1;
  const right = buildScene(p, { scale: 4 });
  const rightHits = points.map(([dx, dy]) => hitTest(right, p.x + dx, p.floorY + dy));
  p.facing = -1;
  const left = buildScene(p, { scale: 4 });
  const leftHits = points.map(([dx, dy]) => hitTest(left, p.x - dx, p.floorY + dy));
  assert.deepEqual(leftHits, rightHits, 'a mirrored cat hits the mirrored points');
  assert.ok(rightHits.includes('cat'));
});

test('the fish is hittable where it is drawn and nowhere else', () => {
  const p = pet();
  p.fish.x = 120;
  p.fish.y = p.floorY - 4;
  const scene = buildScene(p, { scale: 4 });
  assert.equal(hitTest(scene, p.fish.x, p.fish.y), 'fish');
  assert.equal(hitTest(scene, p.fish.x + 30, p.fish.y), null);
  assert.equal(hitTest(scene, p.fish.x, p.fish.y - 20), null);
});

test('a fish in flight is grabbable inside a small radius', () => {
  const p = pet();
  grabFish(p);
  moveFish(p, 200, 60);
  throwFish(p, 120, -200);
  const scene = buildScene(p, { scale: 4 });
  assert.equal(hitTest(scene, p.fish.x, p.fish.y), 'fish', 'centre of a spinning fish');
  assert.equal(hitTest(scene, p.fish.x + 20, p.fish.y), null, 'just outside it');
});

test('a sleeping cat is still hittable (so you can pet it)', () => {
  const p = pet();
  p.state = 'sleep';
  p.asleep = true;
  p.sleepReason = 'night';
  const scene = buildScene(p, { scale: 4 });
  assert.equal(hitTest(scene, p.x, p.floorY - 5), 'cat');
});

test('every sprite frame has real pixels, no empty or placeholder frames', () => {
  for (const pose of [poseStand(), poseSleep(0), poseSleep(1)]) {
    const f = renderPose(pose);
    assert.equal(f.w, SPRITE_W);
    assert.equal(f.h, SPRITE_H);
    const solid = f.px.reduce((n, v) => n + (v ? 1 : 0), 0);
    assert.ok(solid > 170, `frame only has ${solid} solid pixels`);
    const slots = new Set(f.px);
    assert.ok(slots.size >= 5, 'frame should use several palette slots, not one flat colour');
  }
});
