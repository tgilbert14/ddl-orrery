// The lights: a trail of small lights laid ahead of the visitor along a line that can be ridden. Passing near one, the
// lantern takes it and burns a little brighter; a full lantern calls the world's own giant (world.lights.calls).
//
// The line is made by riding it: a rider nobody sees (ride.js, the visitor's own physics) goes ahead, and leaves a light
// every `gap` m where it went. So the line never asks for what the ride cannot do, on any ground, and where that rider
// leapt the lights hang in the air along the arc. It goes on as long as it is followed; left behind, it is let go and
// begun again ahead of wherever the visitor now is.
//
// Nothing tells the visitor any of this: a slow brightening runs along the lights the way the line goes (still under
// reduced motion), and the lantern shows what they are for. One draw of POOL sprites; the rider takes a few hundredths of
// a millisecond a frame.
import * as THREE from 'three/webgpu';
import { Fn, float, vec3, uv, length, exp, smoothstep, instancedDynamicBufferAttribute } from 'three/tsl';
import { height, WIND } from './world.js';
import { createRide } from './ride.js';

export const LIGHTS = {
  gap: 7.5, run: 11, rest: 4,          // a light every gap m, run of them, then rest left out
  ahead: 190, begin: 16,               // the line is laid this far ahead; it begins this far off (m)
  up: 1.0, reach: 2.7, reachUp: 3.2,   // m over the feet; how near takes one (across, and in height)
  full: 36,                            // lights to a full lantern
  lost: 75, lostFor: 2.5,              // m from the nearest light, for so long (s): begun again
  fly: 0.55,                           // a taken light's way to the lantern (s)
  size: 1.15, minPx: 3.0,              // its glow's width (m), and never smaller than this on screen (pixels)
  core: [1.0, 0.86, 0.62], glow: [1.0, 0.5, 0.16], bright: 1.0,
  wind: 0.55,                          // how much of the line's way is the wind's (0..1), so that it crosses the crests
  weave: 1,                            // how much the line winds
  calls: null, fade: 1.6,
};
export const POOL = 64;

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const wrapPi = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export function createLights({ scene, reduced = false, opts = {}, seed = 1 }) {
  const K = { ...LIGHTS, ...opts };
  const posA = new THREE.InstancedBufferAttribute(new Float32Array(POOL * 3), 3);
  const datA = new THREE.InstancedBufferAttribute(new Float32Array(POOL * 2), 2);   // scale (m), brightness
  posA.setUsage(THREE.DynamicDrawUsage); datA.setUsage(THREE.DynamicDrawUsage);
  const P = instancedDynamicBufferAttribute(posA, 'vec3'), D = instancedDynamicBufferAttribute(datA, 'vec2');
  const mat = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  mat.positionNode = P; mat.scaleNode = D.x;
  mat.colorNode = Fn(() => {
    const r = length(uv().sub(0.5).mul(2.0)).toVar();
    const edge = float(1.0).sub(smoothstep(0.6, 1.0, r));
    const core = exp(r.mul(r).mul(-60.0)), halo = exp(r.mul(-5.2)).mul(edge);
    return vec3(...K.core).mul(core).mul(1.3).add(vec3(...K.glow).mul(halo).mul(0.75)).mul(D.y).mul(K.bright);
  })();
  mat.opacityNode = float(1.0);
  const sprite = new THREE.Sprite(mat);
  sprite.count = POOL; sprite.frustumCulled = false; sprite.renderOrder = 3; sprite.visible = false;
  scene.add(sprite);

  // the lights: { x, y, z, n (its place along the line, m), on, t (since laid), taken (since taken, or null), from }
  const ls = Array.from({ length: POOL }, () => ({ on: false, t: 0, taken: null }));
  let rng = (seed >>> 0) || 1, ph = 0;   // ph: where the weave of a line begins
  const rnd = () => { rng = (Math.imul(rng, 1103515245) + 12345) & 0x7fffffff; return rng / 0x7fffffff; };
  let G = null, ghost = null, laid = 0, dist = 0, count = 0, base = 0, from = 0, stuck = 0, lost = 0, fill = 0, fillShown = 0, gone = 0, show = 0, clock = 0, flare = 0;
  const evs = [];

  // the unseen rider, set going from (x, z) toward yaw
  function begin(x, z, yaw) {
    const w = Math.atan2(WIND[1], WIND[0]);
    from = yaw;
    base = wrapPi(yaw + wrapPi(w - yaw) * (Math.abs(wrapPi(w - yaw)) < 1.9 ? K.wind : 0));
    G = { x: x + Math.cos(yaw) * K.begin, z: z + Math.sin(yaw) * K.begin, yaw, vx: Math.cos(yaw) * 9, vz: Math.sin(yaw) * 9, sx: 0, sz: 0, speed: 0, sliding: 0, airborne: 0, airHeight: 0,
      airVy: 0, airMax: 0, sinceLand: 9, feetY: 0, distance: 0, slideDist: 0, exposure: 0, target: null };
    G.feetY = height(G.x, G.z);
    ghost = createRide(G, { reduced });
    laid = 0; dist = 0; count = 0; stuck = 0; lost = 0; ph = rnd() * 6.28;
    for (const l of ls) if (l.on && l.taken === null) l.gone = l.gone ?? 0;
  }
  function lay(x, y, z) {
    let best = null;
    for (const l of ls) { if (!l.on) { best = l; break; } if (l.taken === null && (!best || l.n < best.n)) best = l; }
    Object.assign(best, { on: true, x, y, z, n: dist, t: 0, taken: null, gone: undefined });
  }
  function go(steps) {
    const h = 1 / 60;
    for (let i = 0; i < steps; i++) {
      // (its first lights lie straight ahead, so that riding straight on finds them; then it bends to its own way)
      const e = clamp((dist - 25) / 55, 0, 1), a = from + e * e * (3 - 2 * e) * (wrapPi(base - from) + K.weave * (0.55 * Math.sin(dist / 62 + ph) + 0.3 * Math.sin(dist / 23 + 1.3)));
      const x0 = G.x, z0 = G.z;
      evs.length = 0; G.sinceLand += h;
      ghost.update(h, { glide: true, wish: [Math.cos(a), Math.sin(a)] }, evs);
      dist += Math.hypot(G.x - x0, G.z - z0);
      if (G.speed < 2.5) { if (++stuck > 40) { base += 1.4; stuck = 0; } } else stuck = Math.max(0, stuck - 1);
      if (dist - laid >= K.gap) {
        laid = dist; count++;
        if (count % (K.run + K.rest) < K.run) lay(G.x, G.feetY + K.up, G.z);
      }
    }
  }

  // one frame. ws: the walker's state; yaw: where the visitor looks; lamp: the lantern (world); quiet: the lights are put
  // out (an event is on). Returns { took, full }
  function update(dt, ws, yaw, lamp, camera, viewH, quiet) {
    const out = { took: 0, full: false };
    if (!(dt > 0)) return out;
    clock += dt;
    show += ((quiet ? 0 : 1) - show) * (1 - Math.exp(-dt / (quiet ? 0.5 : K.fade)));
    if (quiet) { if (show < 0.02) { for (const l of ls) l.on = false; G = null; } }
    else if (!G) begin(ws.x, ws.z, ws.speed > 1 ? Math.atan2(ws.vz + ws.sz, ws.vx + ws.sx) : yaw);
    let near = Infinity;
    if (G && !quiet) {
      for (const l of ls) if (l.on && l.taken === null && l.gone === undefined) near = Math.min(near, Math.hypot(l.x - ws.x, l.z - ws.z));
      if (near > K.lost) { lost += dt; if (lost > K.lostFor) begin(ws.x, ws.z, ws.speed > 1 ? Math.atan2(ws.vz + ws.sz, ws.vx + ws.sx) : yaw); } else lost = 0;
      if (Math.hypot(G.x - ws.x, G.z - ws.z) < K.ahead) go(14);
    }
    const cx = camera.position.x, cy = camera.position.y, cz = camera.position.z, px = (2 * Math.tan((camera.fov * Math.PI) / 360)) / Math.max(1, viewH);
    const feet = ws.ground + (ws.airHeight || 0), pa = posA.array, da = datA.array;
    let live = 0;
    for (let i = 0; i < POOL; i++) {
      const l = ls[i];
      if (l.on) {
        l.t += dt;
        if (l.taken === null) {
          if (!quiet && l.gone === undefined && Math.hypot(l.x - ws.x, l.z - ws.z) < K.reach && Math.abs(l.y - K.up - feet) < K.reachUp) { l.taken = 0; l.from = [l.x, l.y, l.z]; out.took++; }
          // passed and left behind, or on a line that was let go
          else if (l.gone === undefined && Math.hypot(l.x - ws.x, l.z - ws.z) > K.ahead + 60) l.gone = 0;
          if (l.gone !== undefined) { l.gone += dt; if (l.gone > 1.2) l.on = false; }
        } else {
          l.taken += dt;
          if (l.taken >= K.fly) { l.on = false; flare = 1; if (fill < K.full) { fill++; if (fill === K.full) out.full = true; } }
        }
      }
      if (!l.on) { pa[i * 3 + 1] = -1e4; da[i * 2] = 0.0001; da[i * 2 + 1] = 0; continue; }
      live++;
      let x = l.x, y = l.y, z = l.z, b = Math.min(1, l.t / 0.9), s = K.size;
      if (l.taken !== null) {
        const u = clamp(l.taken / K.fly, 0, 1), e = u * u * (3 - 2 * u);
        x = l.from[0] + (lamp.x - l.from[0]) * e; y = l.from[1] + (lamp.y - l.from[1]) * e + Math.sin(Math.PI * u) * 0.5; z = l.from[2] + (lamp.z - l.from[2]) * e;
        b = 1.5 - 0.5 * u; s = K.size * (1 - 0.55 * u);
      } else {
        if (!reduced) { b *= 0.62 + 0.55 * Math.pow(0.5 + 0.5 * Math.cos((l.n / 46 - clock * 0.55) * Math.PI * 2), 3); y += 0.07 * Math.sin(clock * 1.3 + l.n); }
        if (l.gone !== undefined) b *= Math.max(0, 1 - l.gone / 1.2);
      }
      const d = Math.hypot(x - cx, y - cy, z - cz), m = d * px * K.minPx * 9;   // (the core is about a ninth of the sprite)
      // held to minPx on screen; what it gains in size far off it gives up in brightness, down to a floor
      const w = Math.max(s, m); b *= Math.max(0.5, Math.pow(s / w, 0.5)) * clamp((d - 1.2) / 2.5, 0, 1);
      pa[i * 3] = x; pa[i * 3 + 1] = y; pa[i * 3 + 2] = z; da[i * 2] = w; da[i * 2 + 1] = b * (l.taken !== null ? 1 : show);
    }
    posA.needsUpdate = datA.needsUpdate = true;
    sprite.visible = live > 0;
    flare *= Math.exp(-dt / 0.35);
    fillShown += (fill / K.full - fillShown) * (1 - Math.exp(-dt / 0.5));
    return out;
  }
  return {
    update, sprite,
    // the lantern's extra light, 0..about 1.3: what it holds, and a flare as one arrives
    get glow() { return fillShown + 0.3 * flare; },
    need: K.full, get count() { return fill; }, get full() { return fill >= K.full; },
    spend() { fill = 0; },
    add(n) { fill = Math.min(K.full, fill + n); },
    clear() { for (const l of ls) l.on = false; G = null; },
    list: () => ls.filter((l) => l.on && l.taken === null && l.gone === undefined).map((l) => [l.x, l.y, l.z, l.n]).sort((a, b) => a[3] - b[3]),
    calls: K.calls,
  };
}
