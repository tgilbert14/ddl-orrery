// Stormwall: the snow and ice chips the ride throws up (engine ride.js), and a skip's splash. The Dust Sea's sprites
// (puffs.js: one draw, a fixed pool) on this world's ground, in its light and tone, the colour of snow. Walking throws
// nothing, as before.
import { vec3 } from 'three/tsl';
import { createPuffs as make } from '../dust-sea/puffs.js';
import { surface, heightD } from '../../engine/world.js';

export const createPuffsFor = (finish) => (o) => {
  const p = make({ ...o, finish, albedo: vec3(0.78, 0.84, 0.92), height: (x, z) => surface(x, z), heightD: (x, z) => heightD(x, z) });
  return { sprite: p.sprite, get live() { return p.live; }, foot() {}, land(e, wind) { if (e.ride || e.type === 'skip') p.land(e, wind); }, update: p.update, clear: p.clear };
};
