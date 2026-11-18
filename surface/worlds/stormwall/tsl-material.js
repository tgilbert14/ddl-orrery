// Stormwall look test: the ground, the water, the sky with the wall, the sparks and the buds as TSL
// node materials for WebGPURenderer (WebGPU, or WebGL2 with forceWebGL). The ground formula is
// height.js line for line, in the same order:
//   hash2 -> vnoise -> vnoiseD -> base -> ledge -> mesa -> ground -> crackFamily -> cracks -> river
// then the light: skyBase -> billows -> wallHit -> wall -> skyColor -> fogAmount -> lightOn -> finish.
// Every TSL name used here was checked against surface/vendor/three-r186/three.tsl.js.
//
// The wall is a closed form in three parts, each hit by a view ray in one division (round two): the
// face, a plane standing on its foot line kilometres off and leaning over the eye, with no top (high
// up it is lost in haze); the shelf ahead of it, a flat dark underside out to a leading edge and a
// rounded arcus roll above that edge, with a pale torn fringe hanging below it; and under the shelf
// the rain curtains down to the foot, ground haze there, and a strip of paler lit rain at one end.
// Billows come from a tiling texture baked once (four fetches); the sky's small noises read a baked
// value-noise texture. Light deep inside is a few broad warped patches, seen through the thin places
// and along the billows' edges. The water is a flat mirror at a level per tread: the same sky and
// wall function along the reflected ray. Sparks are thin streaks (one quad each), not points.
// Nothing marches.

import * as THREE from 'three/webgpu';
import {
  Fn, If, select, uint, int, float, vec2, vec3, vec4, uniform, varying,
  floor, mix, smoothstep, clamp, max, min, pow, exp, sqrt, acos, normalize, dot, reflect,
  length, abs, step, fwidth, positionLocal, positionWorld, cameraPosition, uv, screenCoordinate,
  texture, instancedBufferAttribute, normalWorld, attribute, cross, log, and, or,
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
const DOME = { N: 512, cells: 8, crease: 0.4 };   // (round two: a wider crease, so lobes join softly instead of in seams)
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

// ---------------------------------------------------------------- a smooth value noise, baked once
// The sky's many small noises read this tiling texture (one fetch) instead of hashing four lattice
// points each: 256 lattice cells a tile, one half-float channel, linear filtering between. tnoise(p)
// is about -1..1 like vnoise, with the same feature size (one lattice cell per unit of p). Two bakes
// of the same noise: two texels a cell for the many broad noises (small, so it stays in cache), and
// eight texels a cell for the shelf's scud and torn edge, which are seen magnified (round three: at
// two texels a cell a threshold of the linear facets drew stair-steps in the fringe)
const TN = { N: 512, P: 256 }, TNH = { N: 2048, P: 256 };
const noiseTexs = {};
function bakeNoise(N) {
  if (noiseTexs[N]) return noiseTexs[N];
  const P = TN.P, half = THREE.DataUtils.toHalfFloat, K = N / P;
  const lat = new Float32Array(P * P);
  for (let iy = 0; iy < P; iy++) for (let ix = 0; ix < P; ix++) {
    let v = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263)) >>> 0;
    v = Math.imul(v ^ (v >>> 13), 1274126177) >>> 0;
    v = (v ^ (v >>> 16)) >>> 0;
    lat[iy * P + ix] = (v >>> 8) / 16777216;
  }
  const sm = new Float32Array(K);
  for (let k = 0; k < K; k++) { const f = k / K; sm[k] = f * f * (3 - 2 * f); }
  const data = new Uint16Array(N * N);
  for (let ty = 0; ty < N; ty++) {
    const iy = (ty / K) | 0, uy = sm[ty % K], r0 = iy * P, r1 = ((iy + 1) % P) * P;
    for (let tx = 0; tx < N; tx++) {
      const ix = (tx / K) | 0, ux = sm[tx % K], ix1 = (ix + 1) % P;
      const a = lat[r0 + ix], b = lat[r0 + ix1], c = lat[r1 + ix], d = lat[r1 + ix1];
      const ab = a + (b - a) * ux;
      data[ty * N + tx] = half((ab + (c + (d - c) * ux - ab) * uy) * 2 - 1);
    }
  }
  const tex = new THREE.DataTexture(data, N, N, THREE.RedFormat, THREE.HalfFloatType);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  noiseTexs[N] = tex;
  return tex;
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
  const ntex = bakeNoise(TN.N), ntexH = bakeNoise(TNH.N);
  // (texel centres sit at lattice points and half-cells, so offset by half a texel)
  const tnoise = (p) => texture(ntex, p.add(0.5 / (TN.N / TN.P)).div(TN.P)).level(0).x;
  const tnoiseH = (p) => texture(ntexH, p.add(0.5 / (TNH.N / TNH.P)).div(TNH.P)).level(0).x;
  // (at a whole lattice point tnoise reads one lattice value: a hash of the cell, -1..1)
  const thash = (c, k) => tnoise(vec2(c, k));
  // rounded lobes hanging along a line, 0..1: one per cell of length L at most, each with its own
  // place, width and presence (so they never come in even rows), each a half-ellipse in profile
  const lobes = (x, L, k) => {
    const xx = x.div(L).toVar();
    const c = floor(xx).toVar();
    const f = xx.sub(c);
    // (lopsided: a different width each side of its deepest point, and a lumpy outline)
    const c0 = thash(c, k).mul(0.12).add(0.5).toVar();
    const rL = thash(c, k + 3.0).mul(0.14).add(0.3), rR = thash(c, k + 12.0).mul(0.14).add(0.3);
    const on = smoothstep(-0.2, 0.15, thash(c, k + 6.0)).mul(thash(c, k + 9.0).mul(0.4).add(0.6));
    const q = f.sub(c0).div(select(f.lessThan(c0), rL, rR)).toVar();
    const lump = tnoise(vec2(xx.mul(5.0), k + 1.5)).mul(0.25).add(1.0);
    return pow(max(float(1.0).sub(q.mul(q)), 0.0), 0.9).mul(on).mul(lump);
  };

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

  const MS = G.mesa;
  const mesa = Fn(([p, rw]) => {
    const cx = int(floor(p.x.div(MS.cell))).toVar(), cz = int(floor(p.y.div(MS.cell))).toVar();
    const out = float(0.0).toVar();
    If(hash2(cx.add(int(101)), cz.sub(int(37))).lessThanEqual(MS.p), () => {
      const h1 = hash2(cx.sub(int(59)), cz.add(int(211))), h2 = hash2(cx.add(int(17)), cz.add(int(89)));
      const h3 = hash2(cx.add(int(3)), cz.sub(int(5))), h4 = hash2(cx.sub(int(7)), cz.add(int(13)));
      const r = h1.mul(MS.r[1] - MS.r[0]).add(MS.r[0]).toVar();
      const jit = MS.cell * 0.5 - MS.r[1] * 1.25 - MS.warp * 1.5;
      const m = vec2(float(cx).add(0.5).mul(MS.cell).add(h2.mul(2.0).sub(1.0).mul(jit)), float(cz).add(0.5).mul(MS.cell).add(h3.mul(2.0).sub(1.0).mul(jit))).toVar();
      If(length(m).greaterThanEqual(MS.near), () => {
        const d = length(p.sub(m)).add(vnoise(vec2(p.x.div(70.0).add(1.3), p.y.div(70.0).sub(4.1))).mul(MS.warp))
          .add(vnoise(vec2(p.x.div(23.0), p.y.div(23.0).add(2.2))).mul(MS.warp * 0.4)).toVar();
        const e = max(float(2.5), rw.mul(0.5)).toVar();
        const t1 = clamp(r.sub(d).div(e), 0.0, 1.0), t2 = clamp(r.mul(1.25).sub(d).div(e), 0.0, 1.0);
        const H = h4.mul(MS.h[1] - MS.h[0]).add(MS.h[0]);
        out.assign(H.mul(t1.mul(t1).mul(float(3.0).sub(t1.mul(2.0))).mul(0.65).add(t2.mul(t2).mul(float(3.0).sub(t2.mul(2.0))).mul(0.35))));
      });
    });
    return out;
  }).setLayout({ name: 'swMesa', type: 'float', inputs: [{ name: 'p', type: 'vec2' }, { name: 'rw', type: 'float' }] });

  // vec3(height, water level here, tread index). mz: the far mesa's height here (mesa(p, rw)), passed
  // in so the two neighbours a pixel's normal is taken from reuse the pixel's own (a mesa's top is
  // flat; its edge is far off and a pixel or two wide)
  const ground = Fn(([p, wl, rw, mz]) => {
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
    lg.addAssign(mz);
    const h = k.add(rise).mul(G.step).add(micro).add(lg);
    const W = select(lg.greaterThan(0.02), float(-1e4), k.mul(G.step).add(wl));
    return vec3(h, W, k);
  }).setLayout({ name: 'swGround', type: 'vec3', inputs: [{ name: 'p', type: 'vec2' }, { name: 'wl', type: 'float' }, { name: 'rw', type: 'float' }, { name: 'mz', type: 'float' }] });

  const crackFamily = (p, F) => {
    const a = dot(p, vec2(CX, CZ)).toVar(), c0 = dot(p, vec2(-CZ, CX)).toVar();
    const c = c0.add(vnoise(vec2(a.div(F.warpL).add(5.5), c0.div(F.warpL).sub(2.5))).mul(F.warp))
      .add(vnoise(vec2(a.div(F.bendL).sub(3.1), c0.div(F.bendL).add(7.7))).mul(F.bend));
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
    const band = pow(max(dot(hz, U.uBandDir), 0.0), U.uBandK.x).mul(exp(y.mul(U.uBandK.y).negate())).toVar();
    const col = mix(mix(U.uHorizon, U.uBand, band), U.uZenith, gy).toVar();
    const ang = acos(clamp(dot(rd, U.uGlowDir), -1.0, 1.0));
    col.addAssign(U.uGlowCol.mul(U.uGlowW.x.mul(exp(ang.negate().div(U.uGlowW.z))).add(U.uGlowW.y.mul(exp(ang.negate().div(U.uGlowW.w))))));
    return col;
  };

  // high remnant cirrus (the washed sky after): a cloud layer at altitude uStreak.y. Round three: a
  // few soft strands, each bent along its length, in two families at different headings, thinning
  // out along their length; drawn on the open sky only
  const streaks = (rd) => {
    const out = vec3(0.0).toVar();
    If(U.uStreak.x.greaterThan(0.0), () => {
      const p = rd.xz.div(max(rd.y, 0.02)).mul(U.uStreak.y).toVar();
      const L = U.uStreak.z;
      const hz = rd.xz.div(max(length(rd.xz), 1e-4));
      const band = pow(max(dot(hz, U.uBandDir), 0.0), U.uBandK.x);
      const acc = float(0.0).toVar();
      for (const [rot, o, k] of [[0.0, 0.0, 1.0], [0.42, 6.0, 0.6]]) {
        const c = Math.cos(rot), sn = Math.sin(rot);
        const dA = vec2(U.uRiverB.z.mul(c).sub(U.uRiverB.w.mul(sn)), U.uRiverB.z.mul(sn).add(U.uRiverB.w.mul(c)));
        const al = dot(p, dA).toVar();
        const ac = dot(p, vec2(dA.y.negate(), dA.x)).add(tnoise(vec2(al.div(L.mul(1.6)), o + 3.0)).mul(L.mul(0.3))).toVar();
        const n = tnoise(vec2(al.div(L).add(o), ac.div(L.mul(0.3)).add(o)));
        const keep = smoothstep(0.15, 0.75, tnoise(vec2(al.div(L.mul(2.2)).add(o), ac.div(L.mul(0.9)).add(1.0))));
        acc.addAssign(smoothstep(0.25, 1.0, n).mul(keep).mul(k));
      }
      const st = acc.mul(smoothstep(0.05, 0.16, rd.y)).mul(float(1.0).sub(smoothstep(0.45, 0.85, rd.y)));
      out.assign(U.uStreakCol.mul(st).mul(U.uStreak.x).mul(band.mul(0.9).add(0.2)));
    });
    return out;
  };

  // the face: vec4(distance, s along the wall, height up it, 1 when the ray meets it)
  const wallHit = (rd) => {
    const den = dot(rd.xz, U.uWallN).add(rd.y.mul(U.uWallGeo.y)).toVar();
    const ok = step(1e-4, den);
    const t = U.uWallGeo.x.div(max(den, 1e-4)).toVar();
    return vec4(t, t.mul(dot(rd.xz, U.uWallT)), t.mul(rd.y), ok);
  };

  // cauliflower billows, four octaves from the baked cells, each turned against the last.
  // vec4(B about 0..1, slope along, slope up, the slope of the two largest octaves alone)
  const BROT = [0.5, 1.33, 2.21, 3.12], BOFF = [[0, 0], [5.2, 1.3], [1.7, 8.9], [8.3, 2.8]];
  const BAMP = [1, 0.5, 0.22, 0.09], BSUM = BAMP.reduce((a, b) => a + b, 0);
  // (round three) an octave whose cells are under a few pixels wide is faded to its mean and not
  // fetched at all: mpp is the metres a pixel spans where the ray meets the cloud. Beyond antialiasing
  // this keeps a far wall from reading the cell texture a few texels apart per pixel
  const billows = (c, wSm, mpp) => {
    const acc = vec4(0.0).toVar();
    const big = vec2(0.0).toVar();
    const ks = [U.uBillow.x, U.uBillow.y, U.uBillow.z, U.uBillow.w];
    for (let i = 0; i < 4; i++) {
      const co = Math.cos(BROT[i]), sn = Math.sin(BROT[i]), k = ks[i];
      const A = i < 2 ? float(BAMP[i] / BSUM) : wSm.mul(BAMP[i] / BSUM);
      const p = vec2(c.x.mul(co).sub(c.y.mul(sn)).mul(k).add(BOFF[i][0]), c.x.mul(sn).add(c.y.mul(co)).mul(k).add(BOFF[i][1]));
      const add = (fa) => {
        const n = texture(domes, p.div(DOME.cells)).level(0).xyz.toVar();
        n.x.assign(clamp(n.x, 0.32, 1.0));
        const sl = vec2(n.y.mul(co).add(n.z.mul(sn)).mul(A), n.z.mul(co).sub(n.y.mul(sn)).mul(A)).mul(fa);
        acc.addAssign(vec4(n.x.mul(A).mul(fa), sl, 0.0));
        if (i < 2) big.addAssign(sl);
      };
      if (i === 0) add(float(1.0));
      else {
        const fa = float(1.0).sub(smoothstep(0.25, 0.6, mpp.mul(k))).toVar();
        acc.x.addAssign(A.mul(0.72).mul(float(1.0).sub(fa)));
        If(fa.greaterThan(0.0), () => add(fa));
      }
    }
    acc.w.assign(length(big));
    return acc;
  };


  // the light deep inside: broad patches on the face's plane, their outlines warped so none is round
  const patches = (S, Y, detail) => {
    const wn = detail >= 1 ? tnoise(vec2(S.div(1500.0), Y.div(1000.0).add(4.0))).toVar() : float(0.0);
    const g = float(0.0).toVar();
    for (const sh of [U.uSheet0, U.uSheet1, U.uSheet2, U.uSheet3]) {
      const dS = S.sub(sh.x).div(sh.z.mul(1.8)), dY = Y.sub(sh.y).div(sh.z);
      g.addAssign(exp(dS.mul(dS).add(dY.mul(dY)).mul(wn.mul(0.9).add(1.0)).negate()).mul(sh.w));
    }
    return g;
  };

  // The wall: colour and cover for a view direction. sky is the open sky behind it in that direction
  // (its haze is the sky's own colour). detail false: no billows and none of the noises that only
  // break up outlines (the haze over the ground, the wet stone's blurred reflection).
  // Three parts, each one division: the face (a leaning plane), the shelf (a flat underside from the
  // face to a leading edge, and a rounded front above that edge), and under the shelf the rain down
  // to the foot. The parts are chosen by where the ray crosses the shelf's height.
  const wall = (rd, sky, detail) => {
    // detail 2: the sky itself; 1: the water's mirror (billows and the shapes, not the finest
    // noises); 0: haze over the ground and the wet stone's blur (no billows, no noises)
    const nz = (f, c) => (detail >= 1 ? f() : float(c));
    const n2 = (f, c) => (detail >= 2 ? f() : float(c));
    const dnRaw = dot(rd.xz, U.uWallN).toVar();
    const dn = max(dnRaw, 1e-4).toVar();
    const dt = dot(rd.xz, U.uWallT).toVar();
    const w = wallHit(rd).toVar();
    const tW = w.x.toVar(), Sw = w.y.toVar(), Yw = w.z.toVar();
    // the shelf's leading edge: a vertical plane Df off, nearer or further along its length in slow
    // scallops (one step: the scallop is read where the unscalloped plane is met)
    const tf0 = U.uShelf.z.div(dn);
    const dF = nz(() => tnoise(vec2(tf0.mul(dt).div(3100.0), 2.7)).mul(0.7), 0.0).add(n2(() => tnoise(vec2(tf0.mul(dt).div(1100.0), 6.1)).mul(0.3), 0.0));
    const tf = tf0.mul(dF.mul(U.uShelf2.x.mul(0.12)).add(1.0)).toVar();
    const Sf = tf.mul(dt).toVar(), Yf = tf.mul(rd.y).toVar();
    // (the shelf's fine work - its pouches, its torn top, its dissolving and its scud - is drawn in
    // the sky only, and only for rays that pass near the shelf; the rippled water, the haze and the
    // open sky above do without it)
    const G2 = {};
    for (const k of ["pq", "pEnv", "tornT", "dis", "uq", "uEnv", "wisp", "f1", "f2", "f3", "pres"]) G2[k] = float(0.0).toVar();
    if (detail >= 2) {
      const lo = U.uShelf.x.mul(0.3).sub(U.uShelf.w.mul(U.uShelf.y)).sub(60.0);
      const hi = U.uShelf.x.mul(1.6).add(U.uShelf.y.mul(2.3)).mul(1.15);
      const mid = U.uShelf.x.mul(1.6);
      // the roll's base: pouches and scud
      If(and(Yf.greaterThan(lo), Yf.lessThan(mid)), () => {
        G2.pq.assign(max(lobes(Sf, 900.0, 21.0), lobes(Sf.add(170.0), 410.0, 41.0).mul(0.55)));
        G2.pEnv.assign(smoothstep(-0.25, 0.3, tnoise(vec2(Sf.div(2500.0), 3.3))));
        G2.f1.assign(tnoiseH(vec2(Sf.div(900.0), Yf.div(150.0).add(2.0))));
        G2.f2.assign(tnoiseH(vec2(Sf.div(280.0).add(G2.f1.mul(0.7)), Yf.div(55.0).add(G2.f1.mul(0.9)))));
        G2.f3.assign(tnoiseH(vec2(Sf.div(90.0).add(5.0), Yf.div(26.0).add(G2.f1))));
        G2.pres.assign(smoothstep(-0.35, 0.45, tnoise(vec2(Sf.div(2600.0), 9.0))));

      });
      // the roll and its top: torn heads, wisps, dissolving
      If(and(Yf.greaterThan(U.uShelf.x.mul(0.4)), Yf.lessThan(hi)), () => {
        G2.tornT.assign(texture(domes, vec2(Sf.div(380.0).add(1.1), Sf.div(2700.0).add(6.6)).div(DOME.cells)).level(0).x.sub(0.6)
      .add(tnoiseH(vec2(Sf.div(90.0), 0.5)).mul(0.06)));
        G2.dis.assign(smoothstep(0.1, 0.6, tnoise(vec2(Sf.div(4600.0), 12.0))));
        G2.wisp.assign(tnoiseH(vec2(Sf.div(230.0), Yf.div(70.0).add(3.0))));
      });
      // the underside's edge against the rain
      If(and(Yw.greaterThan(U.uShelf.x.mul(0.25)), Yw.lessThan(mid)), () => {
        G2.uq.assign(max(lobes(Sw, 1000.0, 61.0), lobes(Sw.add(260.0), 450.0, 81.0).mul(0.55)));
        G2.uEnv.assign(smoothstep(-0.45, 0.1, tnoise(vec2(Sw.div(3000.0), 5.6))));
      });
    }
    // round three: a shelf of cloud, not a pipe. Its underside rises and sags along its length, its
    // roll swells and thins, its top is broken in big slow scallops with torn detail on them, in
    // places it hangs lower or sags in irregular pouches, and in places it dissolves into the face
    const nA = nz(() => tnoise(vec2(Sf.div(5200.0), 1.3)), 0.0).toVar();
    const nB = n2(() => tnoise(vec2(Sf.div(1700.0), 8.8)), 0.0).toVar();
    const nC = nz(() => tnoise(vec2(Sf.div(3800.0), 4.4)), 0.0).toVar();
    const hs = nA.mul(0.4).add(nB.mul(0.12)).mul(min(U.uShelf2.x.mul(1.5), 1.0)).add(1.0).mul(U.uShelf.x).toVar();
    const Rr = max(nC.mul(0.45).add(nB.mul(0.25)).add(1.0), 0.3).mul(U.uShelf.y).toVar();
    const ePx = tf.mul(U.uPxA).mul(1.2).add(0.5).toVar();
    // the underside: where the ray reaches the shelf's height
    const ts = hs.div(max(rd.y, 1e-5)).toVar();
    const Ss = ts.mul(dt).toVar(), Xs = ts.mul(dn).toVar();
    // the base: hanging lower in long stretches, and lumpy pouches (dome cells cut along a slanted
    // line, so they come in uneven sizes and spacings, and only in some stretches)
    const pq = G2.pq;
    const pEnv = G2.pEnv;
    const pouch = pq.mul(pEnv).mul(U.uShelf2.y).mul(Rr);
    const hang = smoothstep(-0.1, 0.45, nA.negate().add(nC.mul(0.5))).mul(U.uShelf2.z).mul(Rr);
    const hBot = hs.sub(pouch).sub(hang).toVar();
    // the top: big rounded scallops (dome cells along a line, larger), torn at the edge
    const sq = nz(() => texture(domes, vec2(Sf.div(1400.0).add(3.1), Sf.div(8000.0).add(5.3)).div(DOME.cells)).level(0).x, 0.6);
    // (smaller rounded heads on the scallops, from smaller dome cells; a function of the length
    // alone, so the top can never leave islands of roll on the face)
    const tornT = G2.tornT;
    const hTop = hs.add(Rr.mul(sq.sub(0.6).mul(U.uShelf2.x.mul(1.3)).add(0.85))).add(Rr.mul(tornT).mul(U.uShelf2.w.mul(0.45))).toVar();
    const v = clamp(Yf.sub(hBot).div(max(hTop.sub(hBot), 1.0)), 0.0, 1.0).toVar();   // up the roll's front, 0..1
    const dis = G2.dis.mul(U.uFace3.w);
    // the underside's lower edge seen against the rain: pouches sag from it in stretches, so the
    // line between the dark underside and the rain is never straight
    const uq = G2.uq;
    const uEnv = G2.uEnv;
    const hsU = hs.mul(float(1.0).sub(uq.mul(uEnv).mul(U.uShelf2.y.mul(0.7))));
    const mU = smoothstep(ePx.negate().sub(hs.mul(0.06)), ePx.add(hs.mul(0.2)), Yw.sub(hsU)).toVar();           // under the shelf, or not
    const mR = smoothstep(ePx.negate(), ePx.add(Rr.mul(0.02)), Yf.sub(hBot)).toVar();   // the base of the roll
    const wT = ePx.add(Rr.mul(0.3));
    // (torn wisps in the soft top edge: a small 2D push inside the soft band, too small to cut islands)
    const wisp = G2.wisp.mul(Rr.mul(0.12)).mul(U.uShelf2.w);
    const mF = max(smoothstep(wT.negate(), wT, Yf.sub(hTop).add(wisp)), dis.mul(smoothstep(0.05, 0.85, v))).toVar();   // the face above
    // billows, once, in the coordinates of the part the ray meets. On the face they are drawn a
    // little taller than wide; with height they soften (less relief) and darken, and long towers
    // and striations run up through them. (Two stretches that grow with height were tried: one
    // turns the billows into flames, the other fans them into diagonals.)
    const sc = max(Yw, 0.0).div(U.uWallGeo.z).add(1.0).toVar();
    const cFace = vec2(Sw, Yw.mul(U.uFace3.y)).toVar();
    const cUnder = vec2(Ss.mul(0.5), Xs.mul(1.7));
    const isR = Yf.greaterThan(hBot), isU = Yw.greaterThan(hs);
    // the small octaves: weaker in a soft look, and on the face they fade with height into the haze
    const wSm = U.uFace2.x.mul(mix(float(1.0), float(1.0).sub(smoothstep(0.0, U.uFace2.w, Yw).mul(0.85)), mF));
    // (the roll reads the face's own billows, so nothing changes where the roll gives way to the face)
    const bc = select(isR, cFace, select(isU, cUnder, vec2(Sw, Yw)));
    const B = vec4(0.6, 0.0, 0.0, 0.0).toVar();
    if (detail >= 1) If(dnRaw.greaterThan(1e-3), () => { B.assign(billows(bc, wSm, select(isR, tW, select(isU, ts.mul(1.7), tW)).mul(U.uPxA))); });

    // (the light on the cloud, in the face's frame; uFace4.x lifts it so the billows' tops are lit and
    // the face reads stacked rather than streaked by a light from the side)
    const Lw = normalize(vec3(dot(U.uKeyDir.xz, U.uWallT), U.uKeyDir.y.add(U.uFace4.x), dot(U.uKeyDir.xz, U.uWallN).negate())).toVar();
    // the face: billows lit by the sky above and the key, darker and softer with height, towering
    // striations; at one end the low light rakes it (after)
    const rel = U.uWallHaze.w.div(sqrt(sc)).toVar();
    const N = normalize(vec3(B.y.mul(rel).negate(), B.z.mul(rel).negate(), 1.0)).toVar();
    const diff = max(dot(N, Lw).add(0.2).div(1.2), 0.0).toVar();
    const skyD = clamp(N.y.mul(0.7).add(0.45), 0.0, 1.0);
    const occ = smoothstep(0.3, 0.9, B.x).mul(0.55).add(0.45).toVar();
    const strI = n2(() => tnoise(vec2(cFace.x.div(400.0), cFace.y.div(2200.0))), 0.0).toVar();
    const dark = mix(float(1.0), float(0.35), smoothstep(800.0, 7000.0, Yw));
    const side = mix(float(1.0), smoothstep(-4000.0, 9000.0, Sw.mul(U.uWallTop.w)).mul(1.6).add(0.15), U.uWallTop.z);
    const tower = n2(() => tnoise(vec2(Sw.div(1900.0).add(Yw.div(30000.0)), Yw.div(9000.0).add(1.7))), 0.0).toVar();
    const faceCol = U.uWallCol.mul(skyD.mul(skyD).mul(1.3).add(0.15)).add(U.uWallLit.mul(diff).mul(side))
      .mul(occ).mul(dark).mul(strI.mul(U.uWallShape.y.mul(U.uFace2.y).mul(0.45)).add(1.0)).mul(tower.mul(U.uWallShape.y).add(1.0)).toVar();
    // the roll: lumpy cloud, its base turned down (near black) and its upper part to the sky; the
    // shading follows the billows and the ragged outline, never a cylinder (round three: no laminar
    // bands, no highlight running along it)
    const Nr = normalize(vec3(B.y.mul(-0.9), B.z.mul(-0.9).add(mix(float(-0.75), float(0.3), smoothstep(0.0, 0.8, v))), 1.0)).toVar();
    const rollCol = U.uWallCol.mul(pow(clamp(Nr.y.mul(0.6).add(0.45), 0.0, 1.0), 2.0).mul(1.2).add(0.1)).mul(B.x.mul(0.7).add(0.5))
      .add(U.uWallLit.mul(max(dot(Nr, Lw), 0.0)).mul(side).mul(0.6)).toVar();
    // (its upper part catches the sky like the face behind it, so the top edge is cloud meeting
    // cloud, never a dark silhouette)
    rollCol.assign(mix(rollCol, faceCol.mul(1.08), smoothstep(0.25, 1.0, v).mul(0.85)));
    // the underside: dark, receding in perspective
    // (round three: lumpy pouches, not long rolls)
    const underCol = U.uUnder.mul(smoothstep(0.25, 0.95, B.x).mul(1.4).add(0.35)).toVar();
    // under the shelf: rain curtains in slanted shafts, ground haze at the foot, and at one end a
    // strip of paler lit rain
    const sl = Sw.add(Yw.mul(0.18));
    const shafts = nz(() => tnoise(vec2(sl.div(700.0), 11.0)).mul(0.6).add(n2(() => tnoise(vec2(sl.div(170.0), 4.0)), 0.0).mul(0.4)).mul(0.5).add(0.5), 0.5).toVar();
    const yb = clamp(Yw.div(hs), 0.0, 1.0).toVar();
    const rainCol = mix(U.uUnder.mul(1.5), sky.mul(0.3), smoothstep(0.3, 0.85, shafts).mul(0.5).mul(U.uWallShape.x).add(0.08)).toVar();
    const strip = smoothstep(U.uStrip.x, U.uStrip.y, Sw).mul(U.uStrip.z).toVar();
    const stripCol = mix(sky, U.uFringe, 0.6).mul(1.5).mul(float(1.0).sub(smoothstep(0.4, 0.8, shafts).mul(0.45)));
    rainCol.assign(mix(rainCol, stripCol, strip.mul(smoothstep(0.0, 0.5, yb).mul(0.6).add(0.4))));
    const foot = exp(max(Yw, 0.0).negate().div(hs.mul(0.16))).toVar();
    const belowCol = mix(rainCol, sky.mul(0.75).add(U.uFringe.mul(0.12)), foot.mul(0.6)).toVar();
    // the parts, front to back
    const col = belowCol.toVar();
    col.assign(mix(col, underCol, mU));
    col.assign(mix(col, rollCol, mR));
    col.assign(mix(col, faceCol, mF));
    const t = mix(mix(mix(tW, ts, mU), tf, mR), tW, mF).toVar();
    const Y = mix(mix(mix(Yw, hs, mU), Yf, mR), Yw, mF).toVar();
    // (the shelf's pouches, its dissolving and its scud are drawn in the sky only; the rippled water
    // and the haze do without them)
    // the torn scud under the shelf's base: soft wisps at three scales, each scale torn by the one
    // above it, thinning with depth below the base, and gone along whole stretches of the edge
    const below = clamp(hBot.sub(Yf).div(U.uShelf.w.mul(U.uShelf.y)), 0.0, 1.0).toVar();
    const f1 = G2.f1;
    const f2 = G2.f2;
    const f3 = G2.f3;
    const xs = f1.mul(0.5).add(f2.mul(0.33)).add(f3.mul(0.17)).mul(0.5).add(0.5).toVar();
    const pres = G2.pres;
    const thr = below.mul(0.3).add(0.62).sub(pres.mul(0.22));
    const fm = smoothstep(thr.sub(0.02), thr.add(0.24), xs).mul(float(1.0).sub(smoothstep(0.7, 1.0, below)))
      .mul(float(1.0).sub(mR.mul(smoothstep(0.0, 0.3, v)))).mul(U.uFace3.z).toVar();
    col.assign(mix(col, U.uFringe.mul(xs.mul(0.7).add(0.45)).mul(diff.mul(0.3).add(0.7)), fm.mul(0.85)));
    t.assign(mix(t, tf, fm));
    // the light deep inside, through the thin places: brightest in the creases and along the billows'
    // edges (lit from behind), scattered evenly in the rain, barely through the roll and the underside
    const g = patches(Sw, Yw, detail).toVar();
    const slope = length(B.yz).mul(rel);
    // (it gets through where the cloud is thin, and most along the lobes' steep edges: a silver
    // lining on each billow seen against the light, never a round spot)
    const rim = smoothstep(0.15, 1.3, B.w).toVar();
    const trFace = rim.mul(0.3).add(smoothstep(0.85, 0.5, B.x).mul(0.55)).mul(U.uFace3.x).add(0.06);
    const tr = mix(mix(mix(shafts.mul(0.12).add(0.04).mul(U.uWallShape.z.add(1.0)), float(1.0).sub(B.x).mul(0.16), mU), mix(float(0.03), trFace, smoothstep(0.3, 1.0, v)), mR), trFace, mF).mul(float(1.0).sub(fm.mul(0.7)));
    // (the haze over the ground and the wet stone's blur take only a little of it, so the plain stays
    // dark while the water, which mirrors the wall itself, carries the light)
    const inner = U.uSheetCol.mul(g).mul(tr).mul(detail >= 1 ? 1.0 : 0.35).toVar();
    // haze: distance, thicker low down; above hazeY the face is lost in high haze
    const hzD = float(1.0).sub(exp(t.mul(U.uWallHaze.x).negate()));
    const hzL = exp(max(Y, 0.0).negate().div(U.uWallHaze.z)).mul(U.uWallHaze.y);
    const hz = float(1.0).sub(float(1.0).sub(hzD).mul(float(1.0).sub(hzL))).toVar();
    const out = mix(col, sky, hz).add(inner.mul(float(1.0).sub(hz.mul(0.6)))).toVar();
    out.assign(mix(out, mix(U.uWallHigh, sky, 0.35), smoothstep(U.uWallTop.x, U.uWallTop.y, Yw).mul(mF)));
    const half = U.uWallGeo.w;
    const a = smoothstep(half, half.mul(0.72), abs(Sw)).mul(w.w).mul(step(1e-3, dnRaw)).toVar();
    // (after) the face has a top: billowed, it gives way to the open sky
    If(U.uFace2.z.greaterThan(0.0), () => {
      a.mulAssign(float(1.0).sub(smoothstep(U.uWallTop.x, U.uWallTop.y, Yw.sub(B.x.sub(0.55).mul(U.uFace2.z))).mul(mF)));
    });
    return vec4(out, a);
  };

  const skyColor = (rd, detail) => {
    const sky = skyBase(rd).toVar();
    const wl = wall(rd, sky, detail).toVar();
    return mix(detail >= 2 ? sky.add(streaks(rd)) : sky, wl.xyz, wl.w);
  };

  // distance haze, thicker toward the wall; ground beyond the wall's foot is inside it
  const fogAmount = (rd, dist) => {
    const hz = rd.xz.div(max(length(rd.xz), 1e-4)).toVar();
    const side = smoothstep(0.2, 0.95, dot(hz, U.uWallN));
    const f = float(1.0).sub(exp(dist.mul(U.uFog.x.add(U.uFog.y.mul(side))).negate())).toVar();
    const foot = U.uWallGeo.x.div(max(dot(hz, U.uWallN), 1e-3));
    return max(f, smoothstep(foot.mul(0.55), foot.mul(0.92), dist));
  };
  const fogColor = (rd) => skyColor(normalize(vec3(rd.x, 0.004, rd.z)), 0);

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
    const rv0 = max(float(G.riserW), length(positionLocal.xz).mul(RISER_R)).toVar();
    const g0 = ground(gxz, U.uGround.x, rv0, mesa(gxz, rv0));
    const gy = max(g0.x, g0.y);
    groundMat.positionNode = vec3(positionLocal.x, gy, positionLocal.z);
  }
  const vXZ = varying(positionLocal.xz.add(uGridOrigin), 'vXZ');
  groundMat.fragmentNode = Fn(() => {
    const ro = cameraPosition;
    const xz = vXZ.toVar();
    const fw = length(fwidth(xz)).toVar();
    const rw = max(max(float(G.riserW), fw.mul(1.2)), length(xz.sub(uGridOrigin)).mul(RISER_R)).toVar();
    const mz = mesa(xz, rw).toVar();
    const g = ground(xz, U.uGround.x, rw, mz).toVar();
    const P = vec3(xz.x, max(g.x, g.y), xz.y).toVar();
    const toP = P.sub(ro).toVar();
    const dist = length(toP).toVar();
    const rd = toP.div(dist).toVar();
    const V = rd.negate().toVar();

    // the stone's normal by differences over about a pixel (the risers stay crisp near, soften far)
    const e = max(fw.mul(0.6), 0.012).toVar();
    const hx = ground(xz.add(vec2(e, 0.0)), U.uGround.x, rw, mz).x;
    const hz = ground(xz.add(vec2(0.0, e)), U.uGround.x, rw, mz).x;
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
    // (blurred: the open sky, or toward the wall the wall's own low colour, which is the haze colour
    // along the view; one wall evaluation per pixel serves both)
    const fc = fogColor(rd).toVar();
    const toWall = smoothstep(-0.1, 0.35, dot(normalize(Rs.xz), U.uWallN));
    stone.addAssign(mix(skyBase(Rs), fc.mul(1.2), toWall).mul(fr).mul(wetAmt).mul(0.22));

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
      const refl = skyColor(R, 1);
      const fw2 = pow(float(1.0).sub(max(dot(nw, V), 0.0)), 5.0).mul(0.98).add(0.02);
      const under = lightOn(U.uAlb.mul(0.6), vec3(0.0, 1.0, 0.0)).mul(exp(depth.mul(-30.0)));
      const water = mix(under, refl, fw2).add(U.uSparkCol.mul(rv).mul(U.uRiverB.y).mul(0.05));
      col.assign(mix(stone, water, wAmt));
    });

    const fog = fogAmount(rd, dist).toVar();
    col.assign(mix(col, fc, fog));
    return vec4(finish(col), 1.0);
  })();

  // ---------------------------------------------------------------- sky
  const skyMat = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false });
  skyMat.fragmentNode = Fn(() => {
    const rd = normalize(positionWorld.sub(cameraPosition)).toVar();
    return vec4(finish(skyColor(rd, 2)), 1.0);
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

  // ---------------------------------------------------------------- sparks: filaments
  // Each spark is a thin streak from its tail A to its head B a few centimetres over the stone, drawn
  // as a quad turned about its own axis to face the eye (four vertices per streak, one draw).
  // aD: [half width (m), strength, unused, unused]. A streak thinner than a pixel is drawn about a
  // pixel and a half wide, dimmed so it keeps its total light. Bright at the head, fading to the tail.
  const makeStreaks = (count, A, Bp, Dd, reflections) => {
    const g = new THREE.BufferGeometry();
    const n4 = count * 4;
    const pa = new Float32Array(n4 * 3), pb = new Float32Array(n4 * 3), pc = new Float32Array(n4 * 2), pd = new Float32Array(n4 * 4);
    const idx = new Uint32Array(count * 6);
    const corner = [[0, -1], [1, -1], [1, 1], [0, 1]];
    for (let i = 0; i < count; i++) {
      for (let k = 0; k < 4; k++) {
        const v = i * 4 + k;
        pa.set(A.subarray(i * 3, i * 3 + 3), v * 3); pb.set(Bp.subarray(i * 3, i * 3 + 3), v * 3);
        pc.set(corner[k], v * 2); pd.set(Dd.subarray(i * 4, i * 4 + 4), v * 4);
      }
      idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
    }
    g.setAttribute('position', new THREE.BufferAttribute(pa, 3));
    g.setAttribute('aB', new THREE.BufferAttribute(pb, 3));
    g.setAttribute('aC', new THREE.BufferAttribute(pc, 2));
    g.setAttribute('aD', new THREE.BufferAttribute(pd, 4));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: !reflections, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    const a0 = attribute('position', 'vec3'), b0 = attribute('aB', 'vec3'), c0 = attribute('aC', 'vec2'), d0 = attribute('aD', 'vec4');
    const ax = b0.sub(a0);
    const len = max(length(ax), 1e-4);
    const dirW = ax.div(len);
    const mid = mix(a0, b0, c0.x);
    const toC = cameraPosition.sub(mid);
    const dist = length(toC);
    const side = normalize(cross(dirW, toC.div(dist)).add(vec3(0.0, 1e-5, 0.0)));
    const hw = max(d0.x, dist.mul(U.uPxA).mul(0.75));
    mat.positionNode = mid.add(side.mul(c0.y.mul(hw).mul(3.0))).add(dirW.mul(c0.x.mul(2.0).sub(1.0)).mul(hw).mul(1.5));
    const vAcross = varying(c0.y.mul(3.0), 'vAcross');
    const vAlong = varying(c0.x, 'vAlong');
    const vK = varying(d0.x.div(hw), 'vK');
    const vS = varying(d0.y.mul(exp(dist.mul(U.uFog.x).negate())), 'vS');
    mat.colorNode = Fn(() => {
      const core = exp(vAcross.mul(vAcross).mul(-1.6)).mul(vK);
      const along = pow(smoothstep(0.0, 0.9, vAlong), 1.6).mul(float(1.0).sub(smoothstep(0.9, 1.0, vAlong).mul(0.5)));
      return srgbEncode(aces(U.uSparkCol.mul(vS).mul(core).mul(along).mul(U.uExposure)));
    })();
    mat.opacityNode = float(1.0);
    const mesh = new THREE.Mesh(g, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = reflections ? 1 : 3;
    return mesh;
  };

  // ---------------------------------------------------------------- buds: stone shells
  // core: per instance, the light's world position (open buds), or w = 0 (shut). aSeam: 1 at a
  // plate's side edges, 0 at its middle; an open bud's light shows only as a thin seam there.
  const makeBudMaterial = (coreAttr) => {
    const C = instancedBufferAttribute(coreAttr, 'vec4');
    const seam = attribute('aSeam', 'float');
    const m = new THREE.MeshBasicNodeMaterial();
    m.fragmentNode = Fn(() => {
      const P = positionWorld.toVar();
      const toP = P.sub(cameraPosition).toVar();
      const dist = length(toP).toVar();
      const rd = toP.div(dist);
      const n = normalize(normalWorld).toVar();
      // shell plates: dark layered mineral, banded along the height, a little pitted
      const band = vnoise(vec2(P.y.mul(38.0), P.x.add(P.z).mul(3.0))).mul(0.22);
      const grain = vnoise(vec2(P.x.add(P.z).mul(29.0), P.y.mul(53.0))).mul(0.12);
      const alb = U.uAlb.mul(0.85).mul(band.add(grain).add(1.0)).toVar();
      const col = lightOn(alb, n).toVar();
      const ndv = max(dot(n, rd.negate()), 0.0).toVar();
      // (round three: a dull shell; the sky's sheen at its edges was a hard pale rim in the bright looks)
      const fr = pow(float(1.0).sub(ndv), 5.0).mul(0.5).add(0.03);
      const Rr = reflect(rd, n).toVar();
      Rr.y.assign(abs(Rr.y));
      col.addAssign(skyBase(Rr).mul(fr).mul(0.05));
      // the light inside an open bud: a thin seam between the plates, and a little on the faces near it
      const dv = C.xyz.sub(P).toVar();
      const d2 = dot(dv, dv);
      col.addAssign(U.uBudCol.mul(C.w).mul(0.006).div(d2.add(0.01)).mul(max(dot(n, dv.div(sqrt(d2).add(1e-4))), 0.0)));
      // (round three: the seam fades where the plate turns edge-on, so a silhouette never carries a
      // pale outline)
      col.addAssign(U.uBudCol.mul(C.w).mul(pow(seam, 16.0)).mul(0.12).mul(smoothstep(0.12, 0.55, ndv)));
      col.assign(mix(col, fogColor(rd), fogAmount(rd, dist)));
      return vec4(finish(col), 1.0);
    })();
    return m;
  };
  const coreMat = new THREE.MeshBasicNodeMaterial();
  coreMat.fragmentNode = Fn(() => {
    const dist = length(positionWorld.sub(cameraPosition));
    return vec4(finish(U.uBudCol.mul(0.4).mul(exp(dist.mul(U.uFog.x).negate()))), 1.0);
  })();

  // ---------------------------------------------------------------- probe (GPU formula vs height.js)
  const probe = new THREE.MeshBasicNodeMaterial({ depthWrite: false, depthTest: false });
  probe.vertexNode = vec4(positionLocal.xy, 0.0, 1.0);
  probe.fragmentNode = Fn(() => {
    const idx = floor(uv().mul(8.0)).toVar();
    const pp = uProbeO.add(vec2(idx.x.mul(13.7).sub(idx.y.mul(5.1)), idx.y.mul(11.3).add(idx.x.mul(2.9)))).toVar();
    const g = ground(pp, U.uGround.x, float(G.riserW), mesa(pp, float(G.riserW)));
    return vec4(g.x, g.y, idx.x, idx.y);
  })();

  return {
    ground: groundMat, sky: skyMat, probe, makeLights, makeStreaks, makeBudMaterial, coreMat, uniforms: U,
    set(name, v) {
      const u = name === 'uGridOrigin' ? uGridOrigin : name === 'uProbeO' ? uProbeO : U[name];
      if (typeof u.value === 'number') u.value = v; else u.value.fromArray(v);
    },
  };
}
