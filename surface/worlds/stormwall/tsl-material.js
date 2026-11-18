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
  log2, luminance, sign,
} from 'three/tsl';
import { G, GRID, DEG, UNIFORM_TYPES } from './params.js';
import { ROCK, GRAIN, GRIT, DEC } from './stone-bake.js';

const CX = Math.cos(G.crackDeg * DEG), CZ = Math.sin(G.crackDeg * DEG);
// a riser is at least this share of its distance from the eye wide (about four grid cells), in the
// mesh and in the shading alike, so a far riser never draws a sawtooth across the polar grid
const RISER_R = 0.025;
const RISER_MESH = 0.06;
// (round four) the most the broken-edge shifts can move a tread's level, as a share of a step, and
// the share of a step within which a riser's foot is read (the grit and fragments there)
const EDGE_F = (G.edge.a1 + G.edge.a2 + G.edge.a3) / G.step + 0.002;
const FOOT_F = 0.1;
// wind ripples on the pools (round four): short wavelets, only inside drifting wind patches (a cat's
// paw), so the water is a still mirror nearly everywhere (angle, wavelength m, slope)
const RIPS = [[0.30, 0.07, 0.07], [1.20, 0.11, 0.06], [-0.50, 0.17, 0.05], [0.80, 0.27, 0.04], [-1.10, 0.43, 0.03]];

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
  // (round four: the slopes are box-blurred over a few texels, so where two lobes meet the light
  // turns over softly instead of drawing a crease line)
  {
    const R = 5, tmp = new Float32Array(N * N * 2), src = new Float32Array(N * N * 2);
    const fromHalf = THREE.DataUtils.fromHalfFloat;
    for (let i = 0; i < N * N; i++) { src[i * 2] = fromHalf(data[i * 4 + 1]); src[i * 2 + 1] = fromHalf(data[i * 4 + 2]); }
    for (const pass of [0, 1]) {
      const a = pass === 0 ? src : tmp, b = pass === 0 ? tmp : src;
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        let sx = 0, sy = 0;
        for (let k = -R; k <= R; k++) {
          const xx = pass === 0 ? (x + k + N) % N : x, yy = pass === 0 ? y : (y + k + N) % N;
          const o = (yy * N + xx) * 2; sx += a[o]; sy += a[o + 1];
        }
        const o = (y * N + x) * 2; b[o] = sx / (2 * R + 1); b[o + 1] = sy / (2 * R + 1);
      }
    }
    for (let i = 0; i < N * N; i++) { data[i * 4 + 1] = half(src[i * 2]); data[i * 4 + 2] = half(src[i * 2 + 1]); }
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

export function createTslMaterials(values, stone) {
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

  // vec4(height, water level here, f: where on the tread 0..1 (0 at the edge that drops to the tread
  // below, 1 - rf at the foot of the riser up to the next), S: metres of ground per unit of f). mz: the
  // far mesa's height here (mesa(p, rw)), passed
  // in so the two neighbours a pixel's normal is taken from reuse the pixel's own (a mesa's top is
  // flat; its edge is far off and a pixel or two wide)
  const ground = Fn(([p, wl, rw, mz, ed]) => {
    const b = base(p).toVar();
    const tw = vnoiseD(p.mul(G.treadWarpF).add(vec2(9.3, 2.6))).toVar();
    // (round four) the tread edges are broken: a wander over a metre or so and blocks (near only,
    // ed), and at every distance a kinked wander over metres. These shifts move only the edges, by
    // at most EDGE_F of a step, so they are computed only where the point is that close to an edge
    // or to a riser's foot; elsewhere they cannot change the height (the result is exact)
    const E = G.edge;
    const bb = b.x.add(tw.x.mul(G.treadWarpA)).toVar();
    const t0 = bb.div(G.step);
    const f0 = t0.sub(floor(t0));
    const g0 = length(b.yz.add(tw.yz.mul(G.treadWarpA * G.treadWarpF))).add(1e-4);
    const rf0 = clamp(g0.mul(rw).div(G.step), 0.004, 0.6);
    // (and only where they can show: the kinked wander is under a pixel past about 100 m (rw there is
    // the riser widened to its distance), the near terms past about 20 m (ed))
    const ef = float(1.0).sub(smoothstep(2.0, 3.0, rw)).toVar();
    If(and(ef.greaterThan(0.0), or(f0.lessThan(EDGE_F), f0.greaterThan(float(1.0 - EDGE_F - FOOT_F).sub(rf0)))), () => {
      const near = float(0.0).toVar();
      If(ed.greaterThan(0.0), () => {
      const en = vnoise(p.mul(E.f1).add(vec2(2.3, -7.1)));
      // (blocks: a value per cell of two skewed lattices, not interpolated, so the edge jumps at the
      // cells' sides: straight runs, corners and notches, like a broken bed of rock)
      // (the lattice is warped by the wander, so the blocks come in uneven lengths; a cell's value
      // turns to the next over the middle third of the cells' meeting, a steep step the mesh can
      // follow, not a cliff it would cut into slivers)
      const blk = (c, a, s0) => {
        const q0 = vec2(p.x.mul(Math.cos(a)).sub(p.y.mul(Math.sin(a))), p.x.mul(Math.sin(a)).add(p.y.mul(Math.cos(a)))).div(c).add(en.mul(0.55));
        const q = vec2(q0.x, q0.y.add(q0.x.mul(0.37))).toVar();
        const i = floor(q).toVar();
        const u = smoothstep(0.35, 0.65, q.sub(i)).toVar();
        const ix = int(i.x).add(int(s0)), iy = int(i.y);
        const v = mix(mix(hash2(ix, iy), hash2(ix.add(int(1)), iy), u.x), mix(hash2(ix, iy.add(int(1))), hash2(ix.add(int(1)), iy.add(int(1))), u.x), u.y);
        return v.mul(2.0).sub(1.0);
      };
      const eq = blk(E.c1, 0.44, 17);
      near.assign(en.mul(E.a1).add(eq.mul(E.a2)).mul(ed));
      });
      // (the kinked wander: a creased noise, so the edge turns in corners and straight-ish runs)
      const ek = abs(vnoise(p.mul(E.f3).add(vec2(1.7, -2.9)))).mul(2.0).sub(1.0);
      bb.addAssign(near.add(ek.mul(E.a3).mul(ef)));
    });
    const t = bb.div(G.step).toVar();
    const k = floor(t).toVar();
    const f = t.sub(k);
    const g = g0;
    const rf = rf0.toVar();
    const u = clamp(f.sub(float(1.0).sub(rf)).div(rf), 0.0, 1.0).toVar();
    const rise = u.mul(u).mul(float(3.0).sub(u.mul(2.0)));
    const micro = vnoise(p.mul(G.microF[0]).add(vec2(-3.7, 5.1))).mul(G.microA[0])
      .add(vnoise(p.mul(G.microF[1]).add(vec2(7.7, -1.3))).mul(G.microA[1]));
    const lg = float(0.0).toVar();
    If(length(p.sub(vec2(LG.x, LG.z))).lessThan(LG.r + LG.edge + LG.warpA * 1.35 + 0.5), () => { lg.assign(ledge(p)); });
    lg.addAssign(mz);
    const h = k.add(rise).mul(G.step).add(micro).add(lg);
    const W = select(lg.greaterThan(0.02), float(-1e4), k.mul(G.step).add(wl));
    return vec4(h, W, f, float(G.step).div(g));
  }).setLayout({ name: 'swGround', type: 'vec4', inputs: [{ name: 'p', type: 'vec2' }, { name: 'wl', type: 'float' }, { name: 'rw', type: 'float' }, { name: 'mz', type: 'float' }, { name: 'ed', type: 'float' }] });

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
    // (round four) fine turbulence on the cloud (sky only): three octaves below the smallest billow,
    // each warped by the one above, faded once its cells are under a few pixels. It roughens the lit
    // edges and the outlines, so the cloud is ragged at every scale
    const turb = float(0.0).toVar();
    if (detail >= 2) {
      const tk = U.uBillow.w.mul(2.6);
      const tq = vec2(Sw, Yw.mul(U.uFace3.y)).mul(tk).toVar();
      // (each octave fades on its own once its cells are under a few pixels)
      const mk = tW.mul(U.uPxA).mul(tk).toVar();
      const fa1 = float(1.0).sub(smoothstep(0.04, 0.12, mk)).toVar();
      If(fa1.greaterThan(0.0), () => {
        const fa2 = float(1.0).sub(smoothstep(0.04, 0.12, mk.mul(2.3)));
        const fa3 = float(1.0).sub(smoothstep(0.04, 0.12, mk.mul(5.9)));
        const t1 = tnoiseH(tq).toVar();
        const t2 = tnoiseH(tq.mul(2.3).add(vec2(t1.mul(0.7), 5.1))).mul(fa2).toVar();
        const t3 = tnoiseH(tq.mul(5.9).add(vec2(1.7, t2.mul(0.9)))).mul(fa3);
        turb.assign(t1.mul(0.5).add(t2.mul(0.3)).add(t3.mul(0.15)).mul(fa1).mul(0.7));
      });
    }
    const wisp = G2.wisp.mul(Rr.mul(0.12)).mul(U.uShelf2.w).add(turb.mul(Rr.mul(0.3)));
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
    // (round four: deeper self-shadow between the billows)
    const occ = pow(smoothstep(0.25, 0.95, B.x), 1.3).mul(0.8).add(0.2).toVar();
    const strI = n2(() => tnoise(vec2(cFace.x.div(400.0), cFace.y.div(2200.0))), 0.0).toVar();
    const dark = mix(float(1.0), float(0.35), smoothstep(800.0, 7000.0, Yw));
    const side = mix(float(1.0), smoothstep(-4000.0, 9000.0, Sw.mul(U.uWallTop.w)).mul(1.6).add(0.15), U.uWallTop.z);
    const tower = n2(() => tnoise(vec2(Sw.div(1900.0).add(Yw.div(30000.0)), Yw.div(9000.0).add(1.7))), 0.0).toVar();
    const faceCol = U.uWallCol.mul(skyD.mul(skyD).mul(1.3).add(0.15)).add(U.uWallLit.mul(diff).mul(side))
      .mul(occ).mul(dark).mul(strI.mul(U.uWallShape.y.mul(U.uFace2.y).mul(0.45)).add(1.0)).mul(tower.mul(U.uWallShape.y).add(1.0)).toVar();
    faceCol.mulAssign(turb.mul(diff.mul(0.6).add(0.35)).add(1.0));
    // the roll: lumpy cloud, its base turned down (near black) and its upper part to the sky; the
    // shading follows the billows and the ragged outline, never a cylinder (round three: no laminar
    // bands, no highlight running along it)
    const Nr = normalize(vec3(B.y.mul(-0.9), B.z.mul(-0.9).add(mix(float(-0.75), float(0.3), smoothstep(0.0, 0.8, v))), 1.0)).toVar();
    const rollCol = U.uWallCol.mul(pow(clamp(Nr.y.mul(0.6).add(0.45), 0.0, 1.0), 2.0).mul(1.2).add(0.1)).mul(B.x.mul(0.7).add(0.5))
      .add(U.uWallLit.mul(max(dot(Nr, Lw), 0.0)).mul(side).mul(0.6)).mul(turb.mul(0.45).add(1.0)).toVar();
    // (its upper part catches the sky like the face behind it, so the top edge is cloud meeting
    // cloud, never a dark silhouette)
    rollCol.assign(mix(rollCol, faceCol.mul(1.08), smoothstep(0.25, 1.0, v).mul(0.85)));
    // (round four: where the roll dissolves into the face, its dark base goes too, so no thin dark
    // line is left along its foot)
    rollCol.assign(mix(rollCol, faceCol, dis.mul(0.9)));
    // the underside: dark, receding in perspective
    // (round three: lumpy pouches, not long rolls)
    const underCol = U.uUnder.mul(smoothstep(0.25, 0.95, B.x).mul(1.4).add(0.35)).toVar();
    // under the shelf: rain curtains in slanted shafts, ground haze at the foot, and at one end a
    // strip of paler lit rain
    // (round four: the slant wanders along the wall, the density comes and goes in long stretches,
    // and the shafts break up a little with height)
    const sl = Sw.add(Yw.mul(nz(() => tnoise(vec2(Sw.div(5200.0), 2.2)).mul(0.12), 0.0).add(0.2))).toVar();
    const env = nz(() => smoothstep(-0.5, 0.5, tnoise(vec2(sl.div(2600.0), 7.7))), 0.6);
    const shafts = nz(() => tnoise(vec2(sl.div(700.0), 11.0)).mul(0.5)
      .add(n2(() => tnoise(vec2(sl.div(170.0), Yw.div(2500.0).add(4.0))).mul(0.3).add(tnoise(vec2(sl.div(55.0), Yw.div(900.0).add(1.0))).mul(0.2)), 0.0))
      .mul(0.5).add(0.5).mul(env.mul(0.7).add(0.3)), 0.5).toVar();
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
      a.mulAssign(float(1.0).sub(smoothstep(U.uWallTop.x, U.uWallTop.y, Yw.sub(B.x.sub(0.55).add(turb.mul(0.45)).mul(U.uFace2.z))).mul(mF)));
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
  // (round four) the air: distance haze that also takes the colour out (aerial perspective), and a
  // thin mist lying low in drifting patches (uMist: density per metre, top height, patch size, lift)
  const airOver = (col, fc, fog, P, rd, dist) => {
    const out = mix(col, vec3(luminance(col)), fog.mul(0.6)).toVar();
    out.assign(mix(out, fc, fog));
    If(U.uMist.x.greaterThan(0.0), () => {
      const rel = max(cameraPosition.y.sub(P.y), 0.05);
      const path = dist.mul(min(float(1.0), U.uMist.y.div(rel)));
      const pq = vec2(dot(P.xz, vec2(CX, CZ)).div(U.uMist.z.mul(2.5)), dot(P.xz, vec2(-CZ, CX)).div(U.uMist.z)).toVar();
      const patch = smoothstep(-0.25, 0.75, tnoise(pq.add(7.0)));
      const m = float(1.0).sub(exp(path.mul(U.uMist.x).mul(patch).negate()));
      out.assign(mix(out, fc.mul(U.uMist.w), m.mul(0.85)));
    });
    return out;
  };

  // light on a surface of albedo alb and normal n: the sky, the key, the wall's inner light
  const lightOn = (alb, n) => {
    const amb = mix(U.uAmbGround, U.uAmbSky, n.y.mul(0.5).add(0.5));
    const key = U.uKeyCol.mul(max(dot(n, U.uKeyDir), 0.0));
    const wg = U.uWallGlow.mul(max(dot(n, U.uWallLDir).add(0.25), 0.0).div(1.25));
    return alb.mul(amb.add(key).add(wg));
  };

  const srgbEncode = Fn(([c]) => {
    return mix(c.mul(12.92), pow(c, vec3(1.0 / 2.4)).mul(1.055).sub(0.055), step(vec3(0.0031308), c));
  }).setLayout({ name: 'srgbEncode', type: 'vec3', inputs: [{ name: 'c', type: 'vec3' }] });
  // (round four) a filmic curve with a long shoulder (AgX), so highlights roll off and desaturate as a
  // photograph's do instead of clipping; a little contrast back in the mid-tones, and a true black
  // (AgX's log encoding and contrast curve per channel, without its gamut matrices, which cost a
  // tenth of a millisecond over the frame; the highlights are desaturated as they roll off instead)
  const agxLite = Fn(([c]) => {
    const x = clamp(log2(max(c, vec3(1e-10))).add(12.47393).div(16.5), 0.0, 1.0).toVar();
    const x2 = x.mul(x).toVar(), x4 = x2.mul(x2).toVar();
    const y = x4.mul(x2).mul(15.5).sub(x4.mul(x).mul(40.14)).add(x4.mul(31.96)).sub(x2.mul(x).mul(6.868)).add(x2.mul(0.4298)).add(x.mul(0.1191)).sub(0.00232);
    const o = pow(max(y, vec3(0.0)), vec3(2.2)).toVar();
    const L = dot(o, vec3(0.2126, 0.7152, 0.0722));
    return clamp(mix(o, vec3(L), smoothstep(0.45, 1.0, L).mul(0.55)), 0.0, 1.0);
  }).setLayout({ name: 'agxLite', type: 'vec3', inputs: [{ name: 'c', type: 'vec3' }] });
  const tone = (c) => {
    const t = agxLite(c.mul(U.uExposure)).toVar();
    return mix(t, t.mul(t).mul(float(3.0).sub(t.mul(2.0))), 0.35);
  };
  const finish = (col) => {
    const o = srgbEncode(tone(col));
    const dth = hash2(int(screenCoordinate.x), int(screenCoordinate.y)).sub(0.5);
    return o.add(vec3(dth.div(255.0)));
  };

  // ---------------------------------------------------------------- ground and water
  const groundMat = new THREE.MeshBasicNodeMaterial();
  {
    const gxz = positionLocal.xz.add(uGridOrigin);
    // (round four) the mesh's risers are wider than the shading's (RISER_MESH), so a ramp spans several
    // of the mesh's cells whichever way it runs and the triangles never cut it into a saw; the
    // shading draws the true, narrower riser on it
    const rv0 = max(float(G.riserW), length(positionLocal.xz).mul(RISER_MESH)).toVar();
    // (the broken edges are geometry only where the mesh is fine enough to follow them; further off
    // the shading carries them, inside the widened riser)
    const g0 = ground(gxz, U.uGround.x, rv0, mesa(gxz, rv0), float(1.0).sub(smoothstep(0.33, 0.45, max(float(G.riserW), length(positionLocal.xz).mul(RISER_R)))));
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
    // (the same fade as the mesh's, by distance, so the shading and the mesh agree on the edges; a
    // fade by the pixel's footprint changes from one triangle to the next and draws them)
    const ed = float(1.0).sub(smoothstep(0.33, 0.45, max(float(G.riserW), length(xz.sub(uGridOrigin)).mul(RISER_R)))).toVar();
    const g = ground(xz, U.uGround.x, rw, mz, ed).toVar();
    const P = vec3(xz.x, max(g.x, g.y), xz.y).toVar();
    const toP = P.sub(ro).toVar();
    const dist = length(toP).toVar();
    const rd = toP.div(dist).toVar();
    const V = rd.negate().toVar();

    // the terrace's own slope by differences over about a pixel (the risers stay crisp near, soften far)
    const e = max(fw.mul(0.6), 0.012).toVar();
    const hx = ground(xz.add(vec2(e, 0.0)), U.uGround.x, rw, mz, ed).x;
    const hz = ground(xz.add(vec2(0.0, e)), U.uGround.x, rw, mz, ed).x;
    const grad0 = vec2(hx.sub(g.x), hz.sub(g.x)).div(e).toVar();
    const slope = length(grad0).toVar();
    const onRiser = smoothstep(0.3, 1.0, slope).toVar();
    const rf = clamp(rw.div(g.w), 0.004, 0.6);
    const footD = float(1.0).sub(rf).sub(g.z).mul(g.w).toVar();   // metres to the foot of the riser above

    // ---- the stone's detail: filtered fetches of the baked tiles (anisotropic, mipmapped: detail
    // fades with the pixel's footprint). Read at the top level so the derivatives are well defined.
    const AL = vec2(CX, CZ), AC = vec2(-CZ, CX);
    const ab = vec2(dot(xz, AL), dot(xz, AC)).toVar();             // along and across the bedding
    // (a slow warp, so the rock's 10 m tile never repeats in step)
    const wq0 = vec2(tnoise(xz.div(29.0)), tnoise(xz.div(29.0).add(vec2(17.0, 3.0)))).toVar();
    const wq = wq0.mul(1.8);
    const tR = texture(stone.rock, ab.add(wq).div(ROCK.tile)).toVar();
    const rot = (p, a) => vec2(p.x.mul(Math.cos(a)).sub(p.y.mul(Math.sin(a))), p.x.mul(Math.sin(a)).add(p.y.mul(Math.cos(a))));
    const tG = texture(stone.grain, rot(xz, 0.7).div(GRAIN.tile)).toVar();
    const tP = texture(stone.grit, rot(xz, -0.4).div(GRIT.tile)).toVar();
    const tF = texture(stone.grit, rot(xz, 1.9).div(GRIT.tile * 6.0)).toVar();
    // on a riser's face the rock is read standing up: along the edge and up the height, so the
    // bedding shows as strata and the blocks as broken steps
    const tan = normalize(vec2(grad0.y.negate(), grad0.x).add(vec2(1e-4, 0.0))).toVar();
    const tZ = texture(stone.rock, vec2(dot(xz, tan), P.y.mul(1.6)).div(ROCK.tile).add(vec2(0.37, 0.61))).toVar();
    // decode: heights (m), slopes in each tile's own frame
    const hR = tR.x.mul(DEC.rock[0]).add(DEC.rock[1]).toVar();
    const hG = tG.x.mul(DEC.grain[0]).add(DEC.grain[1]);
    const hP = tP.x.mul(DEC.grit[0]).add(DEC.grit[1]).toVar();
    const hF = tF.x.mul(DEC.grit[0] * 6.0).add(DEC.grit[1]).toVar();
    const sl = (t) => t.yz.mul(2.0).sub(1.0);
    const toWorld = (s2, a) => vec2(s2.x.mul(Math.cos(a)).add(s2.y.mul(Math.sin(a))), s2.y.mul(Math.cos(a)).sub(s2.x.mul(Math.sin(a))));
    const sR = sl(tR).toVar();
    const gR = AL.mul(sR.x).add(AC.mul(sR.y)).toVar();
    const gG = toWorld(sl(tG), 0.7), gP = toWorld(sl(tP), -0.4), gF = toWorld(sl(tF), 1.9);

    // ---- where grit lies: low places in the rock, its joints, the foot of a riser, in patches
    const patch = tnoise(xz.div(3.7).add(vec2(2.0, 7.0))).mul(0.7).toVar();
    const low = clamp(hR.negate().mul(55.0), 0.0, 1.0).add(float(0.5).sub(tR.w).mul(1.2));
    const foot = float(1.0).sub(smoothstep(0.0, tnoise(xz.div(2.1)).mul(0.35).add(0.55), footD)).mul(float(1.0).sub(onRiser.mul(0.6))).toVar();
    const gritA = clamp(low.mul(0.55).add(patch.mul(0.5)).add(foot.mul(0.6)).sub(0.25), 0.0, 1.0).toVar();
    // pebbles show first where the grit is thin, sand fills between them where it is thicker
    const cover = smoothstep(0.55, 0.9, gritA.add(hP.div(0.03).mul(0.45))).mul(float(1.0).sub(onRiser)).toVar();
    const frag = smoothstep(0.45, 0.75, foot.mul(0.8).add(hF.div(0.18).mul(0.9)).sub(0.25)).mul(foot).mul(float(1.0).sub(onRiser)).toVar();

    // ---- cracks as fractures: signed distance and direction; the width varies along the crack and
    // pinches out; the edges are broken by the rock's own grain; a groove with walls, a rounded lip
    const crack = (F, w0, k0) => {
      const a = dot(xz, AL).toVar(), c0 = dot(xz, AC).toVar();
      const c = c0.add(vnoise(vec2(a.div(F.warpL).add(5.5), c0.div(F.warpL).sub(2.5))).mul(F.warp))
        .add(vnoise(vec2(a.div(F.bendL).sub(3.1), c0.div(F.bendL).add(7.7))).mul(F.bend));
      const nd = vnoiseD(vec2(a.div(F.along).add(F.seed), c.div(F.across).add(F.seed * 1.7))).toVar();
      const gv = AL.mul(nd.y.div(F.along)).add(AC.mul(nd.z.div(F.across))).toVar();
      const gm = max(length(gv), 1e-3);
      const sd = nd.x.div(gm).toVar();
      const pn = tnoise(vec2(a.div(7.0).add(k0), c0.div(30.0))).toVar();
      const pin = smoothstep(-0.5, 0.3, pn).mul(vnoise(vec2(a.div(1.9).add(k0), 3.0)).mul(0.45).add(0.75));
      const w = w0.mul(pin).toVar();
      const dj = abs(sd).add(tG.x.sub(0.5).mul(0.006)).add(tR.w.sub(0.5).mul(0.008)).add(hP.mul(0.08)).toVar();
      return { sd, dir: gv.div(gm), w, dj, a };
    };
    const C1 = crack(G.crack1, U.uGround.y.mul(1.3), 0.0);
    // (the minor cracks only where they are wider than a fraction of a pixel; elsewhere they are gone)
    const C2 = { sd: float(1.0).toVar(), dir: vec2(1.0, 0.0).toVar(), w: float(0.0).toVar(), dj: float(1.0).toVar(), a: float(0.0).toVar() };
    If(fw.lessThan(0.3), () => {
      const c = crack(G.crack2, U.uGround.z.mul(1.4), 7.0);
      C2.sd.assign(c.sd); C2.dir.assign(c.dir); C2.w.assign(c.w); C2.dj.assign(c.dj); C2.a.assign(c.a);
    });
    const groove = (C) => {
      // 1 at the floor, 0 at the edge; a mean when the crack is under a pixel
      const q = clamp(float(1.0).sub(C.dj.div(max(C.w, 1e-5))), 0.0, 1.0);
      const aa = smoothstep(C.w.mul(0.7), C.w.mul(3.0), fw);
      return mix(smoothstep(0.0, max(fw.div(max(C.w, 1e-5)), 0.15), q).mul(q.mul(0.4).add(0.6)), C.w.div(fw.add(C.w)).mul(0.7), aa);
    };
    const ck1 = groove(C1).toVar(), ck2 = groove(C2).mul(float(1.0).sub(smoothstep(0.03, 0.3, fw))).toVar();
    const ck = max(ck1, ck2).toVar();
    // the walls and the lip bend the normal toward the crack's floor
    const near = float(1.0).sub(smoothstep(0.02, 0.15, fw));
    const lip1 = float(1.0).sub(smoothstep(C1.w, C1.w.add(0.02), C1.dj)).mul(float(1.0).sub(ck1)).mul(near);
    const lip2 = float(1.0).sub(smoothstep(C2.w, C2.w.add(0.008), C2.dj)).mul(float(1.0).sub(ck2)).mul(near);
    const gC = C1.dir.mul(sign(C1.sd)).mul(ck1.mul(1.6).add(lip1.mul(0.45)))
      .add(C2.dir.mul(sign(C2.sd)).mul(ck2.mul(1.2).add(lip2.mul(0.3)))).mul(near).toVar();
    // standing water in some stretches of the wide cracks, grit in others
    const ckWater = smoothstep(0.1, 0.5, tnoise(vec2(C1.a.div(3.3), 1.0))).mul(smoothstep(0.35, 0.7, ck1)).toVar();

    // ---- the normal: the terrace, the rock (lying flat on the treads, standing on the risers), the
    // grain where it is bare, the grit where it lies, the fragments at the risers' feet, the cracks
    const bare = float(1.0).sub(cover).mul(float(1.0).sub(frag)).toVar();
    const gRiser = tan.mul(sl(tZ).x.mul(0.8));
    const gD = mix(gR.mul(bare.mul(0.75).add(0.25)), gRiser, onRiser)
      .add(gG.mul(bare).mul(0.6)).add(gP.mul(cover)).add(gF.mul(frag)).sub(gC).toVar();
    const grad = grad0.add(gD).toVar();
    const n = normalize(vec3(grad.x.negate(), 1.0, grad.y.negate())).toVar();

    // ---- wetness: wet near the water and in low places, drying on the high blocks, in patches
    const aboveW = g.x.add(hR).add(0.004).sub(g.y).toVar();          // the rock's height over this tread's water level
    const wetP = tnoise(xz.div(5.5).add(vec2(11.0, 4.0))).mul(0.6).add(wq0.x.mul(0.45)).toVar();
    const wet = clamp(float(1.0).sub(smoothstep(0.0, 0.07, aboveW)).add(wetP.mul(0.8)).add(0.05).add(clamp(hR.negate().sub(0.004), 0.0, 0.02).mul(25.0)), 0.0, 1.0)
      .mul(U.uGround.w).toVar();
    // a riser's face: wet in streaks where water runs down it, and its tone changing along it
    const alongR = dot(xz, tan).toVar();
    const wetR = smoothstep(-0.1, 0.5, tnoise(vec2(alongR.div(1.7), P.y.mul(2.0).add(3.0)))).mul(onRiser);
    wet.assign(max(wet, wetR.mul(U.uGround.w)));
    const edgeBand = float(1.0).sub(smoothstep(0.0, 0.02, aboveW)).toVar();   // the darker band at the waterline

    // ---- albedo: dark grey basalt, each block its own tone, grit a little lighter and warmer
    const toneR = mix(tR.w, tZ.w.add(tnoise(vec2(alongR.div(3.1), 7.0)).mul(0.25)), onRiser);
    const big = tnoise(xz.div(8.0).add(vec2(3.0, 1.0))).mul(0.10).add(wq0.y.mul(0.14));
    const albRock = U.uAlb.mul(toneR.sub(0.5).mul(1.0).add(tG.w.sub(0.5).mul(0.5)).add(1.0).add(big)).toVar();
    const albGrit = U.uAlb.mul(vec3(1.32, 1.26, 1.16)).mul(tP.w.mul(0.8).add(0.55));
    const albFrag = U.uAlb.mul(tF.w.mul(0.7).add(0.65));
    const alb = mix(mix(albRock, albGrit, cover), albFrag, frag).toVar();
    // cracks: dark floors; the dry ones keep a little grit in them
    alb.assign(mix(alb, mix(albGrit.mul(0.55), alb.mul(0.3), ckWater), ck.mul(0.85)));
    alb.mulAssign(mix(float(1.0), U.uGround2.y.mul(6.0), ck.mul(ck)));
    // wet rock is much darker; at the waterline darker still and a touch bluer
    alb.mulAssign(mix(float(1.0), float(0.42), wet));
    alb.assign(mix(alb, alb.mul(vec3(0.62, 0.66, 0.74)), edgeBand.mul(U.uGround.w)));
    // cavities (joints, pits, the gaps between pebbles) take less of the sky
    const occ = clamp(float(1.0).add(hR.mul(22.0)), 0.45, 1.0).mul(float(1.0).sub(ck.mul(0.6))).toVar();
    const rockCol = lightOn(alb, n).mul(occ).toVar();

    // wet stone: the sky only at glancing angles (a water film, Fresnel), seen on a smoother normal
    // than the dry grain, which the film fills
    const gW = grad0.add(gR.mul(0.3)).add(gG.mul(bare).mul(0.25)).add(gP.mul(cover).mul(0.5)).sub(gC);
    const nWet = normalize(vec3(gW.x.negate(), 1.0, gW.y.negate())).toVar();
    const ndv = max(dot(nWet, V), 0.0);
    const fr = pow(float(1.0).sub(ndv), 5.0).mul(0.97).add(0.03);
    const Rs = reflect(rd, nWet).toVar();
    Rs.assign(normalize(vec3(Rs.x, abs(Rs.y).add(float(0.09).add(float(1.0).sub(wet).mul(0.3))), Rs.z)));
    const fc = fogColor(rd).toVar();
    const toWall = smoothstep(-0.1, 0.35, dot(normalize(Rs.xz), U.uWallN));
    const skyR = mix(skyBase(Rs), fc.mul(1.15), toWall).toVar();
    rockCol.addAssign(skyR.mul(fr).mul(wet.mul(wet).mul(0.85).add(0.03)).mul(occ));

    // the sparks' light on the rockCol, along the cracks and pooled in them
    const rv = river(xz).toVar();
    const nearCrack = exp(abs(C1.sd).div(0.35).negate()).mul(0.7).add(exp(abs(C2.sd).div(0.15).negate()).mul(0.3));
    rockCol.addAssign(U.uSparkCol.mul(rv).mul(U.uRiverB.y).mul(nearCrack.mul(0.8).add(0.2)).mul(0.18));
    const inCrack = smoothstep(-0.2, 0.5, vnoise(xz.mul(0.45).add(vec2(1.0, 8.0)))).mul(0.8).add(0.2);
    rockCol.addAssign(U.uSparkCol.mul(rv).mul(U.uRiverB.y).mul(ck1).mul(inCrack).mul(U.uGround2.x).mul(0.5));
    // the standing water in the cracks mirrors the sky
    rockCol.assign(mix(rockCol, skyR.mul(fr.mul(0.8).add(0.1)), ckWater.mul(ck1).mul(0.85)));

    // ---- water: a still mirror at the tread's level. Its edge follows the rock's own relief (the
    // fine heights are added to the depth), so the shore is ragged and the rock shows through at the
    // shallow margins. Ripples only in a few drifting wind patches; rain rings where rain falls.
    const depth = g.y.sub(g.x).sub(hR).sub(0.004).sub(hG).sub(hP.mul(cover)).sub(hF.mul(frag)).toVar();
    const wAmt = smoothstep(0.0, max(fw.mul(slope.add(0.02)), 0.0015), depth).toVar();
    const col = rockCol.toVar();
    If(wAmt.greaterThan(0.0), () => {
      const slopeW = vec2(0.0).toVar();
      const wind = smoothstep(0.3, 0.85, tnoise(vec2(ab.x.div(26.0), ab.y.div(7.0)).add(vec2(3.3, 1.1))).mul(0.75).add(tnoise(xz.div(6.3)).mul(0.35))).toVar();
      const wob = vnoise(xz.mul(1.3).add(vec2(3.0, 1.0))).mul(2.0).toVar();
      const sub = float(0.0).toVar();          // how much of the ripple is under a pixel (it then roughens the mirror)
      for (const [ang, lam, A] of RIPS) {
        const d = vec2(Math.cos(ang), Math.sin(ang)), k = (2 * Math.PI) / lam;
        const fade = float(1.0).sub(smoothstep(lam * 0.12, lam * 0.45, fw));
        sub.addAssign(float(1.0).sub(fade).mul(A));
        slopeW.addAssign(d.mul(dot(xz, d).mul(k).add(wob).add(ang * 7.0).cos().mul(A).mul(fade)));
      }
      slopeW.mulAssign(wind.mul(U.uRipple));
      // rain rings: one ring a cell at most, each at its own stage of spreading
      If(U.uRain.x.greaterThan(0.0), () => {
        for (const [cs, o] of [[0.31, 0.0], [0.23, 0.5]]) {
          const q = xz.div(cs).add(o).toVar();
          const ci = floor(q).toVar();
          const ix = int(ci.x), iy = int(ci.y);
          const h1 = hash2(ix, iy), h2 = hash2(ix.add(int(71)), iy), h3 = hash2(ix, iy.add(int(53))), h4 = hash2(ix.add(int(29)), iy.add(int(17)));
          const on = step(h1, U.uRain.x.mul(0.35));
          const dv = q.sub(ci).sub(vec2(h2.mul(0.5).add(0.25), h3.mul(0.5).add(0.25))).mul(cs).toVar();
          const dd = length(dv).add(1e-5).toVar();
          const r = h4.mul(0.1).add(0.01), wr = h4.mul(0.012).add(0.006);
          const x = dd.sub(r).div(wr).toVar();
          const amp = float(1.0).sub(h4).mul(float(1.0).sub(h4)).mul(0.12).mul(on);
          const ring = x.mul(-2.0).mul(exp(x.mul(x).negate())).mul(amp);
          slopeW.addAssign(dv.div(dd).mul(ring).mul(float(1.0).sub(smoothstep(0.004, 0.02, fw))));
        }
      });
      const nw = normalize(vec3(slopeW.x.negate(), 1.0, slopeW.y.negate())).toVar();
      const R = reflect(rd, nw).toVar();
      // ripples finer than a pixel blur the mirror: the patch reads as a duller, paler stretch
      R.y.assign(max(R.y.add(sub.mul(wind).mul(U.uRipple).mul(2.5)), 0.002));
      const refl = skyColor(normalize(R), 1);
      const fw2 = pow(float(1.0).sub(max(dot(nw, V), 0.0)), 5.0).mul(0.98).add(0.02);
      // the rock under the water: its own (wet) colour, dimmed with depth
      const under = lightOn(alb.mul(0.8), n).mul(occ).mul(exp(depth.mul(-45.0)));
      const water = mix(under, refl, fw2).add(U.uSparkCol.mul(rv).mul(U.uRiverB.y).mul(0.05));
      col.assign(mix(rockCol, water, wAmt));
    });

    const fog = fogAmount(rd, dist).toVar();
    col.assign(airOver(col, fc, fog, P, rd, dist));
    return vec4(finish(col), 1.0);
  })();

  // ---------------------------------------------------------------- sky
  // (round four: depth-tested and drawn after the ground and the buds, so the sky - the wall's full
  // detail - is shaded only where the plain does not cover it)
  const skyMat = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: true });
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
      return srgbEncode(tone(c.mul(D.y).mul(core.add(halo)).mul(fogT)));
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
      return srgbEncode(tone(U.uSparkCol.mul(vS).mul(core).mul(along)));
    })();
    mat.opacityNode = float(1.0);
    const mesh = new THREE.Mesh(g, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = reflections ? 1 : 3;
    return mesh;
  };

  // ---------------------------------------------------------------- buds: mineral growths
  // (round four) matte weathered stone the colour of the dry ground, no sheen and no rim. core.w: 1
  // for an open bud, whose light shows only as a faint seam up one side. aBud: [phi / 2pi, height
  // 0..1, cavity, seam].
  const makeBudMaterial = (coreAttr) => {
    const C = instancedBufferAttribute(coreAttr, 'vec4');
    const bud = attribute('aBud', 'vec4');
    const m = new THREE.MeshBasicNodeMaterial();
    m.fragmentNode = Fn(() => {
      const P = positionWorld.toVar();
      const toP = P.sub(cameraPosition).toVar();
      const dist = length(toP).toVar();
      const rd = toP.div(dist);
      const n = normalize(normalWorld).toVar();
      // pitted, weathered: two noises across the surface, darker in the flutes and the pits
      const q = vec2(bud.x.mul(60.0), bud.y.mul(45.0));
      const pit = vnoise(q.add(vec2(3.0, 1.0))).mul(0.55).add(vnoise(q.mul(2.7)).mul(0.3)).toVar();
      const crust = vnoise(vec2(bud.x.mul(9.0), bud.y.mul(7.0)).add(vec2(5.0, 9.0)));
      const tone = float(1.0).add(pit.mul(0.18)).add(crust.mul(0.14)).sub(bud.z.mul(0.45)).toVar();
      // the foot: a skirt of grit, a little lighter and warmer
      const skirt = float(1.0).sub(smoothstep(0.0, 0.06, bud.y));
      // (a little paler than the bare rock: dry, rough and weathered, it has no wet film darkening it)
      const alb = mix(U.uAlb.mul(1.5).mul(tone), U.uAlb.mul(vec3(1.7, 1.62, 1.5)).mul(pit.mul(0.3).add(1.0)), skirt).toVar();
      const occ = float(1.0).sub(bud.z.mul(0.5)).mul(smoothstep(-0.05, 0.25, bud.y).mul(0.35).add(0.65));
      const col = lightOn(alb, n).mul(occ).toVar();
      const ndv = max(dot(n, rd.negate()), 0.0);
      col.addAssign(U.uBudCol.mul(C.w).mul(pow(bud.w, 6.0)).mul(0.035).mul(smoothstep(0.2, 0.6, ndv)));
      col.assign(airOver(col, fogColor(rd), fogAmount(rd, dist), P, rd, dist));
      return vec4(finish(col), 1.0);
    })();
    return m;
  };

  // ---------------------------------------------------------------- probe (GPU formula vs height.js)
  const probe = new THREE.MeshBasicNodeMaterial({ depthWrite: false, depthTest: false });
  probe.vertexNode = vec4(positionLocal.xy, 0.0, 1.0);
  probe.fragmentNode = Fn(() => {
    const idx = floor(uv().mul(8.0)).toVar();
    const pp = uProbeO.add(vec2(idx.x.mul(13.7).sub(idx.y.mul(5.1)), idx.y.mul(11.3).add(idx.x.mul(2.9)))).toVar();
    const g = ground(pp, U.uGround.x, float(G.riserW), mesa(pp, float(G.riserW)), float(1.0));
    return vec4(g.x, g.y, idx.x, idx.y);
  })();

  return {
    ground: groundMat, sky: skyMat, probe, makeLights, makeStreaks, makeBudMaterial, uniforms: U,
    set(name, v) {
      const u = name === 'uGridOrigin' ? uGridOrigin : name === 'uProbeO' ? uProbeO : U[name];
      if (typeof u.value === 'number') u.value = v; else u.value.fromArray(v);
    },
  };
}
