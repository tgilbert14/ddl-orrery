// The ride: hold the glide key while moving and the Pilgrim stops walking and goes. Surfing the dunes, skating the
// ice: the same few rules, each world with its own numbers (world.ride, laid over RIDE). Third person only.
//
//   - the ground pulls it downhill (uphill it pulls less: climbLet, so a crest is a launch and not a wall), it drags a
//     little, the wind in the cloak pushes, and it is urged along by the figure up to `cruise`;
//   - the wish turns the way it goes, at the sideways pull it can hold (`grip`), so slow is nimble and fast is wide;
//     a hard carve costs a little speed; pulling back brakes;
//   - it leaves the ground only where the ground falls away faster than it does (no jump button), or, on a world with
//     open water, off the edge of the ice when there is ice it can reach on the far side. Where there is none it runs
//     along the edge;
//   - it lands with the part of its speed that runs along the ground there: a face takes it, a flat costs it.
//
// Plain JavaScript on the world's own height (no DOM, no three.js), called by walker.js in place of its walking. It
// writes the walker's state: sx, sz the velocity and sliding = 1 (so the slide's spray, scar and voice are its own),
// riding 0..1, carve -1..1 (+ to the right), airborne and airHeight as in the crest leap.
import { height, heightD, WIND, DEG, blocked } from './world.js';

export const RIDE = {
  g: 9.81, climbLet: 0.42,       // the share of the slope's pull felt going uphill
  roll: 0.014, drag: 0.0026,      // friction (share of g), and drag (per metre)
  push: 5.5, cruise: 12.5,        // m/s^2 at rest, falling to none at cruise (m/s)
  wind: 1.1,                     // m/s^2 downwind, at rest relative to it
  grip: 11, turnMax: 2.4, turnTau: 0.13,   // sideways m/s^2, the quickest turn (rad/s), how fast a turn comes on (s)
  scrub: 0.05,                   // the share of a turn's sideways pull lost as speed
  brake: 9, coast: 6.5,          // m/s^2 pulling back, and once let go
  vMax: 23, vMaxReduced: 9,
  vStart: 3.2, vEnd: 2.4,
  gAir: 7.2, minAir: 0.34, maxAir: 4, pop: 1.3, vyMax: 6, airTurn: 0.7,   // m/s^2 in the air; a flight shorter than minAir (s) is not one
  wallDeg: 50,                   // ground steeper than this ahead is a wall: run along it
  // open water (world.blocked): how far ahead the edge is felt (s), the longest leap (s), the ice wanted beyond (m)
  feel: 0.1, leapMax: 1.15, leapMin: 0.5, far: 2.5, leapSpeed: 6, hop: 5,
};

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const wrapPi = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export function createRide(s, { reduced = false } = {}) {
  let h = 0, v = 0, turn = 0, fixed = false, last = null, skips = 0, dry = [s.x, s.z];
  s.riding = 0; s.carve = 0; s.rideSpeed = 0;

  function begin() {
    const vx = s.vx + s.sx, vz = s.vz + s.sz, v0 = Math.hypot(vx, vz);
    h = v0 > 0.3 ? Math.atan2(vz, vx) : s.yaw;
    v = Math.max(RIDE.vStart, v0); turn = 0; fixed = false;
    s.riding = 1; s.vx = s.vz = 0; s.target = null;
    if (s.airborne) s.air = { t: 0, y0: s.feetY, vy0: s.airVy };
  }
  function end() {
    // back on foot with what a run can carry
    const k = Math.min(v, 4.5);
    s.vx = Math.cos(h) * k; s.vz = Math.sin(h) * k; s.sx = s.sz = 0;
    s.riding = 0; s.carve = 0; s.rideSpeed = 0; s.sliding = 0;
  }
  const rise = (x, z, ex, ez) => { const [, gx, gz] = heightD(x, z); return gx * ex + gz * ez; };

  // where a flight from here comes down: its time, or maxAir
  function flight(x, z, y0, vy0, vx, vz) {
    let a = 0;
    for (let t = 0.04; t <= RIDE.maxAir; t += 0.04) {
      if (y0 + vy0 * t - 0.5 * RIDE.gAir * t * t < height(x + vx * t, z + vz * t)) return t;
      a = t;
    }
    return a;
  }
  function launch(vy0, events, why) {
    s.airborne = 1; s.air = { t: 0, y0: height(s.x, s.z), vy0 }; s.airTime = 0; s.airMax = 0; s.airHeight = 0; s.airVy = vy0;
    fixed = why === 'edge';
    events.push({ type: 'leap', x: s.x, z: s.z, vy: vy0, speed: v, ride: true, why });
  }
  // the edge ahead: leap it if there is ice in reach on the other side, else the nearest way along it
  function edge(events) {
    const ex = Math.cos(h), ez = Math.sin(h);
    if (v >= RIDE.leapSpeed) {
      const reach = v * RIDE.leapMax;
      let near = -1;
      for (let d = 0.5; d < reach + RIDE.far; d += 0.5) {
        const wet = blocked(s.x + ex * d, s.z + ez * d);
        if (wet) near = -1; else if (near < 0) near = d;
        if (near >= 0 && d - near >= RIDE.far && near <= reach) {
          if (near <= v * RIDE.feel * 1.5) return true;       // (not water ahead after all: a notch in the edge)
          const land = near + 1.2, T = Math.max(RIDE.leapMin, land / v);
          const dy = height(s.x + ex * v * T, s.z + ez * v * T) - height(s.x, s.z);
          launch(dy / T + 0.5 * RIDE.gAir * T, events, 'edge');
          return true;
        }
      }
    }
    // slow at a narrow gap: a push off its lip and over (it used to stop there, short of a crack a stride wide)
    else for (let d = 0.5, near = -1; d < RIDE.hop + 1.5; d += 0.5) {
      const wet = blocked(s.x + ex * d, s.z + ez * d);
      if (wet) near = -1; else if (near < 0) near = d;
      if (near > 0.5 && near <= RIDE.hop && d - near >= 1.5) {
        const land = near + 0.9, T = 0.5 + 0.06 * land;
        v = Math.max(v, land / T);
        const dy = height(s.x + ex * v * T, s.z + ez * v * T) - height(s.x, s.z);
        launch(dy / T + 0.5 * RIDE.gAir * T, events, 'edge');
        return true;
      }
    }
    return along((x, z) => blocked(x, z));
  }
  function along(bad) {
    const L = Math.max(0.6, v * RIDE.feel);
    for (let k = 1; k <= 18; k++) for (const sg of turn >= 0 ? [1, -1] : [-1, 1]) {
      const a = h + sg * k * 10 * DEG;
      if (!bad(s.x + Math.cos(a) * L, s.z + Math.sin(a) * L)) { v *= Math.max(0.25, Math.cos(k * 10 * DEG * 0.8)); h = wrapPi(a); return true; }
    }
    return false;
  }

  // one frame. intent.glide held; returns false when it is over (the walker then walks)
  function update(dt, intent, events) {
    if (!s.riding) begin();
    const held = !!intent.glide;
    const w = intent.wish || [0, 0], wm = Math.hypot(w[0], w[1]);
    const px = s.x, pz = s.z, air = s.airborne === 1;
    // ---- the way it goes
    let want = 0, back = 0;
    if (wm > 0.1) {
      const d = wrapPi(Math.atan2(w[1], w[0]) - h);
      if (Math.abs(d) > 2.3 && v > 4) back = 1;
      else want = clamp(d * 3.2, -1, 1);
    }
    const rate = Math.min(RIDE.turnMax, RIDE.grip / Math.max(v, 1)) * (air ? (fixed ? 0 : RIDE.airTurn) : 1);
    turn += (want * rate - turn) * (1 - Math.exp(-dt / RIDE.turnTau));
    h = wrapPi(h + turn * dt);
    const carve = clamp((turn * v) / RIDE.grip, -1, 1);
    s.carve += (carve - s.carve) * (1 - Math.exp(-dt / 0.1));
    let ex = Math.cos(h), ez = Math.sin(h);
    if (!air) {
      const [, gx, gz] = heightD(s.x, s.z), r = gx * ex + gz * ez, n2 = 1 + r * r;
      let a = (-RIDE.g * r / n2) * (r > 0 ? RIDE.climbLet : 1);
      a -= RIDE.g * RIDE.roll + RIDE.drag * v * v + RIDE.scrub * Math.abs(turn) * v;
      const down = ex * WIND[0] + ez * WIND[1];
      if (held) a += RIDE.push * clamp(1 - v / RIDE.cruise, 0, 1) + RIDE.wind * Math.max(0, down) * clamp(1.6 - v / RIDE.cruise, 0, 1);
      else a -= RIDE.coast;
      if (back) a -= RIDE.brake;
      const top = reduced ? RIDE.vMaxReduced : RIDE.vMax;
      if (v > top) a = Math.min(a, (top - v) * 2);
      v = Math.max(0, v + a * dt);
      // the slope across the way it goes draws it a little down the fall line (more the slower it is)
      const side = -gx * -ez - gz * ex;
      h = wrapPi(h + clamp((RIDE.g * side * 0.35) / Math.max(v, 3), -0.8, 0.8) * dt);
      ex = Math.cos(h); ez = Math.sin(h);
      if (blocked && blocked(s.x + ex * Math.max(0.6, v * RIDE.feel), s.z + ez * Math.max(0.6, v * RIDE.feel))) { if (!edge(events)) v = 0; }
      else if (rise(s.x + ex * 0.8, s.z + ez * 0.8, ex, ez) > Math.tan(RIDE.wallDeg * DEG)) {
        const T = Math.tan(RIDE.wallDeg * DEG);
        if (!along((x, z) => rise(x, z, (x - s.x) / Math.hypot(x - s.x, z - s.z), (z - s.z) / Math.hypot(x - s.x, z - s.z)) > T || (blocked && blocked(x, z)))) v = 0;
      }
      ex = Math.cos(h); ez = Math.sin(h);
    }
    s.x += ex * v * dt; s.z += ez * v * dt;
    if (!Number.isFinite(s.x) || !Number.isFinite(s.z)) { s.x = px; s.z = pz; v = 0; }
    if (blocked && !s.airborne && blocked(s.x, s.z)) { s.x = px; s.z = pz; v *= 0.5; }

    if (s.airborne) {
      const A = s.air; A.t += dt;
      const y = A.y0 + A.vy0 * A.t - 0.5 * RIDE.gAir * A.t * A.t, g = height(s.x, s.z), vy = A.vy0 - RIDE.gAir * A.t;
      s.airVy = vy; s.airTime = A.t; s.airHeight = Math.max(0, y - g); s.airMax = Math.max(s.airMax, s.airHeight); s.feetY = Math.max(y, g);
      if (y <= g && (!blocked || !blocked(s.x, s.z))) {
        // down: the part of the speed along the ground is kept
        const r = rise(s.x, s.z, ex, ez), n = Math.sqrt(1 + r * r), hit = (v * r - vy) / n;
        const v1 = clamp((v + r * vy) / (1 + r * r), v * 0.55, v * 1.25);
        const [, gx, gz] = heightD(s.x, s.z), deg = Math.atan(Math.hypot(gx, gz)) / DEG;
        v = v1; s.airborne = 0; s.air = null; s.airHeight = 0; s.airVy = 0; s.sinceLand = 0; fixed = false;
        events.push({ type: 'land', x: s.x, z: s.z, speed: v, vy: -Math.max(0, hit), slopeDeg: deg, slip: deg > 22, airTime: s.airTime, height: s.airMax,
          dirX: ex, dirZ: ez, exposure: s.exposure, ride: true });
      } else if (y <= g && skips < 3) {
        // onto open water after all: it skips once more, as a stone does
        skips++; s.air = { t: 0, y0: g, vy0: 2.6 }; fixed = true;
        events.push({ type: 'skip', x: s.x, z: s.z, speed: v });
      } else if (y <= g || A.t > RIDE.maxAir) {
        s.airborne = 0; s.air = null; s.airHeight = 0;
        if (blocked && blocked(s.x, s.z)) { s.x = dry[0]; s.z = dry[1]; v = 0; }
      }
    } else {
      // does the ground fall away from under it? it goes on as it was rising a moment ago
      const r0 = last === null ? rise(px, pz, ex, ez) : last, vy = r0 * v;
      const r1 = rise(s.x, s.z, ex, ez);
      if (v > 4.5 && s.sinceLand > 0.12 && r1 < r0) {
        const y0 = height(px, pz), pop = Math.min(RIDE.pop, Math.max(0, (r0 - r1) * v));
        const up = Math.min(RIDE.vyMax, vy + pop), T = flight(px, pz, y0, up, ex * v, ez * v);
        // (one that would come down in open water is not taken: the edge is met on the ice, and leapt from there)
        if (T > RIDE.minAir && !(blocked && [0, 1.5].some((d) => blocked(px + ex * (v * T + d), pz + ez * (v * T + d))))) { launch(up, events, 'lip'); fixed = !!blocked; }
      }
      last = r1;
    }
    if (s.airborne) last = null; else { skips = 0; if (!blocked || !blocked(s.x, s.z)) dry = [s.x, s.z]; }
    s.vx = s.vz = 0; s.sx = ex * v; s.sz = ez * v;
    s.sliding = 1; s.running = 0; s.speed = v; s.rideSpeed = v; s.rideYaw = h;
    s.distance += Math.hypot(s.x - px, s.z - pz);
    if (!s.airborne) {
      const [, gx, gz] = heightD(s.x, s.z); s.slopeDeg = Math.atan(Math.hypot(gx, gz)) / DEG;
      s.feetY = height(s.x, s.z);
      s.slideDist += v * dt;
      if (!air) events.push({ type: 'slide', x0: px, z0: pz, x1: s.x, z1: s.z, depth: 0.09, width: 0.34, exposure: s.exposure, ride: true });
      if (v < RIDE.vEnd && !held) { end(); return false; }
    }
    return true;
  }
  return { update, end, get active() { return s.riding === 1; }, stop() { if (s.riding) { s.riding = 0; s.carve = 0; s.rideSpeed = 0; s.sliding = 0; v = 0; } last = null; } };
}
