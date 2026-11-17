// Stormwall look test: the ground, the water, the sky with the wall, the sparks and the buds as TSL
// node materials for WebGPURenderer (WebGPU, or WebGL2 with forceWebGL). The ground formula is
// height.js line for line, in the same order:
//   hash2 -> vnoise -> vnoiseD -> base -> ledge -> ground -> crackFamily -> cracks -> river
// then the light: skyBase -> billows -> wallHit -> wall -> skyColor -> fogAmount -> lightOn -> finish.
// Every TSL name used here was checked against surface/vendor/three-r186/three.tsl.js.
//
// The wall is a closed form, like the Dust Sea storm's slab: a plane standing (or leaning) on its foot
// line kilometres off, hit by each view ray in one division, shaded at the hit by billows baked once
// into a tiling texture (four fetches), a paler torn lip, rain curtains under it, light deep inside
// it (soft sheets, brightest in the creases between billows), and its own haze. The water is a flat
// mirror at a level per tread: the same sky and wall function, evaluated along the reflected ray.
// Nothing marches.

import * as THREE from 'three/webgpu';
import {
  Fn, If, select, uint, int, float, vec2, vec3, vec4, uniform, varying,
  floor, mix, smoothstep, clamp, max, min, pow, exp, sqrt, acos, normalize, dot, reflect,
  length, abs, step, fwidth, positionLocal, positionWorld, cameraPosition, uv, screenCoordinate,
  texture, instancedBufferAttribute, normalWorld,
} from 'three/tsl';
import { G, GRID, DEG, UNIFORM_TYPES } from './params.js';

const CX = Math.cos(G.crackDeg * DEG), CZ = Math.sin(G.crackDeg * DEG);
// a riser is at least this share of its distance from the eye wide (about four grid cells), in the
// mesh and in the shading alike, so a far riser never draws a sawtooth across the polar grid
const RISER_R = 0.025;
// wind ripples on the pools: a few long-crested trains (angle, wavelength m, slope)
const RIPS = [[0.30, 0.47, 0.020], [1.05, 0.71, 0.018], [-0.35, 1.13, 0.016], [0.72, 1.9, 0.013], [-0.9, 3.3, 0.010]];

// ---------------------------------------------------------------- the billow cells, baked once
// One octave of domes (a jittered hemisphere per cell, joined by a narrow smooth maximum) in a
// tiling texture: height, slope x, slope y. The Dust Sea storm's method (storm.js), its own copy.
const DOME = { N: 512, cells: 8, crease: 0.12 };
let domeTex = null;
function bakeDomes() {
  if (domeTex) return domeTex;
  const { N, cells: C, crease: cr } = DOME;
  const half = THREE.DataUtils.toHalfFloat;
  const data = new Uint16Array(N * N * 4);
  const hash = (ix, iy) => {
    let h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263)) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
    h = (h ^ (h >>> 16)) >>> 0;
    return (h >>> 8) / 16777216;
  };
  const cell = new Float32Array(C * C * 3);
  for (let y = 0; y < C; y++) for (let x = 0; x < C; x++) {
    const o = (y * C + x) * 3;
    cell[o] = (hash(x, y) - 0.5) * 0.6; cell[o + 1] = (hash(x + 57, y) - 0.5) * 0.6; cell[o + 2] = hash(x, y + 113) * 0.25 + 0.8;   // the shader floors the field, so a gap between cells never reads as a dark hole
  }
  for (let ty = 0; ty < N; ty++) {
    const py = ((ty + 0.5) / N) * C, iy = Math.floor(py);
    for (let tx = 0; tx < N; tx++) {
      const px = ((tx + 0.5) / N) * C, ix = Math.floor(px);
      let best = 0, gx = 0, gy = 0;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const o = ((((iy + j) % C) + C) % C * C + (((ix + i) % C) + C) % C) * 3;
        const dx = px - (ix + i + 0.5 + cell[o]), dy = py - (iy + j + 0.5 + cell[o + 1]), r = cell[o + 2];
        const h = Math.sqrt(Math.max(r * r - dx * dx - dy * dy, 0));
        const m = Math.min(1, Math.max(0, ((h - best) / cr) * 0.5 + 0.5)), hh = Math.max(h, 0.2);
        gx += (-dx / hh - gx) * m; gy += (-dy / hh - gy) * m;
        best = best + (h - best) * m + m * (1 - m) * cr;
      }
      const q = (ty * N + tx) * 4;
      data[q] = half(best); data[q + 1] = half(gx); data[q + 2] = half(gy); data[q + 3] = 0;
    }
  }
  domeTex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat, THREE.HalfFloatType);
  domeTex.wrapS = domeTex.wrapT = THREE.RepeatWrapping;
  domeTex.minFilter = domeTex.magFilter = THREE.LinearFilter;
  domeTex.generateMipmaps = false;
  domeTex.needsUpdate = true;
  return domeTex;
}

export function createTslMaterials(values) {
  // ---------------------------------------------------------------- uniforms
  const U = {};
  for (const [k, t] of Object.entries(UNIFORM_TYPES)) {
    const v = values[k];
    U[k] = uniform(t === 'float' ? v : t === 'vec2' ? new THREE.Vector2(...v) : t === 'vec3' ? new THREE.Vector3(...v) : new THREE.Vector4(...v));
  }
  const uGridOrigin = uniform(new THREE.Vector2());
  const uProbeO = uniform(new THREE.Vector2());
  const domes = bakeDomes();

  // ---------------------------------------------------------------- ground formula
  const hash2 = Fn(([ix, iy]) => {
    const h = uint(ix).mul(uint(374761393)).add(uint(iy).mul(uint(668265263))).toVar();
    h.assign(h.bitXor(h.shiftRight(uint(13))).mul(uint(1274126177)));
    h.assign(h.bitXor(h.shiftRight(uint(16))));
    return float(h.shiftRight(uint(8))).div(16777216.0);
  }).setLayout({ name: 'hash2', type: 'float', inputs: [{ name: 'ix', type: 'int' }, { name: 'iy', type: 'int' }] });

  const vnoise = Fn(([p]) => {
    const i = floor(p).toVar();
    const fr = p.sub(i).toVar();
    const u = fr.mul(fr).mul(fr.mul(-2.0).add(3.0)).toVar();
    const ix = int(i.x).toVar(), iy = int(i.y).toVar();
    const a = hash2(ix, iy), b = hash2(ix.add(int(1)), iy);
    const c = hash2(ix, iy.add(int(1))), d = hash2(ix.add(int(1)), iy.add(int(1)));
    const ab = mix(a, b, u.x).toVar(), cd = mix(c, d, u.x).toVar();
    return mix(ab, cd, u.y).mul(2.0).sub(1.0);
  }).setLayout({ name: 'vnoise', type: 'float', inputs: [{ name: 'p', type: 'vec2' }] });

  const vnoiseD = Fn(([p]) => {
    const i = floor(p).toVar();
    const fr = p.sub(i).toVar();
    const u = fr.mul(fr).mul(fr.mul(-2.0).add(3.0)).toVar();
    const du = fr.mul(float(1.0).sub(fr)).mul(6.0).toVar();
    const ix = int(i.x).toVar(), iy = int(i.y).toVar();
    const a = hash2(ix, iy).toVar(), b = hash2(ix.add(int(1)), iy).toVar();
    const c = hash2(ix, iy.add(int(1))).toVar(), d = hash2(ix.add(int(1)), iy.add(int(1))).toVar();
    const ab = mix(a, b, u.x).toVar(), cd = mix(c, d, u.x).toVar();
    const ba = b.sub(a).toVar();
    return vec3(
      mix(ab, cd, u.y).mul(2.0).sub(1.0),
      du.x.mul(ba.add(d.sub(c).sub(ba).mul(u.y))).mul(2.0),
      du.y.mul(cd.sub(ab)).mul(2.0));
  }).setLayout({ name: 'vnoiseD', type: 'vec3', inputs: [{ name: 'p', type: 'vec2' }] });

  const base = Fn(([p]) => {
    const acc = vec3(0.0).toVar();
    for (let i = 0; i < G.baseF.length; i++) {
      const f = G.baseF[i], o = G.baseO[i], A = G.baseA[i];
      const n = vnoiseD(p.mul(f).add(vec2(o, -o))).toVar();
      acc.addAssign(vec3(n.x.mul(A), n.yz.mul(A * f)));
    }
    return acc;
  }).setLayout({ name: 'swBase', type: 'vec3', inputs: [{ name: 'p', type: 'vec2' }] });

  const LG = G.ledge;
  const ledge = Fn(([p]) => {
    const d = length(p.sub(vec2(LG.x, LG.z)))
      .add(vnoise(p.mul(LG.warpF).add(vec2(4.1, -2.7))).mul(LG.warpA))
      .add(vnoise(p.mul(LG.warpF * 3.3).add(vec2(-8.2, 1.9))).mul(LG.warpA * 0.35));
    const t = clamp(float(LG.r + LG.edge).sub(d).div(2 * LG.edge), 0.0, 1.0).toVar();
    return t.mul(t).mul(float(3.0).sub(t.mul(2.0))).mul(LG.h);
  }).setLayout({ name: 'swLedge', type: 'float', inputs: [{ name: 'p', type: 'vec2' }] });

  // vec3(height, water level here, tread index)
  const ground = Fn(([p, wl, rw]) => {
    const b = base(p).toVar();
    const tw = vnoiseD(p.mul(G.treadWarpF).add(vec2(9.3, 2.6))).toVar();
    const bb = b.x.add(tw.x.mul(G.treadWarpA));
    const t = bb.div(G.step).toVar();
    const k = floor(t).toVar();
    const f = t.sub(k);
    const g = length(b.yz.add(tw.yz.mul(G.treadWarpA * G.treadWarpF))).add(1e-4);
    const rf = clamp(g.mul(rw).div(G.step), 0.004, 0.6).toVar();
    const u = clamp(f.sub(float(1.0).sub(rf)).div(rf), 0.0, 1.0).toVar();
    const rise = u.mul(u).mul(float(3.0).sub(u.mul(2.0)));
    const micro = vnoise(p.mul(G.microF[0]).add(vec2(-3.7, 5.1))).mul(G.microA[0])
      .add(vnoise(p.mul(G.microF[1]).add(vec2(7.7, -1.3))).mul(G.microA[1]));
    const lg = float(0.0).toVar();
    If(length(p.sub(vec2(LG.x, LG.z))).lessThan(LG.r + LG.edge + LG.warpA * 1.35 + 0.5), () => { lg.assign(ledge(p)); });
    const h = k.add(rise).mul(G.step).add(micro).add(lg);
    const W = select(lg.greaterThan(0.02), float(-1e4), k.mul(G.step).add(wl));
    return vec3(h, W, k);
  }).setLayout({ name: 'swGround', type: 'vec3', inputs: [{ name: 'p', type: 'vec2' }, { name: 'wl', type: 'float' }, { name: 'rw', type: 'float' }] });

  const crackFamily = (p, F) => {
    const a = dot(p, vec2(CX, CZ)).toVar(), c0 = dot(p, vec2(-CZ, CX)).toVar();
    const c = c0.add(vnoise(vec2(a.div(F.warpL).add(5.5), c0.div(F.warpL).sub(2.5))).mul(F.warp));
    const nd = vnoiseD(vec2(a.div(F.along).add(F.seed), c.div(F.across).add(F.seed * 1.7))).toVar();
    const gm = max(length(vec2(nd.y.div(F.along), nd.z.div(F.across))), 1e-3);
    return abs(nd.x).div(gm);
  };

  // the river of sparks (height.js river), 0..1
  const river = (p) => {
    const d = p.sub(U.uRiverO).toVar();
    const a = dot(d, U.uRiverD).toVar();
    const lat = dot(d, vec2(U.uRiverD.y.negate(), U.uRiverD.x));
    const c = sinF(a.div(U.uRiverA.y).add(U.uRiverA.z)).mul(U.uRiverA.x)
      .add(sinF(a.div(U.uRiverA.y.mul(0.37)).add(1.3)).mul(U.uRiverA.x.mul(0.4)));
    const w = U.uRiverA.w.mul(max(a, 0.0).div(U.uRiverB.x).add(1.0));
    const q = lat.sub(c).div(w);
    return exp(q.mul(q).negate());
  };
  function sinF(x) { return x.sin(); }

  // ---------------------------------------------------------------- sky and wall
  const skyBase = (rd) => {
    const y = max(rd.y, 0.0);
    const gy = float(1.0).sub(exp(y.mul(-7.0))).toVar();
    const hz = rd.xz.div(max(length(rd.xz), 1e-4));
    const band = pow(max(dot(hz, U.uBandDir), 0.0), U.uBandK.x).mul(exp(y.mul(U.uBandK.y).negate()));
    const col = mix(mix(U.uHorizon, U.uBand, band), U.uZenith, gy).toVar();
    const ang = acos(clamp(dot(rd, U.uGlowDir), -1.0, 1.0));
    col.addAssign(U.uGlowCol.mul(U.uGlowW.x.mul(exp(ang.negate().div(U.uGlowW.z))).add(U.uGlowW.y.mul(exp(ang.negate().div(U.uGlowW.w))))));
    return col;
  };

  // vec4(distance, s along the wall, height up it, 1 when the ray meets it)
  const wallHit = (rd) => {
    const den = dot(rd.xz, U.uWallN).add(rd.y.mul(U.uWallGeo.y)).toVar();
    const ok = step(1e-4, den);
    const t = U.uWallGeo.x.div(max(den, 1e-4)).toVar();
    return vec4(t, t.mul(dot(rd.xz, U.uWallT)), t.mul(rd.y), ok);
  };

  // cauliflower billows, four octaves from the baked cells, each turned against the last.
  // vec4(B about 0..1, slope along, slope up, the two largest octaves alone)
  const BROT = [0.5, 1.33, 2.21, 3.12], BOFF = [[0, 0], [5.2, 1.3], [1.7, 8.9], [8.3, 2.8]];
  const BAMP = [1, 0.5, 0.22, 0.09], BSUM = BAMP.reduce((a, b) => a + b, 0);
  const billows = (S, Y) => {
    const acc = vec4(0.0).toVar();
    const ks = [U.uBillow.x, U.uBillow.y, U.uBillow.z, U.uBillow.w];
    for (let i = 0; i < 4; i++) {
      const c = Math.cos(BROT[i]), sn = Math.sin(BROT[i]), A = BAMP[i] / BSUM, k = ks[i];
      const p = vec2(S.mul(c).sub(Y.mul(sn)).mul(k).add(BOFF[i][0]), S.mul(sn).add(Y.mul(c)).mul(k).add(BOFF[i][1]));
      const n = texture(domes, p.div(DOME.cells)).level(0).xyz.toVar();
      n.x.assign(max(n.x, 0.32));
      acc.addAssign(vec4(n.x.mul(A), n.y.mul(c).add(n.z.mul(sn)).mul(A), n.z.mul(c).sub(n.y.mul(sn)).mul(A), i < 2 ? n.x.mul(A) : float(0.0)));
    }
    return acc;
  };

  // The wall: colour and cover for a view direction. sky is the open sky behind it in that direction
  // (its haze is the sky's own colour). detail false: no billows (the haze of the ground, the wet
  // stone's blurred reflection).
  const wall = (rd, sky, detail) => {
    const w = wallHit(rd).toVar();
    const t = w.x, S = w.y.toVar(), Y = w.z.toVar();
    const B = vec4(0.5, 0.0, 0.0, 0.4).toVar();
    if (detail) {
      If(w.w.greaterThan(0.5).and(Y.greaterThan(-50.0)), () => { B.assign(billows(S, Y.mul(1.25))); });
    }
    const half = U.uWallGeo.w, soft = U.uWallShape.w;
    // (without detail, for the haze over the ground and the wet stone's blurred reflection, the
    // noises that only break up the wall's outline and tiers are left out)
    const nz = (f, c) => (detail ? f() : float(c));
    const Ht = nz(() => vnoise(vec2(S.div(9000.0), 3.1)).mul(0.10).add(vnoise(vec2(S.div(3300.0), 7.3)).mul(0.05)), 0.0).add(1.0)
      .mul(U.uWallGeo.z).mul(smoothstep(half.mul(1.1), half.mul(0.5), abs(S)).mul(0.4).add(0.6)).toVar();
    const e = Ht.sub(Y).add(B.w.sub(0.4).mul(soft).mul(1.4)).toVar();          // metres under the top
    const top = smoothstep(0.0, soft, e.add(B.x.sub(0.5).mul(soft).mul(0.8)));
    const ends = smoothstep(half, half.mul(0.72), abs(S).add(B.w.sub(0.4).mul(half).mul(0.3)));
    const a = top.mul(ends).mul(w.w).mul(step(-50.0, Y)).toVar();
    // the light on its billows: the sky above lights the lobes' tops, the key light from the open side
    // catches the upper wall, the base stays near black; long tiers run across it
    const N = normalize(vec3(B.y.mul(U.uWallHaze.w.negate()), B.z.mul(U.uWallHaze.w.negate()).add(exp(max(e, 0.0).negate().div(soft.mul(0.7))).mul(1.2)), 1.0)).toVar();
    const Lw = vec3(dot(U.uKeyDir.xz, U.uWallT), U.uKeyDir.y, dot(U.uKeyDir.xz, U.uWallN).negate());
    const diff = max(dot(N, Lw).add(0.25).div(1.25), 0.0).toVar();
    const skyD = clamp(N.y.mul(0.7).add(0.4), 0.0, 1.0).toVar();
    const occ = smoothstep(0.3, 0.9, B.x).mul(0.5).add(0.5).toVar();
    const up = smoothstep(0.0, Ht, Y).toVar();
    const tier = nz(() => vnoise(vec2(S.div(7000.0), Y.div(900.0).add(vnoise(vec2(S.div(2600.0), 2.0)).mul(0.7)))).mul(0.5).add(0.5), 0.5).toVar();
    const col = U.uWallCol.mul(skyD.mul(skyD).mul(1.4).add(0.12)).mul(up.add(0.4)).add(U.uWallLit.mul(diff).mul(pow(up, 1.4)))
      .mul(occ).mul(tier.mul(0.3).add(0.85)).toVar();
    // the body ends in a torn lower edge; just above it the paler lip that leads it, below it the rain
    const shelfY = nz(() => vnoise(vec2(S.div(2600.0), 1.7)).mul(0.22), 0.0).add(1.0).mul(U.uWallShape.x).toVar();
    const th = U.uWallShape.y;
    const E = shelfY.sub(nz(() => vnoise(vec2(S.div(4000.0), 5.0)), 0.0).mul(th).mul(0.6)).sub(B.x.sub(0.5).mul(th).mul(0.3)).toVar();
    const body = smoothstep(E.sub(th.mul(1.1)), E.add(th.mul(0.5)), Y).toVar();
    // the fringe is torn: pale patches along the lower edge, not a band
    const rag = smoothstep(0.35, 0.9, B.x).mul(0.6).add(0.4);
    const lip = smoothstep(E.sub(th.mul(0.6)), E.add(th.mul(0.35)), Y).mul(exp(max(Y.sub(E).sub(th.mul(0.35)), 0.0).negate().div(th.mul(1.6)))).mul(rag).toVar();
    col.assign(mix(col, U.uFringe.mul(B.x.mul(0.5).add(0.6)).mul(diff.mul(0.4).add(0.6)), lip.mul(0.85)));
    const below = float(1.0).sub(body).toVar();
    // curtains: broad slanted shafts, faint against each other, darkest where the rain is heaviest
    const sl = S.add(Y.mul(0.22));
    const shafts = nz(() => vnoise(vec2(sl.div(900.0), 11.0)).mul(0.65).add(vnoise(vec2(sl.div(260.0), 4.0)).mul(0.35)).mul(0.5).add(0.5), 0.5).toVar();
    // the rain is dark under the body and greys out toward the ground, in shafts
    const fall = smoothstep(E, E.mul(0.15), Y).toVar();
    const rain = mix(col.mul(0.85), sky.mul(0.42), smoothstep(0.2, 0.9, shafts).mul(0.55).add(0.1).mul(fall));
    col.assign(mix(col, rain, below.mul(U.uWallShape.z)));
    // light deep inside: soft sheets, seen through the thin places between billows (the lobes in
    // front stay dark against it); in the rain under the lip it is scattered evenly
    const g = float(0.0).toVar();
    for (const s of [U.uSheet0, U.uSheet1, U.uSheet2, U.uSheet3, U.uSheet4, U.uSheet5]) {
      const dS = S.sub(s.x), dY = Y.sub(s.y);
      g.addAssign(exp(dS.mul(dS).add(dY.mul(dY)).div(s.z.mul(s.z)).negate()).mul(s.w));
    }
    const crease = float(1.0).sub(B.x).toVar();
    const transm = mix(pow(crease, 2.0).mul(1.3).add(0.12), float(0.55), below);
    const inner = U.uSheetCol.mul(g).mul(transm).toVar();
    // its own haze: distance, and thicker low down where the rain is
    const hzD = float(1.0).sub(exp(t.mul(U.uWallHaze.x).negate()));
    const hzL = exp(max(Y, 0.0).negate().div(U.uWallHaze.z)).mul(U.uWallHaze.y);
    const hz = float(1.0).sub(float(1.0).sub(hzD).mul(float(1.0).sub(hzL))).toVar();
    const out = mix(col, sky, hz).add(inner.mul(float(1.0).sub(hz.mul(0.6))));
    return vec4(out, a);
  };

  const skyColor = (rd, detail) => {
    const sky = skyBase(rd).toVar();
    const wl = wall(rd, sky, detail).toVar();
    return mix(sky, wl.xyz, wl.w);
  };

  // distance haze, thicker toward the wall; ground beyond the wall's foot is inside it
  const fogAmount = (rd, dist) => {
    const hz = rd.xz.div(max(length(rd.xz), 1e-4)).toVar();
    const side = smoothstep(0.2, 0.95, dot(hz, U.uWallN));
    const f = float(1.0).sub(exp(dist.mul(U.uFog.x.add(U.uFog.y.mul(side))).negate())).toVar();
    const foot = U.uWallGeo.x.div(max(dot(hz, U.uWallN), 1e-3));
    return max(f, smoothstep(foot.mul(0.55), foot.mul(0.92), dist));
  };
  const fogColor = (rd) => skyColor(normalize(vec3(rd.x, 0.004, rd.z)), false);

  // light on a surface of albedo alb and normal n: the sky, the key, the wall's inner light
  const lightOn = (alb, n) => {
    const amb = mix(U.uAmbGround, U.uAmbSky, n.y.mul(0.5).add(0.5));
    const key = U.uKeyCol.mul(max(dot(n, U.uKeyDir), 0.0));
    const wg = U.uWallGlow.mul(max(dot(n, U.uWallLDir).add(0.25), 0.0).div(1.25));
    return alb.mul(amb.add(key).add(wg));
  };

  const aces = Fn(([x]) => {
    return clamp(x.mul(x.mul(2.51).add(0.03)).div(x.mul(x.mul(2.43).add(0.59)).add(0.14)), 0.0, 1.0);
  }).setLayout({ name: 'aces', type: 'vec3', inputs: [{ name: 'x', type: 'vec3' }] });
  const srgbEncode = Fn(([c]) => {
    return mix(c.mul(12.92), pow(c, vec3(1.0 / 2.4)).mul(1.055).sub(0.055), step(vec3(0.0031308), c));
  }).setLayout({ name: 'srgbEncode', type: 'vec3', inputs: [{ name: 'c', type: 'vec3' }] });
  const finish = (col) => {
    const o = srgbEncode(aces(col.mul(U.uExposure)));
    const dth = hash2(int(screenCoordinate.x), int(screenCoordinate.y)).sub(0.5);
    return o.add(vec3(dth.div(255.0)));
  };

  // ---------------------------------------------------------------- ground and water
  const groundMat = new THREE.MeshBasicNodeMaterial();
  {
    const gxz = positionLocal.xz.add(uGridOrigin);
    const g0 = ground(gxz, U.uGround.x, max(float(G.riserW), length(positionLocal.xz).mul(RISER_R)));
    const gy = max(g0.x, g0.y);
    groundMat.positionNode = vec3(positionLocal.x, gy, positionLocal.z);
  }
  const vXZ = varying(positionLocal.xz.add(uGridOrigin), 'vXZ');
  groundMat.fragmentNode = Fn(() => {
    const ro = cameraPosition;
    const xz = vXZ.toVar();
    const fw = length(fwidth(xz)).toVar();
    const rw = max(max(float(G.riserW), fw.mul(1.2)), length(xz.sub(uGridOrigin)).mul(RISER_R)).toVar();
    const g = ground(xz, U.uGround.x, rw).toVar();
    const P = vec3(xz.x, max(g.x, g.y), xz.y).toVar();
    const toP = P.sub(ro).toVar();
    const dist = length(toP).toVar();
    const rd = toP.div(dist).toVar();
    const V = rd.negate().toVar();

    // the stone's normal by differences over about a pixel (the risers stay crisp near, soften far)
    const e = max(fw.mul(0.6), 0.012).toVar();
    const hx = ground(xz.add(vec2(e, 0.0)), U.uGround.x, rw).x;
    const hz = ground(xz.add(vec2(0.0, e)), U.uGround.x, rw).x;
    const grad = vec2(hx.sub(g.x), hz.sub(g.x)).div(e).toVar();
    // fine grain on the stone (fades once a pixel is wider than it)
    const gr = vnoiseD(vec2(dot(xz, vec2(CX, CZ)).div(1.1), dot(xz, vec2(-CZ, CX)).div(0.16)).add(vec2(2.0, 9.0))).toVar();
    grad.addAssign(vec2(CX, CZ).mul(gr.y.div(1.1)).add(vec2(-CZ, CX).mul(gr.z.div(0.16))).mul(0.006).mul(float(1.0).sub(smoothstep(0.03, 0.2, fw))));
    const n = normalize(vec3(grad.x.negate(), 1.0, grad.y.negate())).toVar();
    const slope = length(grad).toVar();

    // cracks: distance to the nearest line (m), antialiased over the pixel, a mean when wider
    const c1 = crackFamily(xz, G.crack1).toVar();
    const c2 = crackFamily(xz, G.crack2).toVar();
    const crackLine = (d, w) => {
      const core = float(1.0).sub(smoothstep(w.sub(fw.mul(0.5)), w.add(fw.mul(0.5)), d));
      return mix(core, w.div(fw.add(w)).mul(0.6), smoothstep(w, w.mul(4.0), fw));
    };
    const ck1 = crackLine(c1, U.uGround.y).toVar();
    const ck2 = crackLine(c2, U.uGround.z).mul(float(1.0).sub(smoothstep(0.05, 0.4, fw))).toVar();
    const ck = max(ck1, ck2).toVar();
    // the lip of a crack catches the light: tilt the normal toward the line just outside it
    const lipW = U.uGround.y.mul(2.5);
    const lip = smoothstep(lipW, U.uGround.y, c1).mul(float(1.0).sub(ck1)).mul(float(1.0).sub(smoothstep(0.03, 0.2, fw)));
    n.assign(normalize(n.add(vec3(0.0, lip.mul(0.12), 0.0))));

    // stone: dark, layered (bands of strata on the risers' faces), a little mottled
    const strata = smoothstep(0.25, 1.2, slope).mul(vnoise(vec2(g.x.mul(G.strata), dot(xz, vec2(0.02, 0.013)))).mul(0.35));
    const alb = U.uAlb.mul(vnoise(xz.mul(1.0 / 1.7).add(vec2(5.0, 1.0))).mul(0.12).add(vnoise(xz.mul(1.0 / 23.0)).mul(0.15)).add(1.0).add(strata)).toVar();
    alb.mulAssign(mix(float(1.0), U.uGround2.y, ck));
    const stone = lightOn(alb, n).toVar();
    // wet stone: a blurred reflection of the sky and the wall, by Fresnel
    const ndv = max(dot(n, V), 0.0);
    const fr = pow(float(1.0).sub(ndv), 5.0).mul(0.96).add(0.04);
    const Rs = reflect(rd, n).toVar();
    Rs.assign(normalize(vec3(Rs.x, abs(Rs.y).add(0.25), Rs.z)));   // a rough surface: the sky a little higher up
    const wetAmt = U.uGround.w.mul(float(1.0).sub(ck.mul(0.5)));
    stone.addAssign(skyColor(Rs, false).mul(fr).mul(wetAmt).mul(0.22));

    // the sparks' light on the stone, along the cracks and (B) deep in them
    const rv = river(xz).toVar();
    const nearCrack = exp(c1.div(0.35).negate()).mul(0.7).add(exp(c2.div(0.15).negate()).mul(0.3));
    stone.addAssign(U.uSparkCol.mul(rv).mul(U.uRiverB.y).mul(nearCrack.mul(0.8).add(0.2)).mul(0.22));
    // (B) the light low in the deep cracks, broken along their length
    const inCrack = smoothstep(-0.2, 0.5, vnoise(xz.mul(0.45).add(vec2(1.0, 8.0)))).mul(0.8).add(0.2);
    stone.addAssign(U.uSparkCol.mul(rv).mul(U.uRiverB.y).mul(ck1).mul(inCrack).mul(U.uGround2.x).mul(0.55));

    // water: a flat mirror at the tread's level, rippled; the stone under it shows only near the feet
    const depth = g.y.sub(g.x).toVar();
    const wAmt = smoothstep(0.0, max(fw.mul(slope.add(0.02)), 0.002), depth).toVar();
    const col = stone.toVar();
    If(wAmt.greaterThan(0.0), () => {
      const slopeW = vec2(0.0).toVar();
      const wob = vnoise(xz.mul(0.21).add(vec2(3.0, 1.0))).mul(2.4).toVar();
      for (const [ang, lam, A] of RIPS) {
        const d = vec2(Math.cos(ang), Math.sin(ang)), k = (2 * Math.PI) / lam;
        const fade = float(1.0).sub(smoothstep(lam * 0.12, lam * 0.45, fw));
        slopeW.addAssign(d.mul(dot(xz, d).mul(k).add(wob.mul(lam > 1 ? 1.0 : 0.6)).add(ang * 7.0).cos().mul(A).mul(fade)));
      }
      slopeW.mulAssign(U.uRipple);
      const nw = normalize(vec3(slopeW.x.negate(), 1.0, slopeW.y.negate())).toVar();
      const R = reflect(rd, nw).toVar();
      R.y.assign(max(R.y, 0.002));
      const refl = skyColor(R, true);
      const fw2 = pow(float(1.0).sub(max(dot(nw, V), 0.0)), 5.0).mul(0.98).add(0.02);
      const under = lightOn(U.uAlb.mul(0.6), vec3(0.0, 1.0, 0.0)).mul(exp(depth.mul(-30.0)));
      const water = mix(under, refl, fw2).add(U.uSparkCol.mul(rv).mul(U.uRiverB.y).mul(0.05));
      col.assign(mix(stone, water, wAmt));
    });

    const fog = fogAmount(rd, dist).toVar();
    col.assign(mix(col, fogColor(rd), fog));
    return vec4(finish(col), 1.0);
  })();

  // ---------------------------------------------------------------- sky
  const skyMat = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false });
  skyMat.fragmentNode = Fn(() => {
    const rd = normalize(positionWorld.sub(cameraPosition)).toVar();
    return vec4(finish(skyColor(rd, true)), 1.0);
  })();

  // ---------------------------------------------------------------- lights: sparks and bud lights
  // One instanced Sprite. pos: the light (or, for a reflection, the point on the water where it is
  // seen); dat: [radius (m), strength, kind (0 spark, 1 bud), unused]. A light smaller than a pixel
  // is drawn a pixel and a half wide, dimmed so it keeps its total light.
  const makeLights = (count, posArr, datArr, reflections) => {
    const P = instancedBufferAttribute(new THREE.InstancedBufferAttribute(posArr, 3), 'vec3');
    const D = instancedBufferAttribute(new THREE.InstancedBufferAttribute(datArr, 4), 'vec4');
    const mat = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, depthTest: !reflections, blending: THREE.AdditiveBlending });
    mat.positionNode = P;
    const dist = length(P.sub(cameraPosition));
    const size = max(D.x.mul(2.0), dist.mul(U.uPxA).mul(1.6)).toVar();
    mat.scaleNode = vec2(size.mul(4.0), size.mul(4.0));
    mat.colorNode = Fn(() => {
      const q = uv().sub(0.5).mul(4.0).toVar();       // in units of the light's own size
      const r2 = dot(q, q);
      const k = D.x.mul(2.0).div(size);
      const core = exp(r2.mul(-2.2)).mul(k.mul(k)).toVar();
      const halo = exp(r2.mul(-0.6)).mul(0.03).mul(k).mul(float(1.0).sub(smoothstep(1.2, 1.95, sqrt(r2))));
      const c = mix(U.uSparkCol, U.uBudCol, D.z);
      const fogT = exp(dist.mul(U.uFog.x).negate());
      return srgbEncode(aces(c.mul(D.y).mul(core.add(halo)).mul(fogT).mul(U.uExposure)));
    })();
    mat.opacityNode = float(1.0);
    const sprite = new THREE.Sprite(mat);
    sprite.count = count;
    sprite.frustumCulled = false;
    sprite.renderOrder = reflections ? 1 : 3;
    return sprite;
  };

  // ---------------------------------------------------------------- buds: stone shells
  // core: per instance, the light's world position (open buds), or w = 0 (shut)
  const makeBudMaterial = (coreAttr) => {
    const C = instancedBufferAttribute(coreAttr, 'vec4');
    const m = new THREE.MeshBasicNodeMaterial();
    m.fragmentNode = Fn(() => {
      const P = positionWorld.toVar();
      const toP = P.sub(cameraPosition).toVar();
      const dist = length(toP).toVar();
      const rd = toP.div(dist);
      const n = normalize(normalWorld).toVar();
      // shell plates: a rough, layered stone, darker at the seams
      const grain = vnoise(vec2(P.x.add(P.z).mul(23.0), P.y.mul(41.0))).mul(0.18).add(1.0);
      const alb = U.uAlb.mul(1.15).mul(grain).toVar();
      const col = lightOn(alb, n).toVar();
      const ndv = max(dot(n, rd.negate()), 0.0);
      const fr = pow(float(1.0).sub(ndv), 5.0).mul(0.96).add(0.04);
      const Rr = reflect(rd, n).toVar();
      Rr.y.assign(abs(Rr.y));
      col.addAssign(skyColor(Rr, false).mul(fr).mul(0.35));
      // the light inside an open bud, on the faces turned toward it
      const dv = C.xyz.sub(P).toVar();
      const d2 = dot(dv, dv);
      const facing = max(dot(n, dv.div(sqrt(d2).add(1e-4))).add(0.2), 0.0);
      col.addAssign(U.uBudCol.mul(C.w).mul(facing).mul(0.035).div(d2.add(0.004)));
      col.assign(mix(col, fogColor(rd), fogAmount(rd, dist)));
      return vec4(finish(col), 1.0);
    })();
    return m;
  };
  const coreMat = new THREE.MeshBasicNodeMaterial();
  coreMat.fragmentNode = Fn(() => {
    const dist = length(positionWorld.sub(cameraPosition));
    return vec4(finish(U.uBudCol.mul(3.0).mul(exp(dist.mul(U.uFog.x).negate()))), 1.0);
  })();

  // ---------------------------------------------------------------- probe (GPU formula vs height.js)
  const probe = new THREE.MeshBasicNodeMaterial({ depthWrite: false, depthTest: false });
  probe.vertexNode = vec4(positionLocal.xy, 0.0, 1.0);
  probe.fragmentNode = Fn(() => {
    const idx = floor(uv().mul(8.0)).toVar();
    const pp = uProbeO.add(vec2(idx.x.mul(13.7).sub(idx.y.mul(5.1)), idx.y.mul(11.3).add(idx.x.mul(2.9)))).toVar();
    const g = ground(pp, U.uGround.x, float(G.riserW));
    return vec4(g.x, g.y, idx.x, idx.y);
  })();

  return {
    ground: groundMat, sky: skyMat, probe, makeLights, makeBudMaterial, coreMat, uniforms: U,
    set(name, v) {
      const u = name === 'uGridOrigin' ? uGridOrigin : name === 'uProbeO' ? uProbeO : U[name];
      if (typeof u.value === 'number') u.value = v; else u.value.fromArray(v);
    },
  };
}
