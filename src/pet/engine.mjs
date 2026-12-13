// The pet's brain. Pure logic: no DOM, no canvas, no timers of its own. It is
// driven by update(dt) from a requestAnimationFrame loop in the app and from a
// plain loop in the tests, and it takes its randomness from an injected rng so
// every behaviour can be reproduced exactly.
//
// Coordinates are art pixels: the scene is width x height art px, the floor is
// a horizontal line at floorY, and the cat's x is its body centre.
import { poseStand, poseWalk, poseSleep, poseWake, poseCatch, poseNuzzle } from './art.mjs';

export const DEFAULT_CONFIG = {
  // movement
  walkSpeed: 11,          // art px / s
  runSpeed: 48,
  idleMin: 1.6,           // seconds spent standing before wandering again
  idleMax: 5.0,
  walkMin: 0.9,
  walkMax: 2.6,
  // clock-driven sleep
  nightStartHour: 22,
  nightEndHour: 7,
  // naps during the day
  napIntervalMin: 150,    // seconds between naps (2.5 min)
  napIntervalMax: 420,    // up to 7 min
  napDurationMin: 540,    // ~9 min
  napDurationMax: 660,    // ~11 min
  // annoyance
  annoyanceThreshold: 5,
  wakeCooldown: 6,        // seconds of quiet before it settles back down
  // fish
  catchRadius: 11,
  nuzzleGap: 15,
  interestTime: 16,       // seconds it keeps chasing a thrown fish
  gravity: 850,
  fishRestitution: 0.30,
  fishFriction: 0.58,
  fishMinBounce: 60,
  catchHoldTime: 1.2,
  respawnDelay: 0.4,
  lookId: 'tuxedo',
};

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const rand = (rng, lo, hi) => lo + rng() * (hi - lo);

export function createPet(opts = {}) {
  const cfg = { ...DEFAULT_CONFIG, ...(opts.config || {}) };
  const width = opts.width ?? 480;
  const height = opts.height ?? 160;
  const floorY = opts.floorY ?? height - 8;
  const rng = opts.rng || mulberry32(opts.seed ?? 20261213);
  const nowMs = opts.nowMs ?? Date.now();

  const pet = {
    cfg, width, height, floorY, rng,
    t: 0,
    nowMs,
    state: 'idle',
    stateT: 0,
    x: width / 2,
    facing: rng() < 0.5 ? -1 : 1,
    targetX: width / 2,
    phase: 0,
    blinkT: 0,
    asleep: false,
    sleepReason: null,
    annoyance: 0,
    lastInteractionT: -999,
    nextNapAt: rand(rng, cfg.napIntervalMin, cfg.napIntervalMax),
    napUntil: 0,
    lookId: opts.lookId || cfg.lookId,
    caughtUntil: 0,
    respawnAt: 0,
    fish: {
      x: width * 0.72,
      y: floorY - 4,
      vx: 0,
      vy: 0,
      rot: 0,
      state: 'resting',
      lastActionT: -999,
      prevX: width * 0.72,
      prevY: floorY - 4,
    },
    // what the last interaction did, for tests and for the shell
    lastEvent: null,
    events: [],
  };

  // start asleep if the app launches at night
  if (isNight(pet)) enterSleep(pet, 'night');
  else enterIdle(pet);
  return pet;
}

// ------------------------------------------------------------------ clock ---

export function hourOf(pet) {
  return new Date(pet.nowMs).getHours();
}

export function isNight(pet) {
  const h = hourOf(pet);
  const { nightStartHour: s, nightEndHour: e } = pet.cfg;
  return s > e ? h >= s || h < e : h >= s && h < e;
}

function emit(pet, type, data = {}) {
  pet.lastEvent = { type, t: pet.t, ...data };
  pet.events.push(pet.lastEvent);
  if (pet.events.length > 64) pet.events.shift();
}

// --------------------------------------------------------------- states ----

function enterIdle(pet) {
  pet.state = 'idle';
  pet.stateT = 0;
  pet.idleFor = rand(pet.rng, pet.cfg.idleMin, pet.cfg.idleMax);
}

function enterWalk(pet) {
  const margin = 18;
  const lo = margin;
  const hi = pet.width - margin;
  let target = rand(pet.rng, lo, hi);
  // keep the walk a real walk: at least a body length away
  if (Math.abs(target - pet.x) < 26) target = clamp(target + (target > pet.x ? 40 : -40), lo, hi);
  pet.targetX = target;
  pet.facing = target >= pet.x ? 1 : -1;
  pet.state = 'walk';
  pet.stateT = 0;
  pet.walkFor = rand(pet.rng, pet.cfg.walkMin, pet.cfg.walkMax);
}

function enterChase(pet, targetX) {
  if (pet.state !== 'chase') { pet.state = 'chase'; pet.stateT = 0; }
  pet.targetX = targetX;
  pet.facing = targetX >= pet.x ? 1 : -1;
}

function enterSleep(pet, reason) {
  pet.state = 'sleep';
  pet.stateT = 0;
  pet.asleep = true;
  pet.sleepReason = reason;
  pet.annoyance = 0;
  if (reason === 'nap') {
    const d = rand(pet.rng, pet.cfg.napDurationMin, pet.cfg.napDurationMax);
    pet.napUntil = pet.t + d;
  }
  emit(pet, 'sleep', { reason });
}

export function wakeUp(pet, { annoyed = false } = {}) {
  pet.asleep = false;
  pet.wakeFrom = pet.sleepReason || null;
  pet.sleepReason = null;
  pet.state = annoyed ? 'wake' : 'idle';
  pet.stateT = 0;
  if (!annoyed) enterIdle(pet);
  emit(pet, 'wake', { annoyed });
}

// ------------------------------------------------------------ interaction ---

// Petting or poking. While asleep each one adds annoyance; past the threshold
// the cat wakes up. While awake it just resets the nap timer.
export function interact(pet, kind = 'pet') {
  pet.lastInteractionT = pet.t;
  if (pet.asleep) {
    pet.annoyance += 1;
    emit(pet, 'interact', { kind, annoyance: pet.annoyance });
    if (pet.annoyance >= pet.cfg.annoyanceThreshold) {
      wakeUp(pet, { annoyed: true });
      pet.annoyance = 0;
      return { woke: true, annoyance: 0 };
    }
    return { woke: false, annoyance: pet.annoyance };
  }
  pet.nextNapAt = pet.t + rand(pet.rng, pet.cfg.napIntervalMin, pet.cfg.napIntervalMax);
  emit(pet, 'interact', { kind, annoyance: pet.annoyance });
  return { woke: false, annoyance: pet.annoyance };
}

// ------------------------------------------------------------------ fish ----

export function grabFish(pet) {
  pet.fish.state = 'held';
  pet.fish.vx = 0;
  pet.fish.vy = 0;
  pet.fish.rot = 0;
  pet.fish.lastActionT = pet.t;
  emit(pet, 'fish-grab');
}

export function moveFish(pet, x, y) {
  const f = pet.fish;
  f.prevX = f.x;
  f.prevY = f.y;
  f.x = clamp(x, 6, pet.width - 6);
  f.y = clamp(y, 6, pet.floorY - 3);
}

export function throwFish(pet, vx, vy) {
  const f = pet.fish;
  f.state = 'flying';
  // keep the whole arc inside the window: whatever the flick, the fish stays
  // somewhere it can be seen and picked up again
  const headroom = Math.max(8, f.y - 10);
  const maxUp = -Math.sqrt(2 * pet.cfg.gravity * headroom);
  f.vx = clamp(vx, -900, 900);
  f.vy = clamp(vy, maxUp, 300);
  f.lastActionT = pet.t;
  emit(pet, 'fish-throw', { vx: f.vx, vy: f.vy });
}

// One integration step, shared by the live fish and by the landing prediction so
// the cat always chases the spot the fish is really going to stop at. Both run it
// at a fixed 1/120 s, so the two trajectories are the same trajectory.
function fishStep(f, dt, cfg, width, floorY) {
  f.vy += cfg.gravity * dt;
  f.x += f.vx * dt;
  f.y += f.vy * dt;
  if (f.x < 5) { f.x = 5; f.vx = Math.abs(f.vx) * cfg.fishFriction; }
  if (f.x > width - 5) { f.x = width - 5; f.vx = -Math.abs(f.vx) * cfg.fishFriction; }
  // ceiling: a flick must not fire the fish out of the window where it cannot be
  // seen or picked up
  if (f.y < 6) { f.y = 6; f.vy = Math.abs(f.vy) * cfg.fishRestitution; }
  const floor = floorY - 4;
  if (f.y > floor) {
    f.y = floor;
    f.vy = -f.vy * cfg.fishRestitution;
    f.vx *= cfg.fishFriction;
    if (Math.abs(f.vy) < cfg.fishMinBounce) { f.vy = 0; f.vx = 0; return true; }
  }
  return false;
}

// Run the fish's flight forward without mutating the pet.
export function predictLanding(pet, { maxTime = 8 } = {}) {
  const f = pet.fish;
  if (f.state !== 'flying') return { x: f.x, y: f.y, t: 0 };
  const sim = { x: f.x, y: f.y, vx: f.vx, vy: f.vy };
  const dt = 1 / 120;
  for (let t = 0; t < maxTime; t += dt) {
    if (fishStep(sim, dt, pet.cfg, pet.width, pet.floorY)) return { x: sim.x, y: sim.y, t };
  }
  return { x: sim.x, y: sim.y, t: maxTime };
}

function stepFish(pet, dt) {
  const f = pet.fish;
  if (f.state !== 'flying') {
    if (f.state === 'resting') f.rot = 0;
    return;
  }
  f.rot += (f.vx > 0 ? 1 : -1) * dt * 6;
  let remaining = dt;
  while (remaining > 1e-9) {
    const h = Math.min(remaining, 1 / 120);
    remaining -= h;
    if (fishStep(f, h, pet.cfg, pet.width, pet.floorY)) {
      f.rot = 0;
      f.state = 'resting';
      emit(pet, 'fish-land', { x: f.x });
      return;
    }
  }
}

// The point at the cat's mouth, in scene coordinates.
export function mouthPoint(pet) {
  return { x: pet.x + pet.facing * 12, y: pet.floorY - 13 };
}

function catchFish(pet) {
  const f = pet.fish;
  f.state = 'caught';
  f.vx = 0;
  f.vy = 0;
  pet.caughtUntil = pet.t + pet.cfg.catchHoldTime;
  pet.state = 'catch';
  pet.stateT = 0;
  pet.facing = f.x >= pet.x ? 1 : -1;
  emit(pet, 'catch');
}

// --------------------------------------------------------------- update ----

export function update(pet, dtMs) {
  let remaining = Math.max(0, Math.min(dtMs, 1000)) / 1000;
  // fixed-ish steps keep the flight physics and the collision checks stable
  while (remaining > 1e-6) {
    const step = Math.min(remaining, 1 / 60);
    tick(pet, step);
    remaining -= step;
  }
  return pet;
}

function tick(pet, dt) {
  pet.t += dt;
  pet.nowMs += dt * 1000;
  pet.stateT += dt;
  pet.blinkT += dt;

  const f = pet.fish;
  stepFish(pet, dt);

  // a caught fish is swallowed, then a fresh one appears on the floor
  if (f.state === 'caught' && pet.t >= pet.caughtUntil) {
    f.state = 'gone';
    pet.respawnAt = pet.t + pet.cfg.respawnDelay;
  }
  if (f.state === 'gone' && pet.t >= pet.respawnAt) {
    f.x = rand(pet.rng, 30, pet.width - 30);
    f.y = pet.floorY - 4;
    f.vx = 0; f.vy = 0; f.rot = 0;
    f.state = 'resting';
    f.lastActionT = -999;
    emit(pet, 'fish-respawn', { x: f.x });
  }

  // ---- a cat that was annoyed awake stays up until the cooldown runs out,
  // even in the middle of the night, and then settles back down
  if (!pet.asleep && pet.state === 'wake') {
    if (pet.t - pet.lastInteractionT >= pet.cfg.wakeCooldown) {
      if (isNight(pet)) enterSleep(pet, 'night');
      else if (pet.wakeFrom === 'nap' && pet.t < pet.napUntil) enterSleep(pet, 'nap');
      else enterIdle(pet);
    }
    return;
  }

  // ---- sleep bookkeeping
  if (pet.asleep) {
    if (pet.sleepReason === 'nap' && pet.t >= pet.napUntil) {
      wakeUp(pet, { annoyed: false });
      pet.nextNapAt = pet.t + rand(pet.rng, pet.cfg.napIntervalMin, pet.cfg.napIntervalMax);
    } else if (pet.sleepReason === 'night' && !isNight(pet)) {
      wakeUp(pet, { annoyed: false });
    }
    return;
  }
  if (isNight(pet)) { enterSleep(pet, 'night'); return; }
  if (pet.t >= pet.nextNapAt) { enterSleep(pet, 'nap'); return; }

  // ---- fish interest drives the chase
  const interested = f.state === 'held' || f.state === 'flying' ||
    (f.state === 'resting' && pet.t - f.lastActionT < pet.cfg.interestTime);
  const mouth = mouthPoint(pet);
  const fishDist = Math.hypot(f.x - mouth.x, f.y - mouth.y);

  if (pet.state === 'catch') {
    if (pet.stateT >= pet.cfg.catchHoldTime) enterIdle(pet);
    return;
  }

  if (interested) {
    const held = f.state === 'held';
    const target = f.state === 'flying' ? predictLanding(pet).x : f.x;
    const gap = held ? pet.cfg.nuzzleGap : pet.cfg.catchRadius;
    const reachable = Math.abs(target - pet.x) > gap;
    if (reachable) {
      enterChase(pet, target);
      moveToward(pet, pet.cfg.runSpeed, dt, true);
      pet.phase += (pet.cfg.runSpeed * dt) / 16;
      return;
    }
    // close enough: pounce at a held fish, swallow a free one
    if (held) {
      pet.state = 'nuzzle';
      pet.stateT += 0;
      pet.phase += dt * 1.4;
      pet.facing = f.x >= pet.x ? 1 : -1;
      return;
    }
    if (fishDist <= pet.cfg.catchRadius && f.state !== 'caught') {
      catchFish(pet);
      return;
    }
  }

  // ---- idle wander
  if (pet.state === 'chase' || pet.state === 'nuzzle') enterIdle(pet);
  if (pet.state === 'idle') {
    if (pet.stateT >= (pet.idleFor ?? pet.cfg.idleMin)) enterWalk(pet);
    pet.phase += dt * 0.5;
    return;
  }
  if (pet.state === 'walk') {
    moveToward(pet, pet.cfg.walkSpeed, dt, false);
    pet.phase += (pet.cfg.walkSpeed * dt) / 11;
    if (pet.stateT >= (pet.walkFor ?? pet.cfg.walkMax) || Math.abs(pet.targetX - pet.x) < 2) {
      enterIdle(pet);
    }
  }
}

function moveToward(pet, speed, dt, running) {
  const dx = pet.targetX - pet.x;
  const dir = dx >= 0 ? 1 : -1;
  const step = speed * dt;
  pet.facing = dir;
  if (Math.abs(dx) <= step) pet.x = pet.targetX;
  else pet.x += dir * step;
  pet.x = clamp(pet.x, 16, pet.width - 16);
  if (running && pet.state !== 'chase') { pet.state = 'chase'; pet.stateT = 0; }
}

// ------------------------------------------------------------- animation ---

// Which pose to draw right now. Kept next to the state machine so the frame the
// renderer paints always matches the state the tests assert on.
const quant = (v, n) => Math.round(v * n) / n;

export function poseFor(pet) {
  switch (pet.state) {
    case 'sleep': {
      const breath = Math.sin(pet.t * 1.6) > 0.3 ? 1 : 0;
      return poseSleep(breath);
    }
    case 'wake':
      return poseWake(pet.stateT % 0.7 > 0.35 ? 1 : 0);
    case 'catch':
      return poseCatch(pet.stateT < pet.cfg.catchHoldTime * 0.6 ? 1 : 0);
    case 'nuzzle':
      return poseNuzzle(quant(pet.phase % 1, 8));
    case 'chase':
      return poseWalk(quant(pet.phase % 1, 12), { run: true });
    case 'walk':
      return poseWalk(quant(pet.phase % 1, 12));
    case 'idle':
    default: {
      const blink = pet.blinkT % 4.5 > 4.25 ? 'closed' : 'open';
      return poseStand({
        tailPhase: quant((pet.phase * 0.6) % 1, 10),
        eyes: blink,
        ears: pet.blinkT % 9 > 8.7 ? 'back' : 'up',
      });
    }
  }
}

export function snapshot(pet) {
  return {
    state: pet.state,
    x: pet.x,
    y: pet.floorY,
    facing: pet.facing,
    lookId: pet.lookId,
    asleep: pet.asleep,
    sleepReason: pet.sleepReason,
    annoyance: pet.annoyance,
    fish: { ...pet.fish },
    mouth: mouthPoint(pet),
    t: pet.t,
    nowMs: pet.nowMs,
    hour: hourOf(pet),
    pose: poseFor(pet),
    phase: pet.phase,
  };
}

export function setLook(pet, lookId) {
  pet.lookId = lookId;
  return pet.lookId;
}
