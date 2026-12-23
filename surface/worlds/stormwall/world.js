// Stormwall, as the engine boots it (surface/engine/main.js start(world); the contract is written at the
// top of surface/engine/world.js). Step 2 of the playbook: the first walkable slice; step 3 (fig1): the
// Pilgrim in third person (the default view; ?view=first or V for first person).
// Everything Stormwall is in this folder: the ice and its numbers (height.js, params.js), the ground, sky
// and wall shading (tsl-material.js, the look test's, with a walk mode), the ice textures (ice-bake.js),
// the three times (times.js), the scene that follows the walker (scene.js: the ground grid, the ridge
// mesh laid in ridge-worker.js, the placed lights and towers of placements.js and growths.js).
// The figure is the engine's (pilgrim.js, follow.js); this world gives it its ground (the figure's hooks
// in tsl-material.js), its light and tone (figure-light.js), its wind, lantern and camera boom (below,
// from params.js FIGURE), and what the camera stays above (surface: the ice or the water).
// (trace1) the walker's trace (trace.js). (sound1) the sound (sound.js). (events1) the transit and the staff's hold
// (transit.js, transit-shade.js).
//
// URL switches of this world's own (the engine's are in engine/main.js):
//   start=stand|ledge|edge  where the walk starts (default stand): see starts() below
//   fov=N                   the vertical field of view (default 48, the Dust Sea's first person; 66 portrait)
//   transit=now|fast|off|<phase>   the transit (the engine's switch for an event, transit.js)

import * as P from './params.js';
import { ground, surface as iceOrWater, HUMMOCK_ON, SEA_BANK, RAFT_WALK, openness, vnoise } from './height.js';
import { LIGHT, LAMPS } from './light.js';
// (walk 2) the walk's ground carries the hummock of old pressure ice (params.js G.hummock), not the look
// test's ledge: set before anything samples the ground
HUMMOCK_ON.on = true;
// (calm1) and its rafted edges are broken along their length (params.js ICE.raftWalk), in both views, the same in the
// ground's shader (tsl-material.js WALK)
RAFT_WALK.on = true;
// (edge pass) a walk that starts in third person (the engine's default; not ?view=first, not the figure look
// test) goes down to the open sea over a bank (params.js ICE.seaBank), the same in the ground's shader (scene.js
// passes it with the figure's ground hook): the follow camera looks along the ice edge, where the floe's cut to
// the sea drew as saw teeth. ?view=first keeps the ground exactly as it was
{
  const q0 = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams();
  SEA_BANK.on = q0.get('view') !== 'first' && !/^[abc]$/.test(q0.get('figure') || '') && !(q0.get('prof') || '').split(',').includes('nobank');
}
import * as times from './times.js';

export const name = 'Stormwall';
export const slug = 'stormwall';
export { times };
const { ICE, POSES, DEG } = P;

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
// the follow camera stays above the water as well as the ice (over a lead the ice's own height lies under it)
export const surface = iceOrWater;

// ---- the figure (fig1)
// the follow camera (engine follow.js FOLLOW): (fig2) far out and a little high, so the Pilgrim is a small dark
// shape under the sky, about a tenth to a twelfth of the frame's height standing (fig1's 12 m boom made it a
// sixth), the front still above it (the view framed 11 degrees above the figure, not 8.5: more sky, less ground
// to shade); pulled out a little more after a few seconds standing, in a little running. (fig2: over water the boom
// could shorten to a quarter of its length before the player's orbit stopped; edge pass below)
// (edge pass) over water the boom shortens to no less than 0.88 of its length (the figure then about a seventh of
// the frame's height: at a quarter it had been a third, a flat black cut-out); past that it swings to the nearest
// dry bearing. Its end stays on the stretch of dry ground it is on (dryHold), and the player's orbit turned toward
// the sea stops at the limit itself and slides along it (drySlide)
export const follow = { boom: 21, wide: 24, close: 16, elev: 0.14, elevMax: 0.55, frameDown: 11 * Math.PI / 180, dryMin: 0.88, dryHold: true, drySlide: true, ride: [10.5, 15], rideElev: 0.15 };
// (fig2) open water: the follow camera's boom keeps its end over the ice (engine follow.js dry*), so it never
// looks back at a floe's bank from the sea (the ground is shaded for the ice side only)
export const water = wet;
// the lantern per time (engine figure.js LAMP)
// (light1: light.js's own objects, blended through a change of light)
export const lamp = LAMPS;
// the wind on the cloak and the lantern, per time: toward ICE.windDeg, as strong as the time's
// FIGURE.wind (near the strongest), the engine's gusts scaled by its share. The strength is steady: the
// gusts reach the cloth and the lantern only through the gust value, which the figure ignores under
// reduced motion (a strength that rose and fell with them moved the cloak there)
export function wind(timeName, w) {
  // (light1) through a change of light, the blended wind (light.js); at rest the time's own
  const F = LIGHT.cur?.wind || (P.FIGURE[timeName] || P.FIGURE.near).wind;
  const gust = 0.5 + (w.gust - 0.5) * F.gust;
  return { ...w, dir: WIND, strength: Math.min(1.1, F.strength), gust };
}
// the plane the hem is laid on (engine pilgrim.js): fitted by least squares to the ground under the hem's
// ring (16 points: 0.40 m ahead, 0.42 behind, 0.33 to the sides) and its centre, in the figure's frame.
// The slope at the centre over a stride (heightD) left the hem 13 cm over a summit slab's raised edge and
// 15 cm into the ramp's lumps; fitted, under 3 cm over and 7 cm in (fig1 logs/contact-*.jsonl)
const HEM = []; for (let k = 0; k < 16; k++) { const t = (k / 16) * 2 * Math.PI, c = Math.cos(t); HEM.push([c * (c > 0 ? 0.40 : 0.42), Math.sin(t) * 0.33]); }
HEM.push([0, 0]);
export function hemPlane(x, z, heading) {
  const fx = Math.cos(heading), fz = Math.sin(heading);
  let Sx = 0, Sz = 0, Sxx = 0, Szz = 0, Sxz = 0, Sy = 0, Sxy = 0, Szy = 0;
  for (const [a, b] of HEM) {
    const y = height(x + fx * a - fz * b, z + fz * a + fx * b);
    Sx += a; Sz += b; Sxx += a * a; Szz += b * b; Sxz += a * b; Sy += y; Sxy += a * y; Szy += b * y;
  }
  // the normal equations (3 x 3, Cramer)
  const N = HEM.length, m = [N, Sx, Sz, Sx, Sxx, Sxz, Sz, Sxz, Szz];
  const det = (q) => q[0] * (q[4] * q[8] - q[5] * q[7]) - q[1] * (q[3] * q[8] - q[5] * q[6]) + q[2] * (q[3] * q[7] - q[4] * q[6]);
  const D = det(m);
  if (!(Math.abs(D) > 1e-9)) return [height(x, z), 0, 0];
  const col = (c, v) => m.map((e, i) => (i % 3 === c ? v[(i / 3) | 0] : e));
  const B = [Sy, Sxy, Szy];
  return [det(col(0, B)) / D, det(col(1, B)) / D, det(col(2, B)) / D];
}
export const hintFirst = { desk: 'Click to look around. W A S D to walk, Shift to run. Click the ice to walk there. V: the figure.', touch: 'Left thumb walks, right thumb looks. Tap the ice to walk there.' };
// The walker on ice (engine: world.walker, laid over walker.js WALK at start): a slope is not a slip face,
// so no slide below 34 degrees (the walker's slide was tuned for sand at 22); nothing steeper than 38 can
// be walked up (a ridge's steepest plates, a broken face of the hummock); the feet sink 2 cm into snow,
// never into a slip face (walker.js reads sinkSlip from 22 to 31 degrees)
export const walker = { slideLoDeg: 34, slideHiDeg: 44, noClimbDeg: 38, sinkSlip: 0 };
// The ride on ice (engine ride.js): skating. It hardly slows, it is pushed off harder and goes faster on the flat than
// sand lets it, its turns are wider, and it leaps a lead when there is ice in reach on the far side
// The lights (engine lights.js): the violet of what moves under the ice; a full lantern brings the wall over
export const lights = { calls: 'transit', core: [0.86, 0.84, 1.0], glow: [0.42, 0.3, 1.0], bright: 0.95, size: 1.6, wind: 0.3, reach: 4.6, reachUp: 4.5, gap: 9, weave: 0.6, full: 30 };
export const ride = { roll: 0.004, drag: 0.0012, push: 6.5, cruise: 17, wind: 0.8, grip: 12, turnTau: 0.17, scrub: 0.035, coast: 5, vMax: 21, pop: 0.5, vyMax: 4.6 };

const q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams();
// (walk 2) one camera for every time: the Dust Sea's first-person field of view (48 degrees, 66 on a
// portrait screen) and one starting pitch, a little up toward the wall. The look test keeps its own
// per-look cameras (LOOKS[...].vfov, pitchDeg); the walk no longer reads them
export const VIEW = { vfov: 48, vfovPortrait: 66, pitchDeg: 4 };
const fov = /^\d{2,3}(\.\d+)?$/.test(q.get('fov') || '') ? Math.min(100, Math.max(20, +q.get('fov'))) : VIEW.vfov;

export const params = {
  G: { windDeg: ICE.windDeg },
  // (the figure's own shadow march from the terrain, pilgrim.js terrainLit: no steps here, so it is fully lit)
  SH: { steps: 0, penumbra: 1, start: 1, maxDist: 0, ceiling: 0, dStep: 0, grow: 0, minStep: 1 },
  SHMAP: { w: 4, h: 64 },            // the engine's shadow map: a stand-in (no sun here casts one)
  SKY: { rSky: 40000 },
  CAM: { eye: 1.7, headingDeg: 0, pitchDeg: VIEW.pitchDeg, vfov: fov, vfovPortrait: Math.max(fov, VIEW.vfovPortrait), near: 0.1, far: 60000 },
  GRID: { rMax: P.GRID.rMax },       // (the engine writes rMax; scene.js keeps its own grid)
  DEG,
};

// Where a walk starts (?start=):
//   stand  the look test's standing pose, heading 0: the wall ahead, the lead in the middle distance, a
//          tower; pitched as the starting time's look
//   ledge  on the top of the hummock of old ice behind (G.hummock), a little toward its front: the raised view
//   edge   at the ice edge, facing the open sea: the last floe on bearing 24, 5 m back from the water
//          (160 m out; loose floes and open water beyond, the far berg ahead-right)
export const STARTS = {
  stand: { x: POSES.stand.x, z: POSES.stand.z, headingDeg: 0 },
  // (walk 4) on its summit slab, the highest place one can stand (it slopes 4 degrees; 2.8 m over the ice under
  // it, 3.11 m above the sea; a slab's raised edge to windward stands 0.07 m higher, at its face)
  ledge: { x: P.G.hummock.x + 0.8, z: P.G.hummock.z - 0.05, headingDeg: 0 },
  edge: { x: Math.cos(24 * DEG) * 160, z: Math.sin(24 * DEG) * 160, headingDeg: 24 },
};
export function starts() {
  const s = STARTS[q.get('start')] || STARTS.stand;
  const pose = { x: s.x, z: s.z, headingDeg: s.headingDeg, pitchDeg: VIEW.pitchDeg };
  // (third person starts where first person does: the Pilgrim at the standing pose, the camera behind it)
  return { top: findCrest(), first: pose, third: pose, figure: { headingDeg: 0, end: { x: s.x, z: s.z }, trail: 0 } };
}

export async function graphics() {
  const { makeGraphics } = await import('./scene.js');
  // (events1) the transit (transit.js), unless the URL turns every event off: its shading in every time's materials
  const transit = await import('./transit.js');
  const G = await makeGraphics({ transit: true });
  return {
    createMaterials: G.createMaterials,
    createScene: G.createScene,
    // (trace1) the walker's trace on the snow (trace.js; the ground draws it only in a walk started in third person)
    trace: await import('./trace.js'),
    // (the ride's snow: spray.js; walking throws none)
    pour: null, puffs: { createPuffs: G.createPuffs }, air: null,
    events: [transit.def],
  };
}

// (sound1) the sound (sound.js, playbook step 6): generated in WebAudio, started by the visitor's first gesture as on the
// Dust Sea. It is given the world's own queries: the ground (snow or bare ice under a step), where open water is (the
// walker's `water`, probed in a ring about the walker) and the openness (the open sea or a lead)
export const sound = () => import('./sound.js').then((m) => ({
  ...m,
  createSound: (o = {}) => m.createSound({ world: { ground, water: wet, openness, vnoise }, ...o }),
}));
