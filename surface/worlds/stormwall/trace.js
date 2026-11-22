// Stormwall walk: the walker's trace on ice (playbook step 4). Where the Pilgrim walks, the snow remembers it
// for a while and the wind takes it back.
//
// What it is: a shallow trodden trail, seen by shading only (no vertex moves; world.height and the hem are
// untouched). At the follow camera's distance a print is about a dozen pixels, so it is drawn as soft, wide,
// low paired depressions with the hem's faint drag between them, never as crisp footprints: the ground's
// normal takes the trail's slope (after's low sun lights the far rims and leaves the near ones and the floors
// in shade; near's overcast hardly shows it except in the lantern's pool), and trodden snow is a little greyer
// and its sastrugi flatter (far: a slightly greyer, flatter line). On bare ice: only a faint dull scuff where the
// sheen is broken and small pale ticks where the staff strikes. Never on water or a bank's face (the ground's
// shader masks it: tsl-material.js, opts.trace).
//
// How it is stored: two half-float RGBA render targets (ping-pong, so it runs the same on WebGPU and WebGL2),
// N x N texels over `size` metres, a window that follows the walker (the engine centres it 10 m behind along
// the way of travel in third person, on the walker in first) and moves only in whole texels. Each texel:
//   R  relief, metres (a print's dent negative, the snow pushed up round it a little positive)
//   G  trodden, 0..1 (the snow's crust broken: greyer, its sastrugi flatter)
//   B  scuff, 0..1 (bare ice: the wet sheen broken by feet and hem)
//   A  staff tick, 0..1 (bare ice: a small pale mark)
// The cap: the window is the whole memory (2 x N^2 x 8 bytes, 26 MB at 1280^2); trail that falls out of it
// behind the walker (about 50 m back) is gone, faded out over its last 6 m. Cost does not grow with distance.
//
// How it ages: a wind clock (in e-folding times) runs at 1 / tau per second for the time on screen (near's
// strong wind fastest, after slowest); under reduced motion it runs by distance walked instead, so nothing
// changes while you stand. When the clock has gained heal.step, one pass blurs every texel toward its four
// neighbours (the dents' walls soften, a pair of prints becomes one soft groove) and decays it (the dents fill).
// A half float cannot hold a per-frame decay of a thousandth; a 2 % step it can. Stamps wait for a pass (at
// most stampWait s or `slots` of them); with nothing in the map and nothing queued, no pass runs at all.
//
// The r186 v-flip (look-test RESULTS.md): a target written by a full-screen quad at uv() and read at the same
// uv comes back upside down, on both backends; every read here and in the ground is at (u, 1 - v).

import * as THREE from 'three/webgpu';
import { heightD } from './world.js';
import { select, Fn, If, uniform, texture, uv, vec2, vec3, vec4, float, mx_noise_float, clamp, smoothstep, max, min, abs, dot, length, exp, mix, positionLocal, step } from 'three/tsl';

export const TRACE = {
  N: 1280,             // texels a side
  size: 80,            // metres a side (6.25 cm texels)
  edge: 0.08,          // the window fades out over this fraction of its width at each side
  slots: 8,            // stamps per pass
  stampWait: 0.12,     // a stamp waits at most this long for a pass (s)
  heal: { step: 0.02, blur: 0.5 },   // a heal pass per 0.02 of an e-folding; blur: how far a pass mixes toward the neighbours
  // e-folding time of the trail (s) per time of day: near's strong wind takes it fastest, after's still air slowest
  tau: { far: 40, near: 20, after: 70 },
  decay: [1.0, 0.7, 1.3, 2.2],       // per channel (relief, trodden, scuff, tick): the trodden tone outlives the relief a little
  walkRef: 1.6,        // reduced motion: metres walked that count as a second of wind
  // (trace2) the trail is a continuous shallow trough the hem sweeps, laid by the trace itself along the walker's path
  // (capsules every `step` m, overlapping): half width (m, before its wander), depth (m), the shoulders' height as a share
  // of the depth, how much stronger the downhill shoulder is per unit of slope
  trough: { half: 0.2, depth: 0.03, step: 0.25, shoulder: 0.25, downhill: 3.0, back: 0.3,
    // (trace3) its centre line wanders about the walker's path (m, over metres, fixed on the ground), and it takes only
    // where the snow is soft: the depth and shoulders scaled by patches of crust and drift (scale m) that leave gaps
    wander: 0.08, wanderScale: 3.5, softScale: [11, 3.7],
    // (polish1) the youngest trail is clearest: within `young[0]` m of the walker the soft-snow factor is no lower than
    // `youngFloor`, easing to its own value by `young[1]` m (the trail stamped with the floor is eased back as the walker
    // leaves it, so nothing is left deeper than it would have been)
    youngFloor: 0.6, young: [12, 20] },
  // the steps inside it: secondary, elongated along the heading, a small offset left and right, jittered (semi-axes m)
  print: { len: 0.15, wid: 0.06, depth: 0.022, side: 0.05, jitter: [0.05, 0.025, 0.15] },
  staff: { r: 0.05, depth: 0.005, tick: 0.09 },               // the staff's hole (barely: a row of holes read as dots) and its tick on bare ice
  idle: 9,             // e-foldings after the last stamp: the map is then cleared and the ground's branch turned off
  healMul: 1,          // (the engine's: an event's multiplier on the heal; none on Stormwall yet)
};

export function createTrace(renderer) {
  const { N, size } = TRACE;
  const texel = size / N;
  const mk = () => {
    const rt = new THREE.RenderTarget(N, N, { depthBuffer: false, generateMipmaps: false, type: THREE.HalfFloatType });
    rt.texture.type = THREE.HalfFloatType; rt.texture.format = THREE.RGBAFormat;
    rt.texture.minFilter = THREE.LinearFilter; rt.texture.magFilter = THREE.LinearFilter;
    rt.texture.wrapS = rt.texture.wrapT = THREE.ClampToEdgeWrapping;
    return rt;
  };
  const rts = [mk(), mk()];
  let cur = 0;
  const centre = [0, 0];
  const src = texture(rts[0].texture);    // read by the update pass (swapped)
  const read = texture(rts[0].texture);   // read by the ground (swapped)

  // ---- the update pass
  const uShift = uniform(new THREE.Vector2());   // (new centre - old centre) / size
  const uHeal = uniform(new THREE.Vector2());    // (e-foldings this pass, 1 if it heals)
  const uTC = uniform(new THREE.Vector2());      // world centre of the window being written (the trough's wander is fixed on the ground)
  const uWk = uniform(new THREE.Vector4());      // (polish1) the walker now (x, z) and at the last pass (z, w), m from the new centre
  const uWkOn = uniform(0);                      // 1 when the walker moved since the last pass (the young floor eases)
  const slotA = [], slotB = [], slotC = [];
  for (let i = 0; i < TRACE.slots; i++) {
    slotC.push(uniform(new THREE.Vector4()));  // trough: the ground's downhill slope (x, z)
    slotA.push(uniform(new THREE.Vector4()));  // foot: x, z (m from the new centre), dir x, dir z; segment: x0, z0, x1, z1
    slotB.push(uniform(new THREE.Vector4()));  // kind (0 none, 1 step, 3 staff, 4 groove, 5 trough), depth (m), half width (m), 0
  }
  const rd = (l) => src.sample(vec2(l.x, float(1.0).sub(l.y))).level(0);
  const segD = (p, a, b) => {
    const ab = b.sub(a);
    const t = clamp(dot(p.sub(a), ab).div(max(dot(ab, ab), 1e-6)), 0.0, 1.0);
    return length(p.sub(a.add(ab.mul(t))));
  };

  const update = new THREE.MeshBasicNodeMaterial({ depthWrite: false, depthTest: false });
  update.vertexNode = vec4(positionLocal.xy, 0.0, 1.0);
  update.fragmentNode = Fn(() => {
    const L = uv().toVar();
    const Lp = L.add(uShift).toVar();
    const inb = step(0.0, Lp.x).mul(step(Lp.x, 1.0)).mul(step(0.0, Lp.y)).mul(step(Lp.y, 1.0)).toVar();
    const c = rd(Lp).mul(inb).toVar();
    If(uHeal.y.greaterThan(0.5), () => {
      const e = 1 / N;
      const avg = rd(Lp.add(vec2(e, 0.0))).add(rd(Lp.sub(vec2(e, 0.0)))).add(rd(Lp.add(vec2(0.0, e)))).add(rd(Lp.sub(vec2(0.0, e)))).mul(0.25).mul(inb);
      const a = min(uHeal.x.mul(TRACE.heal.blur), 0.5);
      const k = TRACE.decay;
      c.assign(mix(c, avg, a).mul(vec4(exp(uHeal.x.mul(-k[0])), exp(uHeal.x.mul(-k[1])), exp(uHeal.x.mul(-k[2])), exp(uHeal.x.mul(-k[3])))));
    });
    const p = L.sub(0.5).mul(size).toVar();
    const PR = TRACE.print, TR = TRACE.trough;
    // (trace3) soft snow or crust at a ground point: patches some metres to tens of metres long, gaps where the crust held
    const softRaw = (w) => smoothstep(-0.35, 0.25, mx_noise_float(vec3(w.div(TR.softScale[0]), 13.7)).add(mx_noise_float(vec3(w.div(TR.softScale[1]), 17.9)).mul(0.45))).mul(0.8).add(0.2);
    // (polish1) the floor near the walker: the soft factor as stamped, by the texel's distance from a walker position
    const floorAt = (d) => float(TR.youngFloor).mul(float(1.0).sub(smoothstep(TR.young[0], TR.young[1], d)));
    const softAt = (w) => max(softRaw(w), floorAt(length(p.sub(uWk.xy))));
    // (polish1) the walker has moved: the trail already laid is eased from the floor it had to the one it has now
    // (the ratio telescopes over passes; only where the floor changes, and only where there is relief)
    If(uWkOn.greaterThan(0.5).and(abs(c.x).greaterThan(1e-5)), () => {
      const dn = length(p.sub(uWk.xy)), dp = length(p.sub(uWk.zw));
      If(min(dn, dp).lessThan(TR.young[1]), () => {
        const s0 = softRaw(uTC.add(p)).toVar();
        const r = max(s0, floorAt(dn)).div(max(s0, floorAt(dp)));
        c.assign(vec4(c.x.mul(r), c.y, c.z, c.w));
      });
    });
    for (let i = 0; i < TRACE.slots; i++) {
      const A = slotA[i], B = slotB[i], C = slotC[i];
      // a step: an elongated soft dip pressed into the trough's floor (added to what is there, so it deepens the floor
      // rather than cutting a hole of its own), no rim; jittered in place and turn by the caller
      If(B.x.greaterThan(0.5).and(B.x.lessThan(1.5)), () => {
        const q = p.sub(A.xy);
        const u = dot(q, A.zw), v = dot(q, vec2(A.w.negate(), A.z));
        If(abs(u).lessThan(0.4).and(abs(v).lessThan(0.25)), () => {
          const d = length(vec2(u.div(PR.len), v.div(PR.wid))).toVar();
          const dent = B.y.mul(float(1.0).sub(smoothstep(0.2, 1.3, d))).mul(smoothstep(-1.2, 0.2, u.div(PR.len)).mul(0.5).add(0.5)).mul(softAt(uTC.add(p)).mul(0.8).add(0.2));
          c.assign(vec4(max(c.x.sub(dent), -0.07), max(c.y, float(1.0).sub(smoothstep(0.8, 1.6, d))), max(c.z, float(1.0).sub(smoothstep(0.5, 1.3, d)).mul(0.75)), c.w));
        });
      });
      // the trough: a capsule along the path, its width and depth wandering with noise fixed on the ground (so overlapping
      // capsules agree), its floor taken to the deeper of old and new, soft shoulders of pushed-aside snow only on untouched
      // snow beside it, the downhill one stronger
      If(B.x.greaterThan(4.5), () => {
        const a = A.xy, ab = A.zw.sub(A.xy);
        const t = clamp(dot(p.sub(a), ab).div(max(dot(ab, ab), 1e-6)), 0.0, 1.0);
        const off = p.sub(a.add(ab.mul(t))).toVar();
        const dd = length(off).toVar();
        If(dd.lessThan(B.z.mul(2.6)), () => {
          const w = uTC.add(p).toVar();
          // (trace3) each edge wanders on its own: the side of the line this texel lies on picks its noise
          const sd = select(ab.x.mul(off.y).sub(ab.y.mul(off.x)).greaterThan(0.0), float(5.3), float(9.1));
          const Wd = B.z.mul(mx_noise_float(vec3(w.div(1.6), sd)).mul(0.3).add(mx_noise_float(vec3(w.div(0.4), sd.add(2.4))).mul(0.18)).add(1.0)).toVar();
          // (trace3) soft snow or crust: patches some metres to tens of metres long, with gaps where the crust held
          const soft = softAt(w).toVar();
          const D = B.y.mul(mx_noise_float(vec3(w.div(2.2), 11.3)).mul(0.35).add(1.0)).mul(soft).toVar();
          const fl = D.mul(float(1.0).sub(smoothstep(Wd.mul(0.3), Wd, dd))).negate();
          const asym = clamp(dot(off.div(max(dd, 1e-4)), C.xy).mul(TR.downhill).add(1.0), 0.4, 2.2);
          const sz = dd.sub(Wd.mul(1.2)).div(Wd.mul(0.35));
          const sh = D.mul(TR.shoulder).mul(asym).mul(exp(sz.mul(sz).negate()));
          const x = min(c.x, fl).toVar();
          x.assign(mix(x, max(x, sh), step(-0.0015, c.x).mul(smoothstep(Wd.mul(0.85), Wd.mul(1.05), dd))));
          const cover = float(1.0).sub(smoothstep(Wd.mul(1.7), Wd.mul(2.2), dd));
          const inT = float(1.0).sub(smoothstep(Wd.mul(0.75), Wd.mul(1.15), dd));
          c.assign(vec4(mix(c.x, x, cover), max(c.y, inT.mul(soft)), max(c.z, inT.mul(0.5)), c.w));
        });
      });
      // a landing's skid, a slide's groove: a shallow soft groove along a segment
      If(B.x.greaterThan(3.5).and(B.x.lessThan(4.5)), () => {
        const dd = segD(p, A.xy, A.zw).toVar();
        If(dd.lessThan(B.z.mul(2.2)), () => {
          const gr = B.y.mul(float(1.0).sub(smoothstep(B.z.mul(0.25), B.z.mul(1.4), dd))).negate();
          const cover = float(1.0).sub(smoothstep(B.z.mul(1.2), B.z.mul(2.0), dd));
          c.assign(vec4(mix(c.x, min(c.x, gr), cover), max(c.y, cover.mul(0.55)), max(c.z, cover.mul(0.45)), c.w));
        });
      });
      // the staff's foot: a small hole in snow, a small pale tick on bare ice
      If(B.x.greaterThan(2.5).and(B.x.lessThan(3.5)), () => {
        const dd = length(p.sub(A.xy)).toVar();
        If(dd.lessThan(0.25), () => {
          const ST = TRACE.staff;
          const hole = B.y.mul(float(1.0).sub(smoothstep(ST.r * 0.3, ST.r * 1.6, dd))).negate();
          const cover = float(1.0).sub(smoothstep(ST.r * 1.4, ST.r * 2.4, dd));
          c.assign(vec4(mix(c.x, min(c.x, hole), cover), max(c.y, cover.mul(0.5)), c.z, max(c.w, float(1.0).sub(smoothstep(ST.tick * 0.35, ST.tick, dd)))));
        });
      });
    }
    return c;
  })();
  const scene = new THREE.Scene();
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), update);
  quad.frustumCulled = false;
  scene.add(quad);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  // (the renderer's clear colour is put back: the frame's own is the world's)
  const clearAll = () => {
    const keep = renderer.getClearColor(new THREE.Color()), keepA = renderer.getClearAlpha();
    for (const rt of rts) { renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.clear(); }
    renderer.setRenderTarget(null);
    renderer.setClearColor(keep, keepA);
  };
  clearAll();

  // ---- the ground's view of it (tsl-material.js opts.trace): only while uOn (something has been stamped and
  // has not yet worn away), so a ground that has not been walked on is exactly as it was
  const uC = uniform(new THREE.Vector2());
  const uOn = uniform(0);
  const S = (l) => read.sample(vec2(l.x, float(1.0).sub(l.y))).level(0);
  let hooked = false;   // a ground reads the map (a walk started in third person); else nothing is stamped or run
  // xz: the ground point; fw: a pixel's footprint there (m). Every node it returns is a var assigned at the
  // level it is called from; inside the branch no derivative is taken (explicit-level fetches only)
  function hook({ xz, fw }) {
    hooked = true;
    const L = xz.sub(uC).div(size).add(0.5).toVar();
    const ed = TRACE.edge;
    const inWin = smoothstep(0.0, ed, L.x).mul(smoothstep(0.0, ed, float(1.0).sub(L.x)))
      .mul(smoothstep(0.0, ed, L.y)).mul(smoothstep(0.0, ed, float(1.0).sub(L.y))).mul(uOn).toVar();
    const grad = vec2(0.0).toVar();      // the trail's slope (m per m), already eased off with the pixel's size
    const v = vec4(0.0).toVar();         // relief (m), trodden, scuff, tick (window-faded)
    const hit = float(0.0).toVar();      // 1 where anything of the trail is here (the ground's own branches take it)
    If(inWin.greaterThan(0.0), () => {
      const c = S(L).toVar();
      v.assign(c.mul(inWin));
      // (most of the window holds nothing: one fetch there, the slope's four only where there is relief)
      If(abs(c.x).greaterThan(1e-4), () => {
        // the slope over at least a texel and half a pixel: no shimmer far off, and the fine detail goes with distance
        const e = max(1 / N, fw.mul(0.5 / size)).toVar();
        const gx = S(L.add(vec2(e, 0.0))).x.sub(S(L.sub(vec2(e, 0.0))).x);
        const gz = S(L.add(vec2(0.0, e))).x.sub(S(L.sub(vec2(0.0, e))).x);
        grad.assign(vec2(gx, gz).div(e.mul(2.0 * size)).mul(inWin));
        hit.assign(1.0);
      });
      hit.assign(max(hit, step(0.004, max(max(c.y, c.z), c.w))));
    });
    const live = hit.greaterThan(0.5);
    // how much light a dent holds back from a low light Ld (unit, world): three taps toward it, 4 to 20 cm out;
    // 1 lit, toward 0 shaded (never black: the sky still reaches in). The caller gives the ground's own slope
    // along the light (a face turned to a low sun is lit nearly to the floor of a dent)
    const shade = (Ld, gGround, k) => {
      const o = float(1.0).toVar();
      If(live.and(v.x.lessThan(-0.002)), () => {
        const hl = max(length(Ld.xz), 1e-3);
        const dir = Ld.xz.div(hl).toVar();
        const tanE = max(Ld.y.div(hl).sub(dot(gGround, dir)), 0.0).toVar();
        const occ = float(-1.0).toVar();
        for (const t of [0.04, 0.1, 0.2]) occ.assign(max(occ, S(L.add(dir.mul(t / size))).x.mul(inWin).sub(v.x).sub(tanE.mul(t))));
        o.assign(float(1.0).sub(smoothstep(-0.001, 0.008, occ).mul(k)));
      });
      return o;
    };
    return { grad, relief: v.x, trodden: v.y, scuff: v.z, tick: v.w, live, shade };
  }

  const queue = [];
  let initialised = false, passes = 0, wait = 0;
  const stats = { heals: 0, healed: 0, shifts: 0, stamps: 0, maxShift: 0 };
  let pend = 0;            // e-foldings gained by the wind clock and not yet applied
  let since = Infinity;    // e-foldings since the last stamp (the map is idle and cleared past TRACE.idle)
  let lastWalked = null;
  let lastT = null;        // (trace2) where the last trough capsule ended
  let lastWk = null;       // (polish1) the walker at the last pass
  // (trace3) a smooth value noise in -1..1 on the ground (for the trough's wander)
  const h2 = (i, j) => { const v = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return (v - Math.floor(v)) * 2 - 1; };
  const vnoise2 = (x, z) => { const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j, sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
    return (h2(i, j) * (1 - sx) + h2(i + 1, j) * sx) * (1 - sz) + (h2(i, j + 1) * (1 - sx) + h2(i + 1, j + 1) * sx) * sz; };
  const hash = (x, z, k) => { const v = Math.sin(x * 127.1 + z * 311.7 + k * 74.7) * 43758.5453; return v - Math.floor(v); };
  const snap = (x) => Math.round(x / texel) * texel;

  // one frame: move the window to (wx, wz), heal, stamp. info (engine, optional): { time, reduced, walked }.
  // Returns true if a pass ran
  function update_(dt, wx, wz, healOn = true, force = false, info = null) {
    if (!hooked) { queue.length = 0; return false; }
    const nx = snap(wx), nz = snap(wz);
    if (!initialised) { centre[0] = nx; centre[1] = nz; initialised = true; }
    const shx = (nx - centre[0]) / size, shz = (nz - centre[1]) / size;
    // the wind clock
    const tau = (info && TRACE.tau[info.time]) || TRACE.tau.near;
    let dW = 0;
    if (info && info.reduced) { if (lastWalked !== null) dW = Math.max(0, info.walked - lastWalked) / (TRACE.walkRef * tau); }
    else dW = dt / tau;
    if (info) lastWalked = info.walked;
    // (trace2) the trough along the walker's path, a capsule every TR.step m, a little behind the walker (the hem's
    // place); a jump (a new pose) starts it afresh
    if (info && info.x !== undefined) {
      const TR = TRACE.trough;
      if (!lastT || Math.hypot(info.x - lastT[0], info.z - lastT[1]) > 1.5) lastT = [info.x, info.z];
      else if (Math.hypot(info.x - lastT[0], info.z - lastT[1]) > TR.step && !info.airborne) {
        const dx = info.x - lastT[0], dz = info.z - lastT[1], L = Math.hypot(dx, dz);
        const x1 = info.x - (dx / L) * TR.back, z1 = info.z - (dz / L) * TR.back, x0 = lastT[0] - (dx / L) * TR.back, z0 = lastT[1] - (dz / L) * TR.back;
        const g = heightD((x0 + x1) / 2, (z0 + z1) / 2);
        // (trace3) the centre line's wander, across the way of travel, from a smooth noise of the ground point
        const wv = (x, z) => TR.wander * vnoise2(x / TR.wanderScale, z / TR.wanderScale);
        const px = -dz / L, pz = dx / L, w0 = wv(x0, z0), w1 = wv(x1, z1);
        queue.push({ type: 'trough', x0: x0 + px * w0, z0: z0 + pz * w0, x1: x1 + px * w1, z1: z1 + pz * w1, gx: -g[1], gz: -g[2] });
        if (queue.length > 64) queue.splice(0, queue.length - 64);
        lastT = [info.x, info.z];
      }
    }
    dW *= TRACE.healMul;
    const on = uOn.value > 0.5;
    if (healOn && on) { pend += dW; since += dW; }
    if (on && since > TRACE.idle && queue.length === 0) { clearAll(); uOn.value = 0; pend = 0; }
    const heal = healOn && uOn.value > 0.5 && pend >= TRACE.heal.step;
    if (queue.length) wait += dt;
    const stampNow = queue.length >= TRACE.slots || (queue.length > 0 && (wait >= TRACE.stampWait || dt === 0));
    const moved = shx !== 0 || shz !== 0;
    // (the window only matters while something is in it: an empty map is moved without a pass)
    if (!moved && !heal && !stampNow && !force) return false;
    if (moved && uOn.value < 0.5 && !queue.length && !force) { centre[0] = nx; centre[1] = nz; uC.value.set(nx, nz); return false; }
    uShift.value.set(shx, shz);
    uHeal.value.set(heal ? pend : 0, heal ? 1 : 0);
    if (heal) { stats.heals++; stats.healed += pend; pend = 0; }
    if (moved) { stats.shifts++; stats.maxShift = Math.max(stats.maxShift, Math.abs(shx) * N, Math.abs(shz) * N); }
    for (let i = 0; i < TRACE.slots; i++) {
      const e = stampNow ? queue.shift() : null;
      if (!e) { slotB[i].value.set(0, 0, 0, 0); continue; }
      if (e.type === 'trough') {
        slotA[i].value.set(e.x0 - nx, e.z0 - nz, e.x1 - nx, e.z1 - nz);
        slotB[i].value.set(5, TRACE.trough.depth, TRACE.trough.half, 0);
        slotC[i].value.set(e.gx, e.gz, 0, 0);
      } else if (e.type === 'foot') {
        // (trace2) pulled in toward the trough's line (a small offset left and right, not two columns), jittered along,
        // across and in turn by a hash of where it fell (the same walk lays the same steps)
        const PR = TRACE.print, s = e.side || 1, J = PR.jitter, h1 = hash(e.x, e.z, 1) - 0.5, h2 = hash(e.x, e.z, 2) - 0.5, h3 = hash(e.x, e.z, 3) - 0.5;
        const px = -e.dirZ, pz = e.dirX, pull = 0.11 - PR.side;
        const fx = e.x - px * s * pull + e.dirX * h1 * 2 * J[0] + px * h2 * 2 * J[1], fz = e.z - pz * s * pull + e.dirZ * h1 * 2 * J[0] + pz * h2 * 2 * J[1];
        const an = h3 * 2 * J[2], ca = Math.cos(an), sa = Math.sin(an);
        slotA[i].value.set(fx - nx, fz - nz, e.dirX * ca - e.dirZ * sa, e.dirX * sa + e.dirZ * ca);
        slotB[i].value.set(1, PR.depth * (0.75 + 0.5 * hash(e.x, e.z, 4)) * (1 + 0.25 * (e.run || 0)), 0, 0);
      } else {
        const len = Math.hypot(e.x1 - e.x0, e.z1 - e.z0), w = e.width || 0.05;
        // the engine's slide stamps, by what made them: the staff's foot (a point), the hem's drag (shallow), a
        // landing's skid or a slide's groove (wider, deeper; no more than 4 cm)
        const kind = len < 1e-4 && w < 0.06 ? 3 : (e.depth ?? 0) < 0.015 ? 2 : 4;
        // (trace2: the Pilgrim's hem drag is the trough now, laid above; its own stamps are dropped)
        if (kind === 2) { slotB[i].value.set(0, 0, 0, 0); continue; }
        slotA[i].value.set(e.x0 - nx, e.z0 - nz, e.x1 - nx, e.z1 - nz);
        if (kind === 3) slotB[i].value.set(3, TRACE.staff.depth, TRACE.staff.r, 0);
        else slotB[i].value.set(4, Math.min(0.04, e.depth || 0.02), Math.max(0.08, w * 0.6), 0);
      }
      uOn.value = 1; since = 0; stats.stamps++;
    }
    if (stampNow) wait = 0;
    uTC.value.set(nx, nz);
    // (polish1) the walker now and at the last pass (the young floor); without a walker position, the floor at the centre
    const wkx = info && info.x !== undefined ? info.x : wx, wkz = info && info.x !== undefined ? info.z : wz;
    const pw = lastWk || [wkx, wkz];
    uWk.value.set(wkx - nx, wkz - nz, pw[0] - nx, pw[1] - nz);
    uWkOn.value = pw[0] !== wkx || pw[1] !== wkz ? 1 : 0;
    lastWk = [wkx, wkz];
    src.value = rts[cur].texture;
    const dst = 1 - cur;
    renderer.setRenderTarget(rts[dst]); renderer.render(scene, cam); renderer.setRenderTarget(null);
    cur = dst; centre[0] = nx; centre[1] = nz;
    read.value = rts[cur].texture;
    uC.value.set(nx, nz);
    passes++;
    return true;
  }

  return {
    hook, update: update_, uC, uOn, scarDisp: null,
    // (a long queue is cut from the front: a walker held far off for a while drops the oldest stamps)
    stamp(e) { queue.push(e); if (queue.length > 64) queue.splice(0, queue.length - 64); },
    get centre() { return [...centre]; },
    get passes() { return passes; },
    get queued() { return queue.length; },
    get on() { return uOn.value > 0.5; },
    get stats() { return { ...stats, pend, since }; },
    target() { return rts[cur]; },
    texel,
    clear: () => { clearAll(); initialised = false; lastWk = null; queue.length = 0; uOn.value = 0; pend = 0; since = Infinity; wait = 0; },
    dispose() { for (const rt of rts) rt.dispose(); update.dispose(); quad.geometry.dispose(); },
  };
}
