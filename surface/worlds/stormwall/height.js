// Stormwall: the ground, as plain JavaScript functions of (x, z) in metres.
// This is the reference: tsl-material.js carries the same maths in the same order, and the look test
// checks the two against each other at 64 points (see stormwall-look/main.js).
//
// The plain is dark layered stone. A slow surface (three octaves of value noise, a few metres over
// hundreds) is cut into terraces: flat treads stepG.step metres apart, joined by risers G.riserW
// metres wide whatever the slope (so a gentle slope gives broad treads and a steeper one narrow
// ones). Each tread carries a few centimetres of relief; water lies on a tread wherever that relief
// is below the tread's own level (tread height + the ground variant's water level), so every pool is
// flat and has a level per basin. One rare taller ledge stands behind the standing point.
// Cracks are level lines of a noise stretched along the bedding (two families: long major cracks,
// short minor ones), measured in metres; they are shading only, never geometry.
//
// Rare low mesas stand far out on the plain (never near the standing ground): one chance per cell of
// G.mesa.cell metres, a ragged two-tier slab, dry on top. They are the scale cue at the wall's foot.
// Function order (kept identical in tsl-material.js):
//   hash2 -> vnoise -> vnoiseD -> base -> ledge -> mesa -> ground -> crackFamily -> cracks -> river

import { G, DEG } from './params.js';

const CX = Math.cos(G.crackDeg * DEG), CZ = Math.sin(G.crackDeg * DEG);

// Integer hash of a lattice point -> [0, 1); 32-bit maths, bit-identical in JS, GLSL and WGSL.
export function hash2(ix, iy) {
  let h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  h = (h ^ (h >>> 16)) >>> 0;
  return (h >>> 8) / 16777216;
}

export function vnoise(x, y) {
  const fx0 = Math.floor(x), fy0 = Math.floor(y);
  const ix = fx0 | 0, iy = fy0 | 0;
  const fx = x - fx0, fy = y - fy0;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy), b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1), d = hash2(ix + 1, iy + 1);
  const ab = a + (b - a) * ux, cd = c + (d - c) * ux;
  return (ab + (cd - ab) * uy) * 2 - 1;
}

export function vnoiseD(x, y) {
  const fx0 = Math.floor(x), fy0 = Math.floor(y);
  const ix = fx0 | 0, iy = fy0 | 0;
  const fx = x - fx0, fy = y - fy0;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const dux = 6 * fx * (1 - fx), duy = 6 * fy * (1 - fy);
  const a = hash2(ix, iy), b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1), d = hash2(ix + 1, iy + 1);
  const ab = a + (b - a) * ux, cd = c + (d - c) * ux;
  return [
    (ab + (cd - ab) * uy) * 2 - 1,
    2 * dux * ((b - a) + ((d - c) - (b - a)) * uy),
    2 * duy * (cd - ab),
  ];
}

// the slow surface the terraces are cut from, with its gradient: [b, db/dx, db/dz]
export function base(x, z) {
  let b = 0, bx = 0, bz = 0;
  for (let i = 0; i < G.baseF.length; i++) {
    const f = G.baseF[i], o = G.baseO[i];
    const n = vnoiseD(x * f + o, z * f - o);
    b += G.baseA[i] * n[0]; bx += G.baseA[i] * f * n[1]; bz += G.baseA[i] * f * n[2];
  }
  return [b, bx, bz];
}

// the ledge: a raised slab with a ragged edge (0 off it, G.ledge.h on its top)
export function ledge(x, z) {
  const L = G.ledge;
  const d = Math.hypot(x - L.x, z - L.z) + L.warpA * vnoise(x * L.warpF + 4.1, z * L.warpF - 2.7)
    + L.warpA * 0.35 * vnoise(x * L.warpF * 3.3 - 8.2, z * L.warpF * 3.3 + 1.9);
  const t = Math.min(Math.max((L.r + L.edge - d) / (2 * L.edge), 0), 1);
  return L.h * t * t * (3 - 2 * t);
}

// a far mesa (0 off it); rw widens its edge far off like a riser's
export function mesa(x, z, rw = G.riserW) {
  const M = G.mesa;
  const cx = Math.floor(x / M.cell) | 0, cz = Math.floor(z / M.cell) | 0;
  if (hash2(cx + 101, cz - 37) > M.p) return 0;
  const h1 = hash2(cx - 59, cz + 211), h2 = hash2(cx + 17, cz + 89), h3 = hash2(cx + 3, cz - 5), h4 = hash2(cx - 7, cz + 13);
  const r = M.r[0] + (M.r[1] - M.r[0]) * h1;
  const jit = M.cell * 0.5 - M.r[1] * 1.25 - M.warp * 1.5;
  const mx = (cx + 0.5) * M.cell + (h2 * 2 - 1) * jit, mz = (cz + 0.5) * M.cell + (h3 * 2 - 1) * jit;
  if (Math.hypot(mx, mz) < M.near) return 0;
  const d = Math.hypot(x - mx, z - mz) + M.warp * vnoise(x / 70 + 1.3, z / 70 - 4.1) + M.warp * 0.4 * vnoise(x / 23, z / 23 + 2.2);
  const e = Math.max(2.5, rw * 0.5);
  const t1 = Math.min(Math.max((r - d) / e, 0), 1), t2 = Math.min(Math.max((r * 1.25 - d) / e, 0), 1);
  const H = M.h[0] + (M.h[1] - M.h[0]) * h4;
  return H * (0.65 * t1 * t1 * (3 - 2 * t1) + 0.35 * t2 * t2 * (3 - 2 * t2));
}

// The ground: [height, water level here (-1e4 where none can lie), tread index].
// wl is the ground variant's water level above each tread (m); rw the riser width (the shaders
// widen it to about a pixel far off, so a riser never draws a sawtooth across the grid).
// ed (round four): how much of the broken-edge detail to keep (the shaders fade it far off)
export function ground(x, z, wl, rw = G.riserW, ed = 1) {
  const b = base(x, z);
  const tw = vnoiseD(x * G.treadWarpF + 9.3, z * G.treadWarpF + 2.6);
  // (round four) broken tread edges: a wander and a stepped (quantised) jump; moves the edges only
  const E = G.edge;
  const en = vnoise(x * E.f1 + 2.3, z * E.f1 - 7.1);
  const blk = (c, a, s0) => {
    const qx = (x * Math.cos(a) - z * Math.sin(a)) / c + en * 0.55, qy0 = (x * Math.sin(a) + z * Math.cos(a)) / c + en * 0.55;
    const qy = qy0 + qx * 0.37;
    const fx = Math.floor(qx), fy = Math.floor(qy);
    const ss = (t) => { const k = Math.min(Math.max((t - 0.35) / 0.3, 0), 1); return k * k * (3 - 2 * k); };
    const ux = ss(qx - fx), uy = ss(qy - fy);
    const ix = (fx | 0) + s0, iy = fy | 0;
    const ab = hash2(ix, iy) + (hash2(ix + 1, iy) - hash2(ix, iy)) * ux;
    const cd = hash2(ix, iy + 1) + (hash2(ix + 1, iy + 1) - hash2(ix, iy + 1)) * ux;
    return (ab + (cd - ab) * uy) * 2 - 1;
  };
  const eq = blk(E.c1, 0.44, 17);
  const ek = Math.abs(vnoise(x * E.f3 + 1.7, z * E.f3 - 2.9)) * 2 - 1;
  // (the shaders skip the kinked wander where the widened riser is over 2-3 m, past about 100 m)
  const t2 = Math.min(Math.max((rw - 2) / 1, 0), 1), ef = 1 - t2 * t2 * (3 - 2 * t2);
  const bb = b[0] + G.treadWarpA * tw[0] + (E.a1 * en + E.a2 * eq) * ed + E.a3 * ek * ef;
  const t = bb / G.step;
  const k = Math.floor(t);
  const f = t - k;
  const g = Math.hypot(b[1] + G.treadWarpA * G.treadWarpF * tw[1], b[2] + G.treadWarpA * G.treadWarpF * tw[2]) + 1e-4;
  const rf = Math.min(Math.max((rw * g) / G.step, 0.004), 0.6);
  const u = Math.min(Math.max((f - (1 - rf)) / rf, 0), 1);
  const rise = u * u * (3 - 2 * u);
  const micro = G.microA[0] * vnoise(x * G.microF[0] - 3.7, z * G.microF[0] + 5.1)
    + G.microA[1] * vnoise(x * G.microF[1] + 7.7, z * G.microF[1] - 1.3);
  const lg = ledge(x, z) + mesa(x, z, rw);
  const h = G.step * (k + rise) + micro + lg;
  const W = lg > 0.02 ? -1e4 : G.step * k + wl;
  return [h, W, k];
}
export const height = (x, z, wl) => ground(x, z, wl)[0];
// what a walker stands on: stone or the water's surface
export const surface = (x, z, wl) => { const g = ground(x, z, wl); return Math.max(g[0], g[1]); };

// One family of cracks: the level line n = 0 of a noise stretched along the bedding, as a distance
// in metres (|n| / |grad n|).
export function crackFamily(x, z, F) {
  const a = x * CX + z * CZ;
  const c0 = -x * CZ + z * CX;
  // the warp wanders a crack over metres; the bend swings it over tens of metres, so no long crack
  // runs ruler-straight
  const c = c0 + F.warp * vnoise(a / F.warpL + 5.5, c0 / F.warpL - 2.5) + F.bend * vnoise(a / F.bendL - 3.1, c0 / F.bendL + 7.7);
  const nd = vnoiseD(a / F.along + F.seed, c / F.across + F.seed * 1.7);
  const gm = Math.max(Math.hypot(nd[1] / F.along, nd[2] / F.across), 1e-3);
  return Math.abs(nd[0]) / gm;
}
// distance to the nearest major and minor crack (m)
export function cracks(x, z) {
  return [crackFamily(x, z, G.crack1), crackFamily(x, z, G.crack2)];
}

// The river of sparks: a band that winds from the wall toward the standing point and past it.
// R: { o: [x, z] a point on its centre line, d: [x, z] unit direction toward the wall, amp, wl, ph,
// w0 (half width at o), grow (m over which the width doubles toward the wall) }. Returns 0..1.
export function river(x, z, R) {
  const px = x - R.o[0], pz = z - R.o[1];
  const a = px * R.d[0] + pz * R.d[1];
  const lat = -px * R.d[1] + pz * R.d[0];
  const c = R.amp * Math.sin(a / R.wl + R.ph) + R.amp * 0.4 * Math.sin(a / (R.wl * 0.37) + 1.3);
  const w = R.w0 * (1 + Math.max(a, 0) / R.grow);
  const q = (lat - c) / w;
  return Math.exp(-q * q);
}
