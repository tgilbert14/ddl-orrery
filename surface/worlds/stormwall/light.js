// Stormwall walk: the change of light between the times (light1).
//
// The three times (far, near, after) are three sets of the look's own materials (scene.js), each built for its own
// time. Everything a time's light is made of is a uniform in every set (params.js lookUniforms: the sun, its glow and
// the sky's band, the sky's colours, the wall's place, shape and colours, its light deep inside and on the ice, the
// fog, the ice's sheen and the water's sky), so a change of time is these numbers moving, written into whichever set
// is drawn, frame by frame. What a time builds in as constants is little: the cloud deck over the rest of the sky (its
// cells and its break, WALK_SKY), the wall's ends, near's lit seam and its sparks, the figure's shadow (after's only).
// The few of those that carry light are rest-exact uniforms in the shaders (tsl-material.js uFigK, uFigK2, uShL,
// uSkyD1..3: a multiplier 1 or a difference 0 at rest); for the rest (the deck's cells, the wall's ends) the incoming
// time's sky is drawn over the outgoing one with a rising weight through a window in the middle of the change (both
// live, no snapshot of the canvas, so nothing ghosts while walking), and the ground's set is swapped at the window's
// middle, where the two sets draw the same ground under the same numbers.
//
// A change is a weighting of the three times, moving from where it is (any blend, so a change asked for during
// another goes on from there) to one time, per group of values on its own schedule (a fraction of the change):
//   key    the sun: its direction (keyDir), its colour and its glow and band in the sky (key)
//   sky    the sky's colours, the ambient light, the fog and mist, the deck's colours
//   wall   the wall: its bearing, distance, lean, shelf, billows; the wind
//   wcol   (light2) the wall's body colours and haze: they follow the light (keys: the wall's place, shape and its sunlit
//          face lag it; a sunlit face on a wall not yet drawn back read as a lit curtain over the whole sky)
//   wlit   (lead1) the wall's sunlit face and fringe: with the wall's place (above), unless a key change's plan gives it
//          its own window (into near: the face goes out with the sun, ahead of the wall's coming; a lit face on a wall
//          coming near was mirrored in the leads and turned them grey mid-change)
//   glow   the wall's own light (deep inside it, on the ice), the light under the ice (the river), near's lit seam
//   ice    the ice's sheen and shadows, the water's sky, the ripples
//   expo   the exposure (the eye adapting)
//   lamp   the lantern (its pool, glass and glow), its pool's fall-off and its streak on the ice
// Angles are blended as angles (the sun sweeps), so a direction moves through the sky. Under reduced motion a change
// is a cross-blend of the uniform values themselves over 4 s, every group together, no sweep.
//
// Who drives it: keys 1 to 3 (and the engine's own changes of time) through times.js applyBlend: a clocked change
// (DUR s); the transit drives its own (drive(): the approach far to near over its 40 s, the clearing near to after over
// its 20 s, the return after to far over 20 s), by its phase clock.

import { LOOKS, FIGURE, WALK_SKY, POSES, lookUniforms, lookUniformsOf, figDir } from './params.js';

export const NAMES = ['far', 'near', 'after'];
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const sstep = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const STAND = [POSES.stand.x, POSES.stand.z];

// ---------------------------------------------------------------- how long, and in what order
export const LIGHT_T = {
  dur: 11.0,         // keys 1 to 3 (s)
  // (keys) the wall lags the light: it eases in late (keyWall: its window in the change), goes only keyCap of its way
  // while the light changes, and drifts the rest after the light has settled, over keyDrift s (an easing out), so a
  // key press reads as the light changing first and the weather moving after it, not a time-lapse
  keyWall: [0.35, 1.0], keyCap: 0.35, keyDrift: 60,
  durReduced: 4.0,   // reduced motion: a cross-blend
  // per change [from, to]: each group's window (fractions of the change), the sky's window (the incoming time's sky
  // drawn over the outgoing one) and the ground's swap (swap, else the window's middle); (light2) keyWall and keyCap
  // per change override the keys' lag of the wall
  plan: {
    // (light2) the order: the sky and the ambient go with the sun or before it (never the sun alone, which leaves the ice
    // lit flat under a bright sky), the wall's own light comes up from the first third, the wall's colours (wcol) follow
    // the light while its place and shape lag (keys); the sky's window is most of the change (the deck's cells change
    // slowly, as clouds do), and the ground's swap (swap) is where the outgoing set's own light has gone.
    // the light going: the sky and the sun dim together, the wall's own light takes over from a third of the way, the
    // ice keeps its relief until the wall's light is there to give it its own
    // (lead1) keys: the wall comes most of its way with its own light (keyWall the glow's window, keyCap 0.85), its sunlit
    // face goes out ahead of it (wlit). With a third of the way (0.35) under near's light, the leads mirrored a far,
    // pale wall and went grey mid-change (the leads' contrast 7.5 at far, 5.0 at 0.74, 6.5 at near), and came back only
    // as the wall drifted in over the next minute.
    'far>near': { keyDir: [0.0, 0.85], key: [0.04, 0.8], ice: [0.25, 0.85], sky: [0.0, 0.72], wall: [0.0, 1.0], wcol: [0.05, 0.8], glow: [0.22, 0.92], expo: [0.15, 0.95], lamp: [0.25, 0.9], win: [0.05, 0.96], swap: 0.42, keyWall: [0.22, 0.92], keyCap: 0.85, wlit: [0.12, 0.8] },
    // the light coming back from the other side: the sun's bearing swings round to the clearing while it is still dim,
    // then low warm light rakes in along the ice and the shadows lengthen; the sky goes from black-violet to washed rose,
    // and the wall pales and draws back before the sky warms under it
    'near>after': { keyDir: [0.0, 0.4], key: [0.3, 0.95], ice: [0.3, 0.95], sky: [0.2, 1.0], wall: [0.0, 0.75], wcol: [0.0, 0.55], glow: [0.0, 0.45], expo: [0.1, 0.8], lamp: [0.0, 0.7], win: [0.04, 0.9], swap: 0.4, keyWall: [0.2, 0.9], keyCap: 0.7 },
    // the slow return to the cold calm: the warm sun and the sky's rose go together; the wall comes most of its way with
    // the light (its dark base in the leads' water: with a third, the leads went flatter mid-change than at rest)
    'after>far': { keyDir: [0.05, 0.85], key: [0.05, 0.8], ice: [0.2, 0.9], sky: [0.0, 0.8], wall: [0.0, 1.0], wcol: [0.05, 0.85], glow: [0.25, 1.0], expo: [0.1, 0.9], lamp: [0.1, 0.9], win: [0.05, 0.96], keyWall: [0.15, 0.95], keyCap: 0.8 },
    // (lead1) a plan named '<from>><to> key' is a key's only (the transit's own changes keep the plain one)
    // after to near: the warm sun goes out before it swings round (its glint swept across the near
    // leads mid-way and turned them grey); the wall comes most of its way with the light, its warm lit face going out a
    // little ahead of it (with the wall's lag, the leads mirrored a far wall's face and went grey, 8.0 to 4.4 to 6.5)
    'after>near key': { keyDir: [0.35, 0.95], key: [0.0, 0.55], ice: [0.1, 0.9], sky: [0.0, 0.85], wall: [0.0, 1.0], wcol: [0.05, 0.85], glow: [0.15, 0.95], expo: [0.1, 0.9], lamp: [0.1, 0.9], win: [0.05, 0.96], keyWall: [0.15, 0.95], keyCap: 0.85, wlit: [0.15, 0.8] },
    // (lead1) near to far: the wall's body pales with its place, not ahead of it (a near wall gone pale early
    // was mirrored in the leads and turned them grey a third of the way in)
    'near>far key': { keyDir: [0.0, 0.8], key: [0.0, 0.8], ice: [0.1, 0.9], sky: [0.0, 0.85], wall: [0.0, 1.0], wcol: [0.3, 0.95], glow: [0.15, 0.95], expo: [0.1, 0.9], lamp: [0.1, 0.9], win: [0.05, 0.96] },
    // the others (keys only): everything together, the sun a little ahead
    any: { keyDir: [0.0, 0.8], key: [0.0, 0.8], ice: [0.1, 0.9], sky: [0.0, 0.85], wall: [0.0, 1.0], wcol: [0.05, 0.85], glow: [0.15, 0.95], expo: [0.1, 0.9], lamp: [0.1, 0.9], win: [0.05, 0.96] },
  },
  ramp: 0.12,        // a value only one set builds goes out over this much before the swap, and comes in after it
  // the shadow lengthens as after's sun comes down to it: its light's elevation (deg) at the swap
  shElev: 38,
  rebake: 3,         // during a change, the fog strip and the water's sky are baked again every this many frames
};

// which group each of the look's uniforms moves with
const GROUP = {
  uKeyDir: 'keyDir', uGlowDir: 'keyDir', uBandDir: 'keyDir',
  uKeyCol: 'key', uGlowCol: 'key', uGlowW: 'key', uBand: 'key', uBandK: 'key', uStreak: 'key', uStreakCol: 'key',
  uZenith: 'sky', uHorizon: 'sky', uAmbSky: 'sky', uAmbGround: 'sky', uFog: 'sky', uMist: 'sky', uWallHigh: 'sky',
  uWallN: 'wall', uWallT: 'wall', uWallGeo: 'wall', uWallTop: 'wall', uWallCol: 'wcol', uWallLit: 'wlit', uFringe: 'wlit', uUnder: 'wcol',
  uShelf: 'wall', uStrip: 'wall', uWallShape: 'wall', uWallHaze: 'wcol', uBillow: 'wall', uShelf2: 'wall', uFace2: 'wall', uFace3: 'wall', uFace4: 'wall',
  uSheet0: 'glow', uSheet1: 'glow', uSheet2: 'glow', uSheet3: 'glow', uSheetCol: 'glow', uWallGlow: 'glow', uWallLDir: 'wall',
  uRiverO: 'glow', uRiverD: 'glow', uRiverA: 'glow', uRiverB: 'glow', uRain: 'glow', uBudVeil: 'glow',
  uIce: 'ice', uRipple: 'ice', uOpen: 'ice',
  uExposure: 'expo',
};

// ---------------------------------------------------------------- a look's numbers, complete (the defaults lookUniforms takes)
function fullLook(name) {
  const L = structuredClone(LOOKS[name]);
  const W = L.wall;
  W.shelf3 = { scallop: 1, pouch: 0.3, hang: 0.4, torn: 1, scud: 1, dissolve: 0.5, ...W.shelf3 };
  W.face3 = { small: 1, striate: 1, topCut: 0, fadeY: 1e9, rim: 1, stretchY: 0.8, lightUp: 0, ...W.face3 };
  W.rainLit ??= 0;
  const sh = []; for (let i = 0; i < 4; i++) sh.push(L.sheets[i] || [0, 0, 1, 0]);
  L.sheets = sh;
  L.mist ??= [0, 1, 30, 1]; L.rain ??= 0; L.shadow ??= 1; L.blow ??= 0; L.sast ??= 1.15; L.skySide ??= 0; L.waterSky ??= 0; L.ripple ??= 1;
  L.buds = { ...L.buds, veil: L.buds.veil ?? 0 };
  // (a fade height of 1e9, "none", blends as a number: the face's top comes down from beyond everything)
  return L;
}
const LOOKN = Object.fromEntries(NAMES.map((n) => [n, fullLook(n)]));

// numbers blended by weights (an object of the same shape in every time)
function mixNum(objs, ws) {
  const a = objs[0];
  // (a value not in every time, or of another shape (the buds' forms, a river's seek): the heaviest time's)
  const shape = (o) => (Array.isArray(o) ? 'a' + o.length : o === null ? 'n' : typeof o);
  if (objs.some((o) => o === undefined || shape(o) !== shape(a))) return objs[ws.indexOf(Math.max(...ws))];
  if (typeof a === 'number') { let s = 0; for (let i = 0; i < objs.length; i++) s += objs[i] * ws[i]; return s; }
  if (Array.isArray(a)) return a.map((_, k) => mixNum(objs.map((o) => o[k]), ws));
  if (a && typeof a === 'object') { const o = {}; for (const k of Object.keys(a)) o[k] = mixNum(objs.map((x) => x[k]), ws); return o; }
  return a;
}
// a look's numbers blended: linear, except the wall's distance, its shelf's reach and its billows' sizes (by their
// logarithm: the wall comes on as a thing coming nearer does), the face's small-scale fade height (by its reciprocal:
// "none" is 1e9) and after's top cut (a switch: its amplitude stays while after has any weight, and the cut's own share
// is the weight, uFace4.y)
const LOGW = (ws, f) => Math.exp(NAMES.reduce((s, n, i) => s + ws[i] * Math.log(f(LOOKN[n])), 0));
function mixLook(ws) {
  const L = mixNum(NAMES.map((n) => LOOKN[n]), ws);
  const W = L.wall;
  W.D = LOGW(ws, (l) => l.wall.D);
  W.shelf.front = LOGW(ws, (l) => l.wall.shelf.front);
  W.grow = LOGW(ws, (l) => l.wall.grow);
  W.billow = W.billow.map((_, k) => LOGW(ws, (l) => l.wall.billow[k]));
  W.face3.fadeY = 1 / NAMES.reduce((s, n, i) => s + ws[i] / LOOKN[n].wall.face3.fadeY, 0);
  let cut = 0, amp = 0;
  NAMES.forEach((n, i) => { if (LOOKN[n].wall.face3.topCut > 0) { cut += ws[i]; if (ws[i] > 0) amp = Math.max(amp, LOOKN[n].wall.face3.topCut); } });
  W.face3.topCut = amp; W.cutK = amp > 0 ? cut : 1;
  return L;
}
// a look blended per group: each group's weights (over NAMES) for its own keys
function blendedUniforms(gw) {
  // the look's numbers blended once per group, then each uniform taken from its own group's blend
  const byGroup = {};
  for (const g of new Set(Object.values(GROUP))) byGroup[g] = lookUniformsOf(mixLook(gw[g]), 'a', 0, STAND);
  const u = { ...byGroup.sky };
  for (const [k, g] of Object.entries(GROUP)) u[k] = byGroup[g][k];
  return u;
}
// (reduced motion) the uniform values themselves cross-blended
function lerpUniforms(A, B, f) {
  const u = {};
  for (const k of Object.keys(A)) {
    const a = A[k], b = B[k];
    u[k] = typeof a === 'number' ? a + (b - a) * f : Array.isArray(a) ? a.map((x, i) => x + (b[i] - x) * f) : a;
  }
  return u;
}

// ---------------------------------------------------------------- per time, what the figure, the lantern and the wind take
const FIGN = Object.fromEntries(NAMES.map((n) => {
  const F = FIGURE[n];
  return [n, { cloth: { ...F.cloth }, lamp: { ...F.lamp }, wind: { ...F.wind },
    shK: F.shadow.k, shAmb: F.shadow.amb, skyK: F.sky.k, glintK: F.glintIce.k, poolFall: F.pool.fall,
    relief: F.trace.relief, trShade: F.trace.shade, seam: LOOKS[n].river.glow > 0.3 ? 1 : 0, deck: WALK_SKY[n].deck, brk: WALK_SKY[n].brk }];
}));
// the lantern per time as the engine reads it (world.js lamp, laid over engine figure.js LAMP): its own objects, written
// with the blended lantern through a change (the engine reads LAMP[time] every frame) and back to their own at rest
export const LAMPS = Object.fromEntries(NAMES.map((n) => [n, { ...FIGURE[n].lamp }]));
const CLOTH_G = { amb: 'sky', sheen: 'sky', key: 'key', rim: 'key', lamp: 'lamp', lampRim: 'lamp', rime: 'sky', eyes: 'lamp', haze: 'sky' };

// ---------------------------------------------------------------- the state
const pure = (n) => NAMES.map((m) => (m === n ? 1 : 0));
export const LIGHT = {
  target: 'near',          // the time the light is at, or going to
  w0: pure('near'),        // the weights where the change began
  s: 1,                    // how far the change is (1: the light has arrived)
  q: 1,                    // how far the wall's numbers are (keys: lagging the light, then drifting; 1 with s 1: at rest)
  qd: 0, lag: false,
  w0g: null,               // each group's weights where the change began
  plan: LIGHT_T.plan.any,
  dur: LIGHT_T.dur,
  from: 'near',            // the set drawn at the change's start (its sky the base, its ground until the swap)
  driven: false,           // the transit drives s by its phase clock (else the clock: s += dt / dur)
  reduced: false,
  U0: null,                // (reduced) the uniform values where the change began
  cur: null,               // this frame's values: { u (the look's uniforms), gw (each group's weights), fig, cloth, lamp, wind }
  version: 0,              // bumped whenever cur changes
};

const GROUPS = ['keyDir', 'key', 'sky', 'wall', 'wlit', 'wcol', 'glow', 'ice', 'expo', 'lamp'];
function groupWeights(s) {
  const g = {};
  const P = LIGHT.plan, tgt = pure(LIGHT.target);
  for (const k of GROUPS) {
    // (lead1: the lit face has its own window only in a key change that gives one; else it is the wall's)
    const f = k === 'wall' || (k === 'wlit' && !(P.wlit && LIGHT.lag)) ? LIGHT.q : LIGHT.reduced ? s : sstep(P[k][0], P[k][1], s);
    g[k] = LIGHT.w0g[k].map((w, i) => w + (tgt[i] - w) * f);
  }
  return g;
}
// the wall's progress: with the light (the transit's own changes, reduced motion), or (keys) lagging and capped while
// the light changes, then drifting the rest of its way
export function tick(dt) {
  const T = LIGHT_T, s = LIGHT.s;
  if (!LIGHT.lag) { LIGHT.q = LIGHT.reduced ? s : sstep(LIGHT.plan.wall[0], LIGHT.plan.wall[1], s); return; }
  // (light2: a change may set its own lag)
  const kw = LIGHT.plan.keyWall || T.keyWall, cap = LIGHT.plan.keyCap ?? T.keyCap;
  if (s < 1) { LIGHT.q = cap * sstep(kw[0], kw[1], s); LIGHT.qd = 0; return; }
  LIGHT.qd = Math.min(1, (LIGHT.qd || 0) + dt / T.keyDrift);
  // (it leaves at the speed it had and eases out: a cubic from the cap to 1)
  const x = LIGHT.qd, v0 = 0;
  LIGHT.q = cap + (1 - cap) * (1 - (1 - x) * (1 - x) * (1 - x) * (1 - v0));
}
const dot3 = (w, f) => w[0] * f(NAMES[0]) + w[1] * f(NAMES[1]) + w[2] * f(NAMES[2]);

// this frame's values from LIGHT.s (and the plan)
export function compute() {
  const s = LIGHT.s, at = s >= 1 && LIGHT.q >= 1;
  const gw = at ? Object.fromEntries(GROUPS.map((k) => [k, pure(LIGHT.target)])) : groupWeights(s);
  let u;
  if (at) u = lookUniforms(LIGHT.target, 'a', 0, STAND);
  else if (LIGHT.reduced) u = lerpUniforms(LIGHT.U0, lookUniforms(LIGHT.target, 'a', 0, STAND), s);
  else u = blendedUniforms(gw);
  // the figure's own light, the lantern, the wind; and the values the sets build in
  const blendObj = (key, G) => { const o = {}; for (const k of Object.keys(FIGN.far[key])) o[k] = dot3(gw[typeof G === 'string' ? G : G[k]], (n) => FIGN[n][key][k]); return o; };
  const cloth = blendObj('cloth', CLOTH_G), lamp = blendObj('lamp', 'lamp'), wind = blendObj('wind', 'wall');
  const fig = {
    shK: dot3(gw.key, (n) => FIGN[n].shK), shAmb: dot3(gw.key, (n) => FIGN[n].shAmb), skyK: dot3(gw.sky, (n) => FIGN[n].skyK),
    glintK: dot3(gw.lamp, (n) => FIGN[n].glintK), poolFall: dot3(gw.lamp, (n) => FIGN[n].poolFall),
    relief: dot3(gw.key, (n) => FIGN[n].relief), trShade: dot3(gw.key, (n) => FIGN[n].trShade), seam: dot3(gw.glow, (n) => FIGN[n].seam),
    deckCol: [0, 1, 2].map((i) => dot3(gw.sky, (n) => FIGN[n].deck.col[i])), deckDark: dot3(gw.sky, (n) => FIGN[n].deck.dark),
    deckLit: [0, 1, 2].map((i) => dot3(gw.sky, (n) => FIGN[n].deck.lit[i])),
    brkTint: [0, 1, 2].map((i) => dot3(gw.sky, (n) => FIGN[n].brk.tint[i])), brkK: dot3(gw.sky, (n) => FIGN[n].brk.k),
  };
  LIGHT.cur = { u, gw, fig, cloth, lamp, wind, at };
  LIGHT.version++;
  return LIGHT.cur;
}

// the weights of the three times (the sky's group), for the sound
export function weights() {
  const w = LIGHT.cur ? LIGHT.cur.gw.sky : pure(LIGHT.target);
  return { far: w[0], near: w[1], after: w[2] };
}
// the change's own window and swap (fractions)
export const win = () => LIGHT.plan.win;
export const swapAt = () => LIGHT.plan.swap ?? (LIGHT.plan.win[0] + LIGHT.plan.win[1]) / 2;

// ---- the drivers
// (scene.js calls these; `drawnFrom` is the set on screen when the change begins)
export function begin(name, { drawnFrom, dur, driven = false, reduced = false } = {}) {
  const restNow = LIGHT.s >= 1 && LIGHT.q >= 1;
  const prev = LIGHT.cur && !restNow ? LIGHT.cur.gw : null;
  LIGHT.w0g = Object.fromEntries(GROUPS.map((k) => [k, prev ? prev[k].slice() : pure(LIGHT.target)]));
  LIGHT.w0 = LIGHT.w0g.sky;
  if (reduced) LIGHT.U0 = LIGHT.cur ? { ...LIGHT.cur.u } : lookUniforms(LIGHT.target, 'a', 0, STAND);
  const dom = NAMES[LIGHT.w0.indexOf(Math.max(...LIGHT.w0))];
  LIGHT.plan = (!driven && !reduced && LIGHT_T.plan[`${dom}>${name} key`]) || LIGHT_T.plan[`${dom}>${name}`] || LIGHT_T.plan.any;
  LIGHT.lag = !driven && !reduced;
  LIGHT.target = name; LIGHT.s = 0; LIGHT.q = 0; LIGHT.qd = 0; LIGHT.from = drawnFrom || dom; LIGHT.driven = driven; LIGHT.reduced = reduced;
  LIGHT.dur = dur ?? (reduced ? LIGHT_T.durReduced : LIGHT_T.dur);
}
export function jump(name) { LIGHT.target = name; LIGHT.w0 = pure(name); LIGHT.w0g = Object.fromEntries(GROUPS.map((k) => [k, pure(name)])); LIGHT.s = 1; LIGHT.q = 1; LIGHT.lag = false; LIGHT.driven = false; LIGHT.from = name; compute(); }
export function at() { return LIGHT.s >= 1 && LIGHT.q >= 1; }
// the share of the shadow's light elevation (deg) at this point of a change into or out of after
export function shadowDir(s, into) {
  const sw = swapAt();
  const k = into ? sstep(sw, 1, s) : 1 - sstep(0, sw, s);
  const el = LIGHT_T.shElev + (FIGURE.after.shadow.elev - LIGHT_T.shElev) * k;
  const a = figDir(FIGURE.after.shadow.az, el), b = figDir(FIGURE.after.shadow.az, FIGURE.after.shadow.elev);
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}
export { sstep, FIGN };
