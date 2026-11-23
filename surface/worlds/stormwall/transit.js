// Stormwall walk: the transit (events1, playbook step 5). The wall's passage: the three held looks (far, near,
// after) are its stages, and this is the passage itself. Every several minutes the wall comes over the visitor:
// the light comes (near), the leading edge crosses the plain swallowing the towers, the squall closes to tens of
// metres, sheet light deep in it shows the towers as vast dark shapes for a moment, the light under the ice floods
// past beneath the feet, and the murk thins from one side into after's low warm light. Much later the air settles
// back to far for the next wall. The staff (F or Space, a long press on touch, only standing) holds a dome of
// stillness inside the squall; outside it the light under the ice answers the strike once.
//
// Phases (seconds at scale 1; ?transit=fast runs every phase and the schedule at 4x):
//   approach 40  the light goes from the time on screen to near across the whole phase (light1: light.js, driven by
//                the phase's clock); the leading face comes out from under the shelf (3.4 km) to
//                1.5 km; the wind rises; the light under the ice runs past in pulses, from the wall toward and past
//   front    12  the leading face crosses the last 1.5 km, slowing over its last 200 m: the far ice goes first,
//                the placed towers one by one, the blown snow ahead of it thickening; the view lifts toward it
//   inside   45  the squall: visibility 50 m at first, 15 to 20 m at the core, gusting; curtains of blown snow
//                drifting and leaning; darker overhead; the lantern the main light (its pool brighter, its glow in
//                the snow). Sheet light every 3 to 7 s (one to three slow swells each, never more than about two a
//                second); the light under the ice floods past from about 12 s
//   clearing 20  the trailing edge comes from bearing 34 (after's low sun): the murk thins from that side, the warm
//                light leaks in under it first, then the squall goes away behind; the light goes near to after across
//                the phase
//   after    60  the squall recedes as a wall going away and is gone by about 50 s; after's own calm look
//   return   28  the light settles back to far over its first 20 s, ready for the next wall
// Schedule: the first 60 to 90 s after ready, then 180 to 420 s after the last one ended (a wall every 6 to 10
// minutes, start to start). ?transit=now: the approach 3 s after ready; ?transit=inside (or any phase): straight
// there; ?transit=off: never. With ?test=1 nothing is scheduled unless the URL asks.
// Keys 1 to 3 (and the buttons) while it is live: the squall eases out over 1.2 s and the transit ends; the light
// changes from wherever it is to the time asked for (light.js, a key's own change).
// Reduced motion: five held states (approach, front, inside, clearing, after) cut and cross-faded at each phase's
// start; each phase's time is asked for once and the light cross-blends to it over 4 s; nothing streams, nothing shakes; one sheet-light swell inside (3 s up, 4 s down, from 18 s); the light under
// the ice is a still glow; the dome only clears the air.
import { cameraPosition } from 'three/tsl';
import { TU, TSTATE, TOWERS } from './transit-shade.js';
import { LOOKS, DEG, FIGURE } from './params.js';
const FIG_HAZE = Object.fromEntries(Object.entries(FIGURE).map(([k, v]) => [k, v.cloth.haze]));

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const sstep = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const lerp3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const dirOf = (deg) => [Math.cos(deg * DEG), Math.sin(deg * DEG)];
// Hermite through knots [t, value, rate]
function knots(K, t) {
  if (t <= K[0][0]) return K[0][1] + (t - K[0][0]) * K[0][2];
  for (let i = 0; i < K.length - 1; i++) {
    const [t0, p0, m0] = K[i], [t1, p1, m1] = K[i + 1];
    if (t <= t1) {
      const h = t1 - t0, s = (t - t0) / h, s2 = s * s, s3 = s2 * s;
      return (2 * s3 - 3 * s2 + 1) * p0 + (s3 - 2 * s2 + s) * h * m0 + (-2 * s3 + 3 * s2) * p1 + (s3 - s2) * h * m1;
    }
  }
  const L = K[K.length - 1];
  return L[1] + (t - L[0]) * L[2];
}
// the integral-free share of the squall at a point u (along the leading normal), v (along the trailing one)
const densAt = (S, u, v) => clamp01((u - S.F) / S.El) * clamp01((S.Tr - v) / S.Et) * S.presence;

export const TRANSIT = {
  phases: ['approach', 'front', 'inside', 'clearing', 'after', 'return'],
  dur: { approach: 40, front: 12, inside: 45, clearing: 20, after: 60, return: 28 },
  firstMin: 60, firstMax: 90, gapMin: 180, gapMax: 420, nowDelay: 3,
  // where it comes from (near's wall, bearing -4) and where the clear air comes back from (after's low sun, 34)
  leadDeg: -4, trailDeg: 34, watchDeg: -30,
  // the leading face (m from the visitor along the lead's bearing): [t, m, m/s]
  lead: { approach: [[0, 3400, -30], [40, 1500, -80]], front: [[0, 1500, -80], [5, 640, -150], [9, 170, -80], [12, -25, -40]] },
  // the trailing face (m along the trail's bearing) in the clearing
  // (events2: a narrower trailing edge, torn into rags along its length, so the clear air opens from one side)
  trail: [[0, 420, -60], [8, 110, -30], [13, 0, -18], [20, -320, -80]],
  El: 70, Et: 90, trag: 70,
  // the squall's top (m) as it comes, and as it passes
  H: [300, 380, 650],
  // inside: sigma (per m; visibility about 3 / sigma) by the inside's time: early, core, late; gusts +-share
  sigma: { early: 0.06, core: 0.175, late: 0.15, clearing: 0.13, gust: 0.22 },
  pocket: { third: 7, first: 1.1 },
  boom: 9.5,
  // the blown snow ahead of the face: per m at it (approach, front), e-folding distance and height
  haze: [0.002, 0.02], hazeLam: 200, hazeH: 14,
  // light (display values: what is seen after the time's exposure)
  cFace: [0.098, 0.1, 0.13], cEye: [0.034, 0.036, 0.047], cUp: [0.009, 0.0095, 0.013], cEyeClear: [0.06, 0.062, 0.078],
  cLow: [0.07, 0.05, 0.16], flashCol: [0.34, 0.31, 0.52], warmCol: [0.95, 0.55, 0.3],
  // the sheet light: gaps (s) per phase, how many swells, the towers' shade in it
  flashes: { front: [6, 10, 0.35], inside: [3, 7, 1], clearing: [8, 14, 0.4] },
  // the flood under the ice (inside): when it starts and ends (s), its half width (m), speed (m/s), start (m behind)
  flood: { from: 12, to: 44, half: 22, speed: 9.5, start: -170 },   // (events3: a band some tens of metres deep: each stretch lit for a few seconds)
  // the runs before the front (pulses travelling toward the visitor, m/s)
  runs: 14,
  // the hold: the dome's radius (m), how long it takes to form and to let go (s)
  dome: { r: 4.5, rise: 0.8, fall: 1.2,
    // (polish1) from the follow camera: the boom eased back by `back` m while it holds (so the pocket's edge is in frame;
    // none under reduced motion); the camera's own clear pocket `pocket` m, as without the hold (it was shrunk to 2.5 m:
    // from 9.5 m off, the dome then sat behind 7 m of snow and the hold made the view murkier); the lantern's pool
    // brighter by `lamp` at full hold (the engine's storm lamp multiplier; was 1.8)
    back: 2.5, pocket: 7, lamp: 3.0,
    // (dome1) the view while it holds (not under reduced motion, not in first person): the boom let out to `out` m and
    // tilted up `up` rad (landscape; `outP`, `upP` in portrait, so the pocket's whole width is in the narrow frame); the
    // lantern's pool wider (its fall-off's exponent x `pool` at full hold); the figure's veil thinned to `veil` of itself
    // (up 0.2 in landscape cost WebGL2 1.3 ms a frame while holding: more of the near ground in view)
    out: 13.5, up: 0.1, outP: 17, upP: 0.3, pool: 0.45, veil: 0.25,
    // the drift piling at its foot: builds over `pile` s of holding; once let go, blown away over `blow` s
    pile: 7, blow: 26 },
  // the trace fills in (heal rate multiplier) in the squall
  heal: { front: 3, inside: 12 },
  // (dome1) the clearing's warm gap: its half width (deg) by the phase's time [t, deg, deg/s] (a few degrees at first,
  // opening slowly), the share of its height by then, and the thin warm line along the ice before it
  gapHw: [[0, 1.2, 0], [4, 1.6, 0.2], [8, 3.5, 0.6], [12, 7, 1.0], [16, 12, 1.1], [20, 16, 0.8]],
  gapAfter: 17,     // after: the exponent as it was (16 degrees half width)
};
// the exponent of cos(azimuth) whose value is a half at hw degrees
const gapExp = (hw) => Math.log(0.5) / Math.log(Math.cos(hw * DEG));

export const def = {
  name: 'transit',
  phases: TRANSIT.phases,
  dur: TRANSIT.dur,
  schedule: { firstMin: TRANSIT.firstMin, firstMax: TRANSIT.firstMax, gapMin: TRANSIT.gapMin, gapMax: TRANSIT.gapMax, nowDelay: TRANSIT.nowDelay },
  call: { cooldown: 0 },     // (it is never called: the staff holds the dome inside it and is answered outside it)
  quiet: 0,
  create: (ctx) => createTransit(ctx),
  graphics: (gctx) => {
    // the lantern's uniforms for the glow in the snow (scene.js builds the materials after this)
    TSTATE.lamp = gctx.lamp || null;
    // (events3) no squall over the figure: any of it built into the figure's materials (even the lean form, murkFig, with its
    // uniforms in the render group) cost WebGL2 0.3 to 0.4 ms a walking frame in calm (`work/events3/logs/walkperf*.jsonl`:
    // base 9.87 to 9.98, with it 10.28 to 10.35, without it 10.00 to 10.06). The figure stands in the camera's clear pocket;
    // ?prof=figfog builds it again (scripts only)
    if (!(typeof location !== 'undefined' && (new URLSearchParams(location.search).get('prof') || '').split(',').includes('figfog'))) return {};
    return {
      // over the figure's pixels (the engine's Pilgrim): the squall, softened so the figure stays readable; the
      // lantern's glass only a little
      // (TSTATE.shade: the shading scene.js made with the world's noise, before the figure is built)
      fog: (col, P, lampArg) => {
        if (!TSTATE.shade) return;
        const d = P.sub(cameraPosition).toVar();
        const dist = d.length().toVar();
        TSTATE.shade.murk(col, { rd: d.div(dist), dist, expo: TU.expo, kind: lampArg ? 'figure' : 'glass' });
      },
    };
  },
};

function createTransit({ reduced, rnd, mode }) {
  const T = TRANSIT;
  const nL = dirOf(T.leadDeg), nT = dirOf(T.trailDeg);
  const ph = [rnd() * 6.28, rnd() * 6.28, rnd() * 6.28];
  const gustAt = (t) => clamp01(0.5 + 0.32 * Math.sin(0.71 * t + ph[0]) * Math.sin(0.23 * t + ph[1]) + 0.2 * Math.sin(1.9 * t + ph[2] + Math.sin(0.4 * t)));
  // live state
  let S = null;                 // the frame's values (stateAt)
  let clock = 0, runsClock = 0;  // curtains (m advected along the wind), runs (m)
  let flashes = [], nextFlash = 2;
  let hold = { k: 0, on: false, x: 0, z: 0 };
  let ring = { x: 0, z: 0, k: 0, e: 0, held: 0 };   // (dome1) the drift at the dome's foot: amount, how far blown away, time held
  let answer = null;            // { x, z, t }
  let ending = null;            // { name, t }
  let asked = null;             // the time last asked for
  let camK = 0;                 // the camera's push, eased
  let rIdx = -1;                // reduced motion: the held state shown
  let view = 'third', pos = null, speed = 0, ground = 0;
  const ov = {};                // scripts (stills): fixed values
  let last = { phase: 'none', t: 0 };

  function reset() {
    flashes = []; nextFlash = 2 + rnd() * 2; asked = null; ending = null; rIdx = -1;
    hold = { k: 0, on: false, x: 0, z: 0 }; ring = { x: 0, z: 0, k: 0, e: 0, held: 0 };
  }

  // the sheet light's envelope at the live time, and its bearing
  function flashEnv(dt, phase, t) {
    if (ov.flash !== undefined) return { e: ov.flash, dir: dirOf(ov.flashDeg ?? T.leadDeg - 15), sh: 1, dist: 3000 };
    if (reduced) {
      // one slow swell inside (3 s up, 4 s down, from 18 s)
      const e = phase === 'inside' ? sstep(18, 21, t) * (1 - sstep(21, 25, t)) * 0.7 : 0;
      return { e, dir: dirOf(T.leadDeg - 20), sh: 1, dist: 3500 };
    }
    const F = T.flashes[phase];
    if (F) {
      nextFlash -= dt;
      if (nextFlash <= 0) {
        const n = 1 + Math.floor(rnd() * (phase === 'inside' ? 3 : 1.6));
        const amp = F[2] * (0.55 + 0.45 * rnd());
        const deg = T.leadDeg + (rnd() - 0.5) * (phase === 'inside' ? 220 : 90);
        const pulses = []; let o = 0;
        for (let i = 0; i < n; i++) { pulses.push([o, amp * (i === 0 ? 1 : 0.4 + 0.5 * rnd())]); o += 0.45 + 0.6 * rnd(); }
        // (how far off it is, for the sound: its boom arrives that much later; deep in the wall, a few kilometres)
        flashes.push({ t: 0, pulses, dir: dirOf(deg), sh: phase === 'inside' ? 1 : 0.6, dist: (phase === 'front' ? 4000 : 1800) + rnd() * 5000 });
        nextFlash = F[0] + (F[1] - F[0]) * rnd();
      }
    }
    let e = 0, dir = dirOf(T.leadDeg), sh = 1, best = 0, dist = 3000;
    for (const f of flashes) {
      f.t += dt;
      let v = 0;
      for (const [o, a] of f.pulses) { const s = f.t - o; if (s > 0) v += a * (s < 0.22 ? sstep(0, 0.22, s) : Math.exp(-(s - 0.22) / 0.7)); }
      if (v > best) { best = v; dir = f.dir; sh = f.sh; dist = f.dist; }
      e += v;
    }
    flashes = flashes.filter((f) => f.t < 8);
    return { e: Math.min(1, e), dir, sh, dist };
  }

  // every value the squall takes at a phase and time (seconds at scale 1)
  function stateAt(phase, t, dt) {
    const D = T.dur;
    const s = { F: 1e5, Tr: 1e5, El: T.El, Et: T.Et, H: T.H[0], presence: 0, sigma: T.sigma.core, haze: 0, windK: 0, runs: 0, flood: null,
      cEye: T.cEye, cUp: T.cUp, cFace: T.cFace, warm: 0, lift: 0, toward: null, heal: 1, camT: 0, inside: 0, time: 'near', bend: 0 };
    // reduced motion: the held states
    if (reduced) t = { approach: D.approach * 0.55, front: D.front * 0.62, inside: 22, clearing: 7, after: 40, return: 0 }[phase];
    if (phase === 'approach') {
      s.F = knots(T.lead.approach, t); s.presence = sstep(0, 6, t); s.H = lerp(T.H[0], T.H[1], t / D.approach);
      s.haze = T.haze[0] * sstep(10, 40, t); s.windK = lerp(0.12, 0.42, sstep(0, D.approach, t)); s.runs = sstep(4, 20, t);
      s.toward = 'lead'; s.bend = 150; s.timeS = t / D.approach;
    } else if (phase === 'front') {
      s.F = knots(T.lead.front, t); s.presence = 1; s.H = lerp(T.H[1], T.H[2], sstep(6, D.front, t));
      s.haze = lerp(T.haze[0], T.haze[1], sstep(0, D.front, t)); s.windK = lerp(0.45, 0.95, sstep(4, D.front, t)); s.runs = 1 - sstep(8, 12, t) * 0.5;
      s.lift = 1; s.toward = 'lead'; s.heal = lerp(1, T.heal.front, sstep(8, 12, t)); s.bend = Math.max(25, Math.min(150, 0.12 * Math.max(s.F, 0)));
      s.camT = sstep(9.5, 12, t); s.sigma = T.sigma.early;
    } else if (phase === 'inside') {
      s.F = -25 - 40 * t; s.presence = 1; s.H = T.H[2];
      const sg = t < 12 ? lerp(T.sigma.early, T.sigma.core, sstep(0, 12, t)) : t < 35 ? T.sigma.core : lerp(T.sigma.core, T.sigma.late, sstep(35, 45, t));
      const g = ov.gust ?? (reduced ? 0.5 : gustAt(t));
      s.sigma = sg * (1 + T.sigma.gust * (g - 0.5) * 2 * (reduced ? 0 : 1));
      s.windK = 0.95 + 0.05 * g; s.runs = 1 - sstep(0, 10, t);
      s.heal = T.heal.inside; s.camT = 1; s.inside = 1; s.gust = g;
      const F0 = T.flood;
      if (t > F0.from && t < F0.to + 2) {
        const c = reduced ? 0 : (ov.flood ?? F0.start + (t - F0.from) * F0.speed);
        s.flood = { c, half: F0.half, k: (reduced ? 0.55 : 1) * sstep(F0.from, F0.from + 4, t) * (1 - sstep(F0.to - 4, F0.to + 2, t)) };
      }
    } else if (phase === 'clearing') {
      s.F = -2000; s.Tr = knots(T.trail, t); s.presence = 1; s.H = T.H[2]; s.sigma = T.sigma.clearing;
      s.windK = lerp(0.9, 0.2, sstep(4, D.clearing, t)); s.heal = lerp(T.heal.inside, 1, sstep(8, 16, t));
      s.camT = 1 - sstep(9, 15, t); s.inside = 1 - sstep(10, 14, t); s.time = 'after'; s.timeS = t / D.clearing;
      s.warm = sstep(0, 10, t) * (1 - sstep(14, 20, t) * 0.5); s.toward = t > 4 ? 'trail' : null; s.trag = T.trag;
      // (dome1) the gap a few degrees wide and low at first, opening over the phase; before it, a thin warm line on the ice
      s.gap = [gapExp(knots(T.gapHw, t)), lerp(0.3, 1, sstep(3, 15, t)), sstep(0.5, 3.5, t) * (1 - sstep(7, 12, t)), sstep(2.5, 7, t)];
      s.cEye = lerp3(T.cEye, T.cEyeClear, sstep(8, 18, t)); s.cUp = lerp3(T.cUp, T.cEye, sstep(14, 20, t));   // (events3: the murk overhead dark until it has thinned)
    } else if (phase === 'after') {
      s.F = -2000; s.Tr = -320 - 55 * t; s.presence = 1 - sstep(25, 50, t); s.H = T.H[2]; s.sigma = T.sigma.clearing; s.time = 'after'; s.trag = T.trag;
      s.cEye = T.cEyeClear; s.cUp = T.cEye; s.warm = 0.5 * (1 - sstep(10, 40, t)); s.gap = [T.gapAfter, 1, 0, 1];
    } else if (phase === 'return') {
      s.time = 'far'; s.timeS = Math.min(1, t / 20);
    }
    return s;
  }

  // the staff: the dome inside the squall, the answer outside it
  function strike(e) {
    const local = S && pos ? densAt(S, projL(pos), projT(pos)) : 0;
    if (last.phase !== 'none' && local > 0.3 && S.sigma > 0.04) { hold = { k: hold.k, on: true, x: e.x, z: e.z }; return false; }
    answer = { x: e.x, z: e.z, t: 0 };
    return false;
  }
  const projL = (p) => (p[0] - org[0]) * nL[0] + (p[1] - org[1]) * nL[1];
  const projT = (p) => (p[0] - org[0]) * nT[0] + (p[1] - org[1]) * nT[1];
  let org = [0, 0];

  // the light under the ice (flood, runs, the answer): written live or not
  function writeGlow(dt) {
    let aK = 0, aR = 0, aCore = 0;
    if (answer) {
      answer.t += dt;
      const t = answer.t;
      if (reduced) { aCore = sstep(0, 1, t) * (1 - sstep(1.5, 4, t)) * 1.4; aK = 1; aR = -5; }
      else { aK = sstep(0, 0.6, t) * (1 - sstep(3.2, 4.6, t)); aR = 0.4 + Math.max(0, t - 0.8) * 7; aCore = (sstep(0, 0.8, t) * (1 - sstep(1.4, 3, t))) * 1.6; }
      if (t > 4.6) answer = null;
    }
    const live = last.phase !== 'none' && S;
    const fl = live && S.flood ? S.flood : null;
    const runs = live ? S.runs * S.presence : 0;
    TU.flood.value.set(fl ? fl.c : 0, fl ? fl.half : 40, fl ? fl.k * 1.0 : 0, runs * 0.55);
    TU.floodD.value.set(-nL[0], -nL[1], runsClock, fl ? fl.k * 0.8 : 0);
    TU.answer.value.set(answer ? answer.x : 0, answer ? answer.z : 0, aR, answer ? aK : 0);
    TU.answer2.value.set(aCore / Math.max(aK, 1e-3), 1.6);
    TU.glow.value = (fl && fl.k > 0) || runs > 0.001 || answer ? 1 : 0;
    if (!live) TU.org.value.set(org[0], ground, org[1]);
  }

  const ev = {
    update(dt, P) {
      const env = P.env;
      if (env) {
        if (pos) speed = Math.hypot(env.x - pos[0], env.z - pos[1]) / Math.max(dt, 1e-3);
        pos = [env.x, env.z]; org = pos; ground = env.ground; view = env.view || 'third';
      }
      last = { phase: P.phase, t: P.t };
      const out = {};
      if (!P.live) { S = null; writeGlow(dt); return out; }
      const sdt = dt * P.scale;
      if (!reduced && ov.clock === undefined) { clock += sdt * 13 * (S ? S.windK : 0.5); runsClock += sdt * T.runs; }
      if (ov.clock !== undefined) clock = ov.clock;
      S = stateAt(P.phase, P.t, sdt);
      const fe = flashEnv(sdt, P.phase, P.t);
      S.flash = fe;
      // reduced motion: a cut at each held state
      if (reduced) { const R = T.phases.indexOf(P.phase); if (R !== rIdx) { if (rIdx >= 0) out.cut = true; rIdx = R; } }
      // the hold: lasts while the visitor stands where the staff went in, inside the squall
      if (hold.on && pos) {
        const moved = Math.hypot(pos[0] - hold.x, pos[1] - hold.z);
        const local = densAt(S, projL(pos), projT(pos));
        if (moved > 0.5 || speed > 0.35 || local < 0.15) hold.on = false;
      }
      hold.k = hold.on ? Math.min(1, hold.k + dt / T.dome.rise) : Math.max(0, hold.k - dt / T.dome.fall);
      // (dome1) the drift at its foot: piles up while it holds (none under reduced motion), stays where it was when let go
      // and is blown away there (its noise eaten through, not faded evenly)
      if (!reduced) {
        if (hold.on) {
          if (ring.e > 0 || ring.held === 0 || Math.hypot(ring.x - hold.x, ring.z - hold.z) > 0.5) ring = { x: hold.x, z: hold.z, k: 0, e: 0, held: 1e-6 };
          ring.held += dt * hold.k; ring.k = sstep(0, T.dome.pile, ring.held); ring.e = 0;
        } else if (ring.k > 0) { ring.e += dt / T.dome.blow; if (ring.e >= 1) ring = { x: 0, z: 0, k: 0, e: 0, held: 0 }; }
      }
      camK += ((view === 'third' ? S.camT : 0) - camK) * (1 - Math.exp(-dt / 2.5));
      if (camK < 1e-3 && !S.camT) camK = 0;
      // the time of day this phase wants. (light1) A change of light the transit drives by its own clock (light.js):
      // the approach from the time on screen to near across its 40 s, the clearing near to after across its 20 s, the
      // return after to far over its first 20 s (the other phases hold their time); the engine is told the time too.
      // Under reduced motion each is asked for once and runs as the light's own cross-blend (4 s)
      const want = S.time;
      if (!ending) {
        if (!reduced && TSTATE.drive) TSTATE.drive(want, S.timeS ?? 1);
        if (TSTATE.active && TSTATE.active !== want && asked !== want) { asked = want; out.time = want; }
      }
      // keys 1 to 3: the squall eases out over 1.2 s while the light changes to the time asked for, then it ends
      if (ending) {
        ending.t += dt;
        S.presence *= Math.max(0, 1 - ending.t / 1.2); if (ending.t > 1.2) out.end = true;
      }
      writeGlow(dt);
      return out;
    },
    uniforms(base, at, cam) {
      if (!S) return;
      org = [at.x, at.z];
      TU.on.value = S.presence > 0.001 ? 1 : 0;
      TU.org.value.set(at.x, at.ground, at.z);
      TU.n.value.set(nL[0], nL[1], nT[0], nT[1]);
      TU.front.value.set(S.F, S.Tr, S.El, S.Et);
      // (the camera's clear pocket shrinks while the dome holds, so the dome's clear air reads against the snow)
      TU.med.value.set(S.sigma, view === 'first' ? T.pocket.first : lerp(T.pocket.third, T.dome.pocket, hold.k), S.H, S.presence);
      const cu = (cam[0] - at.x) * nL[0] + (cam[2] - at.z) * nL[1], cv = (cam[0] - at.x) * nT[0] + (cam[2] - at.z) * nT[1];
      TU.med2.value.set(densAt(S, cu, cv) / Math.max(S.presence, 1e-3), S.haze, T.hazeLam, T.hazeH);
      TU.cEye.value.set(...S.cEye); TU.cUp.value.set(...S.cUp); TU.cFace.value.set(...S.cFace);
      // the light under the ice from below, by the flood where the visitor stands
      const fl = S.flood;
      const f0 = fl ? Math.exp(-((fl.c / fl.half) ** 2)) * fl.k : 0;
      TU.cLow.value.set(...T.cLow.map((c) => c * (0.25 + 0.8 * f0 + 0.3 * S.runs)));
      const fe = S.flash;
      TU.flash.value.set(fe.e, fe.dir[0], fe.dir[1], fe.sh);
      // the towers as the camera sees them (the shader's shades in the sheet light): only those the face has taken
      TOWERS.forEach(([tx, tz, th, tr], i) => {
        const dx = tx - cam[0], dz = tz - cam[2], D = Math.max(Math.hypot(dx, dz), 30);
        const taken = (tx - at.x) * nL[0] + (tz - at.z) * nL[1] > S.F || S.F < 0;
        // (events2) far larger than they seemed: 9x their height (the nearest, at 820 m, cut off by the top of the frame
        // from the stand), 4.5x their width at the foot; nearer ones darker, the furthest barely there
        const foot = Math.atan2(0.3 - cam[1], D);
        // (but never more than 50 degrees tall and 3.5 across at its foot: the 400 m one at 1.9 km became a wall)
        TU.tw[i].value.set(Math.atan2(dz, dx), Math.min(50 * DEG, Math.atan2(th * 9 - cam[1], D)), Math.min(3.5 * DEG, Math.atan2(tr * 4.5, D)), taken && fe.e > 0.001 ? 1 : 0);
        TU.tw2[i].value.set(foot, i * 1.7 + 0.3, Math.min(0.82, Math.max(0.2, 1.15 - D / 2600)), Math.atan2(28, D));   // (events3: nearest dark, never black)
      });
      TU.flashCol.value.set(...T.flashCol);
      const kd = [Math.cos(T.trailDeg * DEG) * Math.cos(3 * DEG), Math.sin(3 * DEG), Math.sin(T.trailDeg * DEG) * Math.cos(3 * DEG)];
      TU.warm.value.set(S.warm, kd[0], kd[1], kd[2]); TU.warmCol.value.set(...T.warmCol);
      TU.curt.value.set(clock, reduced ? 0.55 : 0.75, 0.32, 3 / Math.max(S.sigma, 0.02));
      TU.dome.value.set(hold.x, hold.z, T.dome.r, hold.k);
      TU.ring.value.set(ring.x, ring.z, ring.k, ring.e);
      const g = S.gap || [T.gapAfter, 1, 0, 1];
      TU.gap.value.set(g[0], g[1], g[2], g[3]);
      // (the lantern's pool in the transit's set only: its fall-off wider while the dome holds)
      TSTATE.poolK = 1 - (1 - T.dome.pool) * hold.k;
      TU.bend.value.set(S.bend, 0.5);
      TU.trag.value = S.trag || 0;
      // (the light goes as the face comes: the shelf over the plain; none once inside, where the squall's own light is)
      TU.dim.value = S.F > 0 && S.F < 1e4 ? 0.5 * sstep(3600, 200, S.F) * S.presence : 0;   // (events2: from the shelf on, so its lit foot stands against dark ice)
      TU.expo.value = TSTATE.light?.cur ? TSTATE.light.cur.u.uExposure : (LOOKS[TSTATE.active] || LOOKS.near).exposure;
      // deep inside, nothing of the sky gets through
      const deep = S.F < -S.El - 60 && S.Tr > S.Et + 80 && S.presence > 0.999 && S.sigma > 0.04;
      TU.skyGone.value = deep ? 1 : 0;
      // (events4) the figure, veiled toward the squall's own light through its existing haze (figure-light.js: col toward
      // horizon x 0.6 by 1 - exp(-d haze)): per metre the squall's density about the camera and the figure, more in a flash
      if (TSTATE.fig && view !== 'first') {
        const dIn = densAt(S, cu, cv);
        const ex = TU.expo.value;
        const fe = S.flash ? S.flash.e : 0;
        const k = dIn * S.sigma * 0.55 * (1 + 1.8 * fe) * (1 - (1 - T.dome.veil) * hold.k);
        const base = TSTATE.light?.cur ? TSTATE.light.cur.cloth.haze : (FIG_HAZE[TSTATE.active] ?? 0.002);
        TSTATE.fig.haze.value = base + (k - base) * Math.min(1, dIn * 1.5);
        const c = S.cEye.map((v, i) => (v + T.flashCol[i] * fe * 0.55) / ex / 0.6);
        TSTATE.fig.horizon.value.set(c[0], c[1], c[2]);
      }
      // (scripts, timing: parts switched off; TSTATE.dbg)
      const D = TSTATE.dbg;
      TU.dbgK.value.set(D?.has('face') ? 1 : 0, D?.has('lamp') ? 1 : 0, D?.has('rag') ? 1 : 0, 0);
      if (D) { if (D.has('curt')) TU.curt.value.y = 0; if (D.has('flash')) TU.flash.value.x = 0; if (D.has('glow')) TU.glow.value = 0; if (D.has('dome')) TU.dome.value.w = 0; if (D.has('haze')) TU.med2.value.y = 0; if (D.has('bend')) TU.bend.value.x = 0; }
    },
    wind() {
      if (!S) return null;
      const g = S.gust ?? 0.5;
      // (under reduced motion the squall's wind is the whole wind: steady, nothing of the engine's gusts left in it)
      const k = reduced ? 1 : Math.max(S.windK, hold.k);
      return { strength: lerp(1.1, 0.04, hold.k), gust: lerp(g, 0.5, hold.k), mix: k,
        figure: { k: S.windK * (1 - hold.k), lamp: (1.6 + T.dome.lamp * hold.k) * S.inside * S.presence, lampT: 1 - 0.45 * S.inside * S.presence } };
    },
    walk() {
      if (!S || hold.k > 0.5 || S.windK < 0.05) return null;
      return { k: S.windK * (1 - hold.k), gust: S.gust ?? 0.5, intoWind: 0.45, withWind: 0.15, nudge: 0.35, runCap: 1.4 };
    },
    camera() {
      if (!S || !pos) return null;
      // (events2: toward the bearing where the face takes the nearest towers (820 m at -21, 4.2 km at -60): two in view)
      const tw = S.toward === 'lead' ? [pos[0] + Math.cos(T.watchDeg * DEG) * 600, pos[1] + Math.sin(T.watchDeg * DEG) * 600, 'transit-lead'] : S.toward === 'trail' ? [pos[0] + nT[0] * 600, pos[1] + nT[1] * 600, 'transit-trail'] : null;
      // (dome1) while it holds: let out and tilted up, more in portrait (none under reduced motion, nor in first person)
      // (dome2: the boom comes in as soon as it lets go, not once the dome has faded: walking on in the let-out view while
      // it faded cost WebGL2 2 to 3 ms a frame for a second and a half, frames over 16.7 ms)
      const hk = view === 'third' && !reduced ? hold.k : 0;
      const port = typeof window !== 'undefined' && window.innerWidth < window.innerHeight;
      return { boom: T.boom + T.dome.back * hk, amount: camK, lift: S.lift, toward: tw, shake: S.inside ? 0.3 * (S.gust ?? 0.5) * (1 - hk) : 0, cutTo: reduced && tw ? tw : null,
        up: hk > 0 ? (port ? T.dome.upP : T.dome.up) * hk : 0, out: hold.on && hk > 0.05 ? (port ? T.dome.outP : T.dome.out) : 0 };
    },
    trace() { return S ? { healMul: S.heal } : null; },
    figure() {
      if (!S || !pos) return null;
      return { look: S.toward === 'lead' ? [pos[0] + nL[0] * 600, pos[1] + nL[1] * 600] : null, brace: hold.k };
    },
    strike,
    timeKey(name) { if (!ending) ending = { name, t: 0, same: name === TSTATE.active }; },
    announce: () => 'The wall is coming.',
    lineDone: () => last.phase !== 'approach',
    readout() {
      if (!S) return '';
      const vis = S.inside > 0.5 ? `vis ${(3 / Math.max(S.sigma, 1e-3)).toFixed(0)} m` : `front ${S.F < 1e4 ? S.F.toFixed(0) + ' m' : '-'}`;
      return `${vis}, flash ${(S.flash?.e ?? 0).toFixed(2)}${hold.k > 0 ? `, hold ${hold.k.toFixed(2)}` : ''}`;
    },
    state() {
      return { F: S ? +S.F.toFixed(1) : null, Tr: S ? +S.Tr.toFixed(1) : null, sigma: S ? +S.sigma.toFixed(4) : 0, presence: S ? S.presence : 0,
        flash: S ? +(S.flash?.e ?? 0).toFixed(3) : 0, flood: S && S.flood ? +S.flood.c.toFixed(1) : null, hold: +hold.k.toFixed(3), ring: +ring.k.toFixed(3), ringE: +ring.e.toFixed(3), answer: answer ? +answer.t.toFixed(2) : null,
        camK: +camK.toFixed(3), active: TSTATE.active, want: S ? S.time : null, ending: ending ? ending.name : null };
    },
    sound() {
      // the sound module's names (sound.js, the Stormwall README's "Sound"): squall, squallWind, flash (with flashYaw and
      // flashDist, so its boom comes late), under (with underYaw: the way the flood is going), dome
      if (!S) return { squall: 0, squallWind: 0, flash: 0, under: 0, dome: hold.k };
      const fl = S.flood, f0 = fl ? Math.exp(-((fl.c / fl.half) ** 2)) * fl.k : 0;
      const dens = pos ? densAt(S, projL(pos), projT(pos)) : 0;
      const fd = S.flash ? S.flash.dir : dirOf(T.leadDeg);
      return { squall: dens * clamp01(S.sigma / T.sigma.core), squallWind: S.windK * (1 - 0.85 * hold.k),
        flash: S.flash ? S.flash.e : 0, flashYaw: Math.atan2(fd[1], fd[0]), flashDist: S.flash ? S.flash.dist : 3000,
        under: Math.max(f0, 0.4 * S.runs * S.presence), underYaw: Math.atan2(-nL[1], -nL[0]), dome: hold.k };
    },
    prepare(o) {
      reset();
      // (a skip lands in the phase's look at once: the camera's push is not eased in)
      if (o.how === 'skip') camK = ['inside'].includes(o.phase) || (o.phase === 'clearing') ? 1 : 0;
    },
    release() {
      S = null; hold = { k: 0, on: false, x: 0, z: 0 }; ring = { x: 0, z: 0, k: 0, e: 0, held: 0 }; TSTATE.poolK = 1; ending = null; asked = null; camK = 0; rIdx = -1; flashes = [];
      TU.on.value = 0; TU.skyGone.value = 0; TU.dim.value = 0;
      TSTATE.fig?.reset();
      TU.front.value.set(1e5, 1e5, T.El, T.Et);
      TU.med.value.set(T.sigma.core, T.pocket.third, T.H[0], 0);
      TU.med2.value.set(0, 0, T.hazeLam, T.hazeH);
      TU.flash.value.set(0, 1, 0, 0); TU.warm.value.set(0, 0, 1, 0);
      TU.dome.value.set(0, 0, T.dome.r, 0); TU.ring.value.set(0, 0, 0, 0); TU.gap.value.set(T.gapAfter, 1, 0, 1); TU.bend.value.set(0, 0.5);
      TU.flood.value.set(0, 40, 0, 0);
      TU.glow.value = answer ? 1 : 0;
    },
    api: {
      // (scripts, stills) fix values: { flash: 0..1, flashDeg, gust: 0..1, clock: m, flood: m } (undefined: live)
      pose(o = {}) { for (const k of ['flash', 'flashDeg', 'gust', 'clock', 'flood']) { if (k in o) { if (o[k] === null) delete ov[k]; else ov[k] = o[k]; } } return { ...ov }; },
      info: () => ({ mode, reduced, active: TSTATE.active }),
      TU,   // (scripts: the uniforms, for checks)
      dbg: (list) => { TSTATE.dbg = list && list.length ? new Set(list) : null; },
    },
  };
  return ev;
}
