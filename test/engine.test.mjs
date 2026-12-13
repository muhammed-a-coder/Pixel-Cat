// State machine tests. No browser, no timers: the engine is a pure function of
// (state, dt, rng), so every behaviour is asserted directly.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createPet, update, interact, grabFish, moveFish, throwFish,
  predictLanding, snapshot, setLook, isNight, hourOf, DEFAULT_CONFIG,
} from '../src/pet/engine.mjs';

function makePet({ hour = 12, seed = 7, config = {} } = {}) {
  const nowMs = new Date(`2026-12-13T${String(hour).padStart(2, '0')}:00:00`).getTime();
  return createPet({ width: 480, height: 140, nowMs, seed, config });
}

// advance simulated time in small slices, the way the animation loop does
function advance(pet, seconds, dt = 0.1) {
  const steps = Math.round(seconds / dt);
  for (let i = 0; i < steps; i++) update(pet, dt * 1000);
  return pet;
}

test('idle cat wanders: it walks, turns, and never leaves the floor', () => {
  const pet = makePet();
  const startX = pet.x;
  let sawWalk = false;
  const facings = new Set();
  for (let i = 0; i < 400; i++) {
    update(pet, 100);
    if (pet.state === 'walk') sawWalk = true;
    facings.add(pet.facing);
    assert.equal(pet.x >= 16 && pet.x <= pet.width - 16, true, `x out of bounds: ${pet.x}`);
    assert.equal(pet.floorY, pet.height - 8);
  }
  assert.ok(sawWalk, 'cat should walk while idle');
  assert.ok(Math.abs(pet.x - startX) > 5, 'cat should have moved');
  assert.equal(facings.size, 2, 'cat should face both directions eventually');
});

test('walking follows the target and flips the sprite to face it', () => {
  const pet = makePet();
  pet.state = 'walk';
  pet.targetX = 400;
  pet.walkFor = 99;
  advance(pet, 1);
  assert.equal(pet.facing, 1);
  assert.ok(pet.x > 240, 'should be heading right');
  pet.state = 'walk';
  pet.targetX = 40;
  pet.walkFor = 99;
  advance(pet, 0.5);
  assert.equal(pet.facing, -1);
});

test('sleeps by the clock at night and wakes in the morning', () => {
  const night = makePet({ hour: 23 });
  assert.equal(isNight(night), true);
  assert.equal(night.asleep, true);
  assert.equal(night.state, 'sleep');
  assert.equal(night.sleepReason, 'night');

  const day = makePet({ hour: 12 });
  assert.equal(day.asleep, false);
  assert.equal(hourOf(day), 12);

  night.nowMs = new Date('2026-12-14T07:05:00').getTime();
  update(night, 16);
  assert.equal(night.asleep, false, 'should wake once it is morning');

  night.nowMs = new Date('2026-12-14T22:00:30').getTime();
  update(night, 16);
  assert.equal(night.asleep, true);
  assert.equal(night.sleepReason, 'night');
});

test('naps during the day for about ten minutes, then gets up', () => {
  const pet = makePet({ hour: 12 });
  assert.equal(pet.asleep, false);
  pet.nextNapAt = pet.t;
  update(pet, 16);
  assert.equal(pet.asleep, true, 'nap should start when the timer is due');
  assert.equal(pet.sleepReason, 'nap');
  const napLength = pet.napUntil - pet.t;
  assert.ok(napLength >= DEFAULT_CONFIG.napDurationMin && napLength <= DEFAULT_CONFIG.napDurationMax,
    `nap length ${napLength}s should be 9-11 minutes`);
  advance(pet, napLength + 1, 0.5);
  assert.equal(pet.asleep, false, 'nap should end on its own');
  assert.ok(pet.nextNapAt > pet.t, 'the next nap should be scheduled ahead');
});

test('annoying a sleeping cat wakes it up, and it settles back down after a cooldown', () => {
  const pet = makePet({ hour: 23 });
  assert.equal(pet.asleep, true);
  const threshold = DEFAULT_CONFIG.annoyanceThreshold;
  for (let i = 1; i < threshold; i++) {
    const r = interact(pet, 'poke');
    assert.equal(r.woke, false, `poke ${i} should not wake it yet`);
    assert.equal(r.annoyance, i);
  }
  assert.equal(pet.asleep, true, 'still asleep at one below the threshold');
  const last = interact(pet, 'poke');
  assert.equal(last.woke, true, `poke ${threshold} should wake it`);
  assert.equal(pet.state, 'wake');
  assert.equal(pet.asleep, false);

  advance(pet, DEFAULT_CONFIG.wakeCooldown * 0.5, 0.1);
  assert.equal(pet.state, 'wake', 'still annoyed while the cooldown runs');
  advance(pet, DEFAULT_CONFIG.wakeCooldown + 1, 0.1);
  assert.equal(pet.asleep, true, 'back to sleep after the cooldown');
  assert.equal(pet.sleepReason, 'night');
});

test('a cat woken out of a daytime nap goes back to that nap once it is left alone', () => {
  const pet = makePet({ hour: 12 });
  pet.state = 'sleep';
  pet.asleep = true;
  pet.sleepReason = 'nap';
  pet.napUntil = pet.t + 600;
  for (let i = 0; i < 4; i++) interact(pet, 'pet');
  const r = interact(pet, 'pet');
  assert.equal(r.woke, true);
  assert.equal(pet.state, 'wake');
  advance(pet, DEFAULT_CONFIG.wakeCooldown + 1, 0.1);
  assert.equal(pet.asleep, true, 'back to the nap it was woken from');
  assert.equal(pet.sleepReason, 'nap');
});

test('a cat woken after its nap window has passed goes back to wandering', () => {
  const pet = makePet({ hour: 12 });
  pet.state = 'sleep';
  pet.asleep = true;
  pet.sleepReason = 'nap';
  pet.napUntil = pet.t - 1;
  for (let i = 0; i < 4; i++) interact(pet, 'pet');
  assert.equal(interact(pet, 'pet').woke, true);
  advance(pet, DEFAULT_CONFIG.wakeCooldown + 1, 0.1);
  assert.equal(pet.asleep, false);
  assert.ok(['idle', 'walk'].includes(pet.state), `expected to be up and about, got ${pet.state}`);
});

test('a held fish pulls the cat towards it', () => {
  const pet = makePet();
  pet.x = 60;
  pet.fish.x = 400;
  pet.fish.y = pet.floorY - 20;
  grabFish(pet);
  advance(pet, 0.4);
  assert.equal(pet.state, 'chase');
  assert.equal(pet.facing, 1);
  assert.ok(pet.x > 70, 'cat should run at the fish');
  const before = pet.x;
  advance(pet, 1);
  assert.ok(pet.x > before + 20, 'and keep closing the distance');
  assert.equal(pet.fish.state, 'held', 'a held fish is never eaten');
});

test('throwing the fish sends the cat to the landing point and it catches it there', () => {
  const pet = makePet();
  pet.x = 60;
  grabFish(pet);
  moveFish(pet, 120, 70);
  throwFish(pet, 300, -280);

  const predicted = predictLanding(pet);
  assert.ok(predicted.t > 0.2, 'the fish should be in the air');
  assert.ok(predicted.x > 200, 'thrown to the right');

  advance(pet, predicted.t + 0.05, 1 / 120);
  assert.equal(pet.fish.state, 'resting', 'fish should have landed');
  assert.ok(Math.abs(pet.fish.x - predicted.x) < 2.5,
    `landed at ${pet.fish.x.toFixed(1)}, predicted ${predicted.x.toFixed(1)}`);
  assert.ok(Math.abs(pet.fish.y - (pet.floorY - 4)) < 0.6, 'and rest on the floor');

  advance(pet, 8, 1 / 60);
  assert.ok(pet.events.some((e) => e.type === 'catch'), 'cat should catch the thrown fish');
  assert.ok(['caught', 'gone', 'resting'].includes(pet.fish.state));

  advance(pet, DEFAULT_CONFIG.catchHoldTime + DEFAULT_CONFIG.respawnDelay + 0.5, 0.1);
  assert.equal(pet.fish.state, 'resting');
});

test('catching happens inside the catch radius, not on contact only', () => {
  const pet = makePet();
  pet.x = 200;
  pet.fish.state = 'resting';
  pet.fish.x = 200 + DEFAULT_CONFIG.catchRadius + 6;
  pet.fish.y = pet.floorY - 4;
  pet.fish.lastActionT = pet.t;
  update(pet, 16);
  assert.notEqual(pet.state, 'catch', 'still out of reach');
  advance(pet, 1, 1 / 60);
  assert.ok(pet.events.some((e) => e.type === 'catch'), 'caught after closing the gap');
});

test('a sleeping cat ignores the fish', () => {
  const pet = makePet({ hour: 23 });
  assert.equal(pet.asleep, true);
  pet.fish.state = 'resting';
  pet.fish.x = 40;
  pet.fish.lastActionT = pet.t;
  const x = pet.x;
  advance(pet, 2);
  assert.equal(pet.asleep, true);
  assert.equal(pet.x, x, 'a sleeping cat does not chase');
});

test('every look can be selected and the pose matches the state', () => {
  const pet = makePet();
  for (const id of ['ginger', 'tuxedo', 'calico', 'shadow', 'snow']) {
    setLook(pet, id);
    assert.equal(snapshot(pet).lookId, id);
  }
  pet.state = 'walk';
  assert.ok(snapshot(pet).pose.feet, 'walk pose has feet');
  pet.state = 'sleep';
  pet.asleep = true;
  assert.equal(snapshot(pet).pose.curl, true, 'sleep pose is curled up');
});
