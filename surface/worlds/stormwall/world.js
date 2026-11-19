// Stormwall, as the engine boots it (surface/engine/main.js start(world); the contract is written at the
// top of surface/engine/world.js). Step 2 of the playbook: the first walkable slice, first person only.
// Everything Stormwall is in this folder: the ice and its numbers (height.js, params.js), the ground, sky
// and wall shading (tsl-material.js, the look test's, with a walk mode), the ice textures (ice-bake.js),
// the three times (times.js), the scene that follows the walker (scene.js: the ground grid, the ridge
// mesh laid in ridge-worker.js, the placed lights and towers of placements.js and growths.js).
// Not yet: the figure (figure: false), the walker's trace, events, sound.
//
// URL switches of this world's own (the engine's are in engine/main.js):
//   start=stand|ledge|edge  where the walk starts (default stand): see starts() below
//   fov=N                   the vertical field of view (default: the starting time's look test value)

import * as P from './params.js';
import { ground } from './height.js';
import * as times from './times.js';
import { WALK } from '../../engine/walker.js';

export const name = 'Stormwall';
export const slug = 'stormwall';
export const figure = false;
export { times };
const { ICE, LOOKS, POSES, DEG } = P;

// the ground the walker stands on: the look test's verified height (ground()[0], the same formula the
// GPU draws, checked against it in the look test and again by the walk's gates)
export const height = (x, z) => ground(x, z)[0];
// its slope over about a stride (0.35 m either side): a raft's edge a hand high is a step up, not a wall,
// and a pressure ridge's plates read as the slope of the pile
const E = 0.35;
export function heightD(x, z) {
  return [height(x, z), (height(x + E, z) - height(x - E, z)) / (2 * E), (height(x, z + E) - height(x, z - E)) / (2 * E)];
}
// open water (a lead, a melt pool, the open sea) is not ice: the walker stops at its bank. Tested at the
// point and a body's half width (0.25 m) about it, so the feet stop on the ice's edge, not in the water
const wet = (x, z) => { const g = ground(x, z); return g[1] > g[0] + 0.002; };
export function blocked(x, z) {
  if (wet(x, z)) return true;
  for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; if (wet(x + 0.25 * Math.cos(a), z + 0.25 * Math.sin(a))) return true; }
  return false;
}
export const findCrest = () => ({ x: POSES.stand.x, z: POSES.stand.z });
export const WIND = [Math.cos(ICE.windDeg * DEG), Math.sin(ICE.windDeg * DEG)];

// On ice a slope is not a slip face: no slide below 34 degrees (the walker's slide was tuned for sand at
// 22); nothing steeper than 38 can be walked up (a ridge's steepest plates, a tall raft's face)
Object.assign(WALK, { slideLoDeg: 34, slideHiDeg: 44, noClimbDeg: 38, sinkSlip: 0 });   // (the feet sink 2 cm into snow, never into a slip face: walker.js reads sinkSlip from 22 to 31 degrees)

const q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams();
const startTime = times.TIME_NAMES.includes(q.get('time')) ? q.get('time') : times.DEFAULT_TIME;
const LK = LOOKS[startTime];
const fov = /^\d{2,3}(\.\d+)?$/.test(q.get('fov') || '') ? Math.min(100, Math.max(20, +q.get('fov'))) : LK.vfov;

export const params = {
  G: { windDeg: ICE.windDeg },
  SH: {},
  SHMAP: { w: 4, h: 64 },            // the engine's shadow map: a stand-in (no sun here casts one)
  SKY: { rSky: 40000 },
  CAM: { eye: 1.7, headingDeg: 0, pitchDeg: LK.pitchDeg, vfov: fov, vfovPortrait: Math.max(fov, LK.vfovPortrait), near: 0.1, far: 60000 },
  GRID: { rMax: P.GRID.rMax },       // (the engine writes rMax; scene.js keeps its own grid)
  DEG,
};

// Where a walk starts (?start=):
//   stand  the look test's standing pose, heading 0: the wall ahead, the lead in the middle distance, a
//          tower; pitched as the starting time's look
//   ledge  the look test's ledge pose: on the hummock of old ice behind
//   edge   at the ice edge, facing the open sea: the last floe on bearing 24, 5 m back from the water
//          (160 m out; loose floes and open water beyond, the far berg ahead-right)
export const STARTS = {
  stand: { x: POSES.stand.x, z: POSES.stand.z, headingDeg: 0 },
  ledge: { x: POSES.ledge.x, z: POSES.ledge.z, headingDeg: 0 },
  edge: { x: Math.cos(24 * DEG) * 160, z: Math.sin(24 * DEG) * 160, headingDeg: 24 },
};
export function starts() {
  const s = STARTS[q.get('start')] || STARTS.stand;
  const pose = { x: s.x, z: s.z, headingDeg: s.headingDeg, pitchDeg: LK.pitchDeg };
  return { top: findCrest(), first: pose, third: pose, figure: { headingDeg: 0, end: { x: s.x, z: s.z }, trail: 0 } };
}

export async function graphics() {
  const { makeGraphics } = await import('./scene.js');
  const G = await makeGraphics();
  return {
    createMaterials: G.createMaterials,
    createScene: G.createScene,
    trace: await import('./trace-none.js'),
    pour: null, puffs: null, air: null,
    events: [],
  };
}

// no sound yet (step 6): the engine shows "No sound"
export const sound = () => Promise.reject(new Error('Stormwall has no sound yet'));
