// Stormwall look test: the sea ice, the water, the sky with the wall, the sparks and the growths as TSL
// node materials for WebGPURenderer (WebGPU, or WebGL2 with forceWebGL). The ground formula is
// height.js line for line, in the same order:
//   hash2 -> vnoise -> vnoiseD -> ledge -> mesa -> warpQ -> voro1 -> voro2 -> openness -> floeLevel ->
//   edgeInfo -> iceGround -> (ground) -> river
// then the light: skyBase -> billows -> wallHit -> wall -> skyColor -> fogAmount -> lightOn -> finish.
// Every TSL name used here was checked against surface/vendor/three-r186/three.tsl.js.
//
// The wall is a closed form in three parts, each hit by a view ray in one division (round two): the
// face, a plane standing on its foot line kilometres off and leaning over the eye, with no top (high
// up it is lost in haze); the shelf ahead of it, a flat dark underside out to a leading edge and a
// rounded arcus roll above that edge, with a pale torn fringe hanging below it; and under the shelf
// the squall curtains (snow, since round five) down to the foot, ground haze there, and a strip of
// paler lit squall at one end.
// Billows come from a tiling texture baked once (four fetches); the sky's small noises read a baked
// value-noise texture. Light deep inside is a few broad warped patches, seen through the thin places
// and along the billows' edges. The water (leads, pools, the open sea) is a still mirror at the sea's
// level or a pool's: the same sky and wall function along the reflected ray. Sparks are thin streaks
// (one quad each), not points.
// Nothing marches.

import * as THREE from 'three/webgpu';
import {
  Fn, If, select, uint, int, float, vec2, vec3, vec4, uniform, varying,
  floor, mix, smoothstep, clamp, max, min, pow, exp, sqrt, acos, normalize, dot, reflect,
  length, abs, step, fwidth, positionLocal, positionWorld, cameraPosition, uv, screenCoordinate,
  texture, instancedBufferAttribute, normalWorld, attribute, cross, log, and, or,
  log2, luminance, sign, atan, dFdx, dFdy, screenUV,
} from 'three/tsl';
import { G, ICE, GRID, DEG, POSES, RIDGE_MESH, FORE, UNIFORM_TYPES, figDir } from './params.js';
import { leadMasks } from './height.js';
import { ICE_T, SNOW_T, SNOWW_T, FROST_T, DEC } from './ice-bake.js';

const CX = Math.cos(ICE.windDeg * DEG), CZ = Math.sin(ICE.windDeg * DEG);
const WDX0 = CX, WDZ0 = CZ;   // (walk 2: the wind, for the hummock's windward ramp)
// a riser is at least this share of its distance from the eye wide (about four grid cells), in the
// mesh and in the shading alike, so a far riser never draws a sawtooth across the polar grid
const RISER_R = 0.006;
const RISER_MESH = 0.06;
// (round four) the most the broken-edge shifts can move a tread's level, as a share of a step, and
// the share of a step within which a riser's foot is read (the grit and fragments there)
// (round five) a ridge's blocks turn one into the next over this share of their distance (m per m)
const TW_K = 0.003;
const TW_CELLS = 2.5;
// (round six) and never less than a mesh cell and a half (the grid's cell at r: the larger of its
// ring's arc and its ring spacing), in the mesh and the shading alike: blocks that turned over less
// than a cell were what drew the saw teeth along the ridges' block edges (the triangles straddled the
// turn, and the shading's face colour, read from the mesh's height, followed the triangles)
const twOf = (r0) => max(clamp(r0.mul(TW_K), 0.03, 0.2), max(r0.mul((2 * Math.PI) / GRID.segments), r0.mul(r0).mul(GRID.ringK)).mul(TW_CELLS));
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

// opts.walk (the walking build, surface/worlds/stormwall/scene.js): the ridge mesh has its own origin
// (uStripO), laid every few metres while the ground grid's origin moves on its own lattice, and the
// reflections of the lights are placed in the water from the eye on the GPU (makeLights, makeStreaks
// with mirror). Without it the look test's materials are built exactly as they were.
// opts.figure (fig1, the walk in third person only: scene.js passes it when the engine asks for the
// figure's ground hook): { hook (engine figure.js groundHook), ...params.js FIGURE[time] }. The ground
// takes the figure's cast shadow, its contact shade and soft sky occlusion, the lantern's pool, and the
// lantern's highlight on bare ice and water. Without it nothing below is built.
// (teeth2) the open leads about each floe, as height.js leadMasks: built once (about 15 ms), shared by every time's materials
const LEAD_N = 128;   // (floes 3.8 km across about the start; past them the edges are tested as teeth1 did)
let leadTexC = null;
function leadTex() {
  if (leadTexC) return leadTexC;
  const t = new THREE.DataTexture(leadMasks(LEAD_N), LEAD_N, LEAD_N, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true;
  return (leadTexC = t);
}
export function createTslMaterials(values, tex, opts = {}) {
  const WALK = !!opts.walk;
  const PROF = opts.prof || new Set();   // (walk: shading terms switched off for timing, scenes' ?prof=)
  // (?prof=nofig, scripts only: the walk built without the figure's ground; figsh, nofigsky, nofigglint: see below)
  const FIG = WALK && opts.figure && !PROF.has('nofig') ? opts.figure : null;
  // (edge pass) the sea bank (height.js SEA_BANK, params.js ICE.seaBank): built with the figure's ground (the walk
  // in third person); world.js turns the CPU's on for the same walks. Without it the floes go at the level line
  const BANK = WALK && !!opts.figure && !PROF.has('nobank');
  // (trace1) the walker's trace (trace.js hook; scene.js passes it with the figure's ground): a trodden trail in the
  // snow, seen by its shading only, a scuff and the staff's ticks on bare ice; nothing on water or a bank's face.
  // Every term is inside a branch on the trace's own uniform (on once something is stamped), so a ground that
  // has not been walked on is drawn exactly as before
  const TR = FIG && opts.trace ? opts.trace : null;
  // ---------------------------------------------------------------- uniforms
  const GLOWLOOK = values.uRiverB[1] > 0.3;   // (round eight) near: the lit fracture is built
  const U = {};
  for (const [k, t] of Object.entries(UNIFORM_TYPES)) {
    const v = values[k];
    U[k] = uniform(t === 'float' ? v : t === 'vec2' ? new THREE.Vector2(...v) : t === 'vec3' ? new THREE.Vector3(...v) : new THREE.Vector4(...v));
  }
  const uGridOrigin = uniform(new THREE.Vector2());
  const uProbeO = uniform(new THREE.Vector2());
  const uProbeS = uniform(1.0);   // (round six) the probe pattern's scale: 1 the wide pattern, small to sample one ridge closely
  const uStripR = uniform(new THREE.Vector2(0, 0));   // (round seven) the radii the ridge mesh covers (none: 0, 0)
  const uStripO = uniform(new THREE.Vector2());       // (walk) the ridge mesh's own origin
  // (light1) a change of light between the times (light.js): the few values a time builds in as constants, made to
  // move with the light. Each is rest-exact: a multiplier 1 or a difference 0 at rest (x * 1 and x + 0 are x
  // exactly), so a held time draws as it did. uFigK: the figure's shadow (its strength, the share of the sky it takes),
  // its sky occlusion, the lantern's streak on bare ice; uFigK2: the lantern's pool's fall-off (on its exponent), the
  // trail's relief and its shade toward the key, near's lit seam (and the other times' veins under the ice); uShL:
  // the shadow's light direction (a difference); uSkyD1..3: the sky's cloud deck (its colour and dark share, its lit
  // sides and the break's strength, the break's tint: differences)
  U.uFigK = uniform(new THREE.Vector4(1, 1, 1, 1)); U.uFigK2 = uniform(new THREE.Vector4(1, 1, 1, 1));
  U.uShL = uniform(new THREE.Vector3(0, 0, 0));
  U.uSkyD1 = uniform(new THREE.Vector4(0, 0, 0, 0)); U.uSkyD2 = uniform(new THREE.Vector4(0, 0, 0, 0)); U.uSkyD3 = uniform(new THREE.Vector4(0, 0, 0, 0));
  const domes = bakeDomes();
  const ntex = bakeNoise(TN.N), ntexH = bakeNoise(TNH.N);
  // (texel centres sit at lattice points and half-cells, so offset by half a texel)
  const tnoise = (p) => texture(ntex, p.add(0.5 / (TN.N / TN.P)).div(TN.P)).level(0).x;
  const tnoiseH = (p) => texture(ntexH, p.add(0.5 / (TNH.N / TNH.P)).div(TNH.P)).level(0).x;
  // (at a whole lattice point tnoise reads one lattice value: a hash of the cell, -1..1)
  const thash = (c, k) => tnoise(vec2(c, k));
  // (events1) the transit's shading (transit-shade.js; scene.js passes its factory in a walk): the squall over every
  // surface, the light under the ice; every term behind a branch on the transit's own uniforms
  const TS = WALK && opts.transit ? opts.transit({ tnoise }) : null;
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

  const sst = (a, b, x) => smoothstep(a, b, x);
  const LG = G.ledge;
  const ledge = Fn(([p]) => {
    const d = length(p.sub(vec2(LG.x, LG.z)))
      .add(vnoise(p.mul(LG.warpF).add(vec2(4.1, -2.7))).mul(LG.warpA))
      .add(vnoise(p.mul(LG.warpF * 3.3).add(vec2(-8.2, 1.9))).mul(LG.warpA * 0.35));
    const t = clamp(float(LG.r + LG.edge).sub(d).div(2 * LG.edge), 0.0, 1.0).toVar();
    return t.mul(t).mul(float(3.0).sub(t.mul(2.0))).mul(LG.h);
  }).setLayout({ name: 'swLedge', type: 'float', inputs: [{ name: 'p', type: 'vec2' }] });

  // (walk 2) the walk's hummock (height.js hummock, the same maths in the same order)
  const HM = G.hummock;
  const sstJ = (a, b, x) => { const t = clamp(x.sub(a).div(b.sub ? b.sub(a) : float(b).sub(a)), 0.0, 1.0).toVar(); return t.mul(t).mul(float(3.0).sub(t.mul(2.0))); };
  // (walk 4) a pressure hummock: a drift mound long on its lee, drift tails, tilted slabs through the drift
  // (height.js hummock, the same maths in the same order)
  const humMax = (a, b, k) => {
    const q = max(float(k).sub(abs(a.sub(b))), 0.0).div(k);
    return max(a, b).add(q.mul(q).mul(k * 0.25).mul(sstJ(float(0.0), float(k), min(a, b))));
  };
  const hummock = Fn(([p]) => {
    const D = HM.drift;
    const out = float(0.0).toVar();
    const dxz = p.sub(vec2(HM.x, HM.z)).toVar();
    If(dot(dxz, dxz).lessThan(HM.R * HM.R), () => {
      const a = dxz.x.mul(WDX0).add(dxz.y.mul(WDZ0)).toVar(), b = dxz.y.mul(WDX0).sub(dxz.x.mul(WDZ0)).toVar();
      const ad = a.sub(D.a0).toVar();
      const La = select(ad.greaterThan(0.0), float(D.Ll), float(D.Lw));
      const dd = length(vec2(ad.div(La), b.div(D.Wb))).add(vnoise(p.mul(D.warpF).add(vec2(2.3, -5.1))).mul(D.warpA / D.Wb));
      const h = float(1.0).sub(sstJ(float(0.0), float(1.0), dd)).mul(D.H).toVar();
      HM.tails.forEach(([bt, af, len, Ht, hw]) => {
        const t = a.sub(af).div(len).toVar(), c = abs(b.sub(bt)).div(hw);
        h.assign(humMax(h, sstJ(float(-0.1), float(0.25), t).mul(float(1.0).sub(sstJ(float(0.3), float(1.0), t))).mul(float(1.0).sub(sstJ(float(0.0), float(1.0), c))).mul(Ht), HM.k));
      });
      const eu = vnoise(p.div(HM.edge[1]).add(vec2(7.7, -3.3))).mul(HM.edge[0]).toVar();
      const ev = vnoise(p.div(HM.edge[1]).add(vec2(-1.9, 8.1))).mul(HM.edge[0]).toVar();
      HM.slabs.forEach(([sa, sb, rot, Lu, Lv, h0, su, sv, fs]) => {
        // (beyond this distance from its middle the slab is at or under 0, where the smooth maximum returns the
        // drift unchanged (its rounding is exactly 0 there): skipped, the result is the same as height.js's)
        const R0 = Math.hypot(Lu, Lv) + HM.edge[0] * Math.SQRT2;
        const Rskip = (h0 + fs * R0) / (fs - Math.abs(su) - Math.abs(sv));
        If(length(vec2(a.sub(sa), b.sub(sb))).lessThan(Rskip), () => {
        const cr = Math.cos(rot * DEG), sr = Math.sin(rot * DEG);
        const ra = a.sub(sa), rb = b.sub(sb);
        const u = ra.mul(cr).add(rb.mul(sr)).add(eu).toVar(), v = rb.mul(cr).sub(ra.mul(sr)).add(ev).toVar();
        const du = abs(u).sub(Lu - HM.corner).toVar(), dv = abs(v).sub(Lv - HM.corner).toVar();
        const q = float(HM.corner).sub(length(vec2(max(du, 0.0), max(dv, 0.0)))).sub(min(max(du, dv), 0.0)).toVar();
        const sh = u.mul(su).add(v.mul(sv)).add(h0).sub(sqrt(q.mul(q).add(HM.brink * HM.brink)).sub(q).mul(fs * 0.5));
        h.assign(humMax(h, sh, HM.k));
        });
      });
      h.addAssign(vnoise(vec2(p.x.div(HM.lump[1]).add(1.7), p.y.div(HM.lump[1]).sub(9.3))).mul(HM.lump[0]).mul(sstJ(float(0.02), float(0.6), h)));
      out.assign(max(h, 0.0));
    });
    return out;
  }).setLayout({ name: 'swHummock', type: 'float', inputs: [{ name: 'p', type: 'vec2' }] });
  // (the radius about its centre outside which it is 0)
  const HM_R = HM.R;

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

  // ---- the sea ice (round five; height.js line for line)
  const FL = ICE.floe;
  const warpQ = Fn(([p]) => {
    const wx = vnoise(vec2(p.x.div(FL.warpL).add(3.1), p.y.div(FL.warpL).sub(1.7))).mul(FL.warpA).add(vnoise(vec2(p.x.div(FL.warp2L).sub(5.2), p.y.div(FL.warp2L).add(2.3))).mul(FL.warp2A));
    const wz = vnoise(vec2(p.x.div(FL.warpL).sub(7.4), p.y.div(FL.warpL).add(4.6))).mul(FL.warpA).add(vnoise(vec2(p.x.div(FL.warp2L).add(1.9), p.y.div(FL.warp2L).sub(6.1))).mul(FL.warp2A));
    return vec2(p.x.add(wx), p.y.add(wz)).div(FL.cell);
  }).setLayout({ name: 'swWarpQ', type: 'vec2', inputs: [{ name: 'p', type: 'vec2' }] });
  const feat = (cx, cy) => vec2(float(cx).add(0.5).add(hash2(cx, cy).sub(0.5).mul(FL.jit)), float(cy).add(0.5).add(hash2(cx.add(int(913)), cy.sub(int(271))).sub(0.5).mul(FL.jit)));
  const voro1 = Fn(([q]) => {
    const ix = int(floor(q.x)).toVar(), iy = int(floor(q.y)).toVar();
    const best = float(1e9).toVar(), c = vec4(0.0).toVar();
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const cx = ix.add(int(i)).toVar(), cy = iy.add(int(j)).toVar();
      const f = feat(cx, cy).toVar();
      const dq = q.sub(f);
      const dd = dot(dq, dq).toVar();
      If(dd.lessThan(best), () => { best.assign(dd); c.assign(vec4(float(cx), float(cy), f)); });
    }
    return c;
  }).setLayout({ name: 'swVoro1', type: 'vec4', inputs: [{ name: 'q', type: 'vec2' }] });
  const voro2 = Fn(([q, A]) => {
    const ax = int(A.x).toVar(), ay = int(A.y).toVar();
    const best = float(1e9).toVar(), c = vec4(0.0).toVar();
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      if (i === 0 && j === 0) continue;
      const cx = ax.add(int(i)).toVar(), cy = ay.add(int(j)).toVar();
      const f = feat(cx, cy).toVar();
      const n = f.sub(A.zw).toVar();
      const e = dot(f.add(A.zw).mul(0.5).sub(q), n).div(length(n)).toVar();
      If(e.lessThan(best), () => { best.assign(e); c.assign(vec4(float(cx), float(cy), f)); });
    }
    return c;
  }).setLayout({ name: 'swVoro2', type: 'vec4', inputs: [{ name: 'q', type: 'vec2' }, { name: 'A', type: 'vec4' }] });
  // (teeth2, height.js voro23) the floes across the nearest and the second-nearest bisector, as voro2's: [B, C]. Written
  // out where it is used (not a function of one vec4): teeth1's took the cells only and looked both features up again
  const voro23i = (q, A) => {
    const ax = int(A.x).toVar(), ay = int(A.y).toVar();
    const b1 = float(1e9).toVar(), b2 = float(1e9).toVar(), B = vec4(0.0).toVar(), C = vec4(0.0).toVar();
    const b3 = float(1e9).toVar(), C2 = vec4(0.0).toVar();   // (teeth3: and the third)
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      if (i === 0 && j === 0) continue;
      const cx = ax.add(int(i)).toVar(), cy = ay.add(int(j)).toVar();
      const f = feat(cx, cy).toVar();
      const n = f.sub(A.zw).toVar();
      const e = dot(f.add(A.zw).mul(0.5).sub(q), n).div(length(n)).toVar();
      If(e.lessThan(b1), () => { b3.assign(b2); C2.assign(C); b2.assign(b1); C.assign(B); b1.assign(e); B.assign(vec4(float(cx), float(cy), f)); })
        .ElseIf(e.lessThan(b2), () => { b3.assign(b2); C2.assign(C); b2.assign(e); C.assign(vec4(float(cx), float(cy), f)); })
        .ElseIf(e.lessThan(b3), () => { b3.assign(e); C2.assign(vec4(float(cx), float(cy), f)); });
    }
    return [B, C, C2, b3];
  };
  const OPEN = [Math.cos(ICE.open.deg * DEG), Math.sin(ICE.open.deg * DEG)];
  const openness = Fn(([p]) => {
    const r = length(p).add(1e-3).toVar();
    const n = vnoise(vec2(p.x.div(260.0).add(4.4), p.y.div(260.0).sub(2.2))).toVar();
    return sst(ICE.open.cos[0], ICE.open.cos[1], dot(p, vec2(OPEN[0], OPEN[1])).div(r).add(n.mul(0.08))).mul(sst(ICE.open.r[0], ICE.open.r[1], r.mul(n.mul(0.35).add(1.0))));
  }).setLayout({ name: 'swOpen', type: 'float', inputs: [{ name: 'p', type: 'vec2' }] });
  const floeLevel = Fn(([C, q, o]) => {
    const cx = int(C.x).toVar(), cy = int(C.y).toVar();
    const h1 = hash2(cx.add(int(51)), cy.sub(int(13))), h2 = hash2(cx.sub(int(23)), cy.add(int(71))).toVar();
    const h3 = hash2(cx.add(int(7)), cy.add(int(19))), h4 = hash2(cx.sub(int(3)), cy.sub(int(41)));
    const L = h1.mul(ICE.level[1] - ICE.level[0]).add(ICE.level[0])
      .add(h3.mul(2.0).sub(1.0).mul(q.x.sub(C.z)).add(h4.mul(2.0).sub(1.0).mul(q.y.sub(C.w))).mul(ICE.tilt * FL.cell)).toVar();
    L.assign(select(h2.lessThan(ICE.pThin), float(ICE.thin), L));
    L.assign(select(h2.greaterThan(float(1.04).sub(o.mul(1.1))), float(ICE.sea), L));
    return L;
  }).setLayout({ name: 'swFloeLevel', type: 'float', inputs: [{ name: 'C', type: 'vec4' }, { name: 'q', type: 'vec2' }, { name: 'o', type: 'float' }] });
  // (edge pass, BANK) the floe goes down to the sea over a bank: bk = (|grad o| per m, the margin's jag m, the
  // bank's half width m), as height.js floeLevel with its bank
  const floeLevelB = Fn(([C, q, o, bk]) => {
    const cx = int(C.x).toVar(), cy = int(C.y).toVar();
    const h1 = hash2(cx.add(int(51)), cy.sub(int(13))), h2 = hash2(cx.sub(int(23)), cy.add(int(71))).toVar();
    const h3 = hash2(cx.add(int(7)), cy.add(int(19))), h4 = hash2(cx.sub(int(3)), cy.sub(int(41)));
    const L = h1.mul(ICE.level[1] - ICE.level[0]).add(ICE.level[0])
      .add(h3.mul(2.0).sub(1.0).mul(q.x.sub(C.z)).add(h4.mul(2.0).sub(1.0).mul(q.y.sub(C.w))).mul(ICE.tilt * FL.cell)).toVar();
    L.assign(select(h2.lessThan(ICE.pThin), float(ICE.thin), L));
    const m = h2.sub(1.04).add(o.mul(1.1)).div(max(bk.x.mul(1.1), 1e-4)).add(bk.y).toVar();
    const of = sst(0.0, 0.02, o).toVar();
    // (edge2) the slump (bk.w): the ice sags toward the bank over the shelf inland of it
    L.subAssign(L.mul(bk.w).mul(sst(bk.z.negate().sub(ICE.seaBank.slump.shelf), bk.z.mul(-0.3), m)).mul(of));
    L.addAssign(float(ICE.sea).sub(L).mul(sst(bk.z.negate(), bk.z, m)).mul(of));
    return L;
  }).setLayout({ name: 'swFloeLevelB', type: 'float', inputs: [{ name: 'C', type: 'vec4' }, { name: 'q', type: 'vec2' }, { name: 'o', type: 'float' }, { name: 'bk', type: 'vec4' }] });
  // (edge2) the slump along the margin (height.js seaSlump)
  const SL = ICE.seaBank.slump;
  const seaSlump = (p) => {
    const a = p.x.mul(SL.k1[0]).add(p.y.mul(SL.k1[1])).add(SL.ph).add(p.x.mul(SL.k2[0]).add(p.y.mul(SL.k2[1])).sin().mul(0.9));
    return sst(0.15, 0.85, a.sin().mul(0.5).add(0.5)).mul(SL.max);
  };
  // (edge pass) the margin's jag and its slope (m), height.js seaJag: vec3(jag, d/dx, d/dz)
  const SJ = ICE.seaBank.jag;
  const seaJag = Fn(([p]) => {
    const out = vec3(0.0).toVar();
    for (const [ax, az, ph, A] of SJ.waves) {
      const a = p.x.mul(ax).add(p.y.mul(az)).add(ph).toVar();
      const c = a.cos().mul(A);
      out.addAssign(vec3(a.sin().mul(A), c.mul(ax), c.mul(az)));
    }
    const n = vnoiseD(p.div(SJ.noise[0]).add(vec2(17.3, -9.1)));
    out.addAssign(vec3(n.x.mul(SJ.noise[1]), n.y.mul(SJ.noise[1] / SJ.noise[0]), n.z.mul(SJ.noise[1] / SJ.noise[0])));
    return out;
  }).setLayout({ name: 'swSeaJag', type: 'vec3', inputs: [{ name: 'p', type: 'vec2' }] });
  // the openness's slope in closed form (height.js openGrad): vec3(|grad|, gx, gz)
  const sstD = (a, b, x) => { const t = x.sub(a).div(b - a).toVar(); return select(or(t.lessThanEqual(0.0), t.greaterThanEqual(1.0)), float(0.0), t.mul(float(1.0).sub(t)).mul(6.0 / (b - a))); };
  const openGrad = Fn(([p]) => {
    const r = length(p).add(1e-3).toVar();
    const N = vnoiseD(vec2(p.x.div(260.0).add(4.4), p.y.div(260.0).sub(2.2))).toVar();
    const n = N.x, ng = N.yz.div(260.0).toVar();
    const D = vec2(OPEN[0], OPEN[1]);
    const dp = dot(p, D).div(r).toVar();
    const c = dp.add(n.mul(0.08)).toVar(), rho = r.mul(n.mul(0.35).add(1.0)).toVar();
    const gc = D.sub(p.mul(dp.div(r))).div(r).add(ng.mul(0.08));
    const gr = p.div(r).mul(n.mul(0.35).add(1.0)).add(ng.mul(r.mul(0.35)));
    const S1 = sst(ICE.open.cos[0], ICE.open.cos[1], c), S2 = sst(ICE.open.r[0], ICE.open.r[1], rho);
    const g = gc.mul(sstD(ICE.open.cos[0], ICE.open.cos[1], c).mul(S2)).add(gr.mul(S1.mul(sstD(ICE.open.r[0], ICE.open.r[1], rho)))).toVar();
    return vec3(length(g), g.x, g.y);
  }).setLayout({ name: 'swOpenGrad', type: 'vec3', inputs: [{ name: 'p', type: 'vec2' }] });
  // (the bank's numbers at p, where the openness o is over 0; elsewhere none is needed: floeLevelB fades it out)
  const bankAt = (p, o, w) => {
    const bk = vec4(0.0, 0.0, w, 0.0).toVar();
    If(o.greaterThan(0.0), () => { bk.xyw.assign(vec3(openGrad(p).x, seaJag(p).x, seaSlump(p))); });
    return bk;
  };


  const smax = (a, b, k) => {
    const hh = max(k.sub(abs(a.sub(b))), 0.0).div(k);
    return max(a, b).add(hh.mul(hh).mul(k).mul(0.25));
  };
  const blocks1 = (x, k, s) => {
    const i = floor(x).toVar();
    const u = sst(float(0.5).sub(k), float(0.5).add(k), x.sub(i));
    const ii = int(i).toVar();
    return mix(hash2(ii, int(s)), hash2(ii.add(int(1)), int(s)), u).mul(2.0).sub(1.0);
  };
  // (round seven) no ridge where the visitor stands (height.js ridgeClear)
  const WINDX = Math.cos(ICE.windDeg * DEG), WINDZ = Math.sin(ICE.windDeg * DEG);
  const PA = [POSES.ledge.x, POSES.ledge.z], PV = [POSES.stand.x - POSES.ledge.x, POSES.stand.z - POSES.ledge.z];
  // (round eight) height.js ridgeGrow
  const ridgeGrow = (p) => sst(45.0, 110.0, length(p)).mul(0.7).add(1.0);
  const ridgeClear = Fn(([p]) => {
    const w = p.sub(vec2(PA[0], PA[1])).toVar();
    const t = clamp(dot(w, vec2(PV[0], PV[1])).div(PV[0] * PV[0] + PV[1] * PV[1]), 0.0, 1.0);
    return sst(ICE.ridgeClear[0], ICE.ridgeClear[1], length(w.sub(vec2(PV[0], PV[1]).mul(t))));
  }).setLayout({ name: 'swRidgeClear', type: 'float', inputs: [{ name: 'p', type: 'vec2' }] });
  // vec4(d with its wander and notches (m), s (m), kind + 10 when A is the lesser floe, hq)
  // (K: the kind and number when already known, as edgeInfo's own z and w; K.x < -0.5 to find them)
  const edgeInfo = Fn(([A, B, q, tw, K]) => {
    const less = or(A.x.lessThan(B.x), and(A.x.equal(B.x), A.y.lessThan(B.y))).toVar();
    const P = select(less, A, B).toVar(), Q = select(less, B, A).toVar();
    const ax = int(P.x), ay = int(P.y), bx = int(Q.x), by = int(Q.y);
    const dx = ax.sub(bx), dy = ay.sub(by);
    const hp = hash2(ax.add(bx).mul(int(7)).add(int(3)), ay.add(by).mul(int(13)).add(dx.mul(dx).add(dy.mul(dy)).mul(int(31)))).toVar();
    const hq = hash2(ax.add(bx).mul(int(5)).sub(int(11)), ay.add(by).mul(int(3)).add(int(17))).toVar();
    const n = normalize(Q.zw.sub(P.zw)).toVar();
    const m = P.zw.add(Q.zw).mul(0.5);
    const dq = q.sub(m).toVar();
    const d = dot(dq, n).mul(FL.cell).toVar();
    const s = dot(dq, vec2(n.y.negate(), n.x)).mul(FL.cell).toVar();
    const k = clamp(tw.div(0.9), 0.04, 0.5);
    const rag = vnoise(vec2(s.div(1.3).add(hq.mul(37.0)), 2.3)).mul(ICE.rag[0]).add(blocks1(s.div(0.9).add(hq.mul(91.0)), k, 77).mul(ICE.rag[1]));
    const out = vec4(d.add(rag), s, K.x, K.y).toVar();
    If(K.x.lessThan(-0.5), () => {
      const wm = m.mul(FL.cell).toVar();
      const nL = vnoise(wm.div(ICE.leadLine[0]).add(vec2(ICE.leadLine[1], ICE.leadLine[2]))).toVar();
      const nR = vnoise(wm.div(ICE.ridgeLine[0]).add(vec2(ICE.ridgeLine[1], ICE.ridgeLine[2]))).toVar();
      const kind = select(hp.lessThan(ICE.pRaft), float(4.0), float(0.0)).toVar();
      kind.assign(select(or(abs(nR.sub(ICE.ridgeAt)).lessThan(ICE.ridgeBand), hp.greaterThan(1 - ICE.pRidge)), float(3.0), kind));
      kind.assign(select(abs(nR).lessThan(ICE.refBand), float(2.0), kind));
      kind.assign(select(and(abs(nL).lessThan(ICE.leadBand * 1.7), kind.lessThan(0.5)), float(4.0), kind));
      const isLead = or(abs(nL).lessThan(ICE.leadBand), hp.greaterThan(1 - ICE.pLead)).toVar();
      kind.assign(select(isLead, float(1.0), kind));
      const hq2 = select(isLead, max(float(1.0).sub(abs(nL).div(ICE.leadBand)), hq.mul(0.15)), hq);
      out.zw.assign(vec2(kind.add(select(less, float(10.0), float(0.0))), hq2));
    });
    return out;
  }).setLayout({ name: 'swEdgeInfo', type: 'vec4', inputs: [{ name: 'A', type: 'vec4' }, { name: 'B', type: 'vec4' }, { name: 'q', type: 'vec2' }, { name: 'tw', type: 'float' }, { name: 'K', type: 'vec2' }] });

  // (calm1, height.js RAFT_WALK) a rafted edge's brink wanders a further ICE.raftWalk.wander m (the walk only)
  const RWK = ICE.raftWalk;
  // (calm1, height.js noise1) a 1D value noise along an edge, two hashes
  const noise1 = (x, seed) => {
    const i = floor(x).toVar(), ii = int(i).toVar();
    const f = x.sub(i), u = f.mul(f).mul(float(3.0).sub(f.mul(2.0)));
    const a = hash2(ii, int(seed)).toVar();
    return mix(a, hash2(ii.add(int(1)), int(seed)), u).mul(2.0).sub(1.0);
  };
  // and with its slope: vec2(value, d value / dx)
  const noise1D = (x, seed) => {
    const i = floor(x).toVar(), ii = int(i).toVar();
    const f = x.sub(i).toVar();
    const a = hash2(ii, int(seed)).toVar(), b = hash2(ii.add(int(1)), int(seed)).toVar();
    return vec2(mix(a, b, f.mul(f).mul(float(3.0).sub(f.mul(2.0)))).mul(2.0).sub(1.0), b.sub(a).mul(f.mul(float(1.0).sub(f)).mul(12.0)));
  };
  // (the furthest a rafted edge's shape reaches onto the overridden plate, m)
  const RMAX = ICE.raft[1] + RWK.wander + RWK.fray + RWK.bury + RWK.slope;
  const raftWander = (s, hq) => noise1(s.div(RWK.wl).add(hq.mul(31.0)), 47).mul(RWK.wander).add(noise1(s.div(RWK.frayL).add(hq.mul(17.0)), 53).mul(RWK.fray));
  // (teeth1, height.js isLeadEdge) vec2(1 when the edge between cells X and Y is an open lead, its number as edgeInfo's)
  const isLeadE = (X, Y) => {
    const ax = int(X.x), ay = int(X.y), bx = int(Y.x), by = int(Y.y);
    const dx = ax.sub(bx), dy = ay.sub(by);
    const hp = hash2(ax.add(bx).mul(int(7)).add(int(3)), ay.add(by).mul(int(13)).add(dx.mul(dx).add(dy.mul(dy)).mul(int(31)))).toVar();
    const hq = hash2(ax.add(bx).mul(int(5)).sub(int(11)), ay.add(by).mul(int(3)).add(int(17)));
    const wm = X.zw.add(Y.zw).mul(0.5).mul(FL.cell);
    const nL = vnoise(wm.div(ICE.leadLine[0]).add(vec2(ICE.leadLine[1], ICE.leadLine[2]))).toVar();
    const lead = or(abs(nL).lessThan(ICE.leadBand), hp.greaterThan(1 - ICE.pLead));
    return vec2(select(lead, float(1.0), float(0.0)), max(float(1.0).sub(abs(nL).div(ICE.leadBand)), hq.mul(0.15)));
  };
  // (teeth1, height.js leadShape) an open lead's shape with its bank on the floe level Ls at u m from its line:
  // vec4(height, m into its water, where its bank ends, wet bank 0/1); bz the bank's half width (bk.z)
  // (teeth2) its numbers along the lead, vec3(half width w, rim, the bank's jag): taken once a pixel (the differences
  // about it reuse them: they change over metres)
  const leadNoise = (s, hq) => vec3(
    hq.mul(hq).mul(ICE.lead[1] - ICE.lead[0]).mul(sst(-0.5, 0.6, vnoise(vec2(s.div(19.0).add(hq.mul(13.0)), 5.5))).mul(0.65).add(0.35)).add(ICE.lead[0]),
    vnoise(vec2(s.div(3.1).add(hq.mul(5.0)), 8.8)).mul(0.5).add(0.5).mul(ICE.rim),
    noise1(s.div(ICE.leadBank.jag[0][1]).add(hq.mul(11.0)), 73).mul(ICE.leadBank.jag[0][0]));
  const leadShape = Fn(([Ls, u, wv, rw, bz]) => {
    const LBk = ICE.leadBank;
    const w = wv.x, rimW = wv.y, jag = wv.z;
    const inner = float(1.0).sub(sst(w.sub(rw), w.add(rw), u));
    const le = w.add(rimW).add(bz.mul(LBk.w / ICE.seaBank.w)).add(jag).toVar();
    const rimIn = float(1.0).sub(sst(w.add(rimW.mul(0.5)), le, u)).toVar();
    const h = mix(Ls, float(ICE.newIce), rimIn).toVar();
    h.assign(mix(h, float(ICE.sea), inner));
    h.assign(min(h, max(Ls, float(ICE.newIce))));
    return vec4(h, max(w.sub(u), 0.0), le, step(jag.mul(LBk.wet[1]).add(LBk.wet[0]), rimIn));
  }).setLayout({ name: 'swLeadShape', type: 'vec4', inputs: [{ name: 'Ls', type: 'float' }, { name: 'u', type: 'float' }, { name: 'wv', type: 'vec3' }, { name: 'rw', type: 'float' }, { name: 'bz', type: 'float' }] });
  // (teeth1, height.js cornerLeads) the open leads among the other two edges at the corner of A, B (the nearest edge)
  // and C (the next): each vec4(u: m from its line or from the corner past which it does not run, s, hq, 1 if in reach)
  // (teeth2) a floe's lead mask (leadMasks) and one bit of it: the edge to the floe (dx, dy) away
  const LTX = BANK ? leadTex() : null;
  const maskOf = (X) => {
    const v = texture(LTX, X.xy.add(LEAD_N / 2 + 0.5).div(LEAD_N)).level(0).mul(255.0).add(0.5);
    return uint(v.x).bitOr(uint(v.y).shiftLeft(uint(8))).bitOr(uint(v.z).shiftLeft(uint(16))).bitOr(uint(v.w).shiftLeft(uint(24)));
  };
  const bitOf = (m, X, Y) => float(m.shiftRight(uint(int(Y.y.sub(X.y)).add(int(2)).mul(int(5)).add(int(Y.x.sub(X.x))).add(int(2)))).bitAnd(uint(1)));
  // near: (teeth3) a condition the corner is left out without (nothing of it read); M: the masks of A and B, if read already
  const cornerSet = (A, B, C, near = null, M = null) => {
    // (teeth2) the two edges' kinds from the floes' lead masks inside them (2 texels, not 2 value noises), the number
    // (hq) of a lead only for a lead
    const l1 = vec2(0.0).toVar(), l2 = vec2(0.0).toVar();
    const mA0 = M ? M[0] : uint(0).toVar(), mB0 = M ? M[1] : uint(0).toVar();
    const kinds = () => { If(max(abs(A.x.add(0.5)), abs(A.y.add(0.5))).lessThan(LEAD_N / 2 - 2), () => {
      if (!M) { mA0.assign(maskOf(A)); mB0.assign(maskOf(B)); }
      const mA = mA0, mB = mB0;
      l1.x.assign(bitOf(mA, A, C)); l2.x.assign(bitOf(mB, B, C));
      If(l1.x.greaterThan(0.5), () => { l1.y.assign(isLeadE(A, C).y); });
      If(l2.x.greaterThan(0.5), () => { l2.y.assign(isLeadE(B, C).y); });
    }).Else(() => { l1.assign(isLeadE(A, C)); l2.assign(isLeadE(B, C)); }); };
    if (near) If(near, kinds); else kinds();
    const V = vec2(0.0).toVar(), ok = float(0.0).toVar();
    If(max(l1.x, l2.x).greaterThan(0.5), () => {
      const b = B.zw.sub(A.zw).toVar(), c = C.zw.sub(A.zw).toVar();
      const D = b.x.mul(c.y).sub(b.y.mul(c.x)).mul(2.0).toVar();
      If(abs(D).greaterThan(1e-6), () => {
        const b2 = dot(b, b), c2 = dot(c, c);
        V.assign(A.zw.add(vec2(c.y.mul(b2).sub(b.y.mul(c2)), b.x.mul(c2).sub(c.x.mul(b2))).div(D)));
        ok.assign(1.0);
      });
    });
    return { A, B, C, l1, l2, V, ok, M: [mA0, mB0] };
  };
  // (at the point q: the corner's numbers from cornerSet, taken once a pixel; the differences about it reuse them)
  // (teeth2) each vec4(u, leadNoise's three), u 1e4 where the lead's shape does not reach (from its own number: its
  // widest at hq, as height.js); dE its signed distance across its line (edgeInfo's x), for cornerLeadsAt
  const XFAR = 1e4;
  const leadGeo = (X, Y, Z) => {
    const less = or(X.x.lessThan(Y.x), and(X.x.equal(Y.x), X.y.lessThan(Y.y)));
    const n = normalize(Y.zw.sub(X.zw)).toVar();
    const t = vec2(n.y.negate(), n.x).toVar();
    return { nPQ: select(less, n, n.negate()), t: select(dot(t, X.zw.sub(Z.zw)).lessThan(0.0), t.negate(), t) };
  };
  // (teeth3, height.js ground: of the corners with the third and the fourth floe, K and K2, the nearer lead of each line)
  const cornerLeads = (K0, q, tw, bz, K2 = null) => {
    const X1 = vec4(XFAR, 0.0, 0.0, 0.0).toVar(), X2 = vec4(XFAR, 0.0, 0.0, 0.0).toVar(), DU = vec4(0.0).toVar();
    for (const K of K2 ? [K0, K2] : [K0]) If(K.ok.greaterThan(0.5), () => {
      const r0 = bz.mul(ICE.leadBank.w / ICE.seaBank.w).add(ICE.lead[0] + ICE.rim + ICE.leadBank.jag[0][0] + ICE.leadJoin.fade + 0.1).toVar();
      const one = (X, Y, Z, l, out, k) => If(l.x.greaterThan(0.5), () => {
        const E = edgeInfo(X, Y, q, tw, vec2(1.0, l.y));
        const G = leadGeo(X, Y, Z);
        const past = max(dot(q.sub(K.V), G.t).negate().mul(FL.cell), 0.0).mul(ICE.leadJoin.cap).toVar();
        const u = length(vec2(E.x, past)).toVar();
        If(u.lessThan(min(r0.add(l.y.mul(l.y).mul(ICE.lead[1] - ICE.lead[0])), out.x)), () => {
          out.assign(vec4(u, leadNoise(E.y, l.y)));
          // (u's slope per m moved in q: the differences about the point move u by it, the corner's numbers let go here)
          const du = G.nPQ.mul(E.x).sub(G.t.mul(past.mul(ICE.leadJoin.cap))).div(max(u, 1e-4));
          if (k === 0) DU.xy.assign(du); else DU.zw.assign(du);
        });
      });
      one(K.A, K.C, K.B, K.l1, X1, 0);
      one(K.B, K.C, K.A, K.l2, X2, 1);
    });
    return { XL: [X1, X2], DU };
  };
  // (teeth2) the same leads about the point (the slope's differences, qq a centimetre or so from q): the distance moved
  // along each line's normal and past the corner; their noises (rag, width, rim, jag) as at q
  // (u moved along its slope: only four numbers kept from the corner to the differences, not the three floes and the corner)
  const cornerLeadsAt = (C0, q, qq) => {
    const dq = qq.sub(q).mul(FL.cell);
    return [vec4(C0.XL[0].x.add(dot(C0.DU.xy, dq)), C0.XL[0].yzw), vec4(C0.XL[1].x.add(dot(C0.DU.zw, dq)), C0.XL[1].yzw)];
  };
  // vec4(height, water level here, ridge 0..1, thin 0..1)
  // (calm1, walk: rn, rd a rafted edge's three noises along it and their slopes, taken once a pixel by groundAt: vec4(wander,
  // fray, low/drift, 1 when given) and vec4(their slopes per m, s where taken); the differences reuse them, moved along)
  const iceGround = Fn(([p, q, A, B, E, rw, tw, o0, mk, nb, ...rest]) => {
    const bk = BANK ? rest[0] : null, rn = WALK ? rest[BANK ? 1 : 0] : null, rd = WALK ? rest[BANK ? 2 : 1] : null;
    // (teeth1, BANK) the corner's other open leads (cornerLeads)
    const xl1 = BANK ? rest[WALK ? 3 : 1] : null, xl2 = BANK ? rest[WALK ? 4 : 2] : null;
    // (round nine: taken only when the caller has not; a select ran openness either way)
    const o = o0.toVar();
    // (edge pass, BANK: bk the sea bank's numbers, floeLevelB; taken here with the openness when the caller has not)
    const bkv = BANK ? bk.toVar() : null;
    If(o0.lessThan(-0.5), () => {
      o.assign(openness(p));
      if (BANK) bkv.assign(bankAt(p, o, float(ICE.seaBank.w)));
    });
    const less = E.z.greaterThan(9.5).toVar();
    const kind = E.z.sub(select(less, float(10.0), float(0.0))).toVar();
    const LA = (BANK ? floeLevelB(select(less, A, B), q, o, bkv) : floeLevel(select(less, A, B), q, o)).toVar(), LB = (BANK ? floeLevelB(select(less, B, A), q, o, bkv) : floeLevel(select(less, B, A), q, o)).toVar();
    const d = E.x.toVar(), s = E.y.toVar(), hq = E.w.toVar(), u = abs(d).toVar();
    const cf = ridgeClear(p).toVar();
    const jw0 = select(kind.lessThan(0.5), max(rw, float(ICE.joint)), select(kind.lessThan(2.5), rw, select(kind.lessThan(3.5), max(rw, float(1.0).sub(cf).mul(ICE.joint)), rw)));
    // (edge2, BANK: height.js) an edge against a floe gone to the sea steps down over the joint's width at least
    const jw = BANK ? select(min(LA, LB).lessThan(0.0), max(jw0, float(ICE.joint)), jw0) : jw0;
    const side = sst(jw.negate(), jw, d);
    const Ls = mix(LA, LB, side).toVar();
    const h = Ls.toVar(), ridge = float(0.0).toVar();
    const leadEnd = BANK ? float(-1.0).toVar() : null, wetL = BANK ? float(0.0).toVar() : null;
    // (teeth1, BANK: height.js) the corner's other open leads on this floe level, and how far the other edges' relief is
    // let up beside them
    const X1 = BANK ? vec4(1e4, 0.0, -1.0, 0.0).toVar() : null, X2 = BANK ? vec4(1e4, 0.0, -1.0, 0.0).toVar() : null;
    const fadeX = BANK ? float(1.0).toVar() : null;
    if (BANK) {
      If(xl1.x.lessThan(XFAR * 0.5), () => { X1.assign(leadShape(Ls, xl1.x, xl1.yzw, rw, bkv.z)); fadeX.assign(min(fadeX, sst(X1.z, X1.z.add(ICE.leadJoin.fade), xl1.x))); });
      If(xl2.x.lessThan(XFAR * 0.5), () => { X2.assign(leadShape(Ls, xl2.x, xl2.yzw, rw, bkv.z)); fadeX.assign(min(fadeX, sst(X2.z, X2.z.add(ICE.leadJoin.fade), xl2.x))); });
    }
    If(and(kind.greaterThan(0.5), kind.lessThan(2.5)), () => {
      const lead = kind.lessThan(1.5).toVar();
      const w0 = select(lead, float(ICE.lead[0]), float(ICE.ref[0])), w1 = select(lead, float(ICE.lead[1]), float(ICE.ref[1]));
      const w = w0.add(w1.sub(w0).mul(hq).mul(hq).mul(sst(-0.5, 0.6, vnoise(vec2(s.div(19.0).add(hq.mul(13.0)), 5.5))).mul(0.65).add(0.35))).toVar();
      const inner = float(1.0).sub(sst(w.sub(rw), w.add(rw), u));
      const rimW = select(lead, vnoise(vec2(s.div(3.1).add(hq.mul(5.0)), 8.8)).mul(0.5).add(0.5).mul(ICE.rim), float(0.0)).toVar();
      const rimIn = float(1.0).sub(sst(w.add(rimW).sub(rw), w.add(rimW).add(rw), u)).toVar();
      // (calm1, BANK: height.js) an open lead's bank the mesh can carry, in third person, its brink wandering and frayed
      if (BANK && !PROF.has('c1l')) If(lead.and(u.lessThan(w.add(rimW).add(bkv.z.mul(ICE.leadBank.w / ICE.seaBank.w)).add(rw).add(ICE.leadBank.jag[0][0] + 1.8))), () => {
        const LBk = ICE.leadBank;
        const jag = noise1(s.div(LBk.jag[0][1]).add(hq.mul(11.0)), 73).mul(LBk.jag[0][0]);
        leadEnd.assign(w.add(rimW).add(bkv.z.mul(LBk.w / ICE.seaBank.w)).add(jag));
        rimIn.assign(float(1.0).sub(sst(w.add(rimW.mul(0.5)), leadEnd, u)));
        // (its lower part wet, dark glassy ice, below a brink that wanders with the bank's own: thin as a refrozen lead's)
        wetL.assign(step(jag.mul(LBk.wet[1]).add(LBk.wet[0]), rimIn));
      });
      h.assign(mix(Ls, float(ICE.newIce), rimIn));
      h.assign(mix(h, select(lead, float(ICE.sea), float(ICE.refrozen)), inner));
      h.assign(min(h, max(Ls, float(ICE.newIce))));
      ridge.assign(select(lead, max(w.sub(u), 0.0), float(0.0)));
    });
    If(and(kind.greaterThan(2.5), kind.lessThan(3.5)), () => {
      const H = hq.mul(ICE.ridgeH[1] - ICE.ridgeH[0]).add(ICE.ridgeH[0]).mul(sst(-0.6, 0.6, vnoise(vec2(s.div(13.0).add(hq.mul(7.0)), 9.1))).mul(0.5).add(0.5)).mul(cf).mul(ridgeGrow(p)).toVar();
      if (BANK) H.mulAssign(fadeX);
      const wr = H.mul(ICE.ridgeW).add(0.6).toVar();
      const env = H.mul(pow(max(float(1.0).sub(u.div(wr)), 0.0), 0.85)).toVar();
      If(env.greaterThan(0.0), () => {
        // (round seven: slabs and plates. Two lattices in staggered courses of plates of their own
        // lengths, the highest wins; each plate's top a plane tilted its own way, steeply across; no
        // rounding; the drift buries most of them)
        const tk = env.div(env.add(0.35)).mul(float(1.0).sub(float(1.0).sub(cf).mul(0.5))).toVar();
        const lat = (sc, rot, s0) => {
          const cr = Math.cos(rot), sr = Math.sin(rot);
          const bu0 = s.mul(cr).sub(d.mul(sr)).div(ICE.block[0] * sc).toVar();
          const bv = s.mul(sr).add(d.mul(cr)).div(ICE.block[1] * sc).toVar();
          const fv = floor(bv).toVar();
          const iv = int(fv).add(int(s0)).toVar();
          const row = (j) => {
            const rj = iv.add(int(j)).toVar();
            const hr = hash2(rj.add(int(41)), int(17)).toVar();
            const rs = hr.mul(0.8).add(0.6).toVar();
            const bu = bu0.div(rs).add(hr.mul(53.0).fract().mul(7.0)).toVar();
            const fu = floor(bu).toVar();
            const lv = bv.sub(fv).sub(j).toVar();
            const iu = int(fu).toVar();
            const top = (i) => {
              const ci = iu.add(int(i));
              const b1 = hash2(ci.add(int(3)), rj.sub(int(7))).toVar();
              const b2 = b1.mul(37.0).fract(), b3 = b1.mul(91.0).fract();
              const lu = bu.sub(fu).sub(i).toVar();
              return env.mul(b1.mul(b1).mul(0.95).add(0.22))
                .add(b2.mul(2.0).sub(1.0).mul(lu).mul(rs).mul(ICE.blockTilt[0] * ICE.block[0] * sc)
                  .add(b3.mul(2.0).sub(1.0).mul(lv).mul(ICE.blockTilt[1] * ICE.block[1] * sc)).mul(tk));
            };
            // (never steeper than ICE.blockSlope)
            const t0 = top(0).toVar(), t1 = top(1).toVar();
            const bs = rs.mul(ICE.block[0] * sc).toVar();
            const ku = clamp(max(tw.div(bs), min(abs(t1.sub(t0)).div(bs.mul(ICE.blockSlope)), 0.22)), 0.03, 0.5);
            return mix(t0, t1, sst(float(0.5).sub(ku), float(0.5).add(ku), bu.sub(fu)));
          };
          const r0 = row(0).toVar(), r1 = row(1).toVar();
          const kv = clamp(max(tw.div(ICE.block[1] * sc), min(abs(r1.sub(r0)).div(ICE.blockSlope * ICE.block[1] * sc), 0.22)), 0.03, 0.5);
          return mix(r0, r1, sst(float(0.5).sub(kv), float(0.5).add(kv), bv.sub(fv)));
        };
        const kc = max(min(min(tw.mul(1.5), env.mul(0.5)), 0.4), 1e-3).toVar();
        const bt = max(smax(lat(1, 0.18, 0), lat(0.6, -0.55, 911).mul(0.9), kc), 0.0).mul(sst(0.0, 0.25, env)).toVar();
        // the drift: up the windward side to near the crest, round on the lee
        const nW = normalize(select(less, B, A).zw.sub(select(less, A, B).zw));
        const dw = dot(nW, vec2(WINDX, WINDZ)).toVar();
        const ue = select(d.mul(dw).lessThan(0.0), u.div(wr.mul(abs(dw).mul(ICE.ridgeRamp).add(1.0))), u.div(wr)).toVar();
        const envS = H.mul(max(float(1.0).sub(ue.mul(ue)), 0.0));
        const fill = envS.mul(s.mul(0.43).add(hq.mul(11.0)).sin().mul(0.6).add(s.mul(1.37).add(d.mul(0.9)).add(hq.mul(5.0)).sin().mul(0.4)).mul(ICE.ridgeFill[1]).add(ICE.ridgeFill[0])).mul(float(1.25).sub(cf.mul(0.25))).toVar();
        // (round eight: far off, the drifted crest broken in leaning blocks a couple of metres long)
        const jb = s.div(2.3).add(hq.mul(17.0)).toVar();
        const ji = floor(jb).toVar();
        const jag = hash2(int(ji), int(23)).mul(float(1.0).sub(jb.sub(ji)).mul(0.45).add(0.55)).mul(0.9).add(0.45);
        bt.assign(mix(bt, fill.mul(1.25).mul(jag), sst(0.25, 0.7, tw)).mul(nb));
        ridge.assign(sst(0.0, 0.08, bt.sub(fill)));
        h.assign(Ls.add(smax(bt, fill, kc)));
      });
    });
    If(kind.greaterThan(3.5), () => {
      const oA = hq.lessThan(0.5).toVar();
      const dO = select(oA, d.negate(), d).toVar();
      const LO = select(oA, LA, LB), LU = select(oA, LB, LA).toVar();
      // (calm1, walk: the overlap's wander along the edge by the cheaper 1D noise, height.js)
      const ov = hash2(int(floor(hq.mul(4096.0))), int(5)).mul((WALK ? noise1(s.div(7.0).add(hq.mul(3.0)), 19) : vnoise(vec2(s.div(7.0).add(hq.mul(3.0)), 1.9))).mul(0.45).add(0.55)).mul(ICE.raft[1] - ICE.raft[0]).add(ICE.raft[0]).toVar();
      const rb = hq.mul(hq).mul(ICE.raftRise[1] - ICE.raftRise[0]).add(ICE.raftRise[0]).toVar();
      // (calm1, height.js RAFT_WALK) the brink wanders; the rise dies down in stretches; a drift ramp against the face in others
      const bw = float(0.0).toVar();
      // (only where they can change the height: outside this window it is the same with or without them)
      // (groundAt takes the noises once, only within the reach of the edge's shape, where they can change it: rn.w 1;
      // the differences about a pixel move them along the edge by their slopes)
      if (WALK && !PROF.has('c1h')) If(rn.w.greaterThan(0.5), () => {
        const ds = s.sub(rd.w);
        const nW = rn.x.add(rd.x.mul(ds)).toVar(), nF = rn.y.add(rd.y.mul(ds)).toVar(), nL = rn.z.add(rd.z.mul(ds)).toVar();
        ov.addAssign(nW.mul(RWK.wander).add(nF.mul(RWK.fray)));
        rb.mulAssign(sst(-0.6, -0.25, nL).mul(1 - RWK.lo).add(RWK.lo).mul(nF.mul(RWK.vary).add(1 - RWK.vary)).sub(1.0).mul(float(1.0).sub(sst(RWK.fadeTop[0], RWK.fadeTop[1], dO))).add(1.0));
        bw.assign(sst(0.15, 0.5, nL).mul(RWK.bury).add(nW.mul(0.5).add(0.5).mul(RWK.slope)));
      });
      const top = LO.add(rb.mul(float(1.0).sub(sst(0.0, 4.5, max(dO, 0.0)))));
      const on = sst(ov.negate().sub(rw).sub(bw), ov.negate().add(rw), dO);
      h.assign(mix(LU, max(top, LU.add(0.05)), on));
      h.assign(select(or(LO.lessThan(0.0), LU.lessThan(0.0)), Ls, h));
    });
    // (teeth1, BANK: height.js) beside the corner's other open leads: a refrozen lead's or a rafted plate's relief let
    // down to the floe's level, then the leads cut into it (the lowest wins)
    const wonX = BANK ? float(0.0).toVar() : null;
    if (BANK) If(min(xl1.x, xl2.x).lessThan(XFAR * 0.5), () => {
      If(and(fadeX.lessThan(1.0), or(abs(kind.sub(2.0)).lessThan(0.5), kind.greaterThan(3.5))), () => { h.assign(Ls.add(h.sub(Ls).mul(fadeX))); });
      // (an open lead's own shape is a cut into Ls too: the lowest cut wins; any other edge keeps its relief over it)
      const isL = kind.lessThan(1.5).and(kind.greaterThan(0.5)).toVar();
      const h0 = h.toVar();
      const c1 = min(X1.x.sub(Ls), 0.0).toVar(), c2 = min(X2.x.sub(Ls), 0.0).toVar();
      const w1 = select(isL, X1.x.lessThan(h0), c1.lessThan(0.0)), w2 = select(isL, X2.x.lessThan(h0), c2.lessThan(0.0));
      wonX.assign(select(or(w1, w2), float(1.0), float(0.0)));
      wetL.assign(max(wetL, max(select(w1, X1.w, float(0.0)), select(w2, X2.w, float(0.0)))));
      const cut = min(c1, c2);
      h.assign(select(isL, min(h, Ls.add(cut)), h.add(cut)));
      const rX = max(X1.y, X2.y);
      ridge.assign(select(isL, max(ridge, rX), select(wonX.greaterThan(0.5), rX, ridge)));
    });
    const lg = float(0.0).toVar();
    if (WALK) If(length(p.sub(vec2(HM.x, HM.z))).lessThan(HM_R), () => { lg.assign(hummock(p)); });
    else If(length(p.sub(vec2(LG.x, LG.z))).lessThan(LG.r + LG.edge + LG.warpA * 1.35 + 0.5), () => { lg.assign(ledge(p)); });
    // (walk 2: under the hummock the floes' own relief is buried, height.js iceGround)
    if (WALK) h.assign(h.add(float(0.3).sub(h).mul(sstJ(float(0.0), float(0.15), lg))));
    const mr = vnoise(p.mul(ICE.microF[0]).add(vec2(-3.7, 5.1))).mul(ICE.microA[0])
      .add(vnoise(p.mul(ICE.microF[1]).add(vec2(7.7, -1.3))).mul(ICE.microA[1]));
    h.addAssign(mr.mul(sst(0.08, 0.15, h)).mul(mk));
    const own = select(d.lessThan(0.0), select(less, A, B), select(less, B, A));
    const Lown = select(d.lessThan(0.0), LA, LB);
    const W = float(0.0).toVar();
    If(and(and(hash2(int(own.x).sub(int(77)), int(own.y).add(int(33))).lessThan(ICE.pPool), Lown.greaterThan(0.12)), and(abs(kind.sub(3.0)).greaterThan(0.5), u.greaterThan(2.5))), () => {
      W.assign(Lown.sub(ICE.pool));
    });
    // (calm1, BANK: height.js) a melt pool by a lead begins past its bank, its level sinking toward its inner end
    if (BANK) If(leadEnd.greaterThan(-0.5).and(W.notEqual(0.0)), () => {
      const uA = max(float(2.5), leadEnd.add(0.3)).toVar();
      W.assign(select(u.greaterThan(uA), W.sub(float(1.0).sub(sst(uA, uA.add(1.5), u)).mul(0.15)), float(0.0)));
    });
    // (teeth1) and so by the corner's other open leads
    if (BANK) for (const [xl, X] of [[xl1, X1], [xl2, X2]]) If(xl.x.lessThan(XFAR * 0.5).and(W.notEqual(0.0)), () => {
      const uA = max(float(2.5), X.z.add(0.3)).toVar();
      W.assign(select(xl.x.greaterThan(uA), W.sub(float(1.0).sub(sst(uA, uA.add(1.5), xl.x)).mul(0.15)), float(0.0)));
    });
    lg.addAssign(mesa(p, rw));
    h.addAssign(lg);
    // (walk 4: the walk carries the hummock's own height out in the water's place, -200 less it: still far under
    // anything, and the shading needs it for the hummock's own slope)
    W.assign(select(lg.greaterThan(0.02), WALK ? float(-200.0).sub(lg) : float(-1e4), W));
    // (under water, z is how far into the water the point lies from the ice's edge)
    ridge.assign(select(BANK ? and(and(h.lessThan(0.0), abs(kind.sub(1.0)).greaterThan(0.5)), wonX.lessThan(0.5)) : and(h.lessThan(0.0), abs(kind.sub(1.0)).greaterThan(0.5)), u, ridge));
    const thin = select(h.lessThan(ICE.newIce + 0.006), float(1.0), select(h.lessThan(ICE.refrozen + 0.01), float(0.8), select(h.lessThan(ICE.thin + 0.03), float(0.6), float(0.0)))).toVar();
    if (BANK) thin.assign(select(and(wetL.greaterThan(0.5), thin.lessThan(0.9)), float(0.8), thin));
    return vec4(h, W, ridge, thin);
  }).setLayout({ name: 'swIceGround', type: 'vec4', inputs: [{ name: 'p', type: 'vec2' }, { name: 'q', type: 'vec2' }, { name: 'A', type: 'vec4' }, { name: 'B', type: 'vec4' }, { name: 'E', type: 'vec4' }, { name: 'rw', type: 'float' }, { name: 'tw', type: 'float' }, { name: 'o0', type: 'float' }, { name: 'mk', type: 'float' }, { name: 'nb', type: 'float' }, ...(BANK ? [{ name: 'bk', type: 'vec4' }] : []), ...(WALK ? [{ name: 'rn', type: 'vec4' }, { name: 'rd', type: 'vec4' }] : []), ...(BANK ? [{ name: 'xl1', type: 'vec4' }, { name: 'xl2', type: 'vec4' }] : [])] });
  // ---- (round eight) the near ground's own relief (height.js polyline, fragAt, fore)
  // vec4(signed distance, s along, the nearest segment's direction)
  const polylineT = (pts, p) => {
    const best = float(1e18).toVar(), out = vec4(0.0).toVar();
    let acc = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const ax = pts[i][0], az = pts[i][1], ex = pts[i + 1][0] - ax, ez = pts[i + 1][1] - az, L = Math.hypot(ex, ez);
      const w = p.sub(vec2(ax, az)).toVar();
      const t = clamp(dot(w, vec2(ex, ez)).div(L * L), 0.0, 1.0).toVar();
      const pp = w.sub(vec2(ex, ez).mul(t));
      const dd = dot(pp, pp).toVar();
      const sg = select(w.y.mul(ex).sub(w.x.mul(ez)).lessThan(0.0), float(-1.0), float(1.0));
      const s0 = acc;   // (a constant per segment: a node built later must not read the loop's running sum)
      const nearer = dd.lessThan(best).toVar();
      out.assign(select(nearer, vec4(sg, t.mul(L).add(s0), ex / L, ez / L), out));
      best.assign(min(best, dd));
      acc += L;
    }
    out.x.mulAssign(sqrt(best));
    return out;
  };
  const plen = (pts) => pts.slice(1).reduce((a, q, i) => a + Math.hypot(q[0] - pts[i][0], q[1] - pts[i][1]), 0);
  const SEAML = plen(FORE.seam.pts), BRL = plen(FORE.seam.branch);
  // (the branch leaves the seam this far along it)
  const BR0 = (() => { const p0 = FORE.seam.branch[0]; let acc = 0, best = 1e9, sb = 0; const P = FORE.seam.pts;
    for (let i = 0; i < P.length - 1; i++) { const ex = P[i + 1][0] - P[i][0], ez = P[i + 1][1] - P[i][1], L = Math.hypot(ex, ez);
      const t = Math.min(Math.max(((p0[0] - P[i][0]) * ex + (p0[1] - P[i][1]) * ez) / (L * L), 0), 1);
      const dd = Math.hypot(p0[0] - P[i][0] - ex * t, p0[1] - P[i][1] - ez * t); if (dd < best) { best = dd; sb = acc + t * L; } acc += L; }
    return sb; })();
  const LIP = FORE.lip, LIPL = Math.hypot(LIP.b[0] - LIP.a[0], LIP.b[1] - LIP.a[1]);
  const LIPT = [(LIP.b[0] - LIP.a[0]) / LIPL, (LIP.b[1] - LIP.a[1]) / LIPL];
  // the lip's [d with its wander and broken pieces, s]
  const lipDS = (p) => {
    const w = p.sub(vec2(LIP.a[0], LIP.a[1])).toVar();
    const s = dot(w, vec2(LIPT[0], LIPT[1])).toVar();
    const d = w.x.mul(LIPT[1]).sub(w.y.mul(LIPT[0])).add(vnoise(vec2(s.div(5.0).add(3.3), 7.7)).mul(LIP.wander)).add(blocks1(s.div(0.55).add(17.0), float(0.08), 31).mul(0.06));
    return vec2(d, s);
  };
  const FR = FORE.frag;
  const fore = Fn(([p, rw]) => {
    const h = float(0.0).toVar();
    If(length(p).lessThan(FORE.r), () => {
      // (only near the lip: its raw distance and run, before the wander, bound it)
      const w0 = p.sub(vec2(LIP.a[0], LIP.a[1])).toVar();
      const s0 = dot(w0, vec2(LIPT[0], LIPT[1])), d0 = w0.x.mul(LIPT[1]).sub(w0.y.mul(LIPT[0]));
      If(and(and(d0.greaterThan(-1.6), d0.lessThan(12.0)), and(s0.greaterThan(-0.6), s0.lessThan(LIPL + 0.6))), () => {
        const ds = lipDS(p).toVar();
        const d = ds.x, s = ds.y;
        const env = sst(-0.5, 2.5, s).mul(float(1.0).sub(sst(LIPL - 3.0, LIPL + 0.5, s)));
        const rise = vnoise(vec2(s.div(4.5).add(1.1), 2.9)).mul(0.5).add(0.5).mul(LIP.rise[1] - LIP.rise[0]).add(LIP.rise[0]).mul(env).toVar();
        // (round nine) mostly drifted over: in stretches a ramp of drift up to bury m wide covers the face
        const bur = sst(-0.35, 0.35, vnoise(vec2(s.div(3.3).add(8.1), 4.4)));
        const on = sst(rw.negate().sub(bur.mul(LIP.bury)), rw, d);
        const top = rise.mul(float(1.0).sub(sst(0.0, LIP.back, d)));
        const tail = rise.mul(0.75).mul(exp(max(d.sub(0.4), 0.0).div(LIP.tail).negate())).mul(vnoise(vec2(s.div(2.1).add(5.5), d.div(1.3))).mul(0.35).add(0.65)).mul(sst(0.0, 0.5, d)).mul(float(1.0).sub(sst(9.0, 11.5, d)));
        h.assign(on.mul(max(top, tail)));
      });
      // a fragment half drifted in, in this cell
      const ci = int(floor(p.x.div(FR.cell))).toVar(), cj = int(floor(p.y.div(FR.cell))).toVar();
      const h1 = hash2(ci.add(int(313)), cj.sub(int(71))).toVar();
      If(h1.lessThanEqual(FR.p), () => {
        const h2 = hash2(ci.sub(int(17)), cj.add(int(29))).toVar(), h3 = hash2(ci.add(int(5)), cj.add(int(433))).toVar();
        const h4 = h2.mul(67.0).fract().toVar(), h5 = h3.mul(41.0).fract().toVar();
        const c = vec2(float(ci).add(0.25).add(h2.mul(0.5)), float(cj).add(0.25).add(h3.mul(0.5))).mul(FR.cell).toVar();
        const rc = length(c);
        const ok = and(and(rc.greaterThanEqual(FR.r[0]), rc.lessThanEqual(FR.r[1])), and(c.x.greaterThanEqual(2.0), abs(polylineT(FORE.seam.pts, c).x).greaterThanEqual(1.8)));
        If(ok, () => {
          const a = h4.mul(FR.size[1] - FR.size[0]).add(FR.size[0]).toVar(), b = a.mul(h5.mul(0.4).add(0.5)).toVar();
          const H = h1.div(FR.p).mul(FR.h[1] - FR.h[0]).add(FR.h[0]).toVar();
          const th = h4.mul(6.2832), co = th.cos(), si = th.sin();
          const l = p.sub(c).toVar();
          const lu = l.x.mul(co).add(l.y.mul(si)).toVar(), lv = l.y.mul(co).sub(l.x.mul(si)).toVar();
          const e = max(abs(lu).div(a), abs(lv).div(b)).add(lu.mul(lu).div(a.mul(a)).add(lv.mul(lv).div(b.mul(b))).mul(0.18)).toVar();
          const blk = H.add(H.mul(0.35).mul(lu.div(a)).mul(h5.mul(2.0).sub(1.0))).mul(float(1.0).sub(sst(0.8, 1.05, e)));
          const al = dot(l, vec2(WINDX, WINDZ)), ac = l.y.mul(WINDX).sub(l.x.mul(WINDZ));
          const col = H.mul(0.75).mul(exp(max(e.sub(1.0), 0.0).mul(a).div(0.14).negate()));
          const tl = H.mul(0.55).mul(exp(max(al, 0.0).div(a.mul(2.0).add(0.45)).negate())).mul(sst(a.negate(), float(0.0), al)).mul(exp(ac.mul(ac).div(b.mul(b).mul(1.6)).negate()));
          h.assign(max(h, max(blk, max(col, tl))));
        });
      });
    });
    return h;
  }).setLayout({ name: 'swFore', type: 'float', inputs: [{ name: 'p', type: 'vec2' }, { name: 'rw', type: 'float' }] });
  // (o: the openness here, if the caller has it; -1 to take it here)
  // (edge pass, BANK: bk the sea bank's numbers when the caller has the openness, else taken in iceGround)
  const groundAt = (p, rw, tw, nb = float(1.0), o = float(-1.0), bk = null) => {
    const q = warpQ(p).toVar();
    const A = voro1(q).toVar();
    // (teeth1, BANK) the floe across the next bisector too, and the corner's other open leads (height.js ground)
    let B, XL = null, KC = null, CL = null;
    if (BANK) {
      const [B0, C, C2, e4] = voro23i(q, A);
      B = B0;
      KC = cornerSet(A, B, C);
      const bz4 = (bk || vec4(0.0, 0.0, ICE.seaBank.w, 0.0)).z;
      CL = cornerLeads(KC, q, tw, bz4, PROF.has('noc4') ? null : cornerSet(A, B, C2, e4.mul(FL.cell).lessThan(bz4.mul(ICE.leadBank.w / ICE.seaBank.w).add(ICE.lead[1] + ICE.rim + ICE.leadBank.jag[0][0] + ICE.leadJoin.fade + 0.1)), KC.M));
      XL = CL.XL;
    } else B = voro2(q, A).toVar();
    const E = edgeInfo(A, B, q, tw, vec2(-1.0, 0.0)).toVar();
    // (calm1, walk) a rafted edge's noises here, once (iceGround rn, rd)
    const rn = WALK ? vec4(0.0).toVar() : null, rd = WALK ? vec4(0.0).toVar() : null;
    if (WALK && !PROF.has('c1n')) {
      const kE = E.z.sub(select(E.z.greaterThan(9.5), float(10.0), float(0.0)));
      const dO = select(E.w.lessThan(0.5), E.x.negate(), E.x);
      // (the window: from the foot of the face's drift ramp at its widest, given this edge's own overlap, to where the rise's
      // stretches fade into the plate's own 4.5 m ramp)
      const ov0 = hash2(int(floor(E.w.mul(4096.0))), int(5)).mul(ICE.raft[1] - ICE.raft[0]).add(ICE.raft[0]);
      If(kE.greaterThan(3.5).and(dO.greaterThan(rw.add(ov0).add(RWK.wander + RWK.fray + RWK.bury + RWK.slope).negate())).and(dO.lessThan(RWK.fadeTop[1])), () => {
        const s = E.y, hq = E.w;
        const nW = noise1D(s.div(RWK.wl).add(hq.mul(31.0)), 47).toVar(), nF = noise1D(s.div(RWK.frayL).add(hq.mul(17.0)), 53).toVar();
        const nL = noise1D(s.div(RWK.len).add(hq.mul(23.0)), 61).toVar();
        rn.assign(vec4(nW.x, nF.x, nL.x, 1.0));
        rd.assign(vec4(nW.y.div(RWK.wl), nF.y.div(RWK.frayL), nL.y.div(RWK.len), s));
      });
    }
    const args = [p, q, A, B, E, rw, tw, o, float(1.0), nb, ...(BANK ? [bk || vec4(0.0, 0.0, ICE.seaBank.w, 0.0)] : []), ...(WALK ? [rn, rd] : []), ...(BANK ? XL : [])];
    const g = iceGround(...args).toVar();
    // (round eight) the near ground's own relief, on the floe only
    const f = (PROF.has('nofore') ? float(0.0) : fore(p, rw).mul(sst(0.08, 0.15, g.x)).mul(step(-100.0, g.y))).toVar();
    g.x.addAssign(f);
    return { q, A, B, E, g, f, rn, rd, XL, KC, CL };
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

  // the face: vec4(distance, s along the wall, height up it, 1 when the ray meets it). (walk 2: D, the
  // face's distance, is the look's or, toward the front's ends, further: endG)
  const wallHit = (rd, D = U.uWallGeo.x) => {
    const den = dot(rd.xz, U.uWallN).add(rd.y.mul(U.uWallGeo.y)).toVar();
    const ok = step(1e-4, den);
    const t = D.div(max(den, 1e-4)).toVar();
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

  // (walk 2) the front's ends. phi: the bearing of a ray from the wall's centre line (+ to the right);
  // E: that side's [fade from, fade to, curve from, distance at the end] (radians, times D); g: how much
  // further off the front lies there (1 within the look's view, growing as the line curves away)
  const WS = opts.sky || null;
  const endOf = (rdxz) => {
    const phi = atan(dot(rdxz, U.uWallT), dot(rdxz, U.uWallN)).toVar();
    const eL = WS.ends.L, eR = WS.ends.R;
    const E = select(phi.greaterThan(0.0), vec4(eR[0] * DEG, eR[1] * DEG, eR[2] * DEG, eR[3]), vec4(eL[0] * DEG, eL[1] * DEG, eL[2] * DEG, eL[3])).toVar();
    const cg = smoothstep(E.z, E.y, abs(phi));
    const g = cg.mul(cg).mul(E.w.sub(1.0)).add(1.0).toVar();
    return { phi, E, g };
  };

  // The wall: colour and cover for a view direction. sky is the open sky behind it in that direction
  // (its haze is the sky's own colour). detail false: no billows and none of the noises that only
  // break up outlines (the haze over the ground).
  // Three parts, each one division: the face (a leaning plane), the shelf (a flat underside from the
  // face to a leading edge, and a rounded front above that edge), and under the shelf the rain down
  // to the foot. The parts are chosen by where the ray crosses the shelf's height.
  const wall = (rd, sky, detail) => {
    // detail 2: the sky itself; 1: the water's mirror (billows and the shapes, not the finest
    // noises); 0: the haze over the ground, baked into the horizon strip (no billows, no noises)
    const nz = (f, c) => (detail >= 1 ? f() : float(c));
    const n2 = (f, c) => (detail >= 2 ? f() : float(c));
    const dnRaw = dot(rd.xz, U.uWallN).toVar();
    // (walk 2: never under 0.05, so a ray at right angles to the wall or behind it, which the look never
    // cast, finds the shelf far off but in numbers the noises can still read; it is then all face)
    const dn = max(dnRaw, WS ? 0.05 : 1e-4).toVar();
    const dt = dot(rd.xz, U.uWallT).toVar();
    const EN = WS ? endOf(rd.xz) : null;
    // (walk 2) toward the front's ends, where it is thinning into haze, its finest work fades sooner (as
    // if further off): its small billows and turbulence are not fetched there at all
    const endF = WS ? smoothstep(EN.E.x, EN.E.x.add(20 * DEG), abs(EN.phi)).mul(6.0).add(1.0).toVar() : null;
    const w = (WS ? wallHit(rd, U.uWallGeo.x.mul(EN.g)) : wallHit(rd)).toVar();
    const tW = w.x.toVar(), Sw = w.y.toVar(), Yw = w.z.toVar();
    // the shelf's leading edge: a vertical plane Df off, nearer or further along its length in slow
    // scallops (one step: the scallop is read where the unscalloped plane is met)
    const tf0 = (WS ? U.uShelf.z.mul(EN.g) : U.uShelf.z).div(dn);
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
        G2.f1.assign(tnoiseH(vec2(Sf.div(2200.0), Yf.div(170.0).add(2.0))));
        G2.f2.assign(tnoiseH(vec2(Sf.div(700.0).add(G2.f1.mul(0.7)), Yf.div(50.0).add(G2.f1.mul(0.9)))));
        G2.f3.assign(tnoiseH(vec2(Sf.div(240.0).add(5.0), Yf.div(22.0).add(G2.f1))));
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
      const mk = (WS ? tW.mul(U.uPxA).mul(tk).mul(endF) : tW.mul(U.uPxA).mul(tk)).toVar();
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
    if (detail >= 1) If(dnRaw.greaterThan(1e-3), () => { B.assign(billows(bc, wSm, select(isR, tW, select(isU, ts.mul(1.7), tW)).mul(U.uPxA).mul(WS ? endF : float(1.0)))); });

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
    // under the shelf (round five): snow and ice squall, not rain. Soft curtains, paler and more
    // diffuse than rain shafts, slanting further and bending as they fall and drift; their density
    // comes and goes in long stretches; ground haze at the foot; at one end a strip of paler lit squall
    const sl = Sw.add(Yw.mul(nz(() => tnoise(vec2(Sw.div(5200.0), 2.2)).mul(0.2), 0.0).add(0.42)))
      .add(nz(() => tnoise(vec2(Yw.div(1500.0).add(Sw.div(6000.0)), 3.7)).mul(380.0), 0.0)).toVar();
    const env = nz(() => smoothstep(-0.55, 0.55, tnoise(vec2(sl.div(3000.0), 7.7))), 0.6);
    const shafts = nz(() => tnoise(vec2(sl.div(950.0), 11.0)).mul(0.62)
      .add(n2(() => tnoise(vec2(sl.div(330.0), Yw.div(1600.0).add(4.0))).mul(0.24).add(tnoise(vec2(sl.div(140.0), Yw.div(700.0).add(1.0))).mul(0.08)), 0.0))
      .mul(0.5).add(0.5).mul(env.mul(0.7).add(0.3)), 0.5).toVar();
    const yb = clamp(Yw.div(hs), 0.0, 1.0).toVar();
    const rainCol = mix(U.uUnder.mul(1.8), mix(sky, U.uFringe, 0.45).mul(0.6), smoothstep(0.15, 0.95, shafts).mul(0.62).mul(U.uWallShape.x).add(0.14)).toVar();
    const strip = smoothstep(U.uStrip.x, U.uStrip.y, Sw).mul(U.uStrip.z).toVar();
    const stripCol = mix(sky, U.uFringe, 0.6).mul(1.45).mul(float(1.0).sub(smoothstep(0.3, 0.95, shafts).mul(0.3)));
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
    // (round five: its depth below the base varies along the shelf, so it is never a flat band)
    const sDepth = n2(() => smoothstep(-0.5, 0.5, tnoise(vec2(Sf.div(1300.0), 4.2))).mul(0.9).add(0.35), 1.0);
    const below = clamp(hBot.sub(Yf).div(U.uShelf.w.mul(U.uShelf.y).mul(sDepth)), 0.0, 1.0).toVar();
    const f1 = G2.f1;
    const f2 = G2.f2;
    const f3 = G2.f3;
    const xs = f1.mul(0.5).add(f2.mul(0.33)).add(f3.mul(0.17)).mul(0.5).add(0.5).toVar();
    const pres = G2.pres;
    const thr = below.mul(0.3).add(0.62).sub(pres.mul(0.22));
    // (round five: softer, broken into wisps by the finest scale, darker the deeper it hangs)
    const fm = smoothstep(thr.sub(0.08), thr.add(0.34), xs).mul(float(1.0).sub(smoothstep(0.55, 1.0, below)))
      .mul(smoothstep(-0.35, 0.35, f3).mul(0.5).add(0.5))
      .mul(float(1.0).sub(mR.mul(smoothstep(0.0, 0.3, v)))).mul(U.uFace3.z).toVar();
    col.assign(mix(col, U.uFringe.mul(xs.mul(0.6).add(0.45)).mul(float(1.0).sub(below.mul(0.45))).mul(diff.mul(0.3).add(0.7)), fm.mul(0.72)));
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
    // (the haze over the ground takes only a little of it, so the plain stays
    // dark while the water, which mirrors the wall itself, carries the light)
    const inner = U.uSheetCol.mul(g).mul(tr).mul(detail >= 1 ? 1.0 : 0.35).toVar();
    // haze: distance, thicker low down; above hazeY the face is lost in high haze
    const hzD = float(1.0).sub(exp(t.mul(U.uWallHaze.x).negate()));
    const hzL = exp(max(Y, 0.0).negate().div(U.uWallHaze.z)).mul(U.uWallHaze.y);
    const hz = float(1.0).sub(float(1.0).sub(hzD).mul(float(1.0).sub(hzL))).toVar();
    const out = mix(col, sky, hz).add(inner.mul(float(1.0).sub(hz.mul(0.6)))).toVar();
    // (walk 2: a face leaning over the eye (near) not toward the front's ends, where seen nearly edge-on it
    // reaches that height along a wedge to the horizon; there it goes into the haze instead)
    out.assign(mix(out, mix(U.uWallHigh, sky, 0.35), smoothstep(U.uWallTop.x, U.uWallTop.y, Yw).mul(mF)
      .mul(WS && WS.ends.anvil ? float(1.0).sub(smoothstep(EN.E.x.sub(6 * DEG), EN.E.x.add(8 * DEG), abs(EN.phi))) : float(1.0))));
    const half = U.uWallGeo.w;
    let a;
    if (WS) {
      // (walk 2) the front thins out toward its ends over tens of degrees, its upper parts first and its
      // outline broken by its own billows and a slow noise, while it lies further off and sinks into the
      // haze; a face leaning over the eye goes on overhead as the anvil. The look's own end is kept on a
      // side whose end is in the default view (after's right)
      const el = atan(rd.y, length(rd.xz)).toVar();
      const rag = B.x.sub(0.6).mul(2.2).add(tnoise(vec2(EN.phi.mul(7.0), el.mul(9.0).add(3.3))).mul(0.7)).mul(WS.ends.rag * DEG);
      // (the rise and the ragged outline come in only past the fade's start, so nothing changes in the view the look had)
      const past = smoothstep(EN.E.x.sub(4 * DEG), EN.E.x.add(14 * DEG), abs(EN.phi));
      const fe = smoothstep(EN.E.x, EN.E.y, abs(EN.phi).add(max(el, 0.0).mul(WS.ends.rise).add(rag).mul(past))).toVar();
      if (WS.ends.anvil) fe.mulAssign(float(1.0).sub(smoothstep(WS.ends.anvil[0] * DEG, WS.ends.anvil[1] * DEG, el.add(rag.mul(0.5)))));
      const lookA = smoothstep(half, half.mul(0.72), abs(Sw));
      const keep = WS.ends.keepLook === 'R' ? select(EN.phi.greaterThan(0.0), lookA, float(1.0)) : WS.ends.keepLook === 'L' ? select(EN.phi.greaterThan(0.0), float(1.0), lookA) : float(1.0);
      // (and where the face turns edge-on to the eye it thins out, so its high haze never meets the sky on a line)
      const denW = dot(rd.xz, U.uWallN).add(rd.y.mul(U.uWallGeo.y));
      a = keep.mul(w.w).mul(float(1.0).sub(fe)).mul(smoothstep(0.0, 0.12, denW)).toVar();
    } else {
      // (walk: seen from the side, where the face turns edge-on to the eye, it thins out over its last 7
      // degrees instead of ending on a line; the look test never looked that way)
      a = smoothstep(half, half.mul(0.72), abs(Sw)).mul(w.w).mul(WALK ? smoothstep(0.0, 0.12, dnRaw) : step(1e-3, dnRaw)).toVar();
    }
    // (after) the face has a top: billowed, it gives way to the open sky
    If(U.uFace2.z.greaterThan(0.0), () => {
      a.mulAssign(float(1.0).sub(smoothstep(U.uWallTop.x, U.uWallTop.y, Yw.sub(B.x.sub(0.55).add(turb.mul(0.45)).mul(U.uFace2.z))).mul(mF).mul(float(1.0).sub(U.uFace4.y))));
    });
    return vec4(out, a);
  };

  // (walk 2) the cloud over the rest of the sky (WS.deck, WS.brk): a layer of cells h m up, broken by a
  // break toward a bearing, sinking into the horizon's colour with distance; none within a cone about
  // the default view, where the look's own sky is kept. vec4(colour, cover)
  const V0 = [Math.cos(4 * DEG), Math.sin(4 * DEG), 0];
  const breakOf = (rd) => {
    const K = WS.brk, hz = rd.xz.div(max(length(rd.xz), 1e-4)).toVar();
    const el = atan(rd.y, length(rd.xz)).toVar();
    const az = atan(rd.z, rd.x);
    const cK = vec2(Math.cos(K.az * DEG), Math.sin(K.az * DEG));
    const h = smoothstep(Math.cos(K.w[1] * DEG), Math.cos(K.w[0] * DEG), dot(hz, cK)).toVar();
    // (walk 3, K.vary) the bearing about the break's own centre (its seam lies opposite, in the default
    // view's cone, where there is no break) and the break's profile along the horizon, 0..1: open and
    // bright in one sector (hot [bearing, width]), nearly closed elsewhere
    const V = K.vary;
    const azr = V ? atan(dot(hz, vec2(-Math.sin(K.az * DEG), Math.cos(K.az * DEG))), dot(hz, cK)).toVar() : null;
    const prof = float(1.0).toVar();
    const ragT = float(0.0).toVar();
    If(h.greaterThan(0.0), () => {
      const a = V ? azr : az;
      ragT.assign(tnoise(vec2(a.mul(6.0), 13.7)).mul(0.6).add(tnoise(vec2(a.mul(19.0), 2.1)).mul(0.25)).mul(K.top[1] * 0.5 * DEG));
      if (V) {
        const dh = azr.sub((V.hot[0] - K.az) * DEG).div(V.hot[1] * DEG);
        prof.assign(clamp(exp(dh.mul(dh).negate()).mul(0.9).add(tnoise(vec2(azr.mul(2.3), 21.3)).mul(0.3)).add(0.12), 0.04, 1.0));
      }
    });
    // (the share of the break's height that opens at this bearing)
    const topK = V ? prof.mul(0.88).add(0.12) : float(1.0);
    return { h, el, ragT, prof, topK, azr, v: float(1.0).sub(smoothstep(K.top[0] * DEG, K.top[1] * DEG, el.add(ragT))) };
  };
  const deckOf = (rd, sky, detail, br) => {
    const K = WS.deck;
    const out = vec4(sky, 0.0).toVar();
    const m = float(1.0).sub(smoothstep(Math.cos(WS.clear[1] * DEG), Math.cos(WS.clear[0] * DEG), dot(rd, vec3(...V0)))).toVar();
    if (PROF.has('nodeck')) m.assign(0.0);
    // (nor where the front stands whole in front of it, short of its fade: there it is hidden, and the
    // front's haze takes the sky as the look had it)
    if (WS.hideDeck) {
      const EN = endOf(rd.xz);
      const front = dot(rd.xz, U.uWallN).add(rd.y.mul(U.uWallGeo.y)).greaterThan(0.0);
      m.mulAssign(select(front, smoothstep(EN.E.x.sub(16 * DEG), EN.E.x.sub(5 * DEG), abs(EN.phi)), float(1.0)));
    }
    If(m.greaterThan(0.0), () => {
      const y = max(rd.y, 0.012);
      const dist = float(K.h).div(y).toVar();
      const p = rd.xz.mul(dist).div(K.scale).toVar();
      const broad0 = tnoise(p.div(6.0).add(vec2(11.0, 4.0))).toVar();
      const wq = vec2(tnoise(p.div(2.7).add(vec2(3.1, 7.7))), broad0).toVar();
      const q = p.add(wq.mul(0.9)).toVar();
      const d1 = texture(domes, q.div(DOME.cells)).level(0).xyz.toVar();
      const nn = d1.x.sub(0.32).div(0.68).mul(0.65).toVar();
      const sl = d1.yz.toVar();
      if (detail >= 1) {
        const c2 = Math.cos(1.1), s2 = Math.sin(1.1);
        const q2 = vec2(q.x.mul(c2).sub(q.y.mul(s2)), q.x.mul(s2).add(q.y.mul(c2))).mul(2.6).add(vec2(4.4, 1.3));
        const d2 = texture(domes, q2.div(DOME.cells)).level(0).xyz;
        nn.addAssign(d2.x.sub(0.32).div(0.68).mul(0.35));
        sl.addAssign(vec2(d2.y.mul(c2).add(d2.z.mul(s2)), d2.z.mul(c2).sub(d2.y.mul(s2))).mul(0.5));
      } else nn.addAssign(0.15);
      const broad = broad0.mul(K.patch).toVar();
      const nv = nn.add(broad).toVar();
      // (its cover: a soft edge, broken; in a break it opens from below, its edge cut by the cells)
      const brk = WS.brk.vary
        ? br.h.mul(float(1.0).sub(smoothstep(br.topK.mul(WS.brk.top[0] * DEG), br.topK.mul(WS.brk.top[1] * DEG), br.el.add(br.ragT.mul(br.topK)).sub(nv.sub(0.5).mul(br.topK).mul(WS.brk.top[1] * 0.6 * DEG)))))
        : br.h.mul(float(1.0).sub(smoothstep(WS.brk.top[0] * DEG, WS.brk.top[1] * DEG, br.el.add(br.ragT).sub(nv.sub(0.5).mul(WS.brk.top[1] * 0.6 * DEG)))));
      const cov = smoothstep(K.thr - K.soft, K.thr + K.soft, nv).mul(float(1.0).sub(brk)).toVar();
      // (light: the cells' sides toward the light's bearing, and more of it looking that way)
      const Lh = vec2(Math.cos(K.lit[3] * DEG), Math.sin(K.lit[3] * DEG));
      const hz = rd.xz.div(max(length(rd.xz), 1e-4));
      const toward = pow(max(dot(hz, Lh), 0.0), 2.0).mul(0.7).add(0.3);
      const side = clamp(dot(sl, Lh).mul(K.relief).add(0.5), 0.0, 1.5);
      const thick = smoothstep(K.thr, K.thr + 0.6, nv);
      const col = vec3(...K.col).add(U.uSkyD1.xyz).mul(mix(float(1.0), float(K.dark).add(U.uSkyD1.w), thick)).mul(nn.sub(0.45).mul(0.5).add(1.0))
        .add(vec3(K.lit[0], K.lit[1], K.lit[2]).add(U.uSkyD2.xyz).mul(side).mul(toward).mul(float(1.0).sub(thick.mul(0.6)))).toVar();
      // (with distance it sinks into the horizon's own colour)
      col.assign(mix(col, sky, float(1.0).sub(exp(dist.mul(-K.fade)))));
      out.assign(vec4(col, cov.mul(m)));
    });
    return out;
  };

  const skyColor = WS ? (rd, detail) => {
    const sky0 = skyBase(rd).toVar();
    const br = breakOf(rd);
    // (low in the break the sky beyond the deck shows: paler, colder)
    const V = WS.brk.vary;
    const sky = (V
      ? mix(sky0, vec3(...WS.brk.tint).add(U.uSkyD3.xyz).mul(br.prof.mul(V.bright[1] - V.bright[0]).add(V.bright[0])), br.h.mul(float(1.0).sub(smoothstep(0.0, br.topK.mul(WS.brk.top[1] * DEG), br.el))).mul(float(WS.brk.k).add(U.uSkyD2.w)))
      : mix(sky0, vec3(...WS.brk.tint).add(U.uSkyD3.xyz), br.h.mul(float(1.0).sub(smoothstep(0.0, WS.brk.top[1] * DEG, br.el))).mul(float(WS.brk.k).add(U.uSkyD2.w)))).toVar();
    const dk = deckOf(rd, sky, detail, br);
    const skyD = mix(sky, dk.xyz, dk.w).toVar();
    // (walk 3, near; walk 4 rebuilt) below the deck behind the visitor the sky is not one smooth gradient: the
    // light low on the horizon is uneven along it; grey shafts of snow hang from the deck, leaning and bending a
    // little as they fall, of uneven width and depth, some to the ice; ragged scud hangs under the deck's base.
    // All of it in the band below the deck whether the break is open or closed (walk 3's shafts and scud were
    // squeezed into its open height, a degree or two where it is closed), all of it soft (no stripes)
    // (its own window along the horizon, wider than the break's: [bearing, half width inner, outer])
    const hzB = rd.xz.div(max(length(rd.xz), 1e-4));
    const hB = V ? smoothstep(Math.cos(V.win[2] * DEG), Math.cos(V.win[1] * DEG), dot(hzB, vec2(Math.cos(V.win[0] * DEG), Math.sin(V.win[0] * DEG)))).toVar() : null;
    if (V && !PROF.has('noscud')) If(and(hB.greaterThan(0.001), br.el.lessThan(V.band[1] * DEG)), () => {
      const elD = br.el.div(DEG).toVar();
      const a = br.azr;
      // (the light low on the horizon: brighter in stretches, where it leaks under the deck)
      const glow = tnoise(vec2(a.mul(2.6), 3.3)).mul(0.6).add(tnoise(vec2(a.mul(7.9), 8.8)).mul(0.35));
      const gl = smoothstep(-0.25, 0.75, glow).mul(float(1.0).sub(smoothstep(0.2, V.glow[1], elD))).mul(hB).toVar();
      skyD.assign(mix(skyD, vec3(...WS.brk.tint).add(U.uSkyD3.xyz).mul(V.glow[0]), gl.mul(0.6)));
      // (the shafts: a coordinate along the horizon that leans with height and wanders, so they lean and bend)
      // (humm1: each its own lean (a slow noise along the horizon scales it, some lean the other way), their spacing
      // irregular (the coordinate warped by a slower noise, so they bunch and leave wide gaps), their widths and their
      // strength uneven: at 225 they had stood evenly spaced and much of a width, like a pattern)
      const leanK = V.vary2 ? tnoise(vec2(a.mul(1.7), 15.3)).mul(V.vary2.lean).add(1.0) : float(1.0);
      const s0 = a.add(elD.mul(V.lean * DEG).mul(leanK)).add(tnoise(vec2(elD.mul(0.12), a.mul(3.0).add(4.0))).mul(0.02)).toVar();
      const s = V.vary2 ? s0.add(tnoise(vec2(s0.mul(1.9), 7.3)).mul(V.vary2.warp)).toVar() : s0;
      const sw = tnoise(vec2(s.mul(7.0), 4.4)).mul(0.6).add(tnoise(vec2(s.mul(17.0), 1.7)).mul(0.4));
      const wid = V.vary2 ? tnoise(vec2(s.mul(3.1), 19.9)).mul(V.vary2.width) : float(0.0);
      const shf = (V.vary2 ? smoothstep(float(-0.2).sub(wid), float(0.4).sub(wid.mul(0.5)), sw).mul(smoothstep(-0.7, 0.3, tnoise(vec2(s.mul(2.3), 26.1))).mul(V.vary2.strength).add(1.0 - V.vary2.strength)) : smoothstep(-0.2, 0.4, sw)).toVar();
      // (each hangs to its own depth: some reach the ice, some end in the air, soft at the end)
      const bot = tnoise(vec2(s.mul(4.5), 9.1)).mul(0.5).add(0.5).mul(V.depth[1] - V.depth[0]).add(V.depth[0]).toVar();
      const vert = smoothstep(bot.sub(0.6), bot.add(1.6), elD).mul(float(1.0).sub(smoothstep(V.band[0] * 0.64, V.band[0] * 1.05, elD)));
      // (inside a shaft the snow is uneven: slow, broad variations, not streaks)
      const tex = tnoise(vec2(s.mul(55.0), elD.mul(0.09).add(2.0))).mul(0.25).add(tnoise(vec2(s.mul(17.0), elD.mul(0.3).add(6.0))).mul(0.25)).add(0.75);
      const shaft = shf.mul(vert).mul(tex).mul(hB).toVar();
      // (it grows out of the deck: its grey goes over into the deck's own colour as it rises, paler below)
      const shC = mix(vec3(...V.shaftCol), vec3(...WS.deck.col).add(U.uSkyD1.xyz).mul(1.4), smoothstep(2.0, V.band[0] * 0.85, elD));
      skyD.assign(mix(skyD, shC, shaft.mul(V.shaft[0])));
      // (the scud: ragged fragments under the deck's base, a band whose lower edge is torn)
      const nS = tnoise(vec2(a.mul(16.0).add(elD.mul(0.03)), elD.mul(0.55))).mul(0.6).add(tnoise(vec2(a.mul(41.0), elD.mul(1.6).add(3.0))).mul(0.35));
      const scud = smoothstep(0.05, 0.75, nS.add(elD.sub(V.scudAt).mul(0.07))).mul(smoothstep(V.scudAt - 3.5, V.scudAt, elD)).mul(float(1.0).sub(smoothstep(V.band[0] * 0.8, V.band[1], elD))).mul(hB).toVar();
      skyD.assign(mix(skyD, vec3(...WS.deck.col).add(U.uSkyD1.xyz).mul(1.1), scud.mul(V.scud)));
      // (humm1) the cloud base itself, heavy and low over this quarter (V.base: its window [bearing, half width inner,
      // outer], how low its masses hang [highest, lowest] (deg), strength, the light gaps' strength): dark masses hanging
      // from the deck to uneven depths, ragged below, their lower parts darkest, and between them paler gaps where the
      // light low on the horizon comes through
      if (V.base) {
        const B = V.base;
        const wB = smoothstep(Math.cos(B.win[2] * DEG), Math.cos(B.win[1] * DEG), dot(hzB, vec2(Math.cos(B.win[0] * DEG), Math.sin(B.win[0] * DEG)))).toVar();
        If(wB.greaterThan(0.0), () => {
        const mN = tnoise(vec2(a.mul(4.3), 31.7)).mul(0.6).add(tnoise(vec2(a.mul(11.0), 5.9)).mul(0.3)).toVar();
        const low = mN.mul(0.5).add(0.5).mul(B.low[1] - B.low[0]).add(B.low[0]);
        const rag = tnoise(vec2(a.mul(38.0), elD.mul(0.9).add(1.1))).mul(0.9).add(tnoise(vec2(a.mul(95.0), elD.mul(2.3))).mul(0.45));
        const mass = smoothstep(low.sub(0.6), low.add(1.2), elD.add(rag)).mul(smoothstep(-0.35, 0.25, mN)).mul(wB).toVar();
        const dkC = vec3(...WS.deck.col).add(U.uSkyD1.xyz).mul(mix(float(B.dark[0]), float(B.dark[1]), smoothstep(low.add(2.5), low, elD)));
        skyD.assign(mix(skyD, dkC, mass.mul(B.k).mul(float(1.0).sub(shaft.mul(0.75)))));
        const gap = smoothstep(0.05, -0.4, mN).mul(float(1.0).sub(smoothstep(0.5, low.add(1.0), elD))).mul(wB);
        skyD.assign(mix(skyD, vec3(...WS.brk.tint).add(U.uSkyD3.xyz).mul(B.gapGlow), gap.mul(B.gap)));
        });
      }
    });
    // (the wall's function only where it can be seen: not where the ray never meets its face, nor past
    // the end of its fade allowing for the most its outline can reach, unless it goes on overhead)
    const wl = vec4(0.0).toVar();
    const EN = endOf(rd.xz);
    const den = dot(rd.xz, U.uWallN).add(rd.y.mul(U.uWallGeo.y));
    let seen = and(den.greaterThan(0.0), abs(EN.phi).sub(17 * DEG).lessThan(EN.E.y));
    if (WS.ends.anvil) seen = or(seen, and(den.greaterThan(0.0), atan(rd.y, length(rd.xz)).greaterThan((WS.ends.anvil[0] - 10) * DEG)));
    if (!(PROF.has('nowall1') && detail === 1)) If(seen, () => { wl.assign(wall(rd, skyD, detail)); });
    const c = mix(detail >= 2 ? skyD.add(streaks(rd).mul(float(1.0).sub(dk.w))) : skyD, wl.xyz, wl.w).toVar();
    const hz = rd.xz.div(max(length(rd.xz), 1e-4));
    const ws = smoothstep(ICE.open.cos[0] + 0.04, ICE.open.cos[1] + 0.03, dot(hz, U.uOpen.yz))
      .mul(float(1.0).sub(smoothstep(0.035, 0.13, rd.y))).mul(smoothstep(-0.004, 0.012, rd.y).mul(0.6).add(0.4)).mul(U.uOpen.x);
    return c.mul(float(1.0).sub(ws));
  } : (rd, detail) => {
    const sky = skyBase(rd).toVar();
    const wl = wall(rd, sky, detail).toVar();
    const c = mix(detail >= 2 ? sky.add(streaks(rd)) : sky, wl.xyz, wl.w).toVar();
    // (round eight) the water sky: over the open sea the cloud base is lit from below by black water, not by
    // ice, so low in the sky above it everything is darker (strongest a few degrees up, less at the horizon)
    const hz = rd.xz.div(max(length(rd.xz), 1e-4));
    const ws = smoothstep(ICE.open.cos[0] + 0.04, ICE.open.cos[1] + 0.03, dot(hz, U.uOpen.yz))
      .mul(float(1.0).sub(smoothstep(0.035, 0.13, rd.y))).mul(smoothstep(-0.004, 0.012, rd.y).mul(0.6).add(0.4)).mul(U.uOpen.x);
    return c.mul(float(1.0).sub(ws));
  };

  // distance haze, thicker toward the wall; ground beyond the wall's foot is inside it
  const fogAmount = (rd, dist) => {
    const hz = rd.xz.div(max(length(rd.xz), 1e-4)).toVar();
    const side = smoothstep(0.2, 0.95, dot(hz, U.uWallN));
    const f = float(1.0).sub(exp(dist.mul(U.uFog.x.add(U.uFog.y.mul(side))).negate())).toVar();
    const foot = (WS ? U.uWallGeo.x.mul(endOf(hz).g) : U.uWallGeo.x).div(max(dot(hz, U.uWallN), 1e-3));
    return max(f, smoothstep(foot.mul(0.55), foot.mul(0.92), dist));
  };
  // (round five) the colour of the haze toward the horizon depends only on the azimuth: it is baked once
  // at start into a strip (FOG_N texels round the horizon, the same function on the GPU, bakeFog) and
  // read with one fetch, instead of running the wall's function at every ground pixel
  const FOG_N = 1024;
  const fogRT = new THREE.RenderTarget(FOG_N, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  fogRT.texture.minFilter = fogRT.texture.magFilter = THREE.LinearFilter;
  fogRT.texture.wrapS = THREE.RepeatWrapping;
  fogRT.texture.generateMipmaps = false;
  const fogBake = new THREE.MeshBasicNodeMaterial({ depthTest: false, depthWrite: false });
  fogBake.vertexNode = vec4(positionLocal.xy, 0.0, 1.0);
  fogBake.fragmentNode = Fn(() => {
    const az = uv().x.sub(0.5).mul(2 * Math.PI);
    return vec4(skyColor(normalize(vec3(az.cos(), 0.004, az.sin())), 0), 1.0);
  })();
  const fogColor = (rd) => texture(fogRT.texture, vec2(atan(rd.z, rd.x).div(2 * Math.PI).add(0.5), 0.5)).level(0).xyz;
  // (walk 2) the sky the water mirrors, baked once per time into a map of the upper hemisphere (azimuth
  // across, the square root of elevation up, so the horizon has the most texels; the sky does not change
  // with the eye's place or with time). The water reads it for rays outside the cone about the default
  // view and away from the standing point; there (all the look ever showed) it runs the sky's own
  // function as before
  const REFL = [2048, 512];
  const uBakeA = uniform(1.0);
  let bakeOverM = null;
  const reflRT = WS ? new THREE.RenderTarget(REFL[0], REFL[1], { type: THREE.HalfFloatType, depthBuffer: false }) : null;
  let reflBake = null;
  if (WS) {
    reflRT.texture.minFilter = reflRT.texture.magFilter = THREE.LinearFilter;
    reflRT.texture.wrapS = THREE.RepeatWrapping;
    reflRT.texture.generateMipmaps = false;
    reflBake = new THREE.MeshBasicNodeMaterial({ depthTest: false, depthWrite: false });
    reflBake.vertexNode = vec4(positionLocal.xy, 0.0, 1.0);
    reflBake.fragmentNode = Fn(() => {
      const az = uv().x.sub(0.5).mul(2 * Math.PI);
      const el = uv().y.mul(uv().y).mul(Math.PI / 2);
      return vec4(skyColor(vec3(az.cos().mul(el.cos()), el.sin(), az.sin().mul(el.cos())), 1), 1.0);
    })();
  }
  // (a render target is read with v from its top: the bake's uv().y = 1 row comes back at v = 0, on both backends)
  const reflMapped = (R) => texture(reflRT.texture, vec2(atan(R.z, R.x).div(2 * Math.PI).add(0.5), float(1.0).sub(sqrt(atan(R.y, length(R.xz)).div(Math.PI / 2))))).level(0).xyz;
  // (how far outside the cone about the default view a direction lies, 0..1: the deck's own cone)
  const outCone = (rd) => float(1.0).sub(smoothstep(Math.cos(WS.clear[1] * DEG), Math.cos(WS.clear[0] * DEG), dot(rd, vec3(...V0))));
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

  // ---------------------------------------------------------------- ground and water (round five: sea ice)
  // light on a surface with the key partly shadowed (keyVis 0..1)
  const lightOnS = (alb, n, keyVis, side = float(1.0)) => {
    const amb = mix(U.uAmbGround, U.uAmbSky, n.y.mul(0.5).add(0.5)).mul(side);
    const key = U.uKeyCol.mul(max(dot(n, U.uKeyDir), 0.0)).mul(keyVis);
    const wg = U.uWallGlow.mul(max(dot(n, U.uWallLDir).add(0.25), 0.0).div(1.25));
    return alb.mul(amb.add(key).add(wg));
  };
  const WD = vec2(Math.cos(ICE.windDeg * DEG), Math.sin(ICE.windDeg * DEG)), WP = vec2(-Math.sin(ICE.windDeg * DEG), Math.cos(ICE.windDeg * DEG));
  // (round seven) the ridges' own fine mesh (strip) and the ground grid share this material's code; the
  // strip's plates turn over a share of its cell (RIDGE_MESH.tw), the grid's as before
  const twStrip = (r0) => max(r0.mul(RIDGE_MESH.k * RIDGE_MESH.tw), 0.02);
  const makeGround = (strip) => {
  const groundMat = new THREE.MeshBasicNodeMaterial();
  // (walk: the ridge mesh is laid about its own origin)
  const org = strip && WALK ? uStripO : uGridOrigin;
  const meshV = Fn(() => {
    const gxz = positionLocal.xz.add(org).toVar();
    const r0 = length(positionLocal.xz).toVar();
    // (the mesh's steps are wider than the shading's (RISER_MESH), so a step spans several of the
    // mesh's cells whichever way it runs and the triangles never cut it into a saw; the shading draws
    // the true, narrower step on it. A ridge's blocks turn one into the next over tw, in the mesh and
    // the shading alike, widening with distance so the mesh can follow them)
    // (round five) the mesh follows a step instead of widening it: a vertex that lies within about
    // half a cell of a step's line (a lead's or refrozen lead's bank, a rafted plate's edge) is moved
    // onto that line, just on its own side, so the triangles there stand up as the step's face and
    // run along it (no saw teeth, no rounded bank). Elsewhere the steps are widened as before
    const tw0 = (strip ? twStrip(r0) : twOf(r0)).toVar();
    const cs = max(r0.mul((2 * Math.PI) / GRID.segments), r0.mul(r0).mul(GRID.ringK)).toVar();
    const rvW = max(float(0.04), r0.mul(RISER_MESH)).toVar();
    // (round seven) where the ridge mesh lies, the grid carries only a ridge's drift, under it
    let nbV;
    if (strip) nbV = float(1.0);
    else if (WALK) { const rS = length(gxz.sub(uStripO)).toVar(); nbV = float(1.0).sub(step(uStripR.x, rS).mul(step(rS, uStripR.y))).toVar(); }
    else nbV = float(1.0).sub(step(uStripR.x, r0).mul(step(r0, uStripR.y))).toVar();
    const oV = openness(gxz).toVar();
    // (edge pass) the sea bank, wider with distance from the eye (several of the grid's cells), as in the shading
    const bkV = BANK ? bankAt(gxz, oV, max(float(ICE.seaBank.w), r0.mul(ICE.seaBank.wFar))) : null;
    const G1 = groundAt(gxz, rvW, tw0, nbV, oV, bkV);
    if (strip) return vec4(gxz, max(G1.g.x, G1.g.y), 0.0);
    const E1 = G1.E;
    const less = E1.z.greaterThan(9.5);
    const kind = E1.z.sub(select(less, float(10.0), float(0.0))).toVar();
    const d = E1.x.toVar(), s = E1.y.toVar(), hq = E1.w.toVar();
    const line = float(1e6).toVar();   // the step's line, as a signed distance across the edge
    If(and(kind.greaterThan(0.5), kind.lessThan(2.5)), () => {
      const lead = kind.lessThan(1.5);
      const w0 = select(lead, float(ICE.lead[0]), float(ICE.ref[0])), w1 = select(lead, float(ICE.lead[1]), float(ICE.ref[1]));
      const w = w0.add(w1.sub(w0).mul(hq).mul(hq).mul(smoothstep(-0.5, 0.6, vnoise(vec2(s.div(19.0).add(hq.mul(13.0)), 5.5))).mul(0.65).add(0.35)));
      const rimW = select(lead, vnoise(vec2(s.div(3.1).add(hq.mul(5.0)), 8.8)).mul(0.5).add(0.5).mul(ICE.rim), float(0.0));
      // (calm1, BANK) an open lead has a bank several cells wide in third person: its vertices are not snapped
      if (BANK) line.assign(select(lead, float(1e6), w.add(rimW).mul(sign(d))));
      else line.assign(w.add(rimW).mul(sign(d)));
    });
    If(kind.greaterThan(3.5), () => {
      const ov = hash2(int(floor(hq.mul(4096.0))), int(5)).mul((WALK ? noise1(s.div(7.0).add(hq.mul(3.0)), 19) : vnoise(vec2(s.div(7.0).add(hq.mul(3.0)), 1.9))).mul(0.45).add(0.55)).mul(ICE.raft[1] - ICE.raft[0]).add(ICE.raft[0]);
      const ovW = WALK ? ov.toVar() : ov;
      if (WALK) If(abs(abs(d).sub(ov)).lessThan(cs.mul(1.6).add(RWK.wander + RWK.fray + 0.05)), () => { ovW.addAssign(raftWander(s, hq)); });
      line.assign(select(hq.lessThan(0.5), ovW, ovW.negate()));
    });
    const target = line.add(sign(d.sub(line)).mul(0.015)).toVar();
    const delta = target.sub(d).toVar();
    const nW = normalize(select(less, G1.B, G1.A).zw.sub(select(less, G1.A, G1.B).zw)).toVar();
    // (not under the hummock or a berg, whose own slopes stand over the edge's line)
    const snap = step(abs(delta), cs.mul(1.6)).mul(step(r0, 400.0)).mul(step(-100.0, G1.g.y)).toVar();
    const moved = gxz.add(nW.mul(delta.mul(snap))).toVar();
    // (one correction: the floes' warp moves the edge a little under the move; measure again and close
    // the gap, so the vertex lands on its own side)
    If(snap.greaterThan(0.5), () => {
      const d2 = edgeInfo(G1.A, G1.B, warpQ(moved), tw0, E1.zw).x;
      moved.addAssign(nW.mul(target.sub(d2)));
    });
    // (round eight) and onto the rafted lip's broken edge, the same way
    If(r0.lessThan(FORE.r), () => {
      const dsL = lipDS(moved).toVar();
      const deltaL = sign(dsL.x).mul(0.015).sub(dsL.x).toVar();
      const snapL = step(abs(deltaL), cs.mul(1.6)).mul(step(-0.5, dsL.y)).mul(step(dsL.y, LIPL + 0.5));
      moved.addAssign(vec2(LIPT[1], -LIPT[0]).mul(deltaL.mul(snapL)));
      snap.assign(max(snap, snapL));
    });
    const g0 = G1.g.toVar();
    If(snap.greaterThan(0.5), () => {
      if (!BANK) { g0.assign(groundAt(moved, float(0.02), tw0, nbV).g); return; }
      const om = openness(moved).toVar();
      g0.assign(groundAt(moved, float(0.02), tw0, nbV, om, bankAt(moved, om, max(float(ICE.seaBank.w), r0.mul(ICE.seaBank.wFar)))).g);
    });
    // (round nine) far out in the loose pack and the open sea the mesh lies flat at the water's level: its
    // rings, a few pixels apart there, drew each small floe's edge as stair steps and horizontal bands. The
    // shading draws the floes and the water on it, blended by coverage (a floe's freeboard there is under
    // a pixel)
    const flat = smoothstep(130.0, 220.0, r0).mul(smoothstep(0.3, 0.7, oV));
    return vec4(moved, mix(max(g0.x, g0.y), float(0.04), flat), 0.0);
  })().toVar();
  groundMat.positionNode = vec3(meshV.x.sub(org.x), meshV.z, meshV.y.sub(org.y));
  const vXZ = varying(meshV.xy, 'vXZ');
  // (events1) the squall over the ground, worked out at the mesh's vertices (rings a pixel or so apart far off, centimetres
  // near), not at every pixel: it is linear in the colour under it (col A + B: B over black, A what is left of white), so
  // it passes as one vec4. Worked out per pixel inside the ground's own shader it cost about a millisecond on WebGL2
  const vMurk = TS ? varying(Fn(() => {
    const Pm = vec3(meshV.x, meshV.z, meshV.y);
    const toV = Pm.sub(cameraPosition).toVar();
    const dV = max(length(toV), 1e-3).toVar();
    const rdV = toV.div(dV).toVar();
    // (last1: one pass, not two: xyz over black, w what white's red becomes)
    const bw = vec4(0.0, 0.0, 0.0, 1.0).toVar();
    TS.murk(bw, { rd: rdV, dist: dV, expo: U.uExposure, kind: 'ground', wide: true, glow: false });
    const A = bw.w.sub(bw.x).toVar();
    // (dome1) at the vertices too (per pixel in the ground's shader they cost WebGL2 a millisecond a frame inside the squall,
    // held or not): the hold's floor seen clear (the squall let go over the ground inside the dome, a soft uneven edge), and
    // the drift piled at its foot (a soft broken ring of disturbed snow, heaped on its windward side, its relief lit toward
    // the staff; it stays when let go and is eaten through by its own noise). The drift brightens the ground under the murk:
    // a factor on A (col A + B)
    const xzV = Pm.xz;
    If(TS.U.dome.w.greaterThan(0.0), () => {
      const R = TS.U.dome.z;
      const rq = length(xzV.sub(TS.U.dome.xy)).toVar();
      If(rq.lessThan(R.mul(1.5)), () => {   // (dome2: 1.5, was 1.25: the edge below now reaches 1.3 radii)
        const nz = tnoise(xzV.div(1.3).add(vec2(5.3, 2.1)));
        // (dome2: the edge wider, 1.3 to 0.25 radii, was 1.2 to 0.45, and less of the murk let go in a flash (0.85 to 0.75):
        // the flash lights the snow round it and not the bare floor, whose unlit band between the lantern's pool and the
        // snow read as a dark ring on the ice, a pit dug into the ground)
        const f = smoothstep(R.mul(1.3), R.mul(0.25), rq.mul(nz.mul(0.14).add(1.0))).mul(TS.U.dome.w).mul(float(0.85).sub(TS.U.flash.x.mul(0.1)));
        // (and the floor itself lit by the flash, as the snow round it is: up to 1.9x)
        // (the snow's light let go as f squared, the ground seen as f: at the edge the snow lingers over the floor, so it goes
        // from snow-covered to clear without passing through a band darker than either)
        bw.xyz.mulAssign(float(1.0).sub(f.mul(f))); A.assign(mix(A, TS.U.flash.x.mul(0.9).add(1.0), f));
      });
    });
    If(TS.U.ring.z.greaterThan(0.001), () => {
      const R = TS.U.dome.z;
      const dd = xzV.sub(TS.U.ring.xy).toVar();
      const rr = length(dd).toVar();
      If(rr.greaterThan(R.mul(0.35)).and(rr.lessThan(R.mul(1.95))), () => {
        const up = dot(dd, WD).negate().div(rr).toVar();
        const nz = tnoise(vec2(dot(xzV, WD).div(1.1), dot(xzV, WP).div(0.45)).add(vec2(3.1, 7.7))).toVar();
        const c = R.mul(up.mul(0.12).add(1.15)), w = R.mul(up.mul(0.12).add(0.42)).mul(nz.mul(0.4).add(1.0));
        const pr = rr.sub(c).div(w);
        const patch = smoothstep(-0.35, 0.45, tnoise(xzV.div(2.3).add(vec2(7.2, 3.9))));
        const gone = smoothstep(TS.U.ring.w.mul(1.4).sub(0.2), TS.U.ring.w.mul(1.4).add(0.05), nz.mul(0.5).add(0.5));
        const g0 = exp(pr.mul(pr).negate());
        // (dome2: its window's ends faded, not cut: brighter now, the cut at 0.7 radii drew a sharp ellipse round the floor)
        const k = g0.mul(smoothstep(R.mul(0.35), R.mul(0.75), rr)).mul(smoothstep(R.mul(1.95), R.mul(1.65), rr)).mul(up.mul(0.3).add(0.75)).mul(nz.mul(0.45).add(0.65)).mul(patch.mul(0.75).add(0.25)).mul(TS.U.ring.z).mul(gone);
        const sl = pr.mul(g0).mul(-1.6);
        const st = tnoise(vec2(dot(xzV, WD).div(0.5), dot(xzV, WP).div(0.12)).add(vec2(2.6, 6.3)));
        // (dome2: plainer, a pale heaped bank: the ground under it twice as bright as before and the snow over it paler too
        // (its in-scatter up by about 1.2 k): through the murk a factor on the ground alone hardly showed)
        A.mulAssign(float(1.0).add(k.mul(sl.mul(0.9).add(st.mul(0.4)).add(0.8))));
        // (its paler snow mostly once let go, a quarter of it while the dome holds: held, it lay over the floor's near edge
        // from the follow camera and hid the clear floor)
        bw.xyz.mulAssign(k.mul(sl.mul(0.5).add(1.2)).mul(float(1.0).sub(TS.U.dome.w.mul(0.75))).add(1.0));
      });
    });
    return vec4(bw.xyz, A);
  })(), 'vMurk') : null;
  groundMat.fragmentNode = Fn(() => {
    const ro = cameraPosition;
    const xz = vXZ.toVar();
    const fw = length(fwidth(xz)).toVar();
    const r0 = length(xz.sub(org)).toVar();
    const rw = max(max(float(0.04), fw.mul(1.2)), r0.mul(RISER_R)).toVar();
    const tw = (strip ? twStrip(r0) : twOf(r0)).toVar();
    const oW = (PROF.has('noopen') ? float(0.0) : openness(xz)).toVar();
    // (edge pass, BANK) the sea bank's numbers here (as the vertex's: the same widening with distance from the eye)
    const oGW = BANK ? vec3(0.0).toVar() : null, jgW = BANK ? vec3(0.0).toVar() : null, slW = BANK ? float(0.0).toVar() : null;
    if (BANK) If(oW.greaterThan(0.0), () => { oGW.assign(openGrad(xz)); jgW.assign(seaJag(xz)); slW.assign(seaSlump(xz)); });
    const bkW = BANK ? vec4(oGW.x, jgW.x, max(float(ICE.seaBank.w), r0.mul(ICE.seaBank.wFar)), slW).toVar() : null;
    const G0 = groundAt(xz, rw, tw, float(1.0), oW, bkW);
    const g = G0.g.toVar();
    const A = G0.A, B = G0.B, E = G0.E;
    // (edge pass, BANK) the bank's own slope, in closed form for the floe this point lies in: down to the sea across
    // the level line (the openness's slope, unit) and the margin's jag. The closed-form branch below (a floe's
    // inside) had drawn the bank flat, and the differences at the pixel take the openness as constant
    const gBank = BANK ? vec2(0.0).toVar() : null;
    // (edge2) where this point lies across the bank (m: metres from the level line, the jag in it) and how much of
    // the bank is here (the openness's fade), for the face's shading below
    const bankM = BANK ? float(-1e3).toVar() : null, bankOf = BANK ? sst(0.0, 0.02, oW).toVar() : null;
    if (BANK) {
      const cx = int(A.x).toVar(), cy = int(A.y).toVar();
      const h1 = hash2(cx.add(int(51)), cy.sub(int(13))), h2 = hash2(cx.sub(int(23)), cy.add(int(71)));
      const h3 = hash2(cx.add(int(7)), cy.add(int(19))), h4 = hash2(cx.sub(int(3)), cy.sub(int(41)));
      const L0 = h1.mul(ICE.level[1] - ICE.level[0]).add(ICE.level[0])
        .add(h3.mul(2.0).sub(1.0).mul(G0.q.x.sub(A.z)).add(h4.mul(2.0).sub(1.0).mul(G0.q.y.sub(A.w))).mul(ICE.tilt * FL.cell));
      const m = h2.sub(1.04).add(oW.mul(1.1)).div(max(oGW.x.mul(1.1), 1e-4)).add(jgW.x).toVar();
      const t = clamp(m.add(bkW.z).div(bkW.z.mul(2.0)), 0.0, 1.0);
      const ds = t.mul(float(1.0).sub(t)).mul(6.0).div(bkW.z.mul(2.0)).mul(bankOf);
      const nO = oGW.yz.div(max(oGW.x, 1e-6));
      // (edge2: the face drops from the slumped level, not the floe's own)
      const Lf = L0.mul(float(1.0).sub(slW.mul(bankOf)));
      gBank.assign(nO.add(jgW.yz).mul(float(ICE.sea).sub(Lf).mul(ds)));
      bankM.assign(m);
    }
    const P = vec3(xz.x, max(g.x, g.y), xz.y).toVar();
    const toP = P.sub(ro).toVar();
    const dist = length(toP).toVar();
    const rd = toP.div(dist).toVar();
    const V = rd.negate().toVar();

    // the edge nearest this point, in world terms
    const less = E.z.greaterThan(9.5).toVar();
    const kind = E.z.sub(select(less, float(10.0), float(0.0))).toVar();
    const d = E.x.toVar(), u = abs(E.x).toVar(), sE = E.y, hq = E.w.toVar();

    // the ice's own slope. Near an edge: by differences over about a pixel (steps and blocks stay crisp
    // near, soften far). Inside a floe, beyond the reach of its nearest edge's shape (zone, by kind),
    // the height is the floe's tilted level plus its hummocks, whose slope has a closed form
    const e = max(fw.mul(0.6), 0.012).toVar(), e0 = e;
    // (the reach of the edge's shape, from its own number: a lead's width, a ridge's height, a raft's
    // overlap and rise)
    const wMax = select(kind.lessThan(1.5), hq.mul(hq).mul(ICE.lead[1] - ICE.lead[0]).add(ICE.lead[0] + ICE.rim), hq.mul(hq).mul(ICE.ref[1] - ICE.ref[0]).add(ICE.ref[0]));
    const zone = select(kind.lessThan(0.5), max(rw, float(ICE.joint)).add(0.3), select(kind.lessThan(2.5), (BANK && !PROF.has('c1z')) ? wMax.add(select(kind.lessThan(1.5), bkW.z.mul(ICE.leadBank.w / ICE.seaBank.w).add(ICE.leadBank.jag[0][0]), float(0.0))).add(0.4) : wMax.add(0.4),
      select(kind.lessThan(3.5), WALK
        // (walk 2) a ridge cleared where the visitor stands (ridgeClear) reaches only as far as it stands, or
        // as its drifted joint: past that the ice is a plain floe, whose slope has the closed form. The
        // look took the differences there too (three times the ground per pixel) for the same slope
        ? max(hq.mul(ICE.ridgeH[1] - ICE.ridgeH[0]).add(ICE.ridgeH[0]).mul(ridgeGrow(xz)).mul(ridgeClear(xz)).mul(ICE.ridgeW).add(0.9), float(1.0).sub(ridgeClear(xz)).mul(ICE.joint).add(0.3).add(rw))
        : hq.mul(ICE.ridgeH[1] - ICE.ridgeH[0]).add(ICE.ridgeH[0]).mul(ridgeGrow(xz)).mul(ICE.ridgeW).add(0.9),
      // (walk 2) a rafted edge's shape lies between the overridden plate's edge (at most raft[1] m back on its
      // own side) and 4.5 m onto the plate that rides over: past those it is a plain floe. The look took the
      // differences 8 m out on both sides
      WALK ? select(select(hq.lessThan(0.5), d.negate(), d).lessThan(0.0), float(ICE.raft[1] + 0.3), float(4.5 + 0.3)) : float(ICE.raft[1] + 4.8))));
    const interior = (PROF.has('interior') ? and(u.greaterThan(-1.0), g.y.greaterThan(-100.0)) : and(u.greaterThan(zone.add(e).add(rw)), g.y.greaterThan(-100.0))).toVar();
    // (teeth1, BANK) not within a corner's other open lead's shape (its bank at its widest): its slope by differences
    // (teeth2: its own bank's end, w + rim + jag + the bank, now that its numbers are at hand)
    if (BANK && G0.XL) for (const X of G0.XL) {
      const reachX = X.y.add(X.z).add(X.w).add(bkW.z.mul(ICE.leadBank.w / ICE.seaBank.w)).add(0.4).add(e).add(rw);
      interior.assign(and(interior, X.x.greaterThan(reachX)));
    }
    const grad0 = vec2(0.0).toVar();
    // the hummocks' slope in closed form (the differences below leave them out)
    const thick = smoothstep(0.08, 0.15, g.x);
    const m0 = vnoiseD(xz.mul(ICE.microF[0]).add(vec2(-3.7, 5.1))).toVar();
    const m1 = vnoiseD(xz.mul(ICE.microF[1]).add(vec2(7.7, -1.3))).toVar();
    // (near1: broad low swells over 20 to 50 m were tried here, three waves added to this slope per vertex: barely seen,
    // these hummocks already undulate the floe, and they cost after's register-bound shader 0.045 ms. Not kept)
    const gMicro = m0.yz.mul(ICE.microA[0] * ICE.microF[0]).add(m1.yz.mul(ICE.microA[1] * ICE.microF[1])).mul(thick).toVar();
    // (round seven) on the ridge mesh the slope is taken from the height's own differences across the
    // pixel quad (the height is the formula's at each pixel, not the mesh's, so no triangle shows): two
    // fewer evaluations of the ground on every ridge pixel. Taken here, where control flow is uniform
    // (round eight) the pixel quad's map from screen to ground, once, where control flow is uniform (a
    // derivative first used inside a branch is taken there): slopes of anything from its differences
    const jx = vec2(0.0).toVar(), jy = vec2(0.0).toVar();
    jx.assign(dFdx(xz)); jy.assign(dFdy(xz));
    const idet = float(1.0).div(select(abs(jx.x.mul(jy.y).sub(jx.y.mul(jy.x))).lessThan(1e-10), float(1e-10), jx.x.mul(jy.y).sub(jx.y.mul(jy.x)))).toVar();
    // (lead2, walk) far off, a lead, its wet bank and a refrozen lead by the share of the pixel they cover, not by whatever the
    // pixel's middle hit: a lead seen edge-on is a pixel or two high and its edges stepped a pixel at a time as the walker
    // moved. fD is what the pixel spans ACROSS the edge (fw is mostly along the ray); leadK is 1 where that is coarse
    const L2 = WALK && !PROF.has('nolead2');
    const leadK = L2 ? float(0.0).toVar() : null, covW = L2 ? float(0.0).toVar() : null, covD = L2 ? float(0.0).toVar() : null, leadW = L2 ? float(0.0).toVar() : null;
    const fD = L2 ? float(0.0).toVar() : null;
    if (L2) {
      const nE = normalize(select(less, B, A).zw.sub(select(less, A, B).zw)).toVar();
      fD.assign(max(abs(dot(nE, jx)).add(abs(dot(nE, jy))), 1e-4));
      // (the share of a strip of half width r that a pixel f wide, its middle u from the strip's line, covers)
      const cover = (u1, f, r) => clamp(min(u1.add(f.mul(0.5)), r).sub(max(u1.sub(f.mul(0.5)), r.negate())).div(f), 0.0, 1.0);
      // (how far out the open lead's wet dark ice goes, from its own numbers (iceGround: rimIn over wet[0] + wet[1] jag))
      const wetR = (wv) => wv.x.add(wv.y.mul(0.5)).add(wv.y.mul(0.5).add(BANK ? bkW.z.mul(ICE.leadBank.w / ICE.seaBank.w) : 0.3).add(wv.z).mul(float(0.433).sub(wv.z.mul(0.41))));
      const dark = float(0.0).toVar();
      const seaLevel = step(abs(g.y), 1e-4).toVar();     // (not where a melt pool lies: its water stands at its own level)
      If(and(kind.greaterThan(0.5), kind.lessThan(2.5)).and(g.y.greaterThan(-100.0)), () => {
        leadK.assign(smoothstep(0.12, 0.4, fD).mul(seaLevel));
        If(leadK.greaterThan(0.0), () => {
          const open = kind.lessThan(1.5);
          const wv = leadNoise(sE, hq).toVar();
          const wRef = hq.mul(hq).mul(ICE.ref[1] - ICE.ref[0]).mul(sst(-0.5, 0.6, vnoise(vec2(sE.div(19.0).add(hq.mul(13.0)), 5.5))).mul(0.65).add(0.35)).add(ICE.ref[0]);
          leadW.assign(select(open, wv.x, wRef));
          covW.assign(select(open, cover(u, fD, wv.x), float(0.0)));
          dark.assign(cover(u, fD, select(open, wetR(wv), wRef)));
        });
      });
      // (a corner's other open leads cover their share of the pixel too: with the nearest edge's alone the water where
      // leads meet was lost)
      if (BANK && G0.XL) G0.XL.forEach((X, k) => If(X.x.lessThan(5e3).and(g.y.greaterThan(-100.0)), () => {
        const du = k === 0 ? G0.CL.DU.xy : G0.CL.DU.zw;
        const fX = max(abs(dot(du, jx)).add(abs(dot(du, jy))), 1e-4).toVar();
        const rX = wetR(X.yzw).toVar();
        const kX = smoothstep(0.12, 0.4, fX).mul(seaLevel).mul(float(1.0).sub(smoothstep(rX.add(fX.mul(0.5)), rX.add(fX.mul(0.5)).add(1.5), X.x))).toVar();
        If(kX.greaterThan(0.0), () => {
          leadK.assign(max(leadK, kX));
          const cX = cover(X.x, fX, X.y).toVar();
          If(cX.greaterThan(covW), () => { covW.assign(cX); });
          leadW.assign(max(leadW, X.y));
          dark.assign(max(dark, cover(X.x, fX, rX)));
        });
      }));
      // (deep in the water by the height itself: a third lead past the corner's two, which the shares above do not know)
      covW.assign(max(covW, smoothstep(-0.05, -0.3, g.x)));
      // (what is dark and not water, as its share of the ice)
      covD.assign(clamp(dark.sub(covW).div(max(float(1.0).sub(covW), 1e-3)), 0.0, 1.0));
    }
    const slopeOf = (hv) => { const hx = dFdx(hv), hy = dFdy(hv); return vec2(hx.mul(jy.y).sub(hy.mul(jx.y)), jx.x.mul(hy).sub(jy.x.mul(hx))).mul(idet); };
    const gq = vec2(0.0).toVar();
    if (strip) {
      const hq0 = g.x.sub(m0.x.mul(ICE.microA[0]).add(m1.x.mul(ICE.microA[1])).mul(thick)).toVar();
      gq.assign(slopeOf(hq0));
    }
    // (walk 2) on the hummock the floes' relief is buried: its slope is the height's own differences across
    // the pixel quad (as on the ridge mesh), not two more evaluations of the ground with the hummock in them
    const onHum = (WALK && !strip) ? and(g.y.lessThan(-100.0), length(xz.sub(vec2(HM.x, HM.z))).lessThan(HM_R)).toVar() : null;
    // (walk 4) assigned here, not declared lazily: TSL emits a node at its first use, and both were first used
    // inside the branches below, so their pixel-quad differences were taken in divergent control flow and
    // drew dashed lines wherever a quad straddled a branch (the zone of an edge's shape, the hummock's foot)
    // (walk 4: the hummock's own height, carried out of the ground in its water slot)
    const lgH = (WALK && !strip) ? select(onHum, float(-200.0).sub(g.y), float(0.0)).toVar() : null;
    // (walk 2) far off, where a pixel spans more than 5 cm of ground, the slope from the pixel quad too: the
    // differences there were taken most of a pixel apart anyway. (walk 4: assigned here, before the branches
    // that read it; TSL lays statements in the order they are made)
    const gFar = (WALK && !strip && !PROF.has('nofar')) ? vec2(0.0).toVar() : null;
    if (gFar) gFar.assign(slopeOf(g.x.sub(G0.f).sub(m0.x.mul(ICE.microA[0]).add(m1.x.mul(ICE.microA[1])).mul(thick))));
    // (walk 4) which way each pixel takes its slope (0 the closed form, 1 the hummock's, 2 the pixel quad's far
    // off, 3 differences at the pixel), the same for the whole pixel quad: where its four pixels would part,
    // all four take differences at the pixel. A quad whose pixels ran different branches drew its edge pixels
    // dark, a dotted line along every boundary between two ways (an edge's zone, the hummock's foot)
    const brQ = (WALK && !strip) ? float(3.0).toVar() : null;
    if (brQ) {
      brQ.assign(select(interior, float(0.0), select(onHum, float(1.0), gFar ? select(e.greaterThan(0.05), float(2.0), float(3.0)) : float(3.0))));
      // (edge2, BANK) on and about the sea bank the slope is the closed form's with the bank's own (gBank): the far
      // quad's differences of the height ran across the waterline, where the height drops to the sea's floor under the
      // water, and drew a dark line along the brink wherever a pixel spans more than 5 cm (the near view's bank)
      if (BANK) brQ.assign(select(and(bankOf.greaterThan(0.0), and(bankM.greaterThan(bkW.z.negate().sub(ICE.seaBank.slump.shelf + 0.5)), bankM.lessThan(bkW.z.add(0.5)))), select(onHum, float(1.0), float(0.0)), brQ));
      // (a lane learns whether its quad parts from the differences of a flag: for a 0/1 flag they are 0 only
      // where all four agree. A quad that touches the hummock takes differences at the pixel; any other that
      // parts takes the closed form: it lies on the outer edge of an edge's zone, where the edge's shape has
      // died away, or where the far quad's slope begins, where that shape is under a pixel)
      const mixed = (v) => { const vy = dFdy(v).toVar(); return abs(dFdx(v)).add(abs(vy)).add(abs(dFdx(vy))).greaterThan(0.01); };
      const fH = select(and(brQ.greaterThan(0.5), brQ.lessThan(1.5)), float(1.0), float(0.0)).toVar();
      const anyH = or(fH.greaterThan(0.5), mixed(fH)).toVar();
      const partQ = mixed(brQ).toVar();
      brQ.assign(select(partQ, select(anyH, float(3.0), float(0.0)), brQ));
    }
    const IFc = If(brQ ? brQ.lessThan(0.5) : interior, () => {
      const ax = int(A.x).toVar(), ay = int(A.y).toVar();
      const tilt = vec2(hash2(ax.add(int(7)), ay.add(int(19))), hash2(ax.sub(int(3)), ay.sub(int(41)))).mul(2.0).sub(1.0).mul(ICE.tilt).mul(step(0.12, g.x));
      grad0.assign(tilt.add(gMicro));
    });
    let IFw = IFc;
    // (walk 4) on the hummock its slope by differences of the hummock alone at the pixel (two more of it, not
    // two more grounds), over the floe's tilt where it is thin at its foot: no pixel quad, so no dotted
    // outline where one lobe stands over another and no checker on its broken faces
    if (WALK && !strip) IFw = IFw.ElseIf(brQ.lessThan(1.5), () => {
      const eh = max(min(e, dist.mul(0.004)), 0.01).toVar();
      const hx = hummock(xz.add(vec2(eh, 0.0))), hz = hummock(xz.add(vec2(0.0, eh)));
      const ax = int(A.x).toVar(), ay = int(A.y).toVar();
      const tilt = vec2(hash2(ax.add(int(7)), ay.add(int(19))), hash2(ax.sub(int(3)), ay.sub(int(41)))).mul(2.0).sub(1.0).mul(ICE.tilt);
      grad0.assign(vec2(hx.sub(lgH), hz.sub(lgH)).div(eh).add(tilt.mul(float(1.0).sub(sstJ(float(0.0), float(0.15), lgH)))).add(gMicro));
    });
    if (gFar) IFw = IFw.ElseIf(brQ.lessThan(2.5), () => { grad0.assign(gFar.add(gMicro)); });
    IFw.Else(strip ? () => { grad0.assign(gq.add(gMicro)); } : () => {
      const oC = oW;
      const h0 = g.x.sub(G0.f).sub(m0.x.mul(ICE.microA[0]).add(m1.x.mul(ICE.microA[1])).mul(thick));
      // (walk 4: a quad across a silhouette has a footprint metres wide; the step is held to what a pixel spans)
      const e = WALK && !strip ? max(min(e0, dist.mul(0.02)), 0.012) : e0;
      const qx = G0.q.add(vec2(e.div(ICE.floe.cell), 0.0)).toVar(), qz = G0.q.add(vec2(0.0, e.div(ICE.floe.cell))).toVar();
      const xa = (pp, qq) => [pp, qq, A, B, edgeInfo(A, B, qq, tw, E.zw), rw, tw, oC, float(0.0), float(1.0), ...(BANK ? [bkW] : []), ...(WALK ? [G0.rn, G0.rd] : []), ...(BANK ? cornerLeadsAt(G0.CL, G0.q, qq) : [])];
      const hx = iceGround(...xa(xz.add(vec2(e, 0.0)), qx)).x;
      const hz = iceGround(...xa(xz.add(vec2(0.0, e)), qz)).x;
      grad0.assign(vec2(hx.sub(h0), hz.sub(h0)).div(e).add(gMicro));
    });
    // (edge pass, BANK) the sea bank's slope, wherever the slope was not taken from the pixel quad's differences of
    // the height (which have it)
    if (BANK && !strip) grad0.addAssign(gBank.mul(select(and(brQ.greaterThan(1.5), brQ.lessThan(2.5)), float(0.0), float(1.0))));
    // (round eight) and the near ground's own relief (the lip, the fragments), by differences
    // (round eight) and the near ground's own relief (the lip, the fragments): its slope from the pixel
    // quad's differences of its height (taken at the top level; two more evaluations cost 0.6 ms)
    if (!strip) grad0.addAssign(slopeOf(G0.f));
    // (lead2) a coarse pixel's slope beside a lead is the floe's: the quad's differences across the drop to the water drew the
    // bank as a dark face one pixel and not the next
    if (L2) grad0.assign(mix(grad0, gMicro, leadK));
    // (lead2) and where a pixel spans metres of ground, the plates' and blocks' faces are far under it: their slope and their
    // thin shadows fade to the plain's, they speckled the strip under the horizon as the camera turned
    const farK = L2 ? smoothstep(0.8, 5.0, fw).toVar() : null;
    if (L2 && !PROF.has('l2g')) grad0.assign(mix(grad0, gMicro, farK.mul(0.85)));
    const slope = length(grad0).toVar();
    const steep = smoothstep(0.35, 1.3, slope).toVar();
    // (walk 2) on the hummock: 0 off it, 1 on its mass. Its drifted flanks take snow, its broken faces
    // are bare; the floes' joints and the light under them do not show through three metres of old ice
    // (from the height itself: on the hummock the ice under it lies at 0.3 m)
    // (walk 4: it fades in with the hummock's own height from its outline, where it had jumped from a share to 0:
    // the snow's crust drew that step as a dashed line round its foot)
    const humK = (WALK && !strip) ? smoothstep(0.32, 0.6, g.x).mul(smoothstep(0.02, 0.2, lgH)).toVar() : float(0.0);
    const nC = normalize(select(less, B, A).zw.sub(select(less, A, B).zw)).toVar();   // across the edge
    const ridge = g.z.mul(step(0.0, g.x)).toVar(), thin = g.w.toVar();
    const isK = (k) => float(1.0).sub(step(0.5, abs(kind.sub(k))));
    // how deep a point lies in a ridge's pile (the gaps and the foot take less of the sky and go blue).
    // (round seven: the mosaic of flat facets on the faces is gone; it drew the triangles' tone steps)
    const Hr = hq.mul(ICE.ridgeH[1] - ICE.ridgeH[0]).add(ICE.ridgeH[0]).mul(smoothstep(-0.6, 0.6, vnoise(vec2(sE.div(13.0).add(hq.mul(7.0)), 9.1))).mul(0.5).add(0.5)).mul(ridgeClear(xz)).mul(ridgeGrow(xz)).toVar();
    const gR = vec2(0.0);
    const cav = float(0.0).toVar();
    If(and(isK(3.0).greaterThan(0.5), Hr.greaterThan(0.01)), () => {
      const envF = Hr.mul(pow(max(float(1.0).sub(u.div(Hr.mul(ICE.ridgeW).add(0.6))), 0.0), 0.85)).toVar();
      cav.assign(smoothstep(0.75, 0.05, g.x.sub(0.31).div(max(envF, 0.05))).mul(smoothstep(0.05, 0.35, envF)).mul(ridge));
    });

    // ---- the ice's detail: filtered fetches of the baked tiles (anisotropic, mipmapped: detail fades
    // with the pixel's footprint), read along the wind. Read at the top level so derivatives are defined
    const ab = vec2(dot(xz, WD), dot(xz, WP)).toVar();
    const wq0 = vec2(tnoise(xz.div(31.0)), tnoise(xz.div(31.0).add(vec2(17.0, 3.0)))).toVar();
    const uvI = ab.add(wq0.mul(1.6)).div(ICE_T.tile).toVar();
    // (round six) its second half (fractures, seams, cloudiness, hollows) read twice, turned and scaled, and
    // blended by a slow noise: the 12 m tile's repeat (its pale and blue patches) showed in the ledge views
    const uvI2 = vec2(ab.x.mul(0.27).sub(ab.y.mul(0.96)), ab.x.mul(0.96).add(ab.y.mul(0.27))).mul(0.77).add(wq0.yx.mul(2.1)).div(ICE_T.tile).add(vec2(0.31, 0.57)).toVar();
    const mI = smoothstep(-0.25, 0.25, tnoise(xz.div(17.0).add(vec2(4.0, 9.0)))).toVar();
    const tI = texture(tex.ice, uvI).toVar();
    const tB = mix(texture(tex.iceB, uvI), texture(tex.iceB, uvI2), mI).toVar();
    const rot = (p, a) => vec2(p.x.mul(Math.cos(a)).sub(p.y.mul(Math.sin(a))), p.x.mul(Math.sin(a)).add(p.y.mul(Math.cos(a))));
    // (near1: the walk reads its own snow tile, kinds of surface in patches over 12.8 m; the look test keeps the old)
    const SW = WALK && tex.snowW;
    // (and its fine relief there or not by the warp's own slow noise, over tens of metres: read up to 1.6 mip levels
    // coarser where that noise is low, so the grain goes and the crests soften; a factor on the slope instead cost after's
    // register-bound shader 0.08 ms, the bias nothing measurable)
    // (snow2: the crests' fields by that noise more decided, whole stretches plain and others dense, and more so with
    // distance, where an even field of short lit crests lay from 15 m to 60 m: up to 4 levels coarser where the noise is
    // low past 10 m, and 2 more by 60 m everywhere, so the crests fade into the slab's tone, not at one density)
    // (bare1: read through the warp's slow noise at 2.4 m (was 0.7), so the 12.8 m tile's catch field and crests drift by
    // metres over tens of metres instead of lying in step: the scatter of pale islands from the bank was its repeat)
    const tS0 = texture(SW ? tex.snowW : tex.snow, rot(ab, 0.06).add(wq0.yx.mul(SW ? 2.4 : 0.7)).div(SW ? SNOWW_T.tile : SNOW_T.tile));
    const tS = (SW ? tS0.bias(float(1.0).sub(smoothstep(-0.15, 0.25, wq0.x)).mul(mix(float(1.6), float(4.0), smoothstep(10.0, 35.0, dist))).add(smoothstep(12.0, 60.0, dist).mul(2.0))) : tS0).toVar();
    const tF = texture(tex.frost, rot(xz, 0.7).div(FROST_T.tile)).toVar();
    // on a steep face (a block's side, a plate's broken edge) the ice is read standing up
    const tan = normalize(vec2(grad0.y.negate(), grad0.x).add(vec2(1e-4, 0.0))).toVar();
    const tZ = texture(tex.iceB, vec2(dot(xz, tan), P.y.mul(1.7)).div(ICE_T.tile).add(vec2(0.37, 0.61))).toVar();
    const sl = (t) => t.yz.mul(2.0).sub(1.0);
    const fromWind = (s2) => WD.mul(s2.x).add(WP.mul(s2.y));
    const hI = tI.x.mul(DEC.ice[0]).add(DEC.ice[1]).toVar();
    const hS = tS.x.mul(DEC.snow[0]).add(DEC.snow[1]).toVar();
    const gI = fromWind(sl(tI)).toVar();
    const sS = sl(tS);
    const gS = fromWind(rot(sS, -0.12)).toVar();
    const sF = sl(tF);
    const gF = rot(sF, -0.7).toVar();

    // ---- snow: thin drifts gathered in hollows and in the lee of ridges and plate edges, scoured off
    // the windward slopes; none on new or refrozen ice, little on thin floes
    const lee = dot(grad0, WD).negate().toVar();                       // > 0 on a slope facing downwind
    const dnw = dot(nC, WD);
    const downwind = step(0.0, d.mul(dnw));                             // on the downwind side of the edge
    const cfR = ridgeClear(xz).toVar();
    const Hf = isK(3.0).mul(1.6).add(isK(4.0).mul(0.6)).add(isK(0.0).mul(0.15));
    // (round seven: where a ridge has faded out near the visitor, its drift lies on both sides of the
    // seam; on one side only it drew a straight snow line along the seam)
    // (calm1, walk: along a rafted edge the drift's reach wanders and frays along the edge, so its edge against the bare
    // ice is not ruled parallel to the step: the pale band in after)
    // (by the bare patches' own noise, read below: no fetch of its own)
    const driftOf = (uu) => mix(float(1.0), downwind, cfR.add(float(1.0).sub(isK(3.0))).min(1.0)).mul(exp(uu.div(abs(dnw).add(0.25)).div(Hf.mul(3.0).add(0.4)).negate())).mul(Hf.div(Hf.add(0.3)));
    const DRW = WALK && !strip && !PROF.has('c1s') && !PROF.has('c1d');
    let drift = DRW ? null : driftOf(u);
    // (round six) bare patches are wind-cut: long along the wind and narrow across it, their outlines
    // combed into fingers and tails along the wind (the along-wind coordinate is sheared by a fine
    // noise across it) and frayed by the sastrugi; no tile in it, so nothing repeats
    // (lobes1, walk: the noises here are read at level 0 (no mips), so where a pixel spans more than about a quarter of a
    // cell they alias and flickered in motion, the far snow's edges speckling as the walker moved. Each fades out with the
    // pixel's footprint before it aliases (its mean is 0, so the layout's mean holds); near, nothing changes)
    const SWp = WALK && tex.snowW;
    const fwK = (x, c) => (SWp ? x.mul(float(1.0).sub(smoothstep(c * 0.25, c * 0.5, fw))) : x);
    const tailS = fwK(tnoise(vec2(ab.y.div(0.4), 3.0)).mul(3.0), 0.4).toVar();
    const pa = ab.x.add(tailS).toVar();
    // (near1, walk: its finest octave less combed and less stretched, the broad layout kept. Sheared 3 m over 0.4 m across
    // and 3 x 0.3 m, the thin snow by the figure drew long thin parallel smears along the wind, like brush strokes)
    // (lobes1, walk (the walk's own snow tile): its middle and finest octaves each on a lattice turned off the wind, +10 and
    // -14 degrees (a shear, so the noise's spread is kept): on one wind-aligned grid a patch's end was squarish and the
    // tongues ran parallel, combed. The broad octave keeps the layout)
    const patch = tnoise(vec2(pa.div(55.0), ab.y.div(4.5)).add(vec2(5.0, 2.0))).mul(0.62).add(fwK(tnoise(vec2((SWp ? pa.add(ab.y.mul(0.18)) : pa).div(13.0), ab.y.div(1.3))).mul(0.3), 1.3))
      .add(tnoise(xz.div(90.0)).mul(0.25)).add(fwK((WALK ? tnoise(vec2(ab.x.add(tailS.mul(0.35)).sub(SWp ? ab.y.mul(0.25) : 0.0).div(1.9), ab.y.div(0.6))) : tnoise(vec2(pa.div(3.0), ab.y.div(0.3)))).mul(0.07), 0.6)).toVar();
    if (DRW) drift = driftOf(max(u.add(isK(4.0).mul(patch).mul(1.4)), 0.0));
    const thickF = float(1.0).sub(smoothstep(0.55, 0.95, thin).mul(0.92)).sub(step(0.5, thin).mul(step(thin, 0.7)).mul(0.45)).toVar();
    if (L2) thickF.assign(mix(thickF, float(1.0), leadK));
    const snow0 = float(0.5).add(patch.mul(0.85)).add(tB.w.mul(0.15)).add(hS.mul(SW ? 2.2 : 1.0)).add(clamp(lee.mul(1.4), -0.6, 0.9)).add(drift.mul(0.9)).sub(steep.mul(0.7)).mul(thickF).toVar();
    // on the ridges: snow on the blocks' tops and between them, bare clean faces
    // (round eight) the snow's edge is crisp (a crust, not cotton). Round nine: a little more snow (round
    // seven's share), its edge feathered by the drift's own grain so the islands are not pasted on
    // (near1, walk: the crests' share in where the snow lies is less, its mean kept: by the sastrugi's height contours the
    // snow on bare ice stood in islands shaped like them, polygons and then pillows)
    // (snow2, walk: the soft bluish washes were bare ice, its milky patches (the ice tile's cloudiness, soft blobs of 1.7 m)
    // as pale as thin snow and fading to clear blue over a metre or more beside a crisp snow edge. The milky ice now
    // catches the drift (a share of its cloudiness in the cover, its mean taken out) and the snow-catch field, now in
    // tongues along the wind, counts twice what it did, so thin snow ends at a ragged edge and the glaze between is bare)
    // (bare1, walk: the ice tile's cloudiness is baked in streaks along the wind for the walk (ice-bake.js), so bare
    // patches no longer open as rounded lobes; and the two tiles' share in the cover, the catch field and the cloudiness,
    // runs from 0.55 to 1.35 of itself by the warp's slow noise (31 m): ragged and scattered edges in some stretches,
    // clean tongues in others, not one even scatter. No new reads)
    // (lobes1, walk: the fine terms add snow onto bare glaze at 0.6 of what they take away from snow: where the broad
    // field lay just under the threshold over a wide stretch their every rise stood up as a small pale island, a scatter
    // from the bank. Their mean taken out again (about 0.4 x 0.027))
    const fineS = (f) => f.sub(max(f, 0.0).mul(0.4)).add(0.011);
    const snowA = snow0.add(smoothstep(0.004, 0.03, hS).mul(SW ? 0.12 : 0.3)).sub(ridge.mul(smoothstep(0.55, 0.9, slope)).mul(0.6)).add(SW ? 0.069 : 0.05).add(SW ? fineS(tS.w.sub(0.5).mul(0.9).add(tB.z.sub(0.333).mul(0.13))).mul(smoothstep(-0.35, 0.35, wq0.y).mul(0.8).add(0.55)) : tS.w.sub(0.5).mul(0.16)).toVar();
    // (walk 3: drifted over all but its broken faces: bare patches on its gentler flanks read as dark windows)
    // (walk 4: on the hummock the snow is decided by how steep it is, broken by a noise laid in the face's own
    // plane (along it and up it), so the bare ice shows as ragged spalls on the steepest faces; the drift's
    // textures, read flat, drew vertical teeth down a face, and whole faces bare read as dark windows)
    if (WALK) If(humK.greaterThan(0.0), () => {
      const nF = tnoise(vec2(dot(xz, tan).div(0.9), P.y.div(0.55)).add(vec2(5.0, 1.0))).mul(0.55).add(tnoise(vec2(dot(xz, tan).div(0.35), P.y.div(0.25)).add(vec2(2.0, 7.0))).mul(0.45));
      const cover = float(1.0).sub(smoothstep(1.15, 2.0, slope));
      snowA.assign(mix(snowA, cover.sub(0.5).mul(1.6).add(0.5).add(nF.mul(0.95)), humK));
    });
    // (near1, walk: a crisper edge, ragged by the snow's own fine relief, not a soft cotton fringe)
    const snowW = max(fwidth(snowA).mul(0.75), SW ? 0.035 : 0.06).toVar();
    // (walk 4: on the hummock a fixed width: across the silhouette of one of its crests over its own far flank
    // a pixel quad spans two surfaces, and the snow's differences there drew a dotted line along every crest)
    if (WALK) snowW.assign(mix(snowW, float(0.1), smoothstep(0.0, 0.05, humK)));
    // (lead2) the snow's edge as wide as snowA changes over a pixel, far off: the share of snow in it, not yes or no at its middle
    if (L2 && !PROF.has('l2s')) { const sW = fwidth(snowA).mul(0.8).toVar(); snowW.assign(max(snowW, min(sW, 0.6).mul(smoothstep(0.15, 0.5, fw)))); }
    const snowM = smoothstep(float(0.5).sub(snowW), float(0.5).add(snowW), snowA).toVar();
    if (L2) snowM.mulAssign(float(1.0).sub(leadK.mul(covD)));
    const rv0 = river(xz).toVar();
    // (round eight) the seam: the lit fracture, a strip of clear glazed ice scoured bare. Round nine: near
    // only (in far and after it read as a road), on the drifted joint a faded ridge leaves, entering from
    // the right, with one branch; nothing to half a metre wide, pinched out under drift for long
    // stretches, its edges ragged. dS: across it (m), sZ along it; nS its normal; pwS a pixel across it
    const dS = float(9.0).toVar(), sZ = float(0.0).toVar(), nS = vec2(0.0, 1.0).toVar(), pwS = float(0.01).toVar();
    const eS = float(9.0).toVar(), inS = float(0.0).toVar(), halfS = float(0.0).toVar();
    // (and within a band about its chord: it strays under 0.6 m from it, its strip and light reach 1.4 m)
    const nearChord = (pts, m) => {
      const a0 = pts[0], b0 = pts[pts.length - 1], ex = b0[0] - a0[0], ez = b0[1] - a0[1], L = Math.hypot(ex, ez);
      const w = xz.sub(vec2(a0[0], a0[1]));
      const al = dot(w, vec2(ex / L, ez / L)), ac = w.y.mul(ex / L).sub(w.x.mul(ez / L));
      return and(abs(ac).lessThan(m), and(al.greaterThan(-m), al.lessThan(L + m)));
    };
    if (GLOWLOOK) If(or(nearChord(FORE.seam.pts, 1.4), nearChord(FORE.seam.branch, 1.4)), () => {
      const sm = polylineT(FORE.seam.pts, xz).toVar();
      const sb = polylineT(FORE.seam.branch, xz).toVar();
      const onB = abs(sb.x).lessThan(abs(sm.x)).toVar();
      const sel = select(onB, sb, sm).toVar();
      sZ.assign(select(onB, sb.y.add(BR0), sm.y));
      nS.assign(vec2(sel.w.negate(), sel.z));
      dS.assign(sel.x.add(tnoise(vec2(sZ.div(3.1), select(onB, float(8.8), float(4.4)))).mul(FORE.seam.wander)).add(tnoise(vec2(sZ.div(0.6), 9.1)).mul(0.02)));
      // (a pixel's footprint across the seam)
      pwS.assign(max(length(vec2(dot(jx, nS), dot(jy, nS))), 0.0015));
      // open (bare) for about half its length, drifted over between; its width wanders within that
      const n1 = vnoise(vec2(sZ.div(3.6).add(3.0), 34.9)).toVar(), n2 = vnoise(vec2(sZ.div(1.3), 21.7)).toVar();
      const opn = smoothstep(-0.2, 0.3, n1.add(n2.mul(0.08)));
      const brK = select(onB, float(1.0).sub(smoothstep(BRL * 0.4, BRL, sb.y)).mul(0.6), float(1.0));
      halfS.assign(opn.mul(smoothstep(-0.6, 0.5, n2).mul(0.5).add(0.5)).mul(FORE.seam.half[1]).mul(brK));
      // (its edges cut by the wind: the baked tile's scour and the snow's own relief)
      eS.assign(abs(dS).add(tB.w.sub(0.5).mul(0.12)).add(hS.sub(0.03).mul(1.5)));
      inS.assign(smoothstep(-0.5, 1.5, sm.y).mul(float(1.0).sub(smoothstep(SEAML - 0.8, SEAML + 0.3, sm.y))));
      // (and in patches it is dusted with drift, frosted white)
      inS.mulAssign(float(1.0).sub(smoothstep(0.62, 0.9, tS.w.add(tB.w.sub(0.5).mul(0.6))).mul(0.5)));
    });
    // (the strip's edge antialiased by its own footprint, taken out here where control flow is uniform;
    // where it pinches out to nothing it leaves no line)
    if (GLOWLOOK) {
      const wE = clamp(fwidth(eS), 0.003, 0.3).mul(0.8);
      inS.mulAssign(float(1.0).sub(smoothstep(halfS.sub(wE), halfS.add(wE), eS)).mul(smoothstep(0.006, 0.04, halfS)));
      inS.mulAssign(U.uFigK2.w);
    }
    const inSC = inS;
    snowM.mulAssign(float(1.0).sub(inSC.mul(0.97)));
    // (trace1) the walker's trace here (trace.js): its slope, relief, trodden snow, scuff and staff ticks, read once
    // at the top level; where it may show: the snow (trS) and bare ice (trI), neither on a steep face, nor within a
    // couple of centimetres of the water's level (a floe's melt pool lies 3 cm under it) nor on the sea bank's face,
    // and its relief eased off where a pixel spans more
    // than a dozen centimetres (beyond, only the trodden tone: a greyer, flatter line)
    const TRc = TR && !strip ? FIG.trace : null;
    const trH = TRc ? TR({ xz, fw }) : null;
    const trS = TRc ? float(0.0).toVar() : null, trI = TRc ? float(0.0).toVar() : null, trR = TRc ? float(0.0).toVar() : null;
    if (TRc) If(trH.live, () => {
      // (the bank's face as the bank's shading takes it: low over the open sea's water and sloping)
      const face = BANK ? float(1.0).sub(smoothstep(0.1, 0.3, g.x)).mul(smoothstep(0.12, 0.4, slope)).mul(bankOf) : float(0.0);
      const dry = sst(0.006, 0.03, g.x.sub(g.y)).mul(float(1.0).sub(face)).mul(float(1.0).sub(steep));
      trS.assign(snowM.mul(dry));
      trI.assign(float(1.0).sub(snowM).mul(dry));
      // (trace2: the trough is half a metre wide, so its relief holds out to a pixel of most of a metre)
      trR.assign(float(1.0).sub(smoothstep(0.25, 0.9, fw)));
    });

    // ---- the normal: the floes, the ice's own scour and fractures where it is bare, sastrugi in the
    // snow, frost grain
    // (round nine: not on the lip's or a fragment's face, where the tile read standing up drew stripes)
    const foreK = smoothstep(0.004, 0.02, G0.f).toVar();
    const gFace = tan.mul(sl(tZ).x.mul(0.3)).mul(float(1.0).sub(foreK)).mul(float(1.0).sub(humK.mul(0.8)));
    const bareW = float(1.0).sub(snowM).toVar();
    const gD = gI.mul(0.9).add(gF.mul(0.35)).mul(bareW.mul(bareW)).add(gS.mul(U.uIce.z).add(gF.mul(0.3)).mul(snowM)).mul(float(1.0).sub(steep.mul(0.6))).add(gFace.mul(steep)).toVar();
    // (trace1) trodden snow: its sastrugi and frost grain pressed flatter
    if (TRc) If(trH.live, () => { gD.subAssign(gS.mul(U.uIce.z).add(gF.mul(0.3)).mul(trS).mul(clamp(trH.trodden, 0.0, 1.0).mul(TRc.flat)).mul(float(1.0).sub(steep.mul(0.6)))); });
    // (round eight) the snow lies on the bare ice as a crust a couple of centimetres thick: its edge is a
    // small step, lit on one side and shaded on the other (its slope from the pixel quad's differences)
    // (walk 4: its slope from the snow's edge spread over a few pixels: an edge a pixel or two wide fell
    // between pixel quads or inside one by turns, and drew a dashed line along a snow edge seen side-on,
    // round the hummock's foot. Only where a pixel spans more than a few centimetres: near, the crust stays crisp)
    const kW = snowW.mul(smoothstep(0.02, 0.06, fw).mul(2.0).add(1.0));
    const snowMc = WALK ? smoothstep(float(0.5).sub(kW), float(0.5).add(kW), snowA).mul(float(1.0).sub(inSC.mul(0.97))) : snowM;
    // (and not on the hummock, for the same reason: its snow's edges are its spalls, broken by their own noise)
    gD.addAssign(clamp(slopeOf(snowMc.mul(0.012)), vec2(-1.5), vec2(1.5)).mul(float(1.0).sub(steep)).mul(WALK ? float(1.0).sub(smoothstep(0.0, 0.05, humK)) : float(1.0)));
    const grad = grad0.add(gD).add(gR.mul(bareW.mul(0.65).add(0.35))).toVar();
    // (trace1) the trail's own slope, in the snow
    // (trace3: and more where the snow lies thick (drift, lee tails) than on thin cover near bare ice)
    // (light2: from eye height a share of it, TRc.eye: the walls seen along their length at a grazing angle read as a
    // pale and a dark ruled band; from the follow camera, 3 m up and more, all of it)
    const trEye = TRc && TRc.eye !== undefined && TRc.eye < 1 ? mix(float(TRc.eye), float(1.0), smoothstep(1.9, 2.8, cameraPosition.y.sub(P.y))) : float(1.0);
    if (TRc) If(trH.live, () => { grad.addAssign(trH.grad.mul(trS.mul(trR).mul(TRc.relief).mul(U.uFigK2.y).mul(smoothstep(0.3, 0.75, snowA)).mul(trEye))); });
    // (round nine: the lip's low face is mostly drifted over: a fifth of its tilt, so it takes the sky as snow does)
    const n = normalize(vec3(grad.x.negate(), 1.0, grad.y.negate()).mul(vec3(float(1.0).sub(foreK.mul(0.8)), 1.0, float(1.0).sub(foreK.mul(0.8))))).toVar();
    const ndv = max(dot(n, V), 0.04).toVar();

    // ---- bare ice: colour from its thickness and bubbles. A closed form for light that enters, scatters
    // and comes back: a thick, milky slab returns a blue-white; clearer ice a deeper blue-green; thin ice
    // lets the black ocean through. The path is longer at a glancing view
    // (snow2, walk: the flat ice's cloudiness at 0.6 of its spread about its mean: the bare glaze between the drifts more
    // even, so its milky patches no longer read as thin snow fading out)
    // (bare1, walk: and its tone wanders a little over tens of metres with the warp's slow noise, so the bare glaze at
    // 30 to 150 m is not one plain grey; a tone, no texture)
    const cloud = mix(SW ? tB.z.mul(0.6).add(wq0.x.mul(0.15).add(0.133)) : tB.z, tZ.z, steep).toVar();
    const tau = select(thin.greaterThan(0.9), float(0.05), select(thin.greaterThan(0.7), float(0.12), select(thin.greaterThan(0.5), float(0.35), float(1.4)))).toVar();
    const path = tau.div(ndv.mul(0.6).add(0.4)).mul(cloud.mul(2.4).add(0.35)).toVar();
    const aInf = mix(vec3(0.19, 0.27, 0.32), vec3(0.45, 0.51, 0.55), cloud.mul(0.85).add(0.1));
    const albIce = aInf.mul(float(1.0).sub(exp(path.mul(vec3(-1.4, -2.3, -2.7))))).toVar();
    // fractures: light runs into them and comes back blue-green; refrozen seams: clear, darker, bluer
    const frac = tB.x.mul(float(1.0).sub(steep)).toVar();
    // (round eight: a fracture web in bare ice is air in the cracks: pale lines, a little blue at their sides)
    albIce.assign(mix(albIce, vec3(0.12, 0.27, 0.33), frac.mul(0.45)));
    albIce.assign(mix(albIce, vec3(0.50, 0.55, 0.58), smoothstep(0.55, 0.95, tB.x).mul(float(1.0).sub(steep)).mul(0.6)));
    albIce.assign(mix(albIce, albIce.mul(vec3(0.62, 0.8, 0.9)), tB.y.mul(0.7)));
    // a broken face (a block's side, a plate's edge) is clean ice: bluer
    // (its top a layer of snow, below it grey-blue ice in layers, changing along the edge)
    const albSnow0 = vec3(0.80, 0.835, 0.87);
    const faceY = positionWorld.y.sub(g.x).toVar();
    // (calm1, walk: the run along a face, read once: its layers and, on a rafted edge, its snow cap and its own shade)
    const alongF = (WALK && !strip) ? tnoise(vec2(dot(xz, tan).div(3.0), 3.0)).toVar() : null;
    const layers = tnoise(vec2(dot(xz, tan).div(2.5), P.y.mul(30.0))).mul(0.5).add((alongF || tnoise(vec2(dot(xz, tan).div(3.0), 3.0))).mul(0.15));
    const faceCol = mix(vec3(0.24, 0.35, 0.42), vec3(0.50, 0.57, 0.62), clamp(cloud.add(layers.mul(0.4)), 0.0, 1.0)).toVar();
    // (round six: the snow band on a face is read from the mesh's height, which is true only on the
    // rafted edges, whose mesh is snapped to the face; a ridge's faces take a dusting in patches instead,
    // and a few of their broken faces are clean blue-green ice)
    // (calm1, walk: on a rafted plate's broken edge the snow cap is broken along it, and never the snow's full white:
    // far off the mesh's face and the formula's step part, so the band covered the whole face and drew a chalk line)
    const RFW = WALK && !strip && !PROF.has('c1s') && !PROF.has('c1r');
    const capK = RFW ? mix(float(1.0), smoothstep(-0.1, 0.45, alongF).mul(0.8), isK(4.0)) : float(1.0);
    // (and the face in its own shade, by an amount wandering along the edge: a step, a lit brink over a shaded face)
    const rfA = RFW ? mix(float(1.0), mix(float(0.55), float(0.85), alongF.mul(0.5).add(0.5)), isK(4.0)) : null;
    faceCol.assign(mix(faceCol, (WALK && !strip) ? mix(albSnow0, albSnow0.mul(0.82), isK(4.0)) : albSnow0, smoothstep(-0.16, -0.05, faceY.add(tnoise(vec2(dot(xz, tan).div(0.8), 9.0)).mul(0.06))).mul(capK).mul(float(1.0).sub(isK(3.0))).mul(float(1.0).sub(humK))));
    if (rfA) faceCol.mulAssign(mix(float(1.0), rfA, float(1.0).sub(foreK)));
    If(and(isK(3.0).greaterThan(0.5), steep.greaterThan(0.0)), () => {
      const dust = smoothstep(-0.15, 0.45, tnoise(xz.div(0.45).add(vec2(3.0, 8.0))).mul(0.6).add(tnoise(xz.div(0.13)).mul(0.3))).toVar();
      const clean = smoothstep(0.42, 0.7, tnoise(xz.div(1.4).add(vec2(11.0, 2.0)))).toVar();
      faceCol.assign(mix(faceCol, vec3(0.13, 0.30, 0.35).mul(cloud.mul(0.6).add(0.7)), clean.mul(0.6)));
      faceCol.assign(mix(faceCol, albSnow0.mul(0.9), dust.mul(float(1.0).sub(clean.mul(0.6))).mul(0.85)));
    });
    // (round nine) the lip's and the fragments' faces: pale blue-white ice, no layers (dark, they read as rock)
    faceCol.assign(mix(faceCol, mix(vec3(0.56, 0.64, 0.70), albSnow0, tB.z.mul(0.3).add(0.2)), foreK));
    // (walk 3) the hummock's spalls: old glacier-blue ice, pale and cloudy with frost in its fractures
    // (a dark grey read as a window cut into it)
    if (WALK) faceCol.assign(mix(faceCol, mix(vec3(0.40, 0.55, 0.64), vec3(0.64, 0.72, 0.78), clamp(cloud.add(tF.w.sub(0.5)), 0.0, 1.0)), humK));
    albIce.assign(mix(albIce, faceCol, steep.mul(step(thin, 0.5)).mul(0.85)));
    // new ice at a lead's rim: grey nilas and slush; refrozen leads: dark and glassy
    const slush = smoothstep(-0.2, 0.6, tnoise(xz.div(0.7)).mul(0.6).add(tF.w.sub(0.5))).toVar();
    // (round six) the rim of new ice is thin and pale: grey ice furred with frost flowers, so between the
    // snow and the black water it reads as a bright line
    const albNew = mix(vec3(0.30, 0.33, 0.36), vec3(0.62, 0.66, 0.70), slush.mul(0.5).add(step(0.55, tF.w).mul(0.5))).mul(tI.w.mul(0.3).add(0.85));
    const albRef = vec3(0.035, 0.045, 0.055).mul(tF.w.mul(0.6).add(0.7)).add(vec3(0.5, 0.55, 0.6).mul(step(0.62, tF.w)).mul(0.25));
    if (L2) {
      const nr = float(1.0).sub(leadK);
      albIce.assign(mix(albIce, albRef, mix(smoothstep(0.7, 0.85, thin).mul(step(thin, 0.9)), covD, leadK)));
      albIce.assign(mix(albIce, albNew, step(0.9, thin).mul(nr)));
    } else {
      albIce.assign(mix(albIce, albRef, smoothstep(0.7, 0.85, thin).mul(step(thin, 0.9))));
      albIce.assign(mix(albIce, albNew, step(0.9, thin)));
    }
    // a plain joint: a fine crack only in stretches, mostly drifted over
    // (lead2: as wide as the pixel is across it, and fainter as it is spread wider than it is: it had stayed a full dark pixel
    // at any distance, dashed along its length)
    const jw2 = L2 ? fD.mul(0.8).add(0.03).toVar() : null;
    const jc = isK(0.0).mul(float(1.0).sub(smoothstep(0.012, L2 ? jw2 : fw.mul(0.8).add(0.03), u))).mul(L2 ? min(float(0.06).div(jw2), 1.0) : float(1.0)).mul(smoothstep(0.1, 0.5, vnoise(vec2(sE.div(2.3).add(hq.mul(29.0)), 6.6)))).toVar();
    albIce.assign(mix(albIce, vec3(0.05, 0.22, 0.29), jc.mul(0.8)));
    // (round eight) the seam's clear ice: glazed, darker than the snow, deep blue-green, cloudy in places.
    // Round nine: depth in it (the baked fractures are cracks inside the ice, pale where they catch the
    // light; air bubbles white), not a flat band
    if (GLOWLOOK) If(inSC.greaterThan(0.0), () => {
      const clr = vec3(0.035, 0.08, 0.095).mul(tB.z.mul(1.1).add(0.5)).toVar();
      clr.assign(mix(clr, vec3(0.30, 0.36, 0.40), smoothstep(0.75, 0.92, tF.w).mul(0.45)));
      clr.assign(mix(clr, vec3(0.26, 0.34, 0.38), smoothstep(0.35, 0.9, tB.x).mul(0.55)));
      albIce.assign(mix(albIce, clr, inSC.mul(float(1.0).sub(steep))));
    });
    const albSnow = vec3(0.80, 0.835, 0.87).mul(tS.w.sub(0.5).mul(SW ? 0.12 : 0.25).add(0.97)).mul(tF.w.sub(0.5).mul(0.12).add(1.0));
    const alb = mix(albIce, albSnow, snowM.mul(float(1.0).sub(jc.mul(0.85)))).toVar();
    // (trace1) trodden snow a little greyer; on bare ice the staff's tick, pale frost in a small soft mark
    if (TRc) If(trH.live, () => {
      // (and a dent's floor takes less of the sky: darker by its depth, the only way a print reads under overcast)
      // (trace3: no tone of its own. The floor's albedo evened out and greyed, with its pressed-flat grain, read as a paler
      // band in far (the sastrugi's shaded sides gone), a darker one in after: the trail is seen by its walls only. TRc.tone
      // and TRc.ao stay as switches, 0 in every time)
      if (TRc.tone > 0 || TRc.ao > 0) alb.mulAssign(float(1.0).sub(clamp(trH.trodden, 0.0, 1.0).mul(TRc.tone).add(smoothstep(0.0, 0.026, trH.relief.negate()).mul(TRc.ao)).mul(trS)));
      alb.assign(mix(alb, vec3(0.62, 0.67, 0.71), clamp(trH.tick, 0.0, 1.0).mul(TRc.tick).mul(trI)));
      // (bare ice where feet and hem have scuffed it: a faint dull, paler matte, the glaze broken. Folded into the
      // albedo: a branch taking the sheen off the lit colour moved a few calm pixels on the hummock by a level)
      alb.assign(mix(alb, alb.mul(0.9).add(0.035), clamp(trH.scuff, 0.0, 1.0).mul(TRc.scuff).mul(trI)));
      // a dent's floor and near wall in its own shade from a low key (after's sun; built only where it casts): the
      // key's share of the light here taken off. (Folded into the albedo: taken off the lit colour below, the branch
      // alone moved three calm pixels by a level, the compiler's doing)
      if (TRc.shade > 0) If(trS.greaterThan(0.0).and(trH.relief.lessThan(-0.002)), () => {
        const o = trH.shade(U.uKeyDir, grad0, float(TRc.shade).mul(U.uFigK2.z).mul(trS).mul(trR));
        // (per channel, so what is left in the shade is the sky's colour: cold, not a darker warm)
        const kL = U.uKeyCol.mul(max(dot(U.uKeyDir, n), 0.0)).toVar();
        const aL = mix(U.uAmbGround, U.uAmbSky, n.y.mul(0.5).add(0.5)).add(U.uWallGlow.mul(0.5));
        alb.mulAssign(vec3(1.0).sub(kL.div(kL.add(aL).add(1e-4)).mul(float(1.0).sub(o))));
      });
    });
    // (edge2, BANK) the sea bank's face is wet, waterline-stained ice, darker than the floe's top (edge1's took the
    // snow and its face, lit by after's low sun, read as a white kerb round the water). It begins at a rough brink
    // (snow broken back unevenly), its tone wanders over metres along the shore, and the slumped shelf above it is
    // grey with wet. All from vars made at the top level; no derivative taken here
    const faceKv = BANK ? float(0.0).toVar() : null;
    // (only where the openness is over 0: the pack takes none of it)
    // (and only where a face or the slumped shelf can be: low over the water and sloping, or on the shelf; a quarter
    // of a millisecond went on the noises over the whole of the edge start's view)
    if (BANK) If(bankOf.greaterThan(0.0).and(or(g.x.lessThan(0.36).and(slope.greaterThan(0.12)), slW.mul(step(bkW.z.negate().sub(ICE.seaBank.slump.shelf), bankM)).mul(step(bankM, bkW.z.negate())).greaterThan(0.02))), () => {
      const bw = bkW.z;
      const brink = vnoise(xz.div(2.3).add(vec2(5.1, -3.7))).mul(0.3);
      // (the face: any slope going down to the open sea's water, by its height over the water and its steepness,
      // not only the bank's own (a floes' joint against a floe gone to sea is a drift 1.4 m wide, and it had drawn
      // the brightest stretch of the kerb); not a lead's rim or a refrozen lead)
      const faceK = float(1.0).sub(smoothstep(0.1, 0.3, g.x.add(brink.mul(0.15)))).mul(smoothstep(0.12, 0.4, slope)).mul(step(-0.01, g.x))
        .mul(bankOf).mul(float(1.0).sub(isK(1.0)).mul(float(1.0).sub(isK(2.0))))
        // (where a pixel spans more than a few centimetres the face is a few pixels tall: there it is only shaded
        // toward the wet tone, so a far shore is not drawn as a black line)
        .mul(mix(float(1.0), float(0.45), smoothstep(0.06, 0.25, fw))).toVar();
      const shelfK = smoothstep(bw.negate().sub(ICE.seaBank.slump.shelf), bw.negate(), bankM).mul(slW).mul(bankOf);
      const tone = vnoise(xz.div(3.7).add(vec2(-2.2, 7.3))).mul(0.5).add(0.5).mul(vnoise(xz.div(9.3).add(vec2(4.4, 1.9))).mul(0.25).add(0.85));
      const wet = vec3(0.045, 0.06, 0.07).mul(tone.mul(0.7).add(0.5));
      alb.assign(mix(alb, alb.mul(vec3(0.74, 0.79, 0.83)), shelfK.mul(0.55)));
      alb.assign(mix(alb, wet, faceK.mul(0.92)));
      faceKv.assign(faceK);
    });
    // cavities (between blocks, the foot of a face) take less of the sky
    const occ = clamp(float(1.0).add(hI.mul(18.0).mul(bareW)), 0.7, 1.0).mul(float(1.0).sub(steep.mul(0.25))).toVar();
    // (round six) and the snow's hollows, a little: the troughs between sastrugi read even under overcast
    occ.mulAssign(clamp(hS.sub(0.012).mul(U.uIce.z.mul(2.0)).add(1.0), 0.88, 1.06).mul(snowM).add(bareW));

    // ---- long shadows from the ridges and the plate edges (the nearest edge only), toward the low sun
    const sunXZ = normalize(U.uKeyDir.xz.add(vec2(1e-5, 0.0)));
    const te = U.uKeyDir.y.div(max(length(U.uKeyDir.xz), 1e-3));
    const cS = dot(nC, sunXZ);
    const Hs = isK(3.0).mul(Hr).add(isK(4.0).mul(hq.mul(hq).mul(ICE.raftRise[1] - ICE.raftRise[0]).add(ICE.raftRise[0]).add(0.12))).add(isK(0.0).mul(0.12)).toVar();
    const Ds = u.div(max(abs(cS), 0.08)).mul(te).add(ridge.mul(0.5).mul(Hs));
    // (round six: as strong as the look's key is a sun (uIce.x): under far's and near's overcast a
    // ridge casts only a soft, faint shade, not a hard ten-metre shadow)
    const shadow = step(d.mul(cS), 0.0).mul(smoothstep(Hs.mul(mix(1.6, 0.95, U.uIce.x)), Hs.mul(mix(0.1, 0.55, U.uIce.x)), Ds)).mul(U.uIce.x).toVar();
    if (L2 && !PROF.has('l2h')) shadow.mulAssign(float(1.0).sub(farK.mul(0.75)));
    const keyVis = float(1.0).sub(shadow.mul(0.9));
    // (round six) under overcast the sky is brighter toward the band of light low on one side: the
    // small relief (sastrugi, scour, facets) facing that way takes more of it, so it reads without a sun
    // (the floes' and ridges' own slopes are left out: a whole slope darkened reads as a stain)
    const side = clamp(dot(gD.add(gR).negate(), U.uBandDir).mul(U.uIce.w).add(1.0), 0.6, 1.5);
    // (fig1) the figure: its shadow takes this time's light away (the key's or the wall's), its soft
    // occlusion some of the sky's, its contact shade all of it; all from vars made above (no derivative
    // is taken in the hook's branches)
    let col, FH = null;
    if (FIG) {
      // (fig2) the contact shade over the body's and the staff's capsules only (the arms, crook and lantern are
      // well off the ground; all ten cost a tenth of a millisecond for nothing seen)
      FH = FIG.hook({ xz, sp: P, aoCaps: [0, 5] });
      // its cast shadow: the engine's (figure.js groundHook shadow, with the Pilgrim's fade along the shadow and
      // its core lost as the penumbra outgrows a capsule) over three of its capsules, the body, the hood and
      // the staff: the engine's ten cost 0.35 ms of the frame on WebGL2 (the shader's size as much as the
      // work), and the arms, crook and lantern add little to a shadow at this distance. A time whose light
      // casts next to nothing builds none (k 0)
      const shO = float(1.0).toVar();
      // (fig2) how much of the shadow is left a distance t along the light's ray from the caster: whole at the
      // hem, thinning out by the time's reach (a square fall, so the root is dark and the tail goes softly)
      const alongK = (t) => { const f = float(1.0).sub(smoothstep(0.0, FIG.shadow.reach, t)); return f.mul(f).mul(0.92); };
      if (FIG.shadow.k > 0 && !PROF.has('nofigsh')) {
        const L = vec3(...figDir(FIG.shadow.az, FIG.shadow.elev)).add(U.uShL).toVar();
        const bw0 = FH.boundA.xyz.sub(P).toVar(), bu = FH.boundB.xyz.sub(FH.boundA.xyz).toVar();
        const buL = dot(bu, L).toVar(), bdL = dot(bw0, L).toVar();
        const bs = clamp(bdL.mul(buL).sub(dot(bw0, bu)).div(max(dot(bu, bu).sub(buL.mul(buL)), 1e-6)), 0.0, 1.0).toVar();
        const bt = max(bdL.add(bs.mul(buL)), 0.0);
        const bd = length(bw0.add(bu.mul(bs)).sub(L.mul(bt)));
        If(FH.fig.w.greaterThan(0.5).and(bd.lessThan(FH.boundA.w.add(bt.mul(0.011)).add(0.05))).and(bt.lessThan(FIG.shadow.reach)), () => {
          for (const i of [0, 1, 5]) {
            const A = FH.capA[i], B = FH.capB[i];
            const w0 = A.xyz.sub(P).toVar(), u = B.xyz.sub(A.xyz).toVar();
            const uL = dot(u, L).toVar(), dL = dot(w0, L).toVar();
            const den = max(dot(u, u).sub(uL.mul(uL)), 1e-6);
            const sC = clamp(dL.mul(uL).sub(dot(w0, u)).div(den), 0.0, 1.0).toVar();
            const t = max(dL.add(sC.mul(uL)), 0.0).toVar();
            const d = length(w0.add(u.mul(sC)).sub(L.mul(t)));
            const r = mix(A.w, B.w, sC);
            // (fig2) a broad light's penumbra: it widens fast with the distance from the caster, so the hood
            // and the staff are readable near the hem and dissolve further out (a capsule's core goes once the
            // penumbra outgrows it), and the shadow's strength fades along its length (no even painted band)
            const pen = t.mul(FIG.shadow.pen).add(0.03);
            const occ1 = float(1.0).sub(smoothstep(r.sub(pen), r.add(pen), d)).mul(clamp(r.add(0.01).div(pen), 0.0, 1.0));
            shO.mulAssign(float(1.0).sub(occ1.mul(alongK(t))));
          }
        });
      }
      const shK = float(1.0).sub(float(1.0).sub(shO).mul(FIG.shadow.k).mul(U.uFigK.x)).toVar();
      // the sky's light occluded by the figure: its body (the engine's first capsule, hem to shoulders) as a
      // sphere seen from the ground point at the nearest point of its axis (r^2/d^2 toward the normal), the
      // point pushed toward the brighter side so the shade leans away from it. (All ten capsules cost
      // 0.3 ms of the frame on WebGL2, the shader's size more than the work; the body is most of it)
      const skyO = float(1.0).toVar();
      if (!PROF.has('nofigsky')) If(FH.fig.w.greaterThan(0.5).and(length(xz.sub(FH.fig.xz)).lessThan(FIG.sky.r + 1.6)), () => {
        const sk = figDir(FIG.sky.skewAz, 0);
        const q = P.add(vec3(sk[0] * FIG.sky.skew, 0.0, sk[2] * FIG.sky.skew)).toVar();
        const o = float(0.0).toVar();
        for (let i = 0; i < 1; i++) {
          const A = FH.capA[i], B = FH.capB[i];
          const u = B.xyz.sub(A.xyz).toVar();
          const t = clamp(dot(q.sub(A.xyz), u).div(max(dot(u, u), 1e-6)), 0.0, 1.0);
          const r = mix(A.w, B.w, t).mul(FIG.sky.r).toVar();
          const dv = A.xyz.add(u.mul(t)).sub(q).toVar();
          const d2 = max(dot(dv, dv), r.mul(r).mul(1.2));
          o.addAssign(r.mul(r).div(d2).mul(max(dot(n, dv.div(sqrt(d2))), 0.0)));
        }
        skyO.assign(float(1.0).sub(clamp(o, 0.0, 1.0).mul(FIG.sky.k).mul(U.uFigK.z)));
      });
      const amb = mix(U.uAmbGround, U.uAmbSky, n.y.mul(0.5).add(0.5)).mul(side).mul(skyO).mul(FIG.shadow.amb ? float(1.0).sub(float(1.0).sub(shO).mul(FIG.shadow.amb).mul(U.uFigK.y)) : float(1.0));
      const kv = FIG.shadow.from === 'key' ? keyVis.mul(shK) : keyVis;
      const wv = FIG.shadow.from === 'wall' ? shK : float(1.0);
      const key = U.uKeyCol.mul(max(dot(n, U.uKeyDir), 0.0)).mul(kv);
      const wg = U.uWallGlow.mul(max(dot(n, U.uWallLDir).add(0.25), 0.0).div(1.25)).mul(wv);
      col = alb.mul(amb.add(key).add(wg)).mul(occ).mul(FH.ao).toVar();
      // (?prof=figsh, scripts only: the figure's cast shadow over everything, to see where it falls)
      if (PROF.has('figsh')) col.mulAssign(shO);
      // the lantern's pool on the snow and ice. (fig2) the body stands between the lantern and the ground on
      // its far side: the pool is shaded there (its own soft shadow, the body's capsule seen from the ground
      // point toward the lantern), so it no longer fills the root of the key's shadow; and it falls off a little
      // faster than the engine's (FIG.pool.fall m: a candle's light, not a lamp's)
      if (PROF.has('nofigpool')) { /* (timing) */ } else {
        const pool = vec3(0.0).toVar();
        If(FH.fig.w.greaterThan(0.5).and(FH.lamp.w.greaterThan(0.0)).and(length(xz.sub(FH.lamp.xz)).lessThan(FIG.pool.reach)), () => {
          const dv = FH.lamp.xyz.sub(P).toVar();
          const d2 = dot(dv, dv).toVar();
          const dl = sqrt(d2).toVar();
          const l = dv.div(dl).toVar();
          const A = FH.capA[0], B = FH.capB[0];
          const w0 = A.xyz.sub(P).toVar(), u = B.xyz.sub(A.xyz).toVar();
          const uL = dot(u, l).toVar(), dL = dot(w0, l).toVar();
          const sC = clamp(dL.mul(uL).sub(dot(w0, u)).div(max(dot(u, u).sub(uL.mul(uL)), 1e-6)), 0.0, 1.0).toVar();
          const t = clamp(dL.add(sC.mul(uL)), 0.0, dl).toVar();
          const dd = length(w0.add(u.mul(sC)).sub(l.mul(t)));
          const r = mix(A.w, B.w, sC);
          const pen = t.mul(0.12).add(0.04);
          const lit = mix(float(1.0), smoothstep(r.sub(pen), r.add(pen), dd), FIG.pool.shade);
          pool.assign(alb.mul(FH.lampCol).mul(FH.lamp.w).mul(max(dot(n, l), 0.0)).mul(lit).mul(exp(dl.div(-FIG.pool.fall).mul(U.uFigK2.x))).div(d2.add(0.15)));
        });
        col.addAssign(pool.mul(occ));
      }
    } else col = lightOnS(alb, n, keyVis, side).mul(occ).toVar();
    // (edge2, BANK) the wet face is in its own shade: it keeps under half of its light except where it turns
    // squarely toward the key (after's low sun catches it there, warm, in stretches)
    if (BANK) If(faceKv.greaterThan(0.0), () => {
      const catchK = smoothstep(0.7, 0.97, dot(n, U.uKeyDir)).mul(smoothstep(0.25, 0.7, vnoise(xz.div(2.8).add(vec2(-6.1, 2.4))))).mul(0.8);
      col.mulAssign(mix(float(1.0), mix(float(0.28), float(0.6), catchK), faceKv));
    });
    // (round six) deep in the pile the gaps take little of the sky, and what they take is blue
    col.mulAssign(mix(vec3(1.0), vec3(0.42, 0.56, 0.78), cav.mul(0.8)));

    // ---- gloss: bare ice shows a soft, blurred sky at glancing angles; refrozen and new ice are glassy
    const rough = mix(mix(mix(float(0.07), float(0.04), L2 ? mix(smoothstep(0.5, 0.85, thin), covD, leadK) : smoothstep(0.5, 0.85, thin)), float(0.07), inSC), float(0.6), snowM).toVar();
    const fr = pow(float(1.0).sub(ndv), 5.0).mul(0.96).add(0.04);
    const nG = normalize(mix(vec3(0.0, 1.0, 0.0), n, 0.5)).toVar();
    const Rs = reflect(rd, nG).toVar();
    // (round nine: the seam's glazed ice no longer mirrors the horizon itself: the horizon's bands lay in
    // it as brownish arcs; it takes the soft sky sheen at a glancing angle, as bare ice does)
    Rs.assign(normalize(vec3(Rs.x, abs(Rs.y).add(rough.mul(0.45)).add(0.02).add(inSC.mul(0.25)), Rs.z)));
    const fc = fogColor(rd).toVar();
    const toWall = smoothstep(-0.1, 0.35, dot(normalize(Rs.xz), U.uWallN));
    const skyR = mix(skyBase(Rs), fc.mul(1.1), toWall).toVar();
    col.addAssign(skyR.mul(fr).mul(float(1.0).sub(snowM.mul(0.9))).mul(float(1.0).sub(rough.mul(0.6))).mul(occ).mul(float(1.0).sub(inSC.mul(0.55))));
    // (fig1) the lantern's highlight: a normalised Blinn-Phong lobe of the lamp (a point, 1/d^2) with
    // Schlick's Fresnel (F0 0.02), in a surface of normal nn and sharpness m, weight kk; within 25 m
    const glint = FIG ? (nn, m, kk) => {
      const out = vec3(0.0).toVar();
      If(FH.fig.w.greaterThan(0.5).and(FH.lamp.w.greaterThan(0.0)).and(length(xz.sub(FH.lamp.xz)).lessThan(25.0)), () => {
        const dv = FH.lamp.xyz.sub(P).toVar();
        const d2 = dot(dv, dv).toVar();
        const l = dv.div(sqrt(d2)).toVar();
        const h = normalize(l.add(V)).toVar();
        const F = pow(float(1.0).sub(max(dot(h, V), 0.0)), 5.0).mul(0.98).add(0.02);
        const spec = pow(max(dot(nn, h), 0.0), m).mul((m + 8) / (8 * Math.PI)).mul(max(dot(nn, l), 0.0));
        out.assign(FH.lampCol.mul(FH.lamp.w).mul(spec).mul(F).mul(kk).div(d2.add(0.15)).mul(FIG.glint));
      });
      return out;
    } : null;
    // on bare ice (glazed, the seam's clear ice): (fig2) a streak toward the eye. Bare ice's facets scatter the
    // lantern's image along the line from it toward the eye far more than across it, so the highlight is an
    // anisotropic lobe of the half vector (narrow across, long along the eye's bearing), Fresnel-weighted
    // (F0 0.02), a point light's 1/d^2; none on snow, a little where the crust is thin. FIG.glintIce per time
    if (FIG && !PROF.has('nofigglint')) {
      const gl = vec3(0.0).toVar();
      // (humm1) a glitter, not a streak: only within a few metres of the lantern (all of it inside 1.2 m, none past
      // 4.5: seen from the follow camera behind the walker the lobe toward the eye had run from the feet to the
      // frame's edge as a beam), broken into small facets (a hash of 9 cm cells, a few lit in a patchy field over
      // tens of centimetres) and only on ice bare enough to be wet (none on the crust's thin edge)
      const lampR = length(xz.sub(FH.lamp.xz)).toVar();
      If(FH.fig.w.greaterThan(0.5).and(FH.lamp.w.greaterThan(0.0)).and(lampR.lessThan(4.5)).and(bareW.greaterThan(0.3)), () => {
        const dv = FH.lamp.xyz.sub(P).toVar();
        const d2 = dot(dv, dv).toVar();
        const l = dv.div(sqrt(d2)).toVar();
        const h = normalize(l.add(V)).toVar();
        const b = normalize(vec3(V.x, 0.0, V.z).add(vec3(1e-4, 0.0, 0.0))).toVar();
        const a = vec3(b.z.negate(), 0.0, b.x);
        const ha = dot(h, a), hb = dot(h, b);
        const lobe = exp(ha.mul(ha).div(-(FIG.glintIce.across ** 2)).sub(hb.mul(hb).div(FIG.glintIce.along ** 2))).toVar();
        const F = pow(float(1.0).sub(max(dot(h, V), 0.0)), 5.0).mul(0.98).add(0.02);
        const gc = floor(xz.div(0.09)).toVar();
        const facet = smoothstep(0.82, 0.97, hash2(int(gc.x), int(gc.y)));
        const patch = smoothstep(-0.25, 0.45, vnoise(xz.div(0.55).add(vec2(3.7, -8.1))));
        const fade = float(1.0).sub(smoothstep(1.2, 4.5, lampR));
        gl.assign(FH.lampCol.mul(FH.lamp.w).mul(lobe).mul(F).mul(max(dot(nG, l), 0.0)).mul(FIG.glintIce.k).mul(U.uFigK.w).div(d2.add(0.15))
          .mul(facet.mul(patch).mul(2.6)).mul(fade.mul(fade)));
      });
      col.addAssign(gl.mul(smoothstep(0.3, 0.8, bareW)).mul(occ));
    }

    // ---- the light under the ice: violet-white, running along the fractures and under thin ice,
    // glowing up through it with soft scattered edges, brightest where the ice is thinnest. It follows
    // the river (the current from the wall), and fades out of it in traces
    const rv = rv0;
    const wAmt0 = step(g.x, g.y);
    const glowK = U.uRiverB.y.toVar();
    // (round eight: only where the current runs; elsewhere it was a few thousandths, and cost 0.05 ms)
    const under = vec3(0.0).toVar();
    If(rv.greaterThan(0.02), () => {
      const veinQ = xz.div(7.0).add(vec2(tnoise(xz.div(23.0).add(vec2(3.0, 9.0))), tnoise(xz.div(23.0).add(vec2(8.0, 1.0)))).mul(1.4));
      // (round seven: the veins, a noise's zero lines drawn freehand, only where the light is a trace (far,
      // after); in near one ran toward the eye and stood up on screen as a pale wisp)
      const vein = GLOWLOOK ? float(0.0) : smoothstep(0.88, 1.0, float(1.0).sub(abs(tnoise(veinQ)))).mul(smoothstep(-0.3, 0.4, tnoise(xz.div(11.0).add(vec2(6.0, 1.0))))).mul(0.6).mul(float(1.0).sub(step(0.3, glowK))).mul(U.uFigK2.w).toVar();
      const sig = vnoise(vec2(sE.div(4.0).add(hq.mul(17.0)), 4.4)).mul(0.5).add(0.9);
      const edgeK = isK(0.0).mul(0.8).add(isK(2.0).mul(1.0)).add(isK(3.0).mul(0.3)).add(isK(4.0).mul(0.55)).add(isK(1.0).mul(0.5));
      const ev = exp(u.div(sig).negate()).mul(edgeK);
      const trans = mix(float(0.35), float(1.0), smoothstep(0.4, 0.95, thin)).mul(float(1.0).sub(snowM.mul(0.85))).toVar();
      // (a broad soft glow beneath the floe where the current runs, and the sharper light along its
      // fractures, seams and veins)
      under.assign(U.uSparkCol.mul(glowK).mul(rv.mul(0.92).add(0.08)).mul(ev.add(frac.mul(0.7)).add(tB.y.mul(0.35)).add(vein.mul(1.8)).add(rv.mul(smoothstep(0.1, 0.7, tnoise(xz.div(3.3).add(vec2(2.0, 5.0))).mul(0.7).add(tB.z.sub(0.5)))).mul(0.5)).add(0.02)).mul(trans).mul(0.9));
      // (round six: not on a block's or a plate's standing face, where a light read from the ground's
      // xz is drawn the face's whole height, a pale ghost standing on the ridge)
      under.mulAssign(float(1.0).sub(steep.mul(0.85)));
      // (round nine: not in the seam's clear ice, which has its own light: the joint under it drew the strip
      // as an even mauve band)
      under.mulAssign(float(1.0).sub(inSC.mul(0.9)));
    });
    if (!PROF.has('nounder')) col.addAssign(WALK ? under.mul(float(1.0).sub(humK)) : under);
    // (events1) the transit's light under the ice (its flood, the runs before the front, the strike's answer): through
    // the fractures and the joints between floes and thin ice, not through snow or up a standing face. Its own terms,
    // written apart from the calm light's above
    if (TS) If(TS.U.glow.greaterThan(0.5), () => {
      const fl = TS.underAt(xz, rv0).toVar();
      // (only where the light under the ice is at all)
      If(fl.x.add(fl.y).greaterThan(0.002), () => {
        // (events3) light seen through the ice, not painted on it. Along each fracture (the joints between floes, and a net
        // of a noise's zero lines near the walker) a dim core and a soft glow many times wider; lit in stretches, at depths
        // varying along it (no loops lit whole, no even ribbons); through thin or clear ice strongly, thicker ice faintly,
        // snow not at all; the surface's own texture laid over it (it is underneath); violet-white, never clipping
        const eK = isK(0.0).mul(0.9).add(isK(2.0)).add(isK(1.0).mul(0.7)).add(isK(4.0).mul(0.6)).add(isK(3.0).mul(0.35)).toVar();
        const dW = length(xz.sub(TS.U.org.xz)).toVar();
        const joint = exp(u.div(-0.15)).mul(0.35).add(exp(u.div(-0.8)).mul(0.5)).mul(eK).toVar();
        const vein = float(0.0).toVar();
        If(dW.lessThan(90.0), () => {
          const vq = xz.div(3.6).add(vec2(tnoise(xz.div(15.0)), tnoise(xz.div(15.0).add(vec2(5.0, 2.0)))).mul(0.9)).toVar();
          const vw = max(fw.div(3.6).mul(2.0), 0.03).toVar();
          const nv = abs(tnoise(vq)).toVar();
          vein.assign(float(1.0).sub(smoothstep(0.0, vw, nv)).mul(0.35).add(exp(nv.div(vw.mul(-2.5))).mul(0.5)).mul(float(1.0).sub(smoothstep(60.0, 90.0, dW))));
        });
        // (in stretches, and at depths varying along it)
        const stretch = smoothstep(0.15, 0.55, tnoise(xz.div(4.2).add(vec2(11.0, 3.0)))).mul(tnoise(xz.div(3.1).add(vec2(2.0, 9.0))).mul(0.3).add(0.7)).toVar();
        // (through the ice above it: clear and thin ice let it through, thicker ice a faint bloom, snow nothing; the thickness
        // varies by the ice's own noise)
        const thick = smoothstep(-0.3, 0.6, tnoise(xz.div(4.3).add(vec2(6.0, 6.0)))).mul(0.6).add(tB.x.mul(0.4)).toVar();
        const thru = mix(float(1.0), float(0.25), thick).mul(smoothstep(0.35, 0.95, thin).mul(0.6).add(0.4)).mul(mix(float(1.0), float(0.1), snowM)).mul(float(1.0).sub(steep.mul(0.9))).mul(float(1.0).sub(humK)).toVar();
        // (the thin ice's own glow: well below the fractures', broken by the thickness)
        const glowT = tB.y.mul(0.12).mul(float(1.0).sub(thick)).mul(smoothstep(0.35, 0.95, thin));
        // (the surface's texture over it: the light comes up through its grain)
        const grain = tI.x.mul(0.5).add(tB.z.mul(0.4)).add(0.55);
        const L = joint.mul(1.0).add(vein.mul(0.9)).mul(stretch).add(glowT).mul(fl.x).add(joint.add(vein.mul(0.5)).mul(stretch).mul(fl.y)).mul(thru).mul(grain).toVar();
        const Lc = float(1.0).sub(exp(L.mul(-2.0)));
        // (events4: two to three times brighter within about 30 m of the walker, nearly gone in a flash)
        const nearB = smoothstep(40.0, 12.0, dW).mul(1.6).add(1.0).mul(float(1.0).sub(TS.U.flash.x.mul(0.85)));
        col.addAssign(U.uSparkCol.mul(vec3(0.85, 0.85, 1.15)).mul(Lc).mul(nearB).div(U.uExposure).mul(5.0));
      });
    });
    // (round seven) the light comes up through the floe's own fractures: the joints between floes (and
    // the seam a faded ridge leaves near the visitor) and the fine cracks in the ice. Most of it is a
    // broad, soft, low glow inside the ice about the fracture (decimetres to a metre); a hairline shows
    // bright only in short stretches. It is lit along perhaps a third of a fracture's length, brightest
    // through thin and refrozen ice, and gone under snow. Only where the light runs strong (near)
    // (round eight) the lit fracture (near): the light seen inside the ice along the seam. A deep, soft
    // bluish-violet glow some decimetres under the surface (read where the view ray reaches that depth, so it
    // shifts against the surface as a thing inside the ice does), the fracture itself as broken bright
    // hairlines, internal crack planes off it lit at an angle, and bubbles catching the light. Seen through
    // the bare strip; the snow at its edges only rim-lit from below
    // (built only for a look whose light runs strong: the code alone, unrun, cost the other looks 0.1 ms)
    // (round nine: deeper, softer and uneven: strongest in a few pockets, the hairline bright only in short
    // stretches; under drift only a faint glow bleeding through the thin snow at the edges)
    if (GLOWLOOK) If(abs(dS).lessThan(1.4), () => {
      // (read 0.3 m down along the ray refracted into the ice (n 1.31): round eight's unrefracted ray put
      // the light metres to the side of the bare strip at a glancing view)
      const sI = length(rd.xz).div(1.31).toVar();
      const off = rd.xz.div(max(length(rd.xz), 1e-4)).mul(sI.div(sqrt(max(float(1.0).sub(sI.mul(sI)), 0.05)))).mul(0.3);
      const dD = dS.add(dot(off, nS)).add(tnoise(vec2(sZ.div(1.9), 17.3)).mul(0.08)).toVar();
      const wv = tnoise(vec2(sZ.div(2.7), 3.9)).mul(0.06).add(0.16);
      const deep = exp(dD.mul(dD).div(wv.mul(wv)).negate()).mul(0.65).add(exp(abs(dD).div(wv.mul(1.8)).negate()).mul(0.35)).toVar();
      // (seen through cloudy ice in places, clear in others: the light comes and goes across the strip)
      deep.mulAssign(tB.z.mul(0.9).add(0.45).mul(smoothstep(-0.5, 0.5, tnoise(vec2(sZ.div(1.1), dS.div(0.3)).add(vec2(5.0, 3.0)))).mul(0.6).add(0.45)));
      // (a few pockets carry most of it; it rises a little toward the lead)
      const pock = smoothstep(0.15, 0.7, vnoise(vec2(sZ.div(2.6), 2.2)).add(vnoise(vec2(sZ.div(0.9), 2.2)).mul(0.3))).toVar();
      const along = pock.mul(0.88).add(0.12).mul(smoothstep(0.0, 2.0, sZ)).mul(smoothstep(0.0, SEAML, sZ).mul(0.4).add(0.7)).toVar();
      // (through the bare ice; through thin snow at its edges and where drift covers it, a faint bleed)
      const rimL = exp(abs(dS).div(0.22).negate()).mul(snowM).mul(0.13);
      const thru = inS.mul(float(1.0).sub(steep)).add(rimL).toVar();
      // the fracture: a hairline, bright only in short stretches, a second strand beside it in places
      const k1 = smoothstep(0.25, 0.6, vnoise(vec2(sZ.div(1.1), 8.1))).mul(pock.mul(0.7).add(0.3)).toVar();
      const k2 = smoothstep(0.45, 0.7, vnoise(vec2(sZ.div(0.8), 12.7)));
      const o2 = tnoise(vec2(sZ.div(2.2), 14.2)).mul(0.04).add(0.035);
      const hair = float(1.0).sub(smoothstep(pwS.mul(0.4), pwS.mul(1.6), abs(dS))).mul(k1)
        .add(float(1.0).sub(smoothstep(pwS.mul(0.4), pwS.mul(1.6), abs(dS.sub(o2)))).mul(k2).mul(0.5))
        .add(exp(abs(dS).div(0.03).negate()).mul(k1.mul(0.5).add(0.15)).mul(0.3)).toVar();
      // crack planes off it at an angle, in cells along the seam (each reaches less than a cell forward)
      const planes = float(0.0).toVar();
      for (const kk of [0, -1]) {
        const c = floor(sZ.div(1.4)).add(kk).toVar();
        const hA = thash(c, 31.0).toVar(), hB = thash(c, 37.0), hC = thash(c, 41.0), hD = thash(c, 43.0);
        const sd = select(hB.lessThan(0.0), float(-1.0), float(1.0));
        const ph = hC.mul(0.3).add(0.85).toVar();
        const len = hD.mul(0.15).add(0.35).toVar();
        const ls = sZ.sub(c.add(hA.mul(0.3).add(0.5)).mul(1.4)), ld = dS.mul(sd);
        const al = ls.mul(ph.cos()).add(ld.mul(ph.sin())).toVar();
        const pp = ld.mul(ph.cos()).sub(ls.mul(ph.sin())).toVar();
        const inSeg = smoothstep(-0.02, 0.04, al).mul(float(1.0).sub(smoothstep(len.mul(0.6), len, al))).mul(step(0.1, hA)).toVar();
        const ln = float(1.0).sub(smoothstep(pwS.mul(0.4), pwS.mul(1.8), abs(pp)));
        const pl = exp(max(pp, 0.0).div(0.1).negate()).mul(step(0.0, pp)).mul(0.55);
        planes.addAssign(ln.mul(0.7).add(pl).mul(inSeg).mul(exp(al.div(len.mul(0.7)).negate())));
      }
      // bubbles: small bright points in the clear ice, lit by the glow about them
      const bq = vec2(sZ, dS).div(0.085).toVar();
      const bc = floor(bq).toVar();
      const bh = hash2(int(bc.x).add(int(7)), int(bc.y).sub(int(3))).toVar();
      const bo = bq.sub(bc).sub(vec2(bh.mul(53.0).fract(), bh.mul(91.0).fract()).mul(0.6).add(0.2)).mul(0.085);
      const br = bh.mul(17.0).fract().mul(0.005).add(0.002).toVar();
      const bub = float(1.0).sub(smoothstep(br.sub(pwS), br.add(pwS), length(bo))).mul(min(br.div(pwS), 1.0)).mul(step(0.8, bh)).mul(bh.mul(29.0).fract().mul(0.8).add(0.2))
        .mul(smoothstep(0.0, 0.6, tnoise(vec2(sZ.div(1.7), dS.div(0.5)).add(vec2(2.0, 7.0))))).mul(inS);
      // (cracks and cloudy veils inside the clear ice catch the light about the fracture: it is not an even tube)
      deep.mulAssign(smoothstep(0.2, 0.9, tB.x).mul(1.4).add(tB.z.mul(0.6)).add(0.25));
      const L = deep.mul(0.8).mul(thru).add(hair.mul(0.45).add(planes.mul(0.35)).mul(inS)).add(bub.mul(deep).mul(1.2)).mul(along).mul(glowK).mul(U.uFigK2.w).toVar();
      col.addAssign(U.uSparkCol.mul(vec3(0.62, 0.78, 1.2)).mul(L));
    });
    // and a little of it spills up into the snow round about
    col.addAssign(U.uSparkCol.mul(glowK).mul(rv).mul(0.008));

    // ---- water: open leads, the sea and melt pools: a still mirror over near-black ocean. Its edge
    // follows the ice's own fine relief, so the shore is ragged. Loose fragments of ice float near
    // the rims of the leads
    const depth = g.y.sub(g.x).sub(hI).sub(0.003).toVar();
    // (round eight: where the pack has gone, it is sea, however coarse the pixel: far off the footprint's
    // blend had drawn the open sea half as ice)
    const wAmt = max(smoothstep(0.0, max(fw.mul(slope.add(0.02)), 0.0015), depth), float(1.0).sub(smoothstep(-0.45, -0.15, g.x)).mul(step(-100.0, g.y))).toVar();
    // (round nine) far out in the loose pack a pixel spans many floes along the ray: there the water's share
    // is the share of floes gone (floeLevel: h2 > 1.04 - 1.1 o), and the ice's part a drifted floe, not
    // whatever one point sampled (the point samples drew the far sea in streaks)
    if (L2) wAmt.assign(mix(wAmt, covW, leadK));
    const kAA = smoothstep(1.5, 8.0, fw).mul(smoothstep(0.03, 0.25, oW)).toVar();
    // (lead2: metres into the lead, for a coarse pixel some way in wherever its middle fell)
    const gzL = L2 ? mix(g.z, max(leadW.sub(u), leadW.mul(0.4)), leadK).toVar() : g.z;
    col.assign(mix(col, lightOnS(albSnow.mul(0.97), vec3(0.0, 1.0, 0.0), 1.0).mul(0.96), kAA.mul(wAmt)));
    wAmt.assign(mix(wAmt, clamp(oW.mul(1.1).sub(0.04), 0.0, 1.0), kAA));
    const outc = col.toVar();
    if (PROF.has('nowater')) wAmt.assign(0.0);
    If(wAmt.greaterThan(0.0), () => {
      const slopeW = vec2(0.0).toVar();
      const wind = smoothstep(0.35, 0.9, tnoise(vec2(ab.x.div(26.0), ab.y.div(7.0)).add(vec2(3.3, 1.1))).mul(0.75).add(tnoise(xz.div(6.3)).mul(0.35))).toVar();
      const wob = vnoise(xz.mul(1.3).add(vec2(3.0, 1.0))).mul(2.0).toVar();
      const sub = float(0.0).toVar();
      for (const [ang, lam, Am] of RIPS) {
        const dd = vec2(Math.cos(ang), Math.sin(ang)), k = (2 * Math.PI) / lam;
        const fade = float(1.0).sub(smoothstep(lam * 0.12, lam * 0.45, fw));
        sub.addAssign(float(1.0).sub(fade).mul(Am));
        slopeW.addAssign(dd.mul(dot(xz, dd).mul(k).add(wob).add(ang * 7.0).cos().mul(Am).mul(fade)));
      }
      // (the open sea, out where the pack has gone, is ruffled all over by the wind: a duller, darker
      // stretch, since a rough mirror shows the sky higher up)
      const sea = oW;
      wind.assign(max(wind, sea.mul(0.9)));
      slopeW.mulAssign(wind.mul(U.uRipple));
      const nw = normalize(vec3(slopeW.x.negate(), 1.0, slopeW.y.negate())).toVar();
      const R = reflect(rd, nw).toVar();
      R.y.assign(max(R.y.add(sub.mul(wind).mul(U.uRipple).mul(2.5)).add(sea.mul(0.2)), 0.002));
      const refl = vec3(0.0).toVar();
      if (PROF.has('norefl')) refl.assign(skyBase(normalize(R)));
      else if (WS && !PROF.has('reflexact')) {
        const Rn = normalize(R).toVar();
        // (and wherever the eye is, once it is 30 to 60 m from the standing point: the look's own water was
        // only ever seen from there, and the mirror of the sky's function costs 1.5 ms at the ice edge)
        const kc = max(outCone(Rn), smoothstep(30.0, 60.0, length(cameraPosition.xz.sub(vec2(POSES.stand.x, POSES.stand.z))))).toVar();
        If(kc.greaterThan(0.999), () => { refl.assign(reflMapped(Rn)); })
          .Else(() => { refl.assign(mix(skyColor(Rn, 1), reflMapped(Rn), kc)); });
      } else refl.assign(skyColor(normalize(R), 1));
      // a lead mirrors its banks: along the reflected ray, the bank it heads for (this side's rim, or
      // the far one across the lead) stands a few tens of centimetres up; below that angle the water
      // shows the bank's snow and ice instead of the sky
      // (edge pass, walk only) not where the water lies wholly outside the lead's own width (a melt pool or open
      // water joined to it: there g.z, metres into the lead from its rim, is 0, so rays toward that rim met a bank
      // at distance 0 and rays away from it one across the lead, and the bank's share jumped along the ray that
      // runs with the lead: a hard vertical seam in the water)
      If(WALK ? and(isK(1.0).greaterThan(0.5), gzL.greaterThan(0.0)) : isK(1.0).greaterThan(0.5), () => {
        const c = dot(normalize(R.xz), nC).mul(sign(d)).toVar();
        const across = select(c.greaterThan(0.0), gzL, gzL.add(u.mul(2.0)));
        const D = across.div(max(abs(c), 0.05)).toVar();
        const hb = float(0.32).add(tI.x.mul(0.06)).add(vnoise(vec2(sE.div(1.7), 3.3)).mul(0.08));
        const tanE = R.y.div(max(length(R.xz), 1e-4));
        const bank = float(1.0).sub(smoothstep(hb.mul(0.85), hb.mul(1.1), tanE.mul(D))).toVar();
        const bankCol = lightOnS(mix(vec3(0.42, 0.5, 0.56), albSnow, smoothstep(0.65, 0.9, tanE.mul(D).div(hb))), normalize(vec3(c.negate().mul(nC.x).mul(0.6), 0.6, c.negate().mul(nC.y).mul(0.6))), 1.0);
        refl.assign(mix(refl, bankCol, bank.mul(0.9)));
      });
      const fw2 = pow(float(1.0).sub(max(dot(nw, V), 0.0)), 5.0).mul(0.98).add(0.02);
      // the ocean under: near black, a trace of the light under the ice at the lead's edges
      const deep = vec3(0.0015, 0.0028, 0.0038).add(U.uSparkCol.mul(glowK).mul(rv).mul(exp(g.z.negate().div(1.2))).mul(0.25));
      // (events1) the transit's light breaks out at the water's rim
      const deepT = TS ? vec3(0.0).toVar() : null;
      if (deepT) If(TS.U.glow.greaterThan(0.5), () => { deepT.assign(U.uSparkCol.mul(TS.underAt(xz, rv0).x).mul(exp(g.z.div(-0.9))).div(U.uExposure).mul(0.25)); });
      // (round six) the water reads black: what it mirrors no brighter than the haze is taken down to
      // under half, what is brighter (the wall's lit squall, the light) is kept, so the lead is a dark
      // body with the wall's light lying in it as a sharp band
      const rk = smoothstep(0.7, 1.5, luminance(refl).div(max(luminance(fc), 1e-4))).mul(0.6).add(0.4);
      const water = mix(deep, refl.mul(rk), fw2).toVar();
      if (deepT) water.addAssign(deepT);
      // (round eight) the open sea, ruffled all over, mirrors no bright horizon: it reads near black, a dark
      // band at the foot of the sky where the pack ends
      water.assign(mix(water, min(water, fc.mul(0.3)).add(deep), sea.mul(0.85)));
      // slush along the rim, and loose fragments of ice floating near it
      const wd = gzL.toVar();                                    // metres into the water from the rim
      const rimS = exp(wd.negate().div(0.12)).mul(slush.mul(0.7).add(0.3)).mul(float(1.0).sub(kAA));
      water.assign(mix(water, lightOnS(vec3(0.16, 0.17, 0.18), vec3(0.0, 1.0, 0.0), 1.0).add(refl.mul(0.05)), rimS.mul(L2 ? float(1.0).sub(leadK) : float(1.0)).mul(0.55)));
      const fq = rot(xz, 0.4).div(0.6).toVar();
      const fcell = floor(fq).toVar();
      const fi = int(fcell.x), fj = int(fcell.y);
      const fh1 = hash2(fi.add(int(5)), fj.sub(int(9))), fh2 = hash2(fi.sub(int(3)), fj.add(int(7))), fh3 = hash2(fi.add(int(11)), fj.add(int(2)));
      const fo = fq.sub(fcell).sub(vec2(fh2.mul(0.5).add(0.25), fh3.mul(0.5).add(0.25))).mul(0.6).toVar();
      const fa = fh1.mul(6.28);
      const fca = fa.cos().toVar(), fsa = fa.sin().toVar();
      const fl = vec2(fo.x.mul(fca).sub(fo.y.mul(fsa)), fo.x.mul(fsa).add(fo.y.mul(fca))).toVar();
      const fd = max(abs(fl.x).mul(1.0), abs(fl.y).mul(fh3.mul(1.2).add(1.0))).add(dot(fl, fl).mul(0.8)).add(tnoise(xz.div(0.09)).mul(0.035)).add(tnoise(xz.div(0.031)).mul(0.012)).toVar();
      const fr0 = fh2.mul(fh2).mul(0.2).add(0.04);
      const fclump = smoothstep(-0.1, 0.5, tnoise(xz.div(2.2).add(vec2(9.0, 4.0))));
      // (round nine: and not where a pixel is wider than a fragment: they drew pale dashes on the far sea)
      const onF = step(fh1, exp(wd.negate().div(0.7)).mul(0.75).mul(fclump)).mul(float(1.0).sub(smoothstep(fr0.sub(fw.mul(0.6)), fr0.add(fw.mul(0.6)), fd))).mul(float(1.0).sub(smoothstep(0.2, 0.8, fw))).toVar();
      const fragCol = lightOnS(mix(vec3(0.28, 0.33, 0.36), albSnow.mul(0.95), smoothstep(0.3, 0.7, fh3)), normalize(vec3(fl.x.mul(1.2), 1.0, fl.y.mul(1.2))), 1.0);
      water.assign(mix(water, fragCol.add(under.mul(0.4)), onF));
      // (fig1) and in the water: the lantern's image, sharp on still water, spread by the ripples
      if (FIG && !PROF.has('nofigglint')) water.addAssign(glint(nw, 1200, float(1.0).sub(onF)));
      outc.assign(mix(col, water, wAmt));
    });

    // ---- blowing snow: a thin streaming layer along the wind, low over the ice
    const blow = U.uIce.y.toVar();
    If(blow.greaterThan(0.0), () => {
      // (round six) fine streamers, a few centimetres to a few decimetres across and broken along their
      // length, not broad bands (the broad ones, seen in perspective, fanned out from the foot of the
      // view like rays); a faint even veil beyond
      const bq = vec2(dot(P.xz, WD).div(2.6), dot(P.xz, WP).div(0.3)).toVar();
      const b1 = tnoise(bq.add(vec2(tnoise(bq.mul(vec2(0.15, 0.08))).mul(2.0), 3.0)));
      const b2 = tnoise(bq.mul(vec2(2.7, 3.3)).add(vec2(7.0, 1.0)));
      const b3 = tnoise(vec2(dot(P.xz, WD).div(30.0), dot(P.xz, WP).div(9.0)).add(vec2(1.0, 4.0)));
      const sm = smoothstep(0.01, 0.08, fw);                    // finer than a pixel: an even veil
      const dens = mix(smoothstep(0.0, 1.1, b1.mul(0.6).add(b2.mul(0.3)).add(b3.mul(0.4))).mul(0.55), float(0.2), sm).mul(b3.mul(0.35).add(0.75));
      const bc = fc.mul(1.35).add(U.uAmbSky.mul(0.4));
      outc.assign(mix(outc, bc, dens.mul(blow).mul(smoothstep(0.5, 6.0, dist)).mul(float(1.0).sub(steep.mul(0.7)))));
    });

    const fog = fogAmount(rd, dist).toVar();
    outc.assign(airOver(outc, fc, fog, P, rd, dist));
    // (trace1, scripts only: ?prof=snowdbg the snow, the dry ground and the water as colour; trdbg the trace's masks and
    // relief; trdbg2 its relief, trodden and slope)
    if (TRc && PROF.has('snowdbg')) return vec4(snowM, sst(0.03, 0.12, g.x.sub(g.y)).mul(float(1.0).sub(steep)), wAmt, 1.0);
    if (TRc && PROF.has('trdbg2')) return vec4(trH.relief.mul(-40.0), trH.trodden, length(trH.grad).mul(3.0), 1.0);
    if (TRc && PROF.has('trdbg')) return vec4(trS, trR, trH.relief.mul(-30.0).add(trH.trodden.mul(0.3)), 1.0);
    if (PROF.has('showdiff')) return vec4(select(interior, float(0.0), float(1.0)), select(onHum ?? interior, float(0.6), float(0.0)), kind.div(4.0), 1.0);
    if (TS) { outc.assign(outc.mul(vMurk.w).add(vMurk.xyz)); TS.lampGlow(outc, { rd, dist }); }
    return vec4(finish(outc), 1.0);
  })();
  return groundMat;
  };
  const groundMat = makeGround(false), ridgeMat = makeGround(true);

  // ---------------------------------------------------------------- sky
  // (round four: depth-tested and drawn after the ground and the buds, so the sky - the wall's full
  // detail - is shaded only where the plain does not cover it)
  const skyMat = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: true });
  skyMat.fragmentNode = Fn(() => {
    const rd = normalize(positionWorld.sub(cameraPosition)).toVar();
    if (WS && PROF.has('skymap')) return vec4(finish(reflMapped(rd)), 1.0);
    return vec4(finish(skyColor(rd, 2)), 1.0);
  })();
  // (light1) this time's sky drawn over another's during a change of light (light.js: the incoming time's deck and the
  // wall's ends), at weight uSkyA; built only when a change first needs it
  const uSkyA = uniform(0.0);
  let skyOver = null;
  const makeSkyOver = () => {
    if (skyOver) return skyOver;
    skyOver = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: true, transparent: true });
    skyOver.fragmentNode = Fn(() => {
      const rd = normalize(positionWorld.sub(cameraPosition)).toVar();
      return vec4(finish(skyColor(rd, 2)), uSkyA);
    })();
    return skyOver;
  };
  // (events1) the squall over the sky: a veil of its own, drawn over the sky only while the squall is (scene.js shows it,
  // and hides the sky itself deep in the squall, where nothing of it gets through). The sky's own material is untouched:
  // the squall built into it, even behind a branch, moved calm first-person sky pixels on WebGPU (172 levels with the sky
  // skipped in an If/Else, 1 level at two pixels with it worked out and then hazed)
  // (drawn at half resolution into a target of its own, scene.js; this full-resolution veil only reads it: the squall over
  // the sky is soft everywhere, and worked out at every sky pixel it cost 0.4 to 0.5 ms on WebGL2)
  const skyVeilHalf = TS ? new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false }) : null;
  if (skyVeilHalf) skyVeilHalf.fragmentNode = Fn(() => {
    const rd = normalize(positionWorld.sub(cameraPosition)).toVar();
    const c = vec3(0.0).toVar(), a = float(0.0).toVar();
    TS.murk(c, { rd, dist: float(1e5), expo: U.uExposure, kind: 'sky', alphaOut: a });
    return vec4(c, a);
  })();
  const makeSkyVeil = (tex) => {
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: true, transparent: true });
    m.fragmentNode = Fn(() => {
      const v = texture(tex, screenUV).toVar();
      return vec4(finish(v.xyz.div(max(v.w, 1e-4))), v.w);
    })();
    return m;
  };

  // ---------------------------------------------------------------- lights: sparks and bud lights
  // One instanced Sprite. pos: the light (or, for a reflection, the point on the water where it is
  // seen); dat: [radius (m), strength, kind (0 spark, 1 bud), unused]. A light smaller than a pixel
  // is drawn a pixel and a half wide, dimmed so it keeps its total light.
  // (walk, mirror: a reflection's pos is the light's mirror image under the water, dat.w the water's
  // level; it is drawn where the eye sees it, on the water (the image pulled along the eye's ray onto
  // the water's plane, a hair nearer), so it is depth-tested like the water itself)
  const onWater = (img, wl) => {
    const t = cameraPosition.y.sub(wl).div(max(cameraPosition.y.sub(img.y), 1e-3)).mul(1.0 - 3e-4).toVar();
    return { Q: cameraPosition.add(img.sub(cameraPosition).mul(t)), t };
  };
  const makeLights = (count, posArr, datArr, reflections, mirror = false) => {
    const P0 = instancedBufferAttribute(new THREE.InstancedBufferAttribute(posArr, 3), 'vec3');
    const D = instancedBufferAttribute(new THREE.InstancedBufferAttribute(datArr, 4), 'vec4');
    const mat = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, depthTest: !reflections || mirror, blending: THREE.AdditiveBlending });
    const W = mirror ? onWater(P0, D.w) : null;
    const P = mirror ? W.Q : P0;
    mat.positionNode = P;
    const dist = length(P.sub(cameraPosition));
    const Dx = mirror ? D.x.mul(W.t) : D.x;
    const size = max(Dx.mul(2.0), dist.mul(U.uPxA).mul(1.6)).toVar();
    mat.scaleNode = vec2(size.mul(4.0), size.mul(4.0));
    mat.colorNode = Fn(() => {
      const q = uv().sub(0.5).mul(4.0).toVar();       // in units of the light's own size
      const r2 = dot(q, q);
      const k = Dx.mul(2.0).div(size);
      const core = exp(r2.mul(-2.2)).mul(k.mul(k)).toVar();
      const halo = exp(r2.mul(-0.6)).mul(0.03).mul(k).mul(float(1.0).sub(smoothstep(1.2, 1.95, sqrt(r2))));
      const c = mix(U.uSparkCol, U.uBudCol, D.z);
      const fogT = TS ? exp(dist.mul(U.uFog.x).negate()).mul(TS.trans(normalize(P.sub(cameraPosition)), dist)) : exp(dist.mul(U.uFog.x).negate());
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
  // Each spark is a thin streak from its tail A to its head B a few centimetres over the ice or the water, drawn
  // as a quad turned about its own axis to face the eye (four vertices per streak, one draw).
  // aD: [half width (m), strength, unused, unused]. A streak thinner than a pixel is drawn about a
  // pixel and a half wide, dimmed so it keeps its total light. Bright at the head, fading to the tail.
  // (light2, walk) glint (params.js GLINTS, near's): a glint of the wall's light on dark water: tapered at both ends,
  // softer across, aD.w its share of blue-violet, and brightest looking toward the wall's light (uWallN, the glitter's
  // path), down to glint.path of it looking away
  const makeStreaks = (count, A, Bp, Dd, reflections, mirror = false, glint = null) => {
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
    const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: !reflections || mirror, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    const a0 = attribute('position', 'vec3'), b0 = attribute('aB', 'vec3'), c0 = attribute('aC', 'vec2'), d0 = attribute('aD', 'vec4');
    const ax = b0.sub(a0);
    const len = max(length(ax), 1e-4);
    const dirW = ax.div(len);
    const mid = mix(a0, b0, c0.x);
    const toC = cameraPosition.sub(mid);
    const dist = length(toC);
    const side = normalize(cross(dirW, toC.div(dist)).add(vec3(0.0, 1e-5, 0.0)));
    const hw = max(d0.x, dist.mul(U.uPxA).mul(0.75));
    const vCorner = mid.add(side.mul(c0.y.mul(hw).mul(3.0))).add(dirW.mul(c0.x.mul(2.0).sub(1.0)).mul(hw).mul(1.5));
    mat.positionNode = mirror ? onWater(vCorner, d0.z).Q : vCorner;
    const vAcross = varying(c0.y.mul(3.0), 'vAcross');
    const vAlong = varying(c0.x, 'vAlong');
    const vK = varying(d0.x.div(hw), 'vK');
    const vS = varying(d0.y.mul(exp(dist.mul(U.uFog.x).negate())), 'vS');
    const vTrW = TS ? varying(mirror ? onWater(vCorner, d0.z).Q : vCorner, 'vTrW') : null;
    if (glint) {
      // (per vertex: the glitter's path, the colour)
      const hz = normalize(vec2(mid.x.sub(cameraPosition.x), mid.z.sub(cameraPosition.z)).add(vec2(1e-5, 0.0)));
      const pathK = mix(float(glint.path), float(1.0), smoothstep(-0.2, 0.95, dot(hz, U.uWallN)));
      const vG = varying(U.uSparkCol.mul(mix(vec3(1.0), vec3(...glint.blueCol), d0.w)).mul(pathK), 'vG');
      mat.colorNode = Fn(() => {
        const core = exp(vAcross.mul(vAcross).mul(-1.0)).mul(vK);
        const along = smoothstep(0.0, 0.45, vAlong).mul(float(1.0).sub(smoothstep(0.6, 1.0, vAlong))).toVar();
        const c = vG.mul(vS).mul(core).mul(along.mul(along));
        if (TS) { const tw = vTrW.sub(cameraPosition).toVar(); return srgbEncode(tone(c.mul(TS.trans(normalize(tw), length(tw))))); }
        return srgbEncode(tone(c));
      })();
    } else mat.colorNode = Fn(() => {
      const core = exp(vAcross.mul(vAcross).mul(-1.6)).mul(vK);
      const along = pow(smoothstep(0.0, 0.9, vAlong), 1.6).mul(float(1.0).sub(smoothstep(0.9, 1.0, vAlong).mul(0.5)));
      if (TS) { const tw = vTrW.sub(cameraPosition).toVar(); return srgbEncode(tone(U.uSparkCol.mul(vS).mul(core).mul(along).mul(TS.trans(normalize(tw), length(tw))))); }
      return srgbEncode(tone(U.uSparkCol.mul(vS).mul(core).mul(along)));
    })();
    mat.opacityNode = float(1.0);
    const mesh = new THREE.Mesh(g, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = reflections ? 1 : 3;
    return mesh;
  };

  // ---------------------------------------------------------------- growths: rimed mineral spires
  // (round five) rough, matte dark mineral; on the windward side a white crust of rime grown out into
  // the wind, feathered; snow on the foot and on the ledges that face up; on some, a faint violet light
  // in a seam up one side. aBud: [phi / 2pi, height (m), rime 0..1, seam 0..1].
  const makeBudMaterial = () => {
    const bud = attribute('aBud', 'vec4');
    const m = new THREE.MeshBasicNodeMaterial();
    m.fragmentNode = Fn(() => {
      const P = positionWorld.toVar();
      const toP = P.sub(cameraPosition).toVar();
      const dist = length(toP).toVar();
      const rd = toP.div(dist);
      const n0 = normalize(normalWorld).toVar();
      // rough: a bump from two noises over the surface (around, and up in metres; round six: the forms
      // are tens of metres tall and far, so the bumps are metres, not centimetres)
      const q = vec2(bud.x.mul(3.0), bud.y.mul(0.22)).toVar();
      const b1 = vnoiseD(q.mul(vec2(5.0, 6.0)).add(vec2(3.0, 1.0))).toVar();
      const b2 = vnoiseD(q.mul(vec2(17.0, 21.0)).add(vec2(7.0, 2.0))).toVar();
      const tF = texture(tex.frost, vec2(bud.x.mul(2.2), bud.y.mul(0.12))).toVar();
      const t1 = normalize(cross(n0, vec3(0.0, 1.0, 0.0)).add(vec3(1e-4, 0.0, 0.0)));
      const t2 = cross(t1, n0);
      const n = normalize(n0.add(t1.mul(b1.y.mul(0.35).add(b2.y.mul(0.3)))).add(t2.mul(b1.z.mul(0.35).add(b2.z.mul(0.3))))).toVar();
      // rime and ice sheathe most of it: the windward crust, feathered; snow where the surface faces up;
      // the dark mineral shows only in patches, on the lee and under the overhangs
      const feather = smoothstep(-0.3, 0.5, vnoise(vec2(bud.x.mul(26.0), bud.y.mul(0.9))).mul(0.6).add(tF.w.sub(0.5).mul(1.2)));
      const under = smoothstep(-0.05, -0.45, n0.y);
      // (walk 3) aBud.z over 3.5: a tower whose top is lost in the cloud (its rime share is aBud.z - 4)
      const lostT = WALK ? step(3.5, bud.z).toVar() : null;
      const budZ = WALK ? bud.z.sub(lostT.mul(4.0)).toVar() : bud.z;
      const rime = smoothstep(0.3, 0.6, budZ.mul(feather.mul(0.5).add(0.75)).sub(under.mul(0.8))).toVar();
      const snowy = smoothstep(0.5, 0.8, n.y).mul(0.9);
      const white = max(rime, snowy).toVar();
      const crust = vnoise(vec2(bud.x.mul(11.0), bud.y.mul(0.4)).add(vec2(5.0, 9.0)));
      const mineral = vec3(0.075, 0.078, 0.088).mul(crust.mul(0.25).add(b2.x.mul(0.15)).add(1.0));
      // (pale rime and glazed blue-grey ice, not paint: the ice has a cold tint and is a little darker)
      const iceA = mix(vec3(0.46, 0.54, 0.6), vec3(0.72, 0.76, 0.8), smoothstep(-0.4, 0.6, crust.add(b1.x.mul(0.5))));
      const alb = mix(mineral, iceA.mul(tF.w.sub(0.5).mul(0.3).add(1.0)), white).toVar();
      // (round nine) a berg (aBud.z 2) is pale: old snow over glacier ice, a little bluer low on its cliffs
      const berg = step(1.5, budZ).toVar();
      alb.assign(mix(alb, mix(vec3(0.62, 0.70, 0.76), vec3(0.86, 0.88, 0.9), smoothstep(10.0, 34.0, bud.y)), berg));
      // (and its cliffs are smooth at this distance: the bumps drew horizontal bands on them)
      n.assign(normalize(mix(n, n0, berg.mul(0.85))));
      const occ = smoothstep(-0.2, 0.6, b1.x.mul(0.5).add(0.5)).mul(0.3).add(0.7).mul(float(1.0).sub(under.mul(0.35)));
      const col = lightOn(alb, n).mul(occ).toVar();
      const ndv = max(dot(n, rd.negate()), 0.0);
      // the light in the seam, faint, and only where the seam faces the eye
      col.addAssign(U.uBudCol.mul(pow(bud.w, 3.0)).mul(0.06).mul(smoothstep(0.2, 0.6, ndv)).mul(float(1.0).sub(white)));
      const fc = fogColor(rd).toVar();
      col.assign(airOver(col, fc, fogAmount(rd, dist), P, rd, dist));
      // half lost: the air between thickens them toward the haze, and the low blowing snow hides their feet
      // (round seven: and in near a little more squall over the nearer forms, uBudVeil, so the nearest
      // at 380 m is less crisp)
      const veil = float(1.0).sub(exp(dist.div(-1400.0))).mul(0.55).add(0.12).add(U.uBudVeil.mul(float(1.0).sub(smoothstep(500.0, 2600.0, dist))));
      const foot = float(1.0).sub(smoothstep(0.0, 9.0, bud.y.add(vnoise(vec2(bud.x.mul(9.0), 2.0)).mul(2.5)))).mul(0.6);
      col.assign(mix(col, fc.mul(1.04), clamp(veil.add(foot), 0.0, 0.92)));
      // (walk 3) a tower tall enough to reach the cloud: above an elevation (WS.lost [from, to] degrees,
      // ragged by a slow noise and torn across by bands of scud) it goes into the sky behind it (the
      // time's baked sky map, the sky's own function), so its top is lost in the cloud
      if (WALK && WS && WS.lost && !PROF.has('nolost')) {
        If(lostT.greaterThan(0.5), () => {
          const elT = P.y.sub(cameraPosition.y).div(max(length(toP.xz), 1.0)).toVar();
          const rag = vnoise(vec2(bud.x.mul(3.0), P.y.div(31.0))).mul(0.55).add(vnoise(vec2(bud.x.mul(9.0).add(4.0), P.y.div(9.0))).mul(0.25)).toVar();
          // (walk 4: the scud across it is the sky's own, by the view's bearing and elevation and at the sky's
          // scale (tsl skyColor's nS), so its patches pass in front of the tower in line with the scud beside it;
          // read up the tower's height every 13 m it drew fine horizontal stripes)
          const Kz = WS.brk.az * DEG, hzT = rd.xz.div(max(length(rd.xz), 1e-4));
          const aT = atan(dot(hzT, vec2(-Math.sin(Kz), Math.cos(Kz))), dot(hzT, vec2(Math.cos(Kz), Math.sin(Kz))));
          const eT = atan(rd.y, length(rd.xz)).div(DEG).toVar();
          const nT = tnoise(vec2(aT.mul(16.0).add(eT.mul(0.03)), eT.mul(0.55))).mul(0.6).add(tnoise(vec2(aT.mul(41.0), eT.mul(1.6).add(3.0))).mul(0.35));
          const scud = smoothstep(0.1, 0.7, nT).mul(0.6);
          const t0 = Math.tan(WS.lost[0] * DEG), t1 = Math.tan(WS.lost[1] * DEG);
          // (and all of it is gone by nine tenths of the top of its fade, whatever the rag: its own top, a level
          // edge, showed inside the fade)
          const lost = clamp(smoothstep(t0, t1, elT.add(rag.mul(t1 - t0).mul(0.6))).add(scud.mul(smoothstep(t0 * 0.6, t0, elT))).add(smoothstep(t1 * 0.75, t1 * 0.92, elT)), 0.0, 1.0);
          col.assign(mix(col, reflMapped(rd), lost));
        });
      }
      if (TS) TS.murk(col, { rd, dist, expo: U.uExposure, kind: 'thing' });
      return vec4(finish(col), 1.0);
    })();
    return m;
  };

  // ---------------------------------------------------------------- probe (GPU formula vs height.js)
  const probe = new THREE.MeshBasicNodeMaterial({ depthWrite: false, depthTest: false });
  probe.vertexNode = vec4(positionLocal.xy, 0.0, 1.0);
  probe.fragmentNode = Fn(() => {
    const idx = floor(uv().mul(8.0)).toVar();
    const pp = uProbeO.add(vec2(idx.x.mul(13.7).sub(idx.y.mul(5.1)), idx.y.mul(11.3).add(idx.x.mul(2.9))).mul(uProbeS)).toVar();
    const g = groundAt(pp, float(0.04), float(0.03)).g;
    return vec4(g.x, g.y, idx.x, idx.y);
  })();

  return {
    ground: groundMat, ridge: ridgeMat, sky: skyMat, skyVeilHalf, makeSkyVeil, probe, makeLights, makeStreaks, makeBudMaterial, uniforms: U,
    makeSkyOver, uSkyA,
    // (light1) this set's fog strip and water sky baked over another set's, at weight a (the sky's blend in a change)
    overMats() {
      if (!bakeOverM) {
        bakeOverM = [fogBake, reflBake].map((m) => {
          if (!m) return null;
          const o = new THREE.MeshBasicNodeMaterial({ depthTest: false, depthWrite: false, transparent: true });
          o.vertexNode = m.vertexNode; o.fragmentNode = vec4(m.fragmentNode.xyz, uBakeA);
          return o;
        });
      }
      return [makeSkyOver(), ...bakeOverM.filter(Boolean)];
    },
    bakeOver(renderer, other, a, cam0 = null) {
      this.overMats();
      uBakeA.value = a;
      const sc = new THREE.Scene();
      const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), bakeOverM[0]);
      quad.frustumCulled = false; sc.add(quad);
      const cam = cam0 || new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
      // (over what is there: no clear)
      const ac = renderer.autoClear; renderer.autoClear = false;
      try {
        renderer.setRenderTarget(other.rts.fog); renderer.render(sc, cam);
        if (bakeOverM[1] && other.rts.refl) { quad.material = bakeOverM[1]; renderer.setRenderTarget(other.rts.refl); renderer.render(sc, cam); }
      } finally { renderer.autoClear = ac; renderer.setRenderTarget(null); }
      quad.geometry.dispose();
    },
    rts: { fog: fogRT, refl: reflRT },
    // render the haze strip once (after the uniforms are set, before the first frame)
    // (light1: cam, the frame's own camera when it is baked mid-frame during a change: a per-frame node worked out for
    // the bake's camera would be kept for the frame's render; the bake's vertices do not read it)
    bakeFog(renderer, cam = null) {
      const sc = new THREE.Scene();
      const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), fogBake);
      quad.frustumCulled = false;
      sc.add(quad);
      renderer.setRenderTarget(fogRT);
      renderer.render(sc, cam || new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1));
      renderer.setRenderTarget(null);
      if (reflRT) {
        quad.material = reflBake;
        renderer.setRenderTarget(reflRT);
        renderer.render(sc, cam || new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1));
        renderer.setRenderTarget(null);
      }
      quad.geometry.dispose();
    },
    set(name, v) {
      const u = name === 'uGridOrigin' ? uGridOrigin : name === 'uProbeO' ? uProbeO : name === 'uProbeS' ? uProbeS : name === 'uStripR' ? uStripR : name === 'uStripO' ? uStripO : U[name];
      if (typeof u.value === 'number') u.value = v; else u.value.fromArray(v);
    },
  };
}
