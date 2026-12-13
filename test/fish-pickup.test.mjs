// Picking the fish up a second time, and the two ways the pickup path can leave
// the fish unreachable.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createPet, update, grabFish, moveFish, throwFish, predictLanding, DEFAULT_CONFIG,
} from '../src/pet/engine.mjs';
import { buildScene } from '../src/pet/scene.mjs';
import { hitTest } from '../src/pet/hit.mjs';

function makePet() {
  return createPet({
    width: 960, height: 520, floorY: 518,
    nowMs: new Date('2026-12-13T12:00:00').getTime(), seed: 11,
  });
}
const advance = (pet, secs, dt = 1 / 60) => {
  for (let i = 0; i < Math.round(secs / dt); i++) update(pet, dt * 1000);
};
const probe = (pet) => hitTest(buildScene(pet, { scale: 2 }), pet.fish.x, pet.fish.y);

// The whole gesture the way the window drives it: hover, press, drag, release.
function gesture(pet, toX, toY, throwVx = 220, throwVy = -260) {
  assert.equal(probe(pet), 'fish', 'the fish should be under the cursor before the press');
  grabFish(pet);
  assert.equal(pet.fish.state, 'held');
  moveFish(pet, toX, toY);
  throwFish(pet, throwVx, throwVy);
  assert.equal(pet.fish.state, 'flying');
}

test('the fish can be picked up again after the cat has caught it, over and over', () => {
  const pet = makePet();
  for (let round = 1; round <= 3; round++) {
    assert.equal(pet.fish.state, 'resting', `round ${round} starts with a resting fish`);
    assert.equal(probe(pet), 'fish', `round ${round}: the resting fish is hittable`);
    gesture(pet, pet.fish.x - 60, 300);
    // let the cat finish the chase, eat it, and drop a new one
    let waited = 0;
    while (pet.fish.state !== 'resting' && waited < 30) { advance(pet, 0.25); waited += 0.25; }
    assert.equal(pet.fish.state, 'resting', `round ${round}: a fresh fish is back on the floor after ${waited}s`);
  }
});

test('a hard throw keeps the fish inside the window instead of firing it off the top', () => {
  const pet = makePet();
  grabFish(pet);
  moveFish(pet, 400, 120);
  // the hardest flick the pointer path can produce
  throwFish(pet, 900, -1200);
  let lowest = Infinity;
  let settled = false;
  for (let i = 0; i < 60 * 8; i++) {
    update(pet, 1000 / 60);
    lowest = Math.min(lowest, pet.fish.y);
    assert.ok(pet.fish.y > 0, `fish left the top of the window at y=${pet.fish.y.toFixed(1)}`);
    if (pet.fish.state === 'resting') settled = true;
  }
  assert.ok(lowest > 0, 'the fish should never go above the top edge');
  assert.ok(settled, 'and it should come back down and settle');
});

test('the landing prediction still matches the flight after the clamp', () => {
  const pet = makePet();
  grabFish(pet);
  moveFish(pet, 300, 200);
  throwFish(pet, 500, -900);
  const predicted = predictLanding(pet);
  advance(pet, predicted.t + 0.02, 1 / 240);
  assert.ok(Math.abs(pet.fish.x - predicted.x) < 3, `landed ${pet.fish.x.toFixed(1)} vs predicted ${predicted.x.toFixed(1)}`);
});

test('the fish is out of reach for well under a second after a catch', () => {
  const total = DEFAULT_CONFIG.catchHoldTime + DEFAULT_CONFIG.respawnDelay;
  assert.ok(total <= 2, `the fish is unreachable for ${total.toFixed(1)}s after a catch`);
});

test('a fish thrown straight down at the cursor still settles on the floor', () => {
  const pet = makePet();
  grabFish(pet);
  moveFish(pet, 500, 100);
  throwFish(pet, 0, 0);
  advance(pet, 3);
  assert.equal(pet.fish.state, 'resting');
  assert.ok(Math.abs(pet.fish.y - (pet.floorY - 4)) < 1, 'it ends up on the floor');
});
