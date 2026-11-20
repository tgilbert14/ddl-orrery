// Stormwall walk: the three times, the look test's three looks (params.js LOOKS), as the engine's times.
//   far    the calm: the wall low on the horizon, an hour off
//   near   the light has come: the wall fills half the sky (the default)
//   after  the trailing edge: the wall going away, the air washed, a warm low light
// The wall and its light are fixed in the world as the look test set them for heading 0 (the standing
// pose's view): the look's sky, wall, light and colour, unchanged. A time is not a blend of numbers
// here: each is built as its own set of materials (as the look test built each), and a change of time
// is a cross-fade of the canvas from one to the other (scene.js), asked for when the engine's blend
// begins (applyBlend, below, through set('__look')).

import { LOOKS, lookUniforms, POSES } from './params.js';

export const TIME_NAMES = ['far', 'near', 'after'];
export const DEFAULT_TIME = 'near';
export const SUN_OVERRIDE = {};   // (the engine's ?sun= tuning switch: no suns here)

// what the engine's shadow map is told (it bakes a 4 x 64 stand-in; the look's ridge shadows are closed forms)
const SHADOW = { L1: [0, 1, 0], L2: [0, 1, 0], k1: 1, k2: 1, on1: false, on2: false };

export function timeValues(name) {
  const u = lookUniforms(name, 'a', 0, [POSES.stand.x, POSES.stand.z]);
  u.name = name;
  u.shadow = SHADOW;
  u.look = LOOKS[name];
  // (fig1) the engine's third person reads two suns from the time (the slide view's side, the sand's
  // sprites): the look's key and the wall's light on the ice
  u.uSun1Dir = u.uKeyDir; u.uSun1Col = u.uKeyCol; u.uSun2Dir = u.uWallLDir; u.uSun2Col = u.uWallGlow;
  return u;
}

export function applyBlend(set, a, b, f) {
  set('__look', b && f > 0 ? b.name : a.name);
}
