// Dust Sea walk: the third-person follow camera.
//
// A boom from a pivot 1 m above the Pilgrim's ground (no footfall bob: the pivot rides the walker's
// mean ground, smoothed) out to the camera, at a yaw the player orbits (mouse, right thumb, Q/E) and
// an elevation they tilt (limited). The camera position is a critically damped spring toward the
// boom's end, so it trails and settles; it climbs faster than it sinks. The boom is about 8 m and
// 2.4 m above the sand; it pulls out to 12 m after a few seconds standing and while sliding, and in
// to 6.8 m running. Before the spring, the boom end is raised (and if that is not enough, shortened)
// so the straight line to the pivot clears the sand, and after it the camera is held above the sand.
// The view aims above the figure, so it sits in the lower third, a little left of centre.
// Reduced motion: a fixed 8 m boom, no pull, no swing behind the walker; the slide view is a cut
// (state.cut is raised for one frame; main.js cross-fades it from a still of the frame before).
//
// Sliding (the showpiece): the camera eases (0.8 s in, 1.2 s out) to a low three-quarter side view,
// about 6.8 m off the figure across the fall line, a little uphill of square, with its eye a little
// below the figure's head, looking across and down the face so its foot is in frame. The side is
// picked once when the slide begins (sunward, then downwind, then wherever the camera already is)
// and held. The player's orbit still turns it (as an offset), and the tilt is limited in every mode;
// sliding, the view looks down no further than slidePitchMin, so the horizon or the dune's foot stays.

// (the camera stays above world.surface: the ground, or on a world with open water the higher of it
// and the water; on the Dust Sea it is the height itself)
import { surface as height, water } from './world.js';

export const FOLLOW = {
  boom: 8.2, wide: 12.2, close: 6.8,
  pivotUp: 1.0,
  elev: 0.17, elevMin: -0.08, elevMax: 0.5,
  clear: 0.6, hardClear: 0.35,
  maxSteep: 0.72,             // the boom is shortened rather than raised above this angle (rad)
  pitchMin: -0.62, pitchMax: 0.35,   // the view's pitch, every mode (rad)
  slidePitchMin: -0.36,       // sliding, the view looks down no further than this, so the horizon or the dune's foot stays in frame
  slideElevMax: 0.3,          // sliding, the player's tilt offset (rad)
  // the slide view
  slideIn: 0.8, slideOut: 1.2, slideDist: 6.2, slideUp: 1.2, slideBack: 0.12, slideAim: 2.6, slideAimUp: 0.75,
  frameDown: 8.5 * Math.PI / 180, frameSide: 4.5 * Math.PI / 180,
  idleWide: 3.0,
  omega: 3.2, omegaUp: 9.0, omegaDown: 2.4,
  swingRate: 0.45, swingAfter: 1.6,
  // the crest leap: the boom eases out by this much, and the pivot's height follows the figure (not
  // the sand) at this share of its usual rate, so the figure visibly drops in frame; no cut
  airOut: 1.4, airLag: 0.45, airIn: 0.1, airOutTau: 0.6, airTilt: 0.16,
  // (a world with open water, world.water: the boom's end is kept over dry ground. It is never laid within
  // dryMargin m of water; it shortens (no shorter than dryMin of its length) and, past that, the boom swings
  // round to the nearest bearing that is dry, at most drySwing rad/s; the shortening eases in over dryIn s
  // and out over dryOut s. Inert where world.water is not given: the Dust Sea's camera is as it was)
  dryMargin: 1.6, dryMin: 0.45, drySwing: 1.4, dryIn: 0.18, dryOut: 1.2, dryStep: 0.5, dryPull: 9,
  // (edge pass, both off by default: the camera as it was) dryHold: the boom's end stays on the stretch of dry
  // ground it is on, along its bearing: it neither grows nor shortens across water to another stretch (the
  // camera, trailing the end, crossed the water on the way), and where that stretch is too short it swings.
  // drySlide: the player's orbit, turned toward the water, stops at the limit itself (searched along the turn)
  // instead of where the frame before left it, and so slides along the limit as the limit moves
  dryHold: false, drySlide: false,
  // the ride (ride.js): the boom behind the way it goes, let out with speed ([slow, at rideTop m/s], m); how quickly it
  // swings there (per s, at most rideSwing rad/s) after rideAfter s without the player's own look
  ride: [6.6, 10.5], rideTop: 18, rideTurn: 2.4, rideSwing: 2.0, rideAfter: 0.6, rideElev: 0.14, rideRoll: 0.07,
};

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const wrapPi = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export function createFollow({ reduced = false } = {}) {
  const s = {
    yaw: 0, elev: FOLLOW.elev, L: FOLLOW.boom, Lt: FOLLOW.boom,
    piv: [0, 0, 0], pv: [0, 0, 0], cam: [0, 0, 0], cv: [0, 0, 0],
    still: 0, sinceLook: 99, init: false, raised: 0, shortened: 0, lift: 0, shake: 0, towardOff: null,
    look: [0, 0, 0], viewYaw: 0, viewPitch: 0, base: [0, 0, 0],
    sm: 0, cut: false, slideOn: false, slideSide: 1, slideOff: 0, slideElev: 0, sdir: [1, 0], fig: [0, 0, 0], gv: 0, lv: [0, 0],
    ride: 0, roll: 0,
    air: 0, cap: Infinity, dryYaw: null, dryAge: 0,
  };

  function boomEnd(piv, yaw, elev, L) {
    return [piv[0] - Math.cos(yaw) * Math.cos(elev) * L, piv[1] + Math.sin(elev) * L, piv[2] - Math.sin(yaw) * Math.cos(elev) * L];
  }
  // raise the boom end until the line to the pivot clears the sand; shorten it when that is too steep
  function clearBoom(piv, yaw, elev, L) {
    let c = boomEnd(piv, yaw, elev, L), shortened = 0, raised = 0;
    for (let iter = 0; iter < 5; iter++) {
      const need = Math.max(c[1], needY(piv, c[0], c[2]));
      const horiz = Math.hypot(c[0] - piv[0], c[2] - piv[2]);
      if (need - piv[1] <= Math.tan(FOLLOW.maxSteep) * horiz || iter === 4) { raised = need - c[1]; c = [c[0], need, c[2]]; break; }
      L *= 0.82; shortened++;
      c = boomEnd(piv, yaw, elev, L);
    }
    return { c, raised, shortened, L };
  }

  // the lowest camera height at (cx, cz) from which the lines to the pivot and to the figure's lower
  // body (0.35 m above its feet, with less clearance) clear the sand
  function needY(piv, cx, cz) {
    let need = -1e9;
    const B = s.base;   // the figure itself (not the smoothed pivot, which lags on a fast slide)
    for (let k = 1; k <= 12; k++) {
      const f = 0.12 + (0.88 * k) / 12;
      const g = height(piv[0] + (cx - piv[0]) * f, piv[2] + (cz - piv[2]) * f);
      const gb = height(B[0] + (cx - B[0]) * f, B[2] + (cz - B[2]) * f);
      need = Math.max(need, piv[1] + (g + FOLLOW.clear - piv[1]) / f, B[1] + (gb + 0.2 - B[1]) / f);
    }
    return need;
  }

  // (world.water) the longest boom (horizontal, up to reach m) behind yaw from (x, z) whose end is over dry ground
  // with dryMargin m of it along the boom either side (the boom may pass over a lead between: the camera is not
  // over it); 0 if none
  function dryReach(x, z, yaw, reach) {
    const cx = -Math.cos(yaw), cz = -Math.sin(yaw), st = FOLLOW.dryStep, M = FOLLOW.dryMargin;
    const wet = (d) => water(x + cx * d, z + cz * d);
    let top = null;   // the outer end of the dry stretch the march is in
    for (let d = reach + M; d >= 0; d -= st) {
      if (wet(d)) { top = null; continue; }
      if (top === null) top = d;
      const end = Math.min(reach, top - M);
      if (end - d >= M) return end;
    }
    return top !== null ? Math.max(0, Math.min(reach, top - M)) : 0;
  }
  // (world.water, dryHold) the stretch of dry ground along the bearing behind yaw that holds horizontal distance h
  // from (x, z): [first, last] (m) dry, marched every dryStep/2 m out to lim; null if h is over water
  function dryStretch(x, z, yaw, h, lim) {
    const cx = -Math.cos(yaw), cz = -Math.sin(yaw), st = FOLLOW.dryStep * 0.5;
    const wet = (d) => water(x + cx * d, z + cz * d);
    if (wet(h)) return null;
    let a = h, b = h;
    while (a - st >= 0 && !wet(a - st)) a -= st;
    if (a - st < 0 && a > 0) a = 0;
    while (b + st <= lim && !wet(b + st)) b += st;
    if (b + st > lim) b = Infinity;
    return [a, b];
  }
  // the dry bearing nearest yaw for a boom of horizontal length need (or null), searched every 5 degrees
  // (dryHold: hc the boom's present horizontal length: the end, on dry ground at hc, has dry ground out to need without
  // crossing water, so the boom can grow there without the camera passing over any)
  function dryYawNear(x, z, yaw, need, hc = null) {
    const M = FOLLOW.dryMargin;
    const ok = (y) => {
      if (hc === null) return dryReach(x, z, y, need) >= need;
      const h = dryStretch(x, z, y, Math.min(hc, need), need + M);
      return !!h && h[1] - M >= need && (h[0] === 0 || h[0] + M <= Math.min(hc, need));
    };
    for (let k = 1; k <= 36; k++) for (const sg of [1, -1]) {
      const y = yaw + sg * k * 5 * Math.PI / 180;
      if (ok(y)) return wrapPi(y);
    }
    return null;
  }

  function snap(f) {
    s.fig = [f.x, f.ground, f.z]; s.gv = 0; s.lv = [0, 0];
    s.base = [f.x, f.ground + 0.35, f.z];
    s.piv = [f.x, f.ground + FOLLOW.pivotUp, f.z]; s.pv = [0, 0, 0];
    s.L = s.Lt = FOLLOW.boom;
    if (water) {
      const need = FOLLOW.boom * FOLLOW.dryMin * Math.cos(s.elev);
      if (dryReach(f.x, f.z, s.yaw, need) < need) { const y = dryYawNear(f.x, f.z, s.yaw, need); if (y !== null) s.yaw = y; }
      s.cap = Math.max(FOLLOW.boom * FOLLOW.dryMin, Math.min(FOLLOW.boom, dryReach(f.x, f.z, s.yaw, FOLLOW.boom) / Math.cos(s.elev)));
      s.L = s.Lt = Math.min(s.L, s.cap);
    }
    const b = clearBoom(s.piv, s.yaw, s.elev, s.L);
    s.cam = b.c.slice(); s.cv = [0, 0, 0]; s.init = true;
    aim();
  }

  function spring(x, v, target, w, dt) {
    // critically damped, substepped for stability
    const n = Math.max(1, Math.ceil(dt * w / 0.25));
    const h = dt / n;
    for (let i = 0; i < n; i++) { const a = w * w * (target - x) - 2 * w * v; v += a * h; x += v * h; }
    return [x, v];
  }

  // f: { x, z, ground, speed, sliding, running, travelYaw|null, slide: [sx, sz] (m/s), sun: [x, z],
  // wind: [x, z], airborne 0/1, airHeight (m), storm 0..1, stormBoom (m), and an event's view (all
  // optional): lift 0..1 (the view raised 0.06 rad, so the horizon sits a little lower and a far thing
  // standing over it is framed; the boom keeps its length, so the figure stays its size), toward
  // [x, z, beat] (turn there after 3 s without input; any input cancels it until the next beat),
  // shake 0..1 (at most 0.3 degrees) }; look: { dx, dy } radians
  function update(dt, f, look) {
    if (!s.init) snap(f);
    // (the ride: eased in and out; every use below is nothing at 0)
    if (dt > 0) { s.ride += ((f.riding ? 1 : 0) - s.ride) * (1 - Math.exp(-dt / 0.35)); if (s.ride < 1e-3 && !f.riding) s.ride = 0; }
    const rk = s.ride, rs = clamp(f.speed / FOLLOW.rideTop, 0, 1), dry = water && rk === 0;
    s.roll += ((reduced ? 0 : (f.carve || 0) * rk * rs * FOLLOW.rideRoll) - s.roll) * (1 - Math.exp(-dt / 0.25)); if (rk === 0 && Math.abs(s.roll) < 1e-5) s.roll = 0;
    // the crest leap (none of it under reduced motion: the camera does as it would without the leap)
    const airOn = !reduced && f.airborne ? 1 : 0;
    if (dt > 0) s.air += (airOn - s.air) * (1 - Math.exp(-dt / (airOn > s.air ? FOLLOW.airIn : FOLLOW.airOutTau)));
    const airK = s.air * s.air * (3 - 2 * s.air);
    s.base = [f.x, f.ground + 0.35, f.z];
    if (dt > 0) s.gv += ((f.ground - s.fig[1]) / dt - s.gv) * (1 - Math.exp(-dt / 0.15));   // the figure's vertical speed
    s.fig = [f.x, f.ground, f.z];
    if (dt > 0 && f.slide) { const kv = 1 - Math.exp(-dt / 0.3); s.lv[0] += (f.slide[0] - s.lv[0]) * kv; s.lv[1] += (f.slide[1] - s.lv[1]) * kv; }
    // the slide view: on with hysteresis, eased linearly in and out (smoothstepped where it is used)
    const sv = f.slide ? Math.hypot(f.slide[0], f.slide[1]) : 0;
    const wasOn = s.slideOn;
    {
      if (!s.slideOn && f.sliding > 0.14 && sv > 0.3) {
        s.slideOn = true;
        s.sdir = [f.slide[0] / sv, f.slide[1] / sv];
        if (s.sm < 0.05) {   // pick the side once, at the start (never mid-slide)
          const px = -s.sdir[1], pz = s.sdir[0];
          const sun = f.sun || [0, 0], wind = f.wind || [0, 0];
          const cx = s.cam[0] - f.x, cz = s.cam[2] - f.z, cl = Math.hypot(cx, cz) || 1;
          const score = (px * sun[0] + pz * sun[1]) + 0.5 * (px * wind[0] + pz * wind[1]) + 0.35 * (px * cx + pz * cz) / cl;
          s.slideSide = score >= 0 ? 1 : -1;
          s.slideOff = 0; s.slideElev = 0;
        }
      } else if (s.slideOn && f.sliding < 0.12) {
        // leaving the slide view: the boom takes the camera's present bearing (it does not swing
        // round), and the swing behind a walker takes over from there
        s.slideOn = false;
        s.yaw = Math.atan2(f.z - s.cam[2], f.x - s.cam[0]); s.elev = FOLLOW.elev; s.sinceLook = 0;
      }
      if (s.slideOn && sv > 0.3) {
        const k = 1 - Math.exp(-dt / 0.5);
        s.sdir = [s.sdir[0] + (f.slide[0] / sv - s.sdir[0]) * k, s.sdir[1] + (f.slide[1] / sv - s.sdir[1]) * k];
        const l = Math.hypot(s.sdir[0], s.sdir[1]) || 1; s.sdir = [s.sdir[0] / l, s.sdir[1] / l];
      }
      // reduced motion: no swing round; the view cuts (main.js cross-fades the cut)
      if (reduced) { s.sm = s.slideOn ? 1 : 0; if (s.slideOn !== wasOn) s.cut = true; }
      else s.sm = clamp(s.sm + (s.slideOn ? dt / FOLLOW.slideIn : -dt / FOLLOW.slideOut), 0, 1);
    }
    const sm = s.sm * s.sm * (3 - 2 * s.sm);
    if (look.dx || look.dy) {
      s.sinceLook = 0;
      if (s.slideOn) {   // in the slide view the player's orbit is an offset to it
        s.slideOff = clamp(s.slideOff + look.dx, -1.4, 1.4);
        s.slideElev = clamp(s.slideElev - look.dy, -0.1, FOLLOW.slideElevMax);
      } else {
        // (world.water) the player's orbit stops at the water: a turn that would put the boom's end over it, and
        // leave less dry ground behind the figure than now, is not taken
        let dx = look.dx;
        if (dry && dx) {
          const ce = Math.cos(s.elev), need = s.Lt * FOLLOW.dryMin * ce;
          const r1 = dryReach(f.x, f.z, s.yaw + dx, need), r0 = dryReach(f.x, f.z, s.yaw, need);
          if (r1 < need - 0.01 && r1 < r0 - 0.01) {
            if (FOLLOW.drySlide && r0 >= need - 0.01) {
              // (drySlide) as far along the turn as the boom's end stays over dry ground: the limit itself
              let lo = 0, hi = 1;
              for (let it = 0; it < 8; it++) { const m = (lo + hi) / 2; if (dryReach(f.x, f.z, s.yaw + dx * m, need) >= need - 0.01) lo = m; else hi = m; }
              dx *= lo;
            } else dx = 0;
          }
        }
        s.yaw = wrapPi(s.yaw + dx); s.elev = clamp(s.elev - look.dy, FOLLOW.elevMin, FOLLOW.elevMax);
      }
      if (f.toward) s.towardOff = f.toward[2];
    } else s.sinceLook += dt;
    // an event's point to look at (not in the slide view; reduced motion never gets one)
    if (f.toward && s.towardOff !== f.toward[2] && !s.slideOn && s.sinceLook > 3) {
      // (the view is framed frameSide off the figure: turned by that much more, the point is at the
      // middle of the frame, not 4.5 degrees off it, which on a phone held upright put the dome at 0.63
      // of the width and cut it at the edge)
      const d = wrapPi(Math.atan2(f.toward[1] - f.z, f.toward[0] - f.x) + FOLLOW.frameSide - s.yaw);
      s.yaw = wrapPi(s.yaw + clamp(d, -1, 1) * 0.6 * dt);
    }
    // reduced motion: an event's point the view cuts to, once per id (main.js cross-fades the cut)
    if (f.cutTo && s.cutOff !== f.cutTo[2] && !s.slideOn) {
      s.cutOff = f.cutTo[2]; s.yaw = wrapPi(Math.atan2(f.cutTo[1] - f.z, f.cutTo[0] - f.x)); s.cut = true;
    }
    s.lift += ((f.lift || 0) - s.lift) * (1 - Math.exp(-dt / 1.0));
    if (s.lift < 1e-4 && !f.lift) s.lift = 0;
    s.shake = f.shake || 0;
    const moving = f.speed > 0.3;
    s.still = moving ? 0 : s.still + dt;
    // swing gently behind a walker who has been moving for a while without the player orbiting
    if (f.riding) {
      if (!reduced && f.travelYaw !== null && s.sinceLook > FOLLOW.rideAfter) {
        const ease = clamp((s.sinceLook - FOLLOW.rideAfter) / 0.8, 0, 1);
        s.yaw = wrapPi(s.yaw + clamp(wrapPi(f.travelYaw - s.yaw) * FOLLOW.rideTurn, -FOLLOW.rideSwing, FOLLOW.rideSwing) * ease * dt);
        s.elev += (FOLLOW.rideElev - s.elev) * (1 - Math.exp(-dt / 1.5)) * ease;
      }
    } else if (!reduced && moving && f.travelYaw !== null && s.sinceLook > FOLLOW.swingAfter) {
      const d = wrapPi(f.travelYaw - s.yaw);
      if (Math.abs(d) < 1.9) s.yaw = wrapPi(s.yaw + clamp(d, -1, 1) * FOLLOW.swingRate * Math.min(1, f.speed / 1.6) * dt);
    }
    // boom length
    let Lt = FOLLOW.boom;
    if (!reduced) {
      if (s.still > FOLLOW.idleWide) Lt = FOLLOW.wide;
      Lt += (FOLLOW.close - FOLLOW.boom) * f.running;
    }
    if (f.riding) Lt = reduced ? FOLLOW.ride[1] : FOLLOW.ride[0] + (FOLLOW.ride[1] - FOLLOW.ride[0]) * rs;
    if (!moving && !reduced) Lt = Math.max(Lt, s.L);   // standing never pulls the camera back in
    Lt += FOLLOW.airOut * airK;
    // the storm front: inside it the boom comes in (to f.stormBoom m), so the figure and its lantern
    // stay readable in 8 m of visibility; f.storm is eased by the caller (about 3 s). Also under
    // reduced motion: it is slow, and without it the figure is lost in the dust
    if (f.storm > 0) Lt += (Math.min(Lt, f.stormBoom) - Lt) * f.storm;
    // (dome1) an event's view let out and tilted up (f.evOut m, f.evUp rad; both eased); inert when neither is given
    if (f.evUp || s.evUp) { s.evUp = (s.evUp || 0) + ((f.evUp || 0) - (s.evUp || 0)) * (1 - Math.exp(-dt / 1.6)); if (s.evUp < 1e-4 && !f.evUp) s.evUp = 0; }
    if (f.evOut) Lt = Math.max(Lt, f.evOut);
    s.Lt = Lt;
    const tauL = Lt > s.L ? (airK > 0.1 ? 0.7 : 2.2) : 0.9;
    s.L += (Lt - s.L) * (1 - Math.exp(-dt / tauL));
    // (world.water) the boom's end over dry ground: shortened, and past dryMin swung round, both eased
    if (dry && dt > 0) {
      const ce = Math.cos(s.elev), need = Lt * FOLLOW.dryMin * ce;
      // (dryHold) the stretch of dry ground the boom's end is on: it stays on it (it may not grow across water to the
      // next, nor shorten across water to a nearer one); null while the end is over water (then as before)
      // (the camera's own horizontal distance from the figure: it trails the boom's end on its spring, and it is the
      // camera that must not cross the water)
      const hc = Math.hypot(s.cam[0] - f.x, s.cam[2] - f.z);
      const reachOf = () => {
        if (!FOLLOW.dryHold) return dryReach(f.x, f.z, s.yaw, Lt * ce);
        const h = dryStretch(f.x, f.z, s.yaw, hc, Lt * ce + FOLLOW.dryMargin);
        if (!h) {
          // (the end over water: the way out is in, to the dry ground nearer the figure, never out across the water)
          const cx = -Math.cos(s.yaw), cz = -Math.sin(s.yaw);
          for (let d = hc; d > 0; d -= FOLLOW.dryStep * 0.5) if (!water(f.x + cx * d, f.z + cz * d)) return Math.max(0, d - FOLLOW.dryMargin);
          return 0;
        }
        const end = Math.min(Lt * ce, h[1] - FOLLOW.dryMargin);
        // (a stretch shorter than the margin's two ends holds nothing)
        return end - Math.max(0, h[0] > 0 ? h[0] + FOLLOW.dryMargin : 0) >= 0 ? end : 0;
      };
      let reach = reachOf();
      if (reach < need) {
        // swing toward the nearest dry bearing (searched a few times a second; the player's orbit can push
        // against it but the boom does not stay over the water)
        s.dryAge -= dt;
        if (s.dryYaw === null || s.dryAge <= 0) { s.dryYaw = dryYawNear(f.x, f.z, s.yaw, need, FOLLOW.dryHold ? hc : null); s.dryAge = 0.25; }
        if (s.dryYaw !== null) { const d = wrapPi(s.dryYaw - s.yaw); s.yaw = wrapPi(s.yaw + clamp(d * 4 * dt, -FOLLOW.drySwing * dt, FOLLOW.drySwing * dt)); }
        reach = reachOf();
      } else s.dryYaw = null;
      // (dryHold) nor shorter than the near end of its stretch (with the margin), where water lies nearer the figure:
      // there the boom stays out past its length rather than draw the camera in over the water
      let loH = 0;
      if (FOLLOW.dryHold) { const h = dryStretch(f.x, f.z, s.yaw, hc, Lt * ce + FOLLOW.dryMargin); if (h && h[0] > 0) loH = (h[0] + FOLLOW.dryMargin) / ce; }
      const capT = Math.min(Math.max(Lt, loH), loH > 0 ? Math.max(reach, loH * ce) / ce : reach / ce);
      if (!Number.isFinite(s.cap)) s.cap = capT;
      s.cap += (capT - s.cap) * (1 - Math.exp(-dt / (capT < s.cap ? FOLLOW.dryIn : FOLLOW.dryOut)));
      if (s.L > s.cap) s.L = s.cap;
      if (loH > 0 && s.L < loH) s.L += (Math.min(loH, s.cap) - s.L) * (1 - Math.exp(-dt / FOLLOW.dryIn));
    }
    // the pivot: no bob, smoothed (faster across, slower in height). In a leap it follows the figure
    // itself, more slowly, so the drop shows in frame
    // (the ride: at its speeds the springs' own lag would leave the figure far ahead, so most of it is fed forward)
    const pt = [f.x, f.ground + (airOn || f.riding ? f.airHeight || 0 : 0) + FOLLOW.pivotUp, f.z];
    const rvx = rk > 0 && f.vel ? f.vel[0] * rk : 0, rvz = rk > 0 && f.vel ? f.vel[1] * rk : 0;
    if (dt > 0) {
      [s.piv[0], s.pv[0]] = spring(s.piv[0], s.pv[0], pt[0] + rvx * (2 / 9), 9, dt);
      [s.piv[2], s.pv[2]] = spring(s.piv[2], s.pv[2], pt[2] + rvz * (2 / 9), 9, dt);
      [s.piv[1], s.pv[1]] = spring(s.piv[1], s.pv[1], pt[1], (4.5 + 4.5 * Math.max(s.sm, rk)) * (1 - (1 - FOLLOW.airLag) * airK * (1 - 0.8 * rk)), dt);
    }
    // in a leap the boom also tilts up a little, so the landing past a brink is seen over its lip
    const b = clearBoom(s.piv, s.yaw, Math.min(FOLLOW.elevMax, s.evUp ? s.elev + FOLLOW.airTilt * airK + s.evUp : s.elev + FOLLOW.airTilt * airK), s.L);
    // the slide view relaxes the line clearance; not while a leap's landing past a brink settles
    // (the feet would drop behind the lip)
    const relax = 0.6 * sm * (1 - airK);
    s.raised = b.raised; s.shortened = b.shortened;
    if (s.sm > 0) {
      // the slide view's camera, blended with the boom in polar form about the figure (no cut
      // through it), with the spring's lag fed forward so the figure stays where it is framed
      const sd = s.sdir, side = s.slideSide;
      const a = Math.atan2(sd[1], sd[0]) + side * (Math.PI / 2 + FOLLOW.slideBack) + s.slideOff;
      const D = FOLLOW.slideDist;
      const sx = f.x + Math.cos(a) * D, sz = f.z + Math.sin(a) * D;
      const sy = f.ground + FOLLOW.slideUp + Math.tan(s.slideElev) * D + s.gv * (2 / FOLLOW.omega);
      const bx = b.c[0] - f.x, bz = b.c[2] - f.z;
      const ab = Math.atan2(bz, bx), lb = Math.hypot(bx, bz);
      const ang = ab + wrapPi(a - ab) * sm, len = lb + (D - lb) * sm;
      const lead = (2 / FOLLOW.omega) * sm;
      const vx = s.lv[0], vz = s.lv[1];
      b.c = [f.x + Math.cos(ang) * len + vx * lead, b.c[1] + (sy - b.c[1]) * sm, f.z + Math.sin(ang) * len + vz * lead];
      // only the hard floor and a lighter line clearance in the slide view
      const ny = needY(s.piv, b.c[0], b.c[2]);
      if (ny > b.c[1]) b.c[1] += (ny - b.c[1]) * (1 - relax);
    }
    if (dt > 0) {
      const om = FOLLOW.omega + 2.3 * rk, ld = 1.7 / om;
      [s.cam[0], s.cv[0]] = spring(s.cam[0], s.cv[0], b.c[0] + rvx * ld, om, dt);
      [s.cam[2], s.cv[2]] = spring(s.cam[2], s.cv[2], b.c[2] + rvz * ld, om, dt);
      // height: for where the camera is now (it trails the boom), not only where the boom ends
      const nyc = needY(s.piv, s.cam[0], s.cam[2]);
      const yT = Math.max(b.c[1], b.c[1] + (nyc - b.c[1]) * (1 - relax));
      const wy = yT > s.cam[1] ? FOLLOW.omegaUp : FOLLOW.omegaDown + 2.6 * rk;
      [s.cam[1], s.cv[1]] = spring(s.cam[1], s.cv[1], yT, wy + (FOLLOW.omega - wy) * sm * (1 - airK), dt);
    }
    if (s.cut) {   // a cut: no glide to the new view
      s.cam = b.c.slice(); s.cv = [0, 0, 0];
      const nyc = needY(s.piv, s.cam[0], s.cam[2]);
      s.cam[1] = Math.max(b.c[1], b.c[1] + (nyc - b.c[1]) * (1 - 0.6 * sm));
    }
    // (world.water) the camera itself, trailing its boom on the spring (a fast turn sweeps it along a chord
    // inside the boom's arc), is drawn in toward the pivot while it is over water, at most dryPull m/s more
    // than its spring, so it never jumps (a last guard: the boom's margin keeps it from acting at a bank)
    if (dry && dt > 0 && water(s.cam[0], s.cam[2])) {
      const dx = s.piv[0] - s.cam[0], dz = s.piv[2] - s.cam[2], dl = Math.hypot(dx, dz) || 1;
      for (let d = 0.25; d < dl; d += 0.25) if (!water(s.cam[0] + dx / dl * d, s.cam[2] + dz / dl * d)) {
        const m = Math.min(d + 0.25, FOLLOW.dryPull * dt);
        s.cam[0] += dx / dl * m; s.cam[2] += dz / dl * m; break;
      }
      s.guard = (s.guard || 0) + 1;
    }
    const floor = height(s.cam[0], s.cam[2]) + FOLLOW.hardClear;
    if (s.cam[1] < floor) { s.cam[1] = floor; s.cv[1] = Math.max(0, s.cv[1]); }
    aim();
  }

  function aim() {
    const sm = s.sm * s.sm * (3 - 2 * s.sm);
    let tx = s.piv[0], ty = s.piv[1] - 0.15, tz = s.piv[2];
    if (sm > 0) {
      // the slide view aims a little down the face from the figure, so its foot is in frame
      const ax = s.fig[0] + s.sdir[0] * FOLLOW.slideAim, az = s.fig[2] + s.sdir[1] * FOLLOW.slideAim;
      const ay = Math.max(s.fig[1] + FOLLOW.slideAimUp, height(ax, az) + 0.6);
      tx += (ax - tx) * sm; ty += (ay - ty) * sm; tz += (az - tz) * sm;
    }
    const dx = tx - s.cam[0], dy = ty - s.cam[1], dz = tz - s.cam[2];
    s.viewYaw = Math.atan2(dz, dx) - FOLLOW.frameSide * (1 - sm);
    s.viewPitch = clamp(Math.atan2(dy, Math.hypot(dx, dz)) + FOLLOW.frameDown * (1 - sm), FOLLOW.pitchMin + (FOLLOW.slidePitchMin - FOLLOW.pitchMin) * sm, FOLLOW.pitchMax);
    if (s.lift > 0) s.viewPitch += 0.06 * s.lift * (1 - sm);
    if (s.shake > 0) { s.shT = (s.shT || 0) + 1; const a = 0.3 * Math.PI / 180 * s.shake; s.viewYaw += a * Math.sin(s.shT * 2.1); s.viewPitch += a * Math.sin(s.shT * 2.9 + 1); }
  }

  return {
    state: s, update, snap,
    setYaw(y) { s.yaw = y; },
    resetSlide() { s.sm = 0; s.cut = false; s.slideOn = false; s.slideOff = 0; s.slideElev = 0; s.lv = [0, 0]; s.gv = 0; s.air = 0; },
    get position() { return s.cam; },
    // camera-relative axes for the controls (the boom's yaw, not the framing offset)
    get forward() { return [Math.cos(s.yaw), Math.sin(s.yaw)]; },
  };
}
