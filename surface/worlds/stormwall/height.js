// Stormwall: the ground, as plain JavaScript functions of (x, z) in metres.
// This is the reference: tsl-material.js carries the same maths in the same order, and the look test
// checks the two against each other at 64 points (see stormwall-look/main.js).
//
// Round five: sea ice over a black ocean. The floes are the cells of a warped Voronoi (ICE.floe); each
// floe has its own freeboard and tilt, a few are thin, and toward the open sea (one sector, far off)
// they go. Only the edge nearest a point is shaped: one of a plain step, an open lead (water with a rim
// of new ice), a refrozen lead (dark ice a little lower), a pressure ridge of tilted blocks, or a rafted
// edge (one plate ridden over the next). The edge's shape is a function of the signed distance across
// it and the distance along it, taken from the two floes it divides, so it is the same seen from either
// side. Hummocks and drifts lie on the floes; melt pools lie in their low places on some floes. The sea
// is level 0 everywhere.
// One rare taller hummock of old ice stands behind the standing point (the ledge); far out, rare
// tabular icebergs frozen into the pack (the mesas) are the scale cue at the wall's foot.
// Function order (kept identical in tsl-material.js):
//   hash2 -> vnoise -> vnoiseD -> ledge -> mesa -> warpQ -> voro1 -> voro2 -> openness -> floeLevel ->
//   ridgeClear -> edgeInfo -> iceGround -> ground -> river

import { G, ICE, DEG, POSES, FORE } from './params.js';

const OPEN = [Math.cos(ICE.open.deg * DEG), Math.sin(ICE.open.deg * DEG)];
const sstep = (a, b, x) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };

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

// the ledge: a hummock of old ice with a ragged edge (0 off it, G.ledge.h on its top)
export function ledge(x, z) {
  const L = G.ledge;
  const d = Math.hypot(x - L.x, z - L.z) + L.warpA * vnoise(x * L.warpF + 4.1, z * L.warpF - 2.7)
    + L.warpA * 0.35 * vnoise(x * L.warpF * 3.3 - 8.2, z * L.warpF * 3.3 + 1.9);
  const t = Math.min(Math.max((L.r + L.edge - d) / (2 * L.edge), 0), 1);
  return L.h * t * t * (3 - 2 * t);
}

// (walk 2) which of the two the ground carries: the look test's ledge (default) or the walk's hummock.
// Set by the walk's world.js before anything samples the ground; the look test never sets it
export const HUMMOCK_ON = { on: false };
// the walk's hummock (G.hummock): a pressure hummock (0 off it). Same maths, same order, in tsl-material.js
// hummock(). (walk 4) A drift mound long on its lee, drift tails, and tilted slabs pushed up through the drift
const WDX = Math.cos(ICE.windDeg * DEG), WDZ = Math.sin(ICE.windDeg * DEG);
// a smooth maximum whose rounding fades out where either is near 0 (smax(0, 0) would lift the plain ice by k / 4)
function humMax(a, b, k) {
  const q = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.max(a, b) + q * q * k * 0.25 * sstep(0, k, Math.min(a, b));
}
export function hummock(x, z) {
  const M = G.hummock, D = M.drift;
  const dx = x - M.x, dz = z - M.z;
  if (dx * dx + dz * dz > M.R * M.R) return 0;
  // its own frame: a along the wind (+ to the lee), b across
  const a = dx * WDX + dz * WDZ, b = dz * WDX - dx * WDZ;
  // the drift: a mound whose crest lies a0 along, short to windward, a long tail to the lee
  const ad = a - D.a0;
  const La = ad > 0 ? D.Ll : D.Lw;
  const dd = Math.hypot(ad / La, b / D.Wb) + D.warpA / D.Wb * vnoise(x * D.warpF + 2.3, z * D.warpF - 5.1);
  let h = D.H * (1 - sstep(0, 1, dd));
  // drift tails downwind of the pile
  for (const [bt, af, len, Ht, hw] of M.tails) {
    const t = (a - af) / len, c = Math.abs(b - bt) / hw;
    h = humMax(h, Ht * sstep(-0.1, 0.25, t) * (1 - sstep(0.3, 1, t)) * (1 - sstep(0, 1, c)), M.k);
  }
  // the slabs: one shared warp of their outlines
  const eu = M.edge[0] * vnoise(x / M.edge[1] + 7.7, z / M.edge[1] - 3.3);
  const ev = M.edge[0] * vnoise(x / M.edge[1] - 1.9, z / M.edge[1] + 8.1);
  for (const [sa, sb, rot, Lu, Lv, h0, su, sv, fs] of M.slabs) {
    const cr = Math.cos(rot * DEG), sr = Math.sin(rot * DEG);
    const ra = a - sa, rb = b - sb;
    const u = ra * cr + rb * sr + eu, v = rb * cr - ra * sr + ev;
    // (q: m inside its outline, a rectangle with rounded corners, < 0 outside; past it the face falls away at fs,
    // its brink rounded)
    const du = Math.abs(u) - Lu + M.corner, dv = Math.abs(v) - Lv + M.corner;
    const q = M.corner - Math.hypot(Math.max(du, 0), Math.max(dv, 0)) - Math.min(Math.max(du, dv), 0);
    const sh = h0 + su * u + sv * v - fs * 0.5 * (Math.sqrt(q * q + M.brink * M.brink) - q);
    h = humMax(h, sh, M.k);
  }
  // lumps in the drift
  h += M.lump[0] * vnoise(x / M.lump[1] + 1.7, z / M.lump[1] - 9.3) * sstep(0.02, 0.6, h);
  return Math.max(h, 0);
}

// a far tabular iceberg (0 off it); rw widens its edge far off like a riser's
export function mesa(x, z, rw = 0.04) {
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

// the floe lattice's coordinates: the point, warped (so no edge runs ruler-straight), in cells
export function warpQ(x, z) {
  const F = ICE.floe;
  const wx = F.warpA * vnoise(x / F.warpL + 3.1, z / F.warpL - 1.7) + F.warp2A * vnoise(x / F.warp2L - 5.2, z / F.warp2L + 2.3);
  const wz = F.warpA * vnoise(x / F.warpL - 7.4, z / F.warpL + 4.6) + F.warp2A * vnoise(x / F.warp2L + 1.9, z / F.warp2L - 6.1);
  return [(x + wx) / F.cell, (z + wz) / F.cell];
}
const featX = (ix, iy) => ix + 0.5 + ICE.floe.jit * (hash2(ix, iy) - 0.5);
const featY = (ix, iy) => iy + 0.5 + ICE.floe.jit * (hash2(ix + 913, iy - 271) - 0.5);

// the floe the point lies in: [cell x, cell y, its centre x, y] (in cells)
export function voro1(qx, qy) {
  const ix = Math.floor(qx) | 0, iy = Math.floor(qy) | 0;
  let best = 1e9, c = [0, 0, 0, 0];
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const fx = featX(ix + i, iy + j), fy = featY(ix + i, iy + j);
    const d = (qx - fx) * (qx - fx) + (qy - fy) * (qy - fy);
    if (d < best) { best = d; c = [ix + i, iy + j, fx, fy]; }
  }
  return c;
}
// the floe across the nearest edge (the nearest bisector): [cell x, cell y, centre x, y]
export function voro2(qx, qy, A) {
  let best = 1e9, c = [0, 0, 0, 0];
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    if (i === 0 && j === 0) continue;
    const cx = A[0] + i, cy = A[1] + j;
    const fx = featX(cx, cy), fy = featY(cx, cy);
    const nx = fx - A[2], ny = fy - A[3], l = Math.hypot(nx, ny);
    const e = (((fx + A[2]) * 0.5 - qx) * nx + ((fy + A[3]) * 0.5 - qy) * ny) / l;
    if (e < best) { best = e; c = [cx, cy, fx, fy]; }
  }
  return c;
}

// (teeth1) the floes across the nearest and the second-nearest bisector: [B (as voro2), C]
export function voro23(qx, qy, A) {
  let b1 = 1e9, b2 = 1e9, b3 = 1e9, c1 = [0, 0, 0, 0], c2 = [0, 0, 0, 0], c3 = [0, 0, 0, 0];
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    if (i === 0 && j === 0) continue;
    const cx = A[0] + i, cy = A[1] + j;
    const fx = featX(cx, cy), fy = featY(cx, cy);
    const nx = fx - A[2], ny = fy - A[3], l = Math.hypot(nx, ny);
    const e = (((fx + A[2]) * 0.5 - qx) * nx + ((fy + A[3]) * 0.5 - qy) * ny) / l;
    if (e < b1) { b3 = b2; c3 = c2; b2 = b1; c2 = c1; b1 = e; c1 = [cx, cy, fx, fy]; } else if (e < b2) { b3 = b2; c3 = c2; b2 = e; c2 = [cx, cy, fx, fy]; } else if (e < b3) { b3 = e; c3 = [cx, cy, fx, fy]; }
  }
  return [c1, c2, c3, b3];
}

// 0 in the pack, 1 where the ice has broken up into open sea (one sector, far off)
export function openness(x, z) {
  const r = Math.hypot(x, z) + 1e-3;
  const n = vnoise(x / 260 + 4.4, z / 260 - 2.2);
  return sstep(ICE.open.cos[0], ICE.open.cos[1], (x * OPEN[0] + z * OPEN[1]) / r + 0.08 * n) * sstep(ICE.open.r[0], ICE.open.r[1], r * (1 + 0.35 * n));
}

// a floe's surface level at the point (its freeboard and its tilt; ICE.sea where it has gone)
// C: [cell x, cell y, centre x, centre y]; q the point in cells; o the openness here
// bank (edge pass, SEA_BANK on): [|grad o| per m, the margin's jag here (m), the bank's half width (m)]: the floe
// goes down to the sea over the bank instead of at the level line h2 = 1.04 - 1.1 o
export function floeLevel(C, qx, qy, o, bank = null) {
  const cx = C[0], cy = C[1];
  const h1 = hash2(cx + 51, cy - 13), h2 = hash2(cx - 23, cy + 71), h3 = hash2(cx + 7, cy + 19), h4 = hash2(cx - 3, cy - 41);
  const cell = ICE.floe.cell;
  let L = ICE.level[0] + (ICE.level[1] - ICE.level[0]) * h1 + ICE.tilt * cell * ((h3 * 2 - 1) * (qx - C[2]) + (h4 * 2 - 1) * (qy - C[3]));
  if (h2 < ICE.pThin) L = ICE.thin;
  if (bank) {
    // (none where the openness is 0, in the pack: faded in over its first 0.02, so nothing jumps there)
    // bank[3]: (edge2) the slump here, 0..max: the ice sags toward the bank over the shelf inland of it
    const m = (h2 - 1.04 + o * 1.1) / Math.max(bank[0] * 1.1, 1e-4) + bank[1];
    const of = sstep(0, 0.02, o);
    L -= L * bank[3] * sstep(-bank[2] - ICE.seaBank.slump.shelf, -bank[2] * 0.3, m) * of;
    L += (ICE.sea - L) * sstep(-bank[2], bank[2], m) * of;
  } else if (h2 > 1.04 - o * 1.1) L = ICE.sea;
  return L;
}
// (edge pass) the sea bank: on for the third-person walk (world.js), off for the look test and first person
export const SEA_BANK = { on: false };
// (calm1) a rafted edge in the walk: its brink wanders, its rise dies down and is drifted over in stretches
// (ICE.raftWalk); on for the walk in both views (world.js), off for the look test and for the placements
export const RAFT_WALK = { on: false };
// (calm1) a 1D value noise along an edge, -1..1 (two hashes, not vnoise's four), the same in tsl-material.js noise1
export function noise1(x, seed) {
  const i = Math.floor(x), f = x - i, ii = i | 0, u = f * f * (3 - 2 * f);
  return (hash2(ii, seed) + (hash2(ii + 1, seed) - hash2(ii, seed)) * u) * 2 - 1;
}
// the margin's jag (m) and its slope, at (x, z): two crossed waves (the long wander) and one value noise (the
// broken run), params.js ICE.seaBank.jag
export function seaJag(x, z) {
  const J = ICE.seaBank.jag;
  let j = 0, jx = 0, jz = 0;
  for (const [ax, az, ph, A] of J.waves) { const a = x * ax + z * az + ph, c = Math.cos(a); j += A * Math.sin(a); jx += A * c * ax; jz += A * c * az; }
  const n = vnoiseD(x / J.noise[0] + 17.3, z / J.noise[0] - 9.1);
  return [j + J.noise[1] * n[0], jx + J.noise[1] * n[1] / J.noise[0], jz + J.noise[1] * n[2] / J.noise[0]];
}
// (edge2) the slump along the margin at (x, z), 0..ICE.seaBank.slump.max
export function seaSlump(x, z) {
  const S = ICE.seaBank.slump;
  const a = x * S.k1[0] + z * S.k1[1] + S.ph + 0.9 * Math.sin(x * S.k2[0] + z * S.k2[1]);
  return S.max * sstep(0.15, 0.85, 0.5 + 0.5 * Math.sin(a));
}
// the openness's slope (m^-1) at (x, z), in closed form (openness above): [|grad|, gx, gz]
const sstD = (a, b, x) => { const t = (x - a) / (b - a); return t <= 0 || t >= 1 ? 0 : 6 * t * (1 - t) / (b - a); };
export function openGrad(x, z) {
  const r = Math.hypot(x, z) + 1e-3;
  const N = vnoiseD(x / 260 + 4.4, z / 260 - 2.2), n = N[0], nx = N[1] / 260, nz = N[2] / 260;
  const dp = (x * OPEN[0] + z * OPEN[1]) / r;
  const c = dp + 0.08 * n, rho = r * (1 + 0.35 * n);
  const cx = (OPEN[0] - dp * x / r) / r + 0.08 * nx, cz = (OPEN[1] - dp * z / r) / r + 0.08 * nz;
  const rx = (x / r) * (1 + 0.35 * n) + r * 0.35 * nx, rz = (z / r) * (1 + 0.35 * n) + r * 0.35 * nz;
  const S1 = sstep(ICE.open.cos[0], ICE.open.cos[1], c), S2 = sstep(ICE.open.r[0], ICE.open.r[1], rho);
  const d1 = sstD(ICE.open.cos[0], ICE.open.cos[1], c), d2 = sstD(ICE.open.r[0], ICE.open.r[1], rho);
  const gx = d1 * cx * S2 + S1 * d2 * rx, gz = d1 * cz * S2 + S1 * d2 * rz;
  return [Math.hypot(gx, gz), gx, gz];
}

const fract = (x) => x - Math.floor(x);
const WIND = [Math.cos(ICE.windDeg * DEG), Math.sin(ICE.windDeg * DEG)];
// (round seven) 0 near where the visitor stands (within ICE.ridgeClear[0] m of the line between the two
// poses), 1 beyond ICE.ridgeClear[1]: no pressure ridge in the foreground
export function ridgeClear(x, z) {
  const ax = POSES.ledge.x, az = POSES.ledge.z, vx = POSES.stand.x - ax, vz = POSES.stand.z - az;
  const t = Math.min(Math.max(((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz), 0), 1);
  return sstep(ICE.ridgeClear[0], ICE.ridgeClear[1], Math.hypot(x - ax - vx * t, z - az - vz * t));
}
// (round eight) the ridges' sails grow out in the middle distance (1 near, 1.7 beyond about 110 m)
export function ridgeGrow(x, z) { return 1 + 0.7 * sstep(45, 110, Math.hypot(x, z)); }
// (round six) a smooth maximum: max(a, b) with the crease rounded over k (where a pile's blocks meet
// each other or the snow, a crease narrower than the mesh's cells drew a saw along it)
export function smax(a, b, k) {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.max(a, b) + h * h * k * 0.25;
}

// a 1D run of blocks along x (cells of 1), -1..1, each a value; it turns to the next over a share k of
// a cell (k small: a broken notch; large: a soft wander)
function blocks1(x, k, s) {
  const i = Math.floor(x), f = x - i, ii = i | 0;
  const u = sstep(0.5 - k, 0.5 + k, f);
  return (hash2(ii, s) + (hash2(ii + 1, s) - hash2(ii, s)) * u) * 2 - 1;
}

// The edge between floes A and B: [d (m, signed across the edge: negative on the lesser floe's side,
// with the edge's wander and broken notches), s (m along it), kind (0 plain step, 1 open lead,
// 2 refrozen lead, 3 pressure ridge, 4 rafted), hq (0..1, the edge's own number)].
// tw: the width (m) over which a notch turns (the shaders widen it with distance)
export function edgeInfo(A, B, qx, qy, tw) {
  const less = A[0] < B[0] || (A[0] === B[0] && A[1] < B[1]);
  const P = less ? A : B, Q = less ? B : A;
  const ax = P[0], ay = P[1], bx = Q[0], by = Q[1];
  const hp = hash2((ax + bx) * 7 + 3, (ay + by) * 13 + ((ax - bx) * (ax - bx) + (ay - by) * (ay - by)) * 31);
  const hq = hash2((ax + bx) * 5 - 11, (ay + by) * 3 + 17);
  let nx = Q[2] - P[2], ny = Q[3] - P[3];
  const l = Math.hypot(nx, ny); nx /= l; ny /= l;
  const mx = (P[2] + Q[2]) * 0.5, my = (P[3] + Q[3]) * 0.5;
  const cell = ICE.floe.cell;
  const d = ((qx - mx) * nx + (qy - my) * ny) * cell;
  const s = ((qx - mx) * -ny + (qy - my) * nx) * cell;
  const k = Math.min(Math.max(tw / 0.9, 0.04), 0.5);
  const rag = ICE.rag[0] * vnoise(s / 1.3 + hq * 37, 2.3) + ICE.rag[1] * blocks1(s / 0.9 + hq * 91, k, 77);
  // the kind: chains along the level lines of two slow noises at the edge's middle (m), and a few strays
  const I = ICE, wx = mx * cell, wz = my * cell;
  const nL = vnoise(wx / I.leadLine[0] + I.leadLine[1], wz / I.leadLine[0] + I.leadLine[2]);
  const nR = vnoise(wx / I.ridgeLine[0] + I.ridgeLine[1], wz / I.ridgeLine[0] + I.ridgeLine[2]);
  let kind = hp < I.pRaft ? 4 : 0;
  if (Math.abs(nR - I.ridgeAt) < I.ridgeBand || hp > 1 - I.pRidge) kind = 3;
  if (Math.abs(nR) < I.refBand) kind = 2;
  // (just outside a lead's line, where the lead has closed again, the plates are rafted)
  if (Math.abs(nL) < I.leadBand * 1.7 && kind === 0) kind = 4;
  if (Math.abs(nL) < I.leadBand || hp > 1 - I.pLead) kind = 1;
  // a lead is widest along the middle of its line (hq is replaced by how near: 1 on the line)
  const hq2 = kind === 1 ? Math.max(1 - Math.abs(nL) / I.leadBand, 0.15 * hq) : hq;
  return [d + rag, s, kind, hq2, less ? 1 : 0];
}

// (teeth1) is the edge between floes X and Y an open lead (edgeInfo's kind 1; the same either way round)
export function isLeadEdge(X, Y) {
  const ax = X[0], ay = X[1], bx = Y[0], by = Y[1], I = ICE, cell = ICE.floe.cell;
  const hp = hash2((ax + bx) * 7 + 3, (ay + by) * 13 + ((ax - bx) * (ax - bx) + (ay - by) * (ay - by)) * 31);
  const wx = (X[2] + Y[2]) * 0.5 * cell, wz = (X[3] + Y[3]) * 0.5 * cell;
  const nL = vnoise(wx / I.leadLine[0] + I.leadLine[1], wz / I.leadLine[0] + I.leadLine[2]);
  return Math.abs(nL) < I.leadBand || hp > 1 - I.pLead;
}
// (teeth2) which edges about each floe are open leads, for the shaders (a texture: they had tested two edges a pixel,
// a value noise each): N x N floes about floe 0, RGBA bytes, bit (dy + 2) * 5 + (dx + 2) set when the edge to the floe
// (dx, dy) away (within two) is a lead (isLeadEdge, so exactly height.js's)
export function leadMasks(N) {
  const h = N >> 1, M = N + 4, F = new Float64Array(M * M * 2);
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) { const cx = i - h - 2, cy = j - h - 2; F[(j * M + i) * 2] = featX(cx, cy); F[(j * M + i) * 2 + 1] = featY(cx, cy); }
  const cellOf = (i, j) => [i - h - 2, j - h - 2, F[(j * M + i) * 2], F[(j * M + i) * 2 + 1]];
  // (each pair once: the half of the 5 x 5 after the floe, set on both floes)
  const bm = new Uint32Array(M * M);
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
    const X = cellOf(i, j);
    for (let dy = 0; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      if (dy === 0 && dx <= 0) continue;
      const i2 = i + dx, j2 = j + dy;
      if (i2 < 0 || i2 >= M || j2 >= M) continue;
      if (isLeadEdge(X, cellOf(i2, j2))) { bm[j * M + i] |= 1 << ((dy + 2) * 5 + dx + 2); bm[j2 * M + i2] |= 1 << ((2 - dy) * 5 + 2 - dx); }
    }
  }
  const bits = new Uint32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) bits[j * N + i] = bm[(j + 2) * M + i + 2];
  const data = new Uint8Array(N * N * 4);
  for (let k = 0; k < N * N; k++) { const m = bits[k]; data[k * 4] = m & 255; data[k * 4 + 1] = (m >>> 8) & 255; data[k * 4 + 2] = (m >>> 16) & 255; data[k * 4 + 3] = (m >>> 24) & 255; }
  return data;
}
// (teeth1) an open lead's shape with its bank (the walk in third person) on the floe level Ls at u m from its line:
// [height, metres into its water from its edge (0 out of it), where its bank ends (m from the line), wet bank 0/1]
export function leadShape(Ls, u, s, hq, rw, bank) {
  const I = ICE, LBk = I.leadBank;
  const w = I.lead[0] + (I.lead[1] - I.lead[0]) * hq * hq * (0.35 + 0.65 * sstep(-0.5, 0.6, vnoise(s / 19 + hq * 13, 5.5)));
  const inner = 1 - sstep(w - rw, w + rw, u);
  const rimW = I.rim * (0.5 + 0.5 * vnoise(s / 3.1 + hq * 5, 8.8));
  const bw = LBk.w * bank[2] / I.seaBank.w;
  const jag = LBk.jag[0][0] * noise1(s / LBk.jag[0][1] + hq * 11, 73);
  const le = w + rimW + bw + jag;
  const rimIn = 1 - sstep(w + rimW * 0.5, le, u);
  let h = Ls + (I.newIce - Ls) * rimIn;
  h = h + (I.sea - h) * inner;
  h = Math.min(h, Math.max(Ls, I.newIce));
  return [h, Math.max(w - u, 0), le, rimIn >= LBk.wet[0] + jag * LBk.wet[1] ? 1 : 0];
}
// (teeth1) the open leads among the other two edges at the corner of floes A, B (the nearest edge) and C (the next):
// for each, [u: m from its line, or from the corner past which it does not run; s; hq]. Only the nearest edge was
// shaped, so where a lead met a ridge at a corner the water stopped at a line through the floe and the ridge's sail
// stood up out of it: the grid drew the step as black saw teeth. null when neither is a lead within reach
// the furthest a lead's shape reaches from its line (m), at its widest
const leadReach = (bz) => ICE.lead[1] + ICE.rim + ICE.leadBank.w * bz / ICE.seaBank.w + ICE.leadBank.jag[0][0] + ICE.leadJoin.fade + 0.1;
export function cornerLeads(A, B, C, qx, qy, tw, bank) {
  const l1 = isLeadEdge(A, C), l2 = isLeadEdge(B, C);
  if (!l1 && !l2) return null;
  // the corner: the floes' three centres' circumcentre (relative to A's)
  const bx = B[2] - A[2], by = B[3] - A[3], cx = C[2] - A[2], cy = C[3] - A[3];
  const D = 2 * (bx * cy - by * cx);
  if (Math.abs(D) < 1e-6) return null;
  const b2 = bx * bx + by * by, c2 = cx * cx + cy * cy;
  const vx = A[2] + (cy * b2 - by * c2) / D, vy = A[3] + (bx * c2 - cx * b2) / D;
  // (teeth2: the reach from the lead's own number, its widest at hq; past it the shape is the floe's: lead[1] reached as
  // far for every lead)
  const reach0 = ICE.lead[0] + ICE.rim + ICE.leadBank.w * bank[2] / ICE.seaBank.w + ICE.leadBank.jag[0][0] + ICE.leadJoin.fade + 0.1;
  const out = [];
  const one = (X, Y, Z, k) => {
    const E = edgeInfo(X, Y, qx, qy, tw);
    // (the edge runs from the corner away from the third floe: past the corner its water ends round)
    let tx = -(Y[3] - X[3]), ty = Y[2] - X[2];
    const tl = Math.hypot(tx, ty); tx /= tl; ty /= tl;
    if (tx * (X[2] - Z[2]) + ty * (X[3] - Z[3]) < 0) { tx = -tx; ty = -ty; }
    const past = Math.max(-((qx - vx) * tx + (qy - vy) * ty) * ICE.floe.cell, 0) * ICE.leadJoin.cap;
    const u = Math.hypot(E[0], past);
    if (u < reach0 + (ICE.lead[1] - ICE.lead[0]) * E[3] * E[3]) out.push([u, E[1], E[3], k]);
  };
  if (l1) one(A, C, B, 0);
  if (l2) one(B, C, A, 1);
  return out.length ? out : null;
}

// The ice: [height, water level here, ridge (0..1, on a ridge's blocks; under water, metres from the
// ice's edge), thin (0..1: 1 new ice, about
// 0.8 refrozen, 0.6 a thin floe, 0 thick)]. A, B the two floes (voro1, voro2), E their edge (edgeInfo),
// rw the width of a step (the shaders widen it with distance), tw the width over which a ridge's
// blocks turn one into the next.
// xl: (teeth1) cornerLeads' open leads at this corner, or null
export function iceGround(x, z, qx, qy, A, B, E, rw, tw, nb = 1, xl = null) {
  const I = ICE;
  const o = openness(x, z);
  const less = E[4] === 1;
  // (edge pass) the sea bank, where the openness is not flat (in the pack and out on the open sea it is)
  const bank = SEA_BANK.on ? (o > 0 ? [openGrad(x, z)[0], seaJag(x, z)[0], ICE.seaBank.w, seaSlump(x, z)] : [0, 0, ICE.seaBank.w, 0]) : null;
  const LA = floeLevel(less ? A : B, qx, qy, o, bank), LB = floeLevel(less ? B : A, qx, qy, o, bank);
  const d = E[0], s = E[1], kind = E[2], hq = E[3], u = Math.abs(d);
  // (round seven: a ridge faded out near the visitor ends in a drifted joint)
  let jw = kind === 0 ? Math.max(rw, I.joint) : kind === 3 ? Math.max(rw, I.joint * (1 - ridgeClear(x, z))) : rw;
  // (edge2, the sea bank) an edge against a floe gone to the sea steps down over the joint's width at least (a ridge's
  // or a rafted plate's edge stepped down to the water within a few centimetres: a cut the grid drew as a dark
  // stair-stepped line)
  if (bank && Math.min(LA, LB) < 0) jw = Math.max(jw, I.joint);
  const side = sstep(-jw, jw, d);
  const Ls = LA + (LB - LA) * side;
  let h = Ls, ridge = 0, leadEnd = -1, wetL = 0;
  // (teeth1) the corner's other open leads, on this floe level, and how far the other edges' relief is let up beside them
  const XS = [];
  let fadeX = 1;
  if (xl && bank) for (const [uE, sE, hqE] of xl) {
    const r = leadShape(Ls, uE, sE, hqE, rw, bank);
    XS.push([uE, ...r]);
    fadeX = Math.min(fadeX, sstep(r[2], r[2] + I.leadJoin.fade, uE));
  }
  if (kind === 1 || kind === 2) {
    // a lead: open water with a rim of new ice, or refrozen; narrowing and widening along its length
    const lead = kind === 1;
    const W0 = lead ? I.lead : I.ref;
    const w = W0[0] + (W0[1] - W0[0]) * hq * hq * (0.35 + 0.65 * sstep(-0.5, 0.6, vnoise(s / 19 + hq * 13, 5.5)));
    const inner = 1 - sstep(w - rw, w + rw, u);
    const rimW = lead ? I.rim * (0.5 + 0.5 * vnoise(s / 3.1 + hq * 5, 8.8)) : 0;
    let rimIn = 1 - sstep(w + rimW - rw, w + rimW + rw, u);
    if (lead && bank) {
      // (calm1) a bank the mesh can carry, in third person: from the rim's middle up to the floe over leadBank.w (as wide
      // as the sea bank is, bank[2] / seaBank.w of it), its brink wandering and frayed along the lead; never into the water
      const LBk = I.leadBank, bw = LBk.w * bank[2] / I.seaBank.w;
      const jag = LBk.jag[0][0] * noise1(s / LBk.jag[0][1] + hq * 11, 73);
      rimIn = 1 - sstep(w + rimW * 0.5, w + rimW + bw + jag, u);
      leadEnd = w + rimW + bw + jag;
      // (its lower part wet, dark glassy ice below a brink that wanders with the bank's own: thin as a refrozen lead's)
      wetL = rimIn >= LBk.wet[0] + jag * LBk.wet[1] ? 1 : 0;
    }
    h = Ls + (I.newIce - Ls) * rimIn;
    h = h + ((lead ? I.sea : I.refrozen) - h) * inner;
    h = Math.min(h, Math.max(Ls, I.newIce));
    ridge = lead ? Math.max(w - u, 0) : 0;
  } else if (kind === 3) {
    // a pressure ridge: a low sail of broken slabs and plates over the edge, drifted over
    const cf = ridgeClear(x, z);
    // (round eight: the sail grows out in the middle distance, so the ridges there are not small)
    const H = (I.ridgeH[0] + (I.ridgeH[1] - I.ridgeH[0]) * hq) * (0.5 + 0.5 * sstep(-0.6, 0.6, vnoise(s / 13 + hq * 7, 9.1))) * cf * ridgeGrow(x, z) * fadeX;
    const wr = H * I.ridgeW + 0.6;
    const env = H * Math.pow(Math.max(1 - u / wr, 0), 0.85);
    if (env > 0) {
      // (round seven) slabs and plates, not pillows: two lattices of them at their own headings and
      // sizes (the highest wins), each laid in staggered courses whose plates have their own length.
      // A plate is long along its course and thin across it, its top a plane tilted its own way: a steep
      // tilt across makes a plate on edge or leaning, a ramp up to a broken crest and a drop to the next.
      // No rounding. The drift (below) buries most of each plate, so only crests and a few faces show
      // (the plates lean less where the pile is low: at its foot and where it ends, a full tilt drew spikes)
      // (round nine: where the ridge ends by the visitor its plates lie low and drifted, a few edges
      // showing; round eight stood them on edge there and they drew tent-like spikes)
      const tk = env / (env + 0.35) * (1 - 0.5 * (1 - cf));
      const lat = (sc, rot, s0) => {
        const cr = Math.cos(rot), sr = Math.sin(rot);
        const bu0 = (s * cr - d * sr) / (I.block[0] * sc), bv = (s * sr + d * cr) / (I.block[1] * sc);
        const fv = Math.floor(bv);
        const row = (j) => {
          const rj = (fv | 0) + j + s0;
          // (one hash a course and one a plate; the other numbers are taken from it, fract(h * k))
          const hr = hash2(rj + 41, 17), rs = 0.6 + 0.8 * hr;
          const bu = bu0 / rs + 7 * fract(hr * 53);
          const fu = Math.floor(bu);
          const lv = bv - fv - j;
          const top = (i) => {
            const ci = (fu | 0) + i;
            const b1 = hash2(ci + 3, rj - 7), b2 = fract(b1 * 37), b3 = fract(b1 * 91);
            const lu = bu - fu - i;
            return env * (0.22 + 0.95 * b1 * b1) + ((b2 * 2 - 1) * I.blockTilt[0] * lu * I.block[0] * sc * rs
              + (b3 * 2 - 1) * I.blockTilt[1] * lv * I.block[1] * sc) * tk;
          };
          // (a plate turns into the next over tw, or wider where the step between them is tall: never
          // steeper than I.blockSlope, up to a fifth of the plate)
          const t0 = top(0), t1 = top(1);
          const bs = I.block[0] * sc * rs;
          const ku = Math.min(Math.max(tw / bs, Math.min(Math.abs(t1 - t0) / I.blockSlope / bs, 0.22), 0.03), 0.5);
          return t0 + (t1 - t0) * sstep(0.5 - ku, 0.5 + ku, bu - fu);
        };
        const r0 = row(0), r1 = row(1);
        const bsv = I.block[1] * sc;
        const kv = Math.min(Math.max(tw / bsv, Math.min(Math.abs(r1 - r0) / I.blockSlope / bsv, 0.22), 0.03), 0.5);
        return r0 + (r1 - r0) * sstep(0.5 - kv, 0.5 + kv, bv - fv);
      };
      const kc = Math.max(Math.min(tw * 1.5, env * 0.5, 0.4), 1e-3);   // (to nothing at the pile's foot)
      let bt = Math.max(smax(lat(1, 0.18, 0), lat(0.6, -0.55, 911) * 0.9, kc), 0) * sstep(0, 0.25, env);
      // the drift: snow ramps up the windward side to near the crest and fills the gaps; on the lee it
      // falls off round. (round seven) Its wander: two sines along and across the ridge
      const less = E[4] === 1, Pc = less ? A : B, Qc = less ? B : A;
      const nx = Qc[2] - Pc[2], ny = Qc[3] - Pc[3], nl = Math.hypot(nx, ny);
      const dw = (nx * WIND[0] + ny * WIND[1]) / nl;
      const ue = d * dw < 0 ? u / (wr * (1 + I.ridgeRamp * Math.abs(dw))) : u / wr;
      const envS = H * Math.max(1 - ue * ue, 0);
      const fill = envS * (I.ridgeFill[0] + I.ridgeFill[1] * (0.6 * Math.sin(s * 0.43 + hq * 11) + 0.4 * Math.sin(s * 1.37 + d * 0.9 + hq * 5))) * (1.25 - 0.25 * cf);
      // (far off, where plates would turn over more than about half their size, the pile is drawn as its
      // drift and a little more: single plates drew needles there. Round eight: its crest broken along its
      // length in blocks a couple of metres long, each leaning, so the far skyline is jagged, not a hump)
      const jb = s / 2.3 + hq * 17, ji = Math.floor(jb), jf = jb - ji;
      const jag = 0.45 + 0.9 * hash2(ji | 0, 23) * (0.55 + 0.45 * (1 - jf));
      bt = bt + (fill * 1.25 * jag - bt) * sstep(0.25, 0.7, tw);
      // (nb < 1: the ground grid under the ridge mesh carries only the drift)
      bt *= nb;
      ridge = sstep(0.0, 0.08, bt - fill);
      h = Ls + smax(bt, fill, kc);
    }
  } else if (kind === 4) {
    // a rafted edge: one plate (O) reaches over the other by o metres, rising toward its broken edge
    const oA = hq < 0.5;                      // the overriding plate is the lesser floe's
    const dO = oA ? -d : d;                   // into the overriding plate (> 0), into the other (< 0)
    const LO = oA ? LA : LB, LU = oA ? LB : LA;
    let ov = I.raft[0] + (I.raft[1] - I.raft[0]) * hash2(Math.floor(hq * 4096) | 0, 5) * (0.55 + 0.45 * (RAFT_WALK.on ? noise1(s / 7 + hq * 3, 19) : vnoise(s / 7 + hq * 3, 1.9)));
    let rb = I.raftRise[0] + (I.raftRise[1] - I.raftRise[0]) * hq * hq;
    let bw = 0;
    if (RAFT_WALK.on) {
      // (calm1) the brink wanders; the rise dies down in stretches; a drift ramp lies against the face in others
      const R = I.raftWalk;
      // (two octaves: the long wander and a fray of notches)
      const nW = noise1(s / R.wl + hq * 31, 47), nF = noise1(s / R.frayL + hq * 17, 53);
      // (one noise for the low stretches and the drifted ones: they never meet)
      const nL = noise1(s / R.len + hq * 23, 61);
      // (the rise's stretches fade out over fadeTop m onto the plate that rides over: past it, its own ramp as before)
      rb *= 1 + ((R.lo + (1 - R.lo) * sstep(-0.6, -0.25, nL)) * (1 - R.vary + R.vary * nF) - 1) * (1 - sstep(R.fadeTop[0], R.fadeTop[1], dO));
      // (the face's own slope wanders too: crisp in places, broken down to a short slope in others)
      ov += R.wander * nW + R.fray * nF;
      bw = R.bury * sstep(0.15, 0.5, nL) + R.slope * (0.5 + 0.5 * nW);
    }
    const top = LO + rb * (1 - sstep(0, 4.5, Math.max(dO, 0)));
    const on = sstep(-ov - rw - bw, -ov + rw, dO);
    h = LU + (Math.max(top, LU + 0.05) - LU) * on;
    if (LO < 0 || LU < 0) h = Ls;           // no rafting against open water
  }
  // (teeth1) beside the corner's other open leads: a refrozen lead's or a rafted plate's relief let down to the floe's
  // level, then the leads cut into it (the lowest wins); the ridge's sail came down with fadeX above
  let wonX = false;
  if (XS.length) {
    if ((kind === 2 || kind === 4) && fadeX < 1) h = Ls + (h - Ls) * fadeX;
    // (an open lead's own shape is a cut into Ls too: the lowest cut wins; any other edge keeps its relief, let down
    // above, over the lowest cut)
    const h0 = h;
    let rX = 0, cut = 0;
    for (const [uE, hE, rE, leE, wetE] of XS) {
      rX = Math.max(rX, rE);
      const c = Math.min(hE - Ls, 0);
      if (kind === 1 ? hE < h0 : c < 0) { wonX = true; if (wetE) wetL = 1; }
      cut = Math.min(cut, c);
    }
    if (kind === 1) { h = Math.min(h, Ls + cut); ridge = Math.max(ridge, rX); } else { h += cut; if (wonX) ridge = rX; }
  }
  // (walk 2) under the hummock the floes' own relief (their steps, a lead's trench) is buried: the ice
  // under it is one level within its first 15 cm (before the floe's hummocks and drifts, which lie on it)
  const hm = HUMMOCK_ON.on ? hummock(x, z) : ledge(x, z);
  if (HUMMOCK_ON.on) h += (0.3 - h) * sstep(0, 0.15, hm);
  // hummocks and drifts on a floe (not on new or refrozen ice, not on the sea)
  const mr = I.microA[0] * vnoise(x * I.microF[0] - 3.7, z * I.microF[0] + 5.1) + I.microA[1] * vnoise(x * I.microF[1] + 7.7, z * I.microF[1] - 1.3);
  h += mr * sstep(0.08, 0.15, h);
  // melt pools: on some thick floes, in their low places, away from the edges
  const own = d < 0 ? (less ? A : B) : (less ? B : A);
  const Lown = d < 0 ? LA : LB;
  let W = 0;
  if (hash2(own[0] - 77, own[1] + 33) < I.pPool && Lown > 0.12 && kind !== 3 && u > 2.5) W = Lown - I.pool;
  // (calm1, a lead's bank in third person) a melt pool by a lead begins past the bank, its level sinking toward its
  // inner end so its shore follows the ice's own relief: it had begun at a hard line 2.5 m from the lead, where its
  // water stood over the bank's face and the grid drew the jump as saw teeth
  if (leadEnd >= 0 && W !== 0) {
    const uA = Math.max(2.5, leadEnd + 0.3);
    W = u > uA ? W - 0.15 * (1 - sstep(uA, uA + 1.5, u)) : 0;
  }
  // (teeth1) and so by the corner's other open leads
  for (const [uE, , , leE] of XS) if (W !== 0) {
    const uA = Math.max(2.5, leE + 0.3);
    W = uE > uA ? W - 0.15 * (1 - sstep(uA, uA + 1.5, uE)) : 0;
  }
  const lg = hm + mesa(x, z, rw);
  h += lg;
  if (lg > 0.02) W = -1e4;
  // (under water, the third value is how far into the water the point lies from the ice's edge)
  if (h < 0 && kind !== 1 && !wonX) ridge = u;
  // thin: 1 new ice, 0.8 refrozen, 0.6 a thin floe, 0 a thick one
  let thin = h < I.newIce + 0.006 ? 1 : h < I.refrozen + 0.01 ? 0.8 : h < I.thin + 0.03 ? 0.6 : 0;
  if (wetL && thin < 0.9) thin = 0.8;
  return [h, W, ridge, thin];
}

// (round eight) the distance to a polyline pts: [signed distance (m, positive to the right of the line's
// direction seen from above with x forward and z right... the sign of e x p), s (m along it)]
export function polyline(pts, x, z) {
  let best = 1e18, sd = 0, sb = 0, acc = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const ax = pts[i][0], az = pts[i][1], ex = pts[i + 1][0] - ax, ez = pts[i + 1][1] - az;
    const L = Math.hypot(ex, ez);
    const t = Math.min(Math.max(((x - ax) * ex + (z - az) * ez) / (L * L), 0), 1);
    const px = x - ax - ex * t, pz = z - az - ez * t, dd = px * px + pz * pz;
    if (dd < best) { best = dd; sd = (ex * (z - az) - ez * (x - ax)) < 0 ? -1 : 1; sb = acc + t * L; }
    acc += L;
  }
  return [Math.sqrt(best) * sd, sb];
}
// a fragment of ice half drifted in, for the cell (ci, cj): its height at (x, z) (0 off it)
function fragAt(x, z, ci, cj) {
  const F = FORE.frag;
  const h1 = hash2(ci + 313, cj - 71);
  if (h1 > F.p) return 0;
  const h2 = hash2(ci - 17, cj + 29), h3 = hash2(ci + 5, cj + 433), h4 = fract(h2 * 67), h5 = fract(h3 * 41);
  const cx = (ci + 0.25 + 0.5 * h2) * F.cell, cz = (cj + 0.25 + 0.5 * h3) * F.cell;
  const rc = Math.hypot(cx, cz);
  if (rc < F.r[0] || rc > F.r[1] || cx < 2) return 0;
  if (Math.abs(polyline(FORE.seam.pts, cx, cz)[0]) < 1.8) return 0;
  const a = F.size[0] + (F.size[1] - F.size[0]) * h4, b = a * (0.5 + 0.4 * h5), H = F.h[0] + (F.h[1] - F.h[0]) * (h1 / F.p);
  const th = h4 * 6.2832, c = Math.cos(th), s = Math.sin(th);
  const lx = x - cx, lz = z - cz, lu = lx * c + lz * s, lv = -lx * s + lz * c;
  const e = Math.max(Math.abs(lu) / a, Math.abs(lv) / b) + 0.18 * (lu * lu / (a * a) + lv * lv / (b * b));
  const blk = (H + 0.35 * H * (lu / a) * (h5 * 2 - 1)) * (1 - sstep(0.8, 1.05, e));
  // half drifted in: a collar of snow about it, and a tail in its lee
  const al = lx * WIND[0] + lz * WIND[1], ac = -lx * WIND[1] + lz * WIND[0];
  const col = H * 0.75 * Math.exp(-Math.max(e - 1, 0) * a / 0.14);   // (round nine: mostly buried)
  const tail = H * 0.55 * Math.exp(-Math.max(al, 0) / (0.45 + 2 * a)) * sstep(-a, 0, al) * Math.exp(-(ac * ac) / (b * b * 1.6));
  return Math.max(blk, col, tail);
}
// (round eight) the near ground's own relief, added to the ice (FORE): the rafted lip (round nine: short,
// low and off to the left) and the fragments. rw: a step's width
export function fore(x, z, rw = 0.04) {
  const r = Math.hypot(x, z);
  if (r > FORE.r) return 0;
  const P = FORE.lip;
  const ex = P.b[0] - P.a[0], ez = P.b[1] - P.a[1], L = Math.hypot(ex, ez), tx = ex / L, tz = ez / L;
  const s = (x - P.a[0]) * tx + (z - P.a[1]) * tz;
  // (d > 0: the far plate, ridden up; its edge wanders and is broken in short straight pieces)
  let d = (x - P.a[0]) * tz - (z - P.a[1]) * tx;
  let h = 0;
  if (d > -1.6 && d < 12 && s > -0.6 && s < L + 0.6) {
    d += P.wander * vnoise(s / 5 + 3.3, 7.7) + 0.06 * blocks1(s / 0.55 + 17, 0.08, 31);
    const env = sstep(-0.5, 2.5, s) * sstep(L + 0.5, L - 3, s);
    const rise = (P.rise[0] + (P.rise[1] - P.rise[0]) * (0.5 + 0.5 * vnoise(s / 4.5 + 1.1, 2.9))) * env;
    // (round nine) mostly drifted over: in stretches a ramp of drift up to bury m wide covers the face
    const bur = sstep(-0.35, 0.35, vnoise(s / 3.3 + 8.1, 4.4));
    const on = sstep(-rw - P.bury * bur, rw, d);
    const top = rise * (1 - sstep(0, P.back, d));
    const tail = rise * 0.75 * Math.exp(-Math.max(d - 0.4, 0) / P.tail) * (0.65 + 0.35 * vnoise(s / 2.1 + 5.5, d / 1.3)) * sstep(0, 0.5, d) * (1 - sstep(9, 11.5, d));
    h = on * Math.max(top, tail);
  }
  const F = FORE.frag;
  const ci = Math.floor(x / F.cell) | 0, cj = Math.floor(z / F.cell) | 0;
  h = Math.max(h, fragAt(x, z, ci, cj));
  return h;
}

// The ground: [height, water level here (-1e4 where none can lie), ridge, thin]. rw: a step's width.
export function ground(x, z, wl = 0, rw = 0.04, tw = 0.03) {
  const [qx, qy] = warpQ(x, z);
  const A = voro1(qx, qy);
  let B, xl = null;
  if (SEA_BANK.on) {
    // (teeth1) the corner's other open leads (the bank's half width as iceGround takes it here)
    const BC = voro23(qx, qy, A); B = BC[0];
    const bz = [0, 0, ICE.seaBank.w];
    xl = cornerLeads(A, B, BC[1], qx, qy, tw, bz);
    // (teeth3) and by the floe after that: with one of them alone, a lead's water stopped at a wall where the two changed
    // places (the second and the third nearest bisector), and the grid drew the wall as saw teeth. Of each of the two
    // lines (from A, from B) the nearer lead is kept, whichever floe it is with, so nothing changes where they swap
    // (that floe lies past its own bisector: where the bisector is out of a lead's reach, so is every edge of the floe)
    const x4 = BC[3] * ICE.floe.cell < leadReach(bz[2]) ? cornerLeads(A, B, BC[2], qx, qy, tw, bz) : null;
    if (x4) { if (!xl) xl = x4; else for (const X of x4) { const i = xl.findIndex((Y) => Y[3] === X[3]); if (i < 0) xl.push(X); else if (X[0] < xl[i][0]) xl[i] = X; } }
  } else B = voro2(qx, qy, A);
  const E = edgeInfo(A, B, qx, qy, tw);
  const g = iceGround(x, z, qx, qy, A, B, E, rw, tw, 1, xl);
  // (round eight) the near ground's own relief, on the floe only
  g[0] += fore(x, z, rw) * sstep(0.08, 0.15, g[0]) * (g[1] < -100 ? 0 : 1);
  return g;
}
export const height = (x, z) => ground(x, z)[0];
// what a walker stands on: ice or the water's surface
export const surface = (x, z) => { const g = ground(x, z); return Math.max(g[0], g[1]); };
// the nearest floe edge: [distance (m), kind] (for the sparks, which break out at open water and cracks)
export function edgeAt(x, z) {
  const [qx, qy] = warpQ(x, z);
  const A = voro1(qx, qy), B = voro2(qx, qy, A);
  const E = edgeInfo(A, B, qx, qy, 0.03);
  return [Math.abs(E[0]), E[2]];
}

// The river of the light under the ice: a band that winds from the wall toward the standing point and
// past it. R: { o: [x, z] a point on its centre line, d: [x, z] unit direction toward the wall, amp, wl,
// ph, w0 (half width at o), grow (m over which the width doubles toward the wall) }. Returns 0..1.
export function river(x, z, R) {
  const px = x - R.o[0], pz = z - R.o[1];
  const a = px * R.d[0] + pz * R.d[1];
  const lat = -px * R.d[1] + pz * R.d[0];
  const c = R.amp * Math.sin(a / R.wl + R.ph) + R.amp * 0.4 * Math.sin(a / (R.wl * 0.37) + 1.3);
  const w = R.w0 * (1 + Math.max(a, 0) / R.grow);
  const q = (lat - c) / w;
  return Math.exp(-q * q);
}
