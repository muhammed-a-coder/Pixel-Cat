// Turns a live pet into a flat list of sprites to paint. The renderer and the
// click-through hit test both read this list, so what you can see and what the
// mouse can touch can never drift apart.
import { renderPose } from './art.mjs';
import { fishFrame } from './fish.mjs';
import { poseFor, mouthPoint } from './engine.mjs';

export function buildScene(pet, { scale = 4 } = {}) {
  const items = [];
  const f = pet.fish;
  const mouth = mouthPoint(pet);

  if (f.state === 'caught') {
    // held in the mouth, not centred on it: the fish's snout meets the cat's
    items.push({
      kind: 'fish',
      frame: fishFrame(),
      x: mouth.x + pet.facing * 5,
      y: mouth.y + 1,
      flip: pet.facing > 0,
      rot: 0,
      front: true,
    });
  } else if (f.state !== 'gone') {
    items.push({
      kind: 'fish',
      frame: fishFrame(),
      x: f.x,
      y: f.y,
      flip: f.state === 'flying' ? f.vx < 0 : false,
      rot: f.state === 'flying' ? f.rot : 0,
      front: false,
    });
  }

  items.push({
    kind: 'cat',
    frame: renderPose(poseFor(pet)),
    x: pet.x,
    y: pet.floorY,
    flip: pet.facing < 0,
    lookId: pet.lookId,
    front: false,
  });

  items.sort((a, b) => Number(a.front) - Number(b.front));

  return { width: pet.width, height: pet.height, floorY: pet.floorY, scale, items };
}
