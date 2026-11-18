// Stormwall (round four): the stone's detail, baked once into three small tiling textures, so the
// ground shader reads fracture, grain and grit in a few filtered fetches instead of computing them.
// Each texture is RGBA8 with its own mip chain (box filtered here), sampled with anisotropic
// filtering, so the detail fades with distance by the pixel's own footprint and never shimmers.
//   rock   1024 px over ROCK.tile m (about a centimetre a texel): fracture blocks (an anisotropic
//          Voronoi along the bedding, each block with its own height, tilt and tone, joints between
//          them that open and close), bedding lines across the blocks, larger pits, mottling.
//   grain   512 px over GRAIN.tile m (a few millimetres a texel): crystal grain and vesicle pits.
//   grit    512 px over GRIT.tile m: pebbles and small stones in two sizes, and sand between them.
// Channels: R height (m, offset and scaled per texture, see DEC), G and B the height's slope along
// u and v (-1..1 scaled to 0..1), A tone (0.5 the mean; lower in joints and pits, which carries the
// cavity darkening). u runs along the bedding (the cracks' heading); v across it.

export const ROCK = { N: 1024, tile: 10 };
export const GRAIN = { N: 512, tile: 1.25 };
export const GRIT = { N: 512, tile: 1.0 };
// height decode: h (m) = R * span + lo
export const DEC = { rock: [0.07, -0.04], grain: [0.004, -0.002], grit: [0.03, 0.0] };

function hashI(ix, iy) {
  let h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  h = (h ^ (h >>> 16)) >>> 0;
  return (h >>> 8) / 16777216;
}
// periodic value noise, -1..1, period P lattice cells
const lattices = new Map();
function lattice(P, s) {
  const key = P * 4096 + s;
  let t = lattices.get(key);
  if (!t) {
    t = new Float32Array(P * P);
    for (let y = 0; y < P; y++) for (let x = 0; x < P; x++) t[y * P + x] = hashI(x + s, y);
    lattices.set(key, t);
  }
  return t;
}
function pnoise(x, y, P, s = 0) {
  const fx0 = Math.floor(x), fy0 = Math.floor(y);
  const fx = x - fx0, fy = y - fy0;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const ix = ((fx0 % P) + P) % P, iy = ((fy0 % P) + P) % P, ix1 = (ix + 1) % P, iy1 = (iy + 1) % P;
  const L = lattice(P, s);
  const a = L[iy * P + ix], b = L[iy * P + ix1], c = L[iy1 * P + ix], d = L[iy1 * P + ix1];
  const ab = a + (b - a) * ux, cd = c + (d - c) * ux;
  return (ab + (cd - ab) * uy) * 2 - 1;
}
const sstep = (a, b, x) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };

// height (m) and tone over an N x N tile -> RGBA8 with slopes from central differences
function pack(N, tile, H, T, dec) {
  const out = new Uint8Array(N * N * 4), px = tile / N;
  const [span, lo] = dec;
  for (let y = 0; y < N; y++) {
    const ym = ((y - 1 + N) % N) * N, yp = ((y + 1) % N) * N;
    for (let x = 0; x < N; x++) {
      const i = y * N + x, xm = (x - 1 + N) % N, xp = (x + 1) % N;
      const gx = (H[y * N + xp] - H[y * N + xm]) / (2 * px), gy = (H[yp + x] - H[ym + x]) / (2 * px);
      out[i * 4] = Math.round(Math.min(Math.max((H[i] - lo) / span, 0), 1) * 255);
      out[i * 4 + 1] = Math.round(Math.min(Math.max(gx * 0.5 + 0.5, 0), 1) * 255);
      out[i * 4 + 2] = Math.round(Math.min(Math.max(gy * 0.5 + 0.5, 0), 1) * 255);
      out[i * 4 + 3] = Math.round(Math.min(Math.max(T[i], 0), 1) * 255);
    }
  }
  return out;
}

function mips(data, N) {
  const levels = [{ data, width: N, height: N }];
  let src = data, n = N;
  while (n > 1) {
    const m = n >> 1, dst = new Uint8Array(m * m * 4);
    for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) for (let c = 0; c < 4; c++) {
      const a = src[((2 * y) * n + 2 * x) * 4 + c], b = src[((2 * y) * n + 2 * x + 1) * 4 + c];
      const d = src[((2 * y + 1) * n + 2 * x) * 4 + c], e = src[((2 * y + 1) * n + 2 * x + 1) * 4 + c];
      dst[(y * m + x) * 4 + c] = (a + b + d + e + 2) >> 2;
    }
    levels.push({ data: dst, width: m, height: m });
    src = dst; n = m;
  }
  return levels;
}

// rows y0..y1 of the rock tile (the bake is split into bands, one per worker)
export function rockRows(y0, y1) {
  const { N, tile } = ROCK, px = tile / N;
  const H = new Float32Array((y1 - y0) * N), T = new Float32Array((y1 - y0) * N);
  // fracture blocks: cells longer along the bedding than across (Cu x Cv over the tile)
  const Cu = 11, Cv = 19, su = tile / Cu, sv = tile / Cv;
  const cellRaw = (cu, cv) => {
    const iu = ((cu % Cu) + Cu) % Cu, iv = ((cv % Cv) + Cv) % Cv;
    return [
      (cu + 0.15 + 0.7 * hashI(iu, iv + 400)) * su, (cv + 0.15 + 0.7 * hashI(iu + 300, iv)) * sv,
      hashI(iu + 11, iv + 7) * 2 - 1,                                   // tone
      (hashI(iu + 23, iv + 5) * 2 - 1) * 0.005, (hashI(iu + 5, iv + 29) * 2 - 1) * 0.005, // tilt
      (hashI(iu + 41, iv + 3) * 2 - 1) * 0.003,                         // offset (m)
      hashI(iu + 91, iv + 13),                                          // a key: which joints are open
    ];
  };
  // a finer set of part fractures (only some of their edges open)
  const Fu = 22, Fv = 34, fu = tile / Fu, fv = tile / Fv;
  const fcellRaw = (cu, cv) => {
    const iu = ((cu % Fu) + Fu) % Fu, iv = ((cv % Fv) + Fv) % Fv;
    return [(cu + 0.1 + 0.8 * hashI(iu + 700, iv)) * fu, (cv + 0.1 + 0.8 * hashI(iu, iv + 900)) * fv, hashI(iu + 77, iv + 91)];
  };
  // (memoised over the range the loops reach, so the bake allocates nothing per texel)
  const memo = (f, nu, nv) => {
    const t = [];
    for (let a = -3; a <= nu + 3; a++) for (let b = -3; b <= nv + 3; b++) t.push(f(a, b));
    const w = nv + 7;
    return (cu, cv) => t[(cu + 3) * w + cv + 3];
  };
  const cell = memo(cellRaw, Cu, Cv), fcell = memo(fcellRaw, Fu, Fv);
  const pts = new Array(15), fp = new Array(9);
  const P = 64; // lattice cells of the edge-warp noise over the tile
  for (let y = y0; y < y1; y++) {
    for (let x = 0; x < N; x++) {
      const i = (y - y0) * N + x;
      let u = (x + 0.5) * px, v = (y + 0.5) * px;
      // broken edges: the point is pushed about by a small noise before the cells are found
      const wu = 0.03 * pnoise(u / tile * P, v / tile * P, P, 1) + 0.012 * pnoise(u / tile * P * 4, v / tile * P * 4, P * 4, 2);
      const wv = 0.03 * pnoise(u / tile * P + 31.7, v / tile * P, P, 3) + 0.012 * pnoise(u / tile * P * 4, v / tile * P * 4 + 17.3, P * 4, 4);
      const qu = u + wu, qv = v + wv;
      // nearest block, then distance to its edge (the bisector with each neighbour)
      const cu0 = Math.floor(qu / su), cv0 = Math.floor(qv / sv);
      let best = 1e9, bc = null, np = 0;
      for (let j = -2; j <= 2; j++) for (let k = -1; k <= 1; k++) {
        const c = cell(cu0 + k, cv0 + j);
        const d = (qu - c[0]) * (qu - c[0]) + (qv - c[1]) * (qv - c[1]);
        pts[np++] = c;
        if (d < best) { best = d; bc = c; }
      }
      let edge = 1e9, openK = 0;
      for (let m = 0; m < np; m++) {
        const c = pts[m];
        if (c === bc) continue;
        const du = c[0] - bc[0], dv = c[1] - bc[1], l = Math.sqrt(du * du + dv * dv);
        const e = ((c[0] + bc[0]) / 2 - qu) * du / l + ((c[1] + bc[1]) / 2 - qv) * dv / l;
        if (e < edge) { edge = e; openK = (bc[6] + c[6]) % 1; }
      }
      // only some joints are open (the rest are closed seams, a faint line at most)
      const opn = sstep(0.5, 0.7, openK);
      // joint width opens and closes along its length
      const jw = 0.002 + 0.009 * sstep(-0.3, 0.8, pnoise(u / tile * 24, v / tile * 24, 24, 9));
      const joint = (1 - sstep(0, jw, edge)) * (0.15 + 0.85 * opn);
      const bevel = (1 - sstep(0, 0.03, edge)) * opn;
      let h = bc[5] + bc[3] * (qu - bc[0]) + bc[4] * (qv - bc[1]);
      h = Math.max(Math.min(h, 0.025), -0.025);
      h -= 0.011 * joint + 0.004 * bevel * bevel;
      let tone = 0.5 + 0.07 * bc[2] - 0.22 * joint - 0.05 * bevel;
      // part fractures: thin, only on some edges, pinching out
      {
        const c0u = Math.floor(qu / fu), c0v = Math.floor(qv / fv);
        let b2 = 1e9, fc = null, nf = 0;
        for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
          const c = fcell(c0u + k, c0v + j); fp[nf++] = c;
          const d = (qu - c[0]) * (qu - c[0]) + (qv - c[1]) * (qv - c[1]);
          if (d < b2) { b2 = d; fc = c; }
        }
        let e2 = 1e9, open = 0;
        for (const c of fp) {
          if (c === fc) continue;
          const du = c[0] - fc[0], dv = c[1] - fc[1], l = Math.sqrt(du * du + dv * dv);
          const e = ((c[0] + fc[0]) / 2 - qu) * du / l + ((c[1] + fc[1]) / 2 - qv) * dv / l;
          if (e < e2) { e2 = e; open = (fc[2] + c[2]) % 1; }
        }
        const on = sstep(0.55, 0.8, open) * sstep(-0.2, 0.6, pnoise(u / tile * 40, v / tile * 40, 40, 13));
        const pj = (1 - sstep(0, 0.0025, e2)) * on;
        h -= 0.006 * pj; tone -= 0.18 * pj;
      }
      // bedding lines across the blocks: layers of uneven thickness, a few marked, most faint
      const vb = v + 0.04 * pnoise(u / tile * 12, v / tile * 3, 12, 21) + 0.12 * pnoise(u / tile * 3, 1.5, 3, 22);
      const layer = vb * 9 + 2.2 * pnoise(vb / tile * 9, 0.5, 9, 23) + 0.6 * pnoise(vb / tile * 30, 0.5, 30, 25);
      const li = Math.floor(layer), lf = layer - li;
      const lk = hashI(((li % 70) + 70) % 70, 5);
      const line = (1 - sstep(0, 0.05, Math.min(lf, 1 - lf))) * sstep(0.72, 0.9, lk) * (0.5 + 0.5 * sstep(-0.3, 0.5, pnoise(u / tile * 8, vb / tile * 8, 8, 24)));
      h -= 0.0025 * line;
      tone += 0.07 * (lk - 0.5) - 0.12 * line;
      // pits a centimetre or two across, in patches
      {
        const pc = 0.05, npc = 200, ci = Math.floor(u / pc), cj = Math.floor(v / pc);
        const dens = sstep(0.0, 0.7, pnoise(u / tile * 10, v / tile * 10, 10, 31));
        let pit = 0;
        for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
          const a = ((ci + k) % npc + npc) % npc, b = ((cj + j) % npc + npc) % npc;
          if (hashI(a + 5000, b) > 0.18 * dens) continue;
          const cx = (ci + k + 0.2 + 0.6 * hashI(a, b + 5000)) * pc, cy = (cj + j + 0.2 + 0.6 * hashI(a + 6000, b)) * pc;
          const r = 0.004 + 0.012 * hashI(a + 7000, b);
          const d = Math.sqrt((u - cx) * (u - cx) + (v - cy) * (v - cy)) / r;
          if (d < 1) pit = Math.max(pit, Math.sqrt(1 - d * d) * (0.5 + 0.5 * r / 0.016));
        }
        h -= 0.004 * pit; tone -= 0.22 * pit;
      }
      // mottling and slow relief
      const m1 = pnoise(u / tile * 5, v / tile * 5, 5, 41), m2 = pnoise(u / tile * 16, v / tile * 16, 16, 42), m3 = pnoise(u / tile * 50, v / tile * 50, 50, 43);
      h += 0.004 * m1 + 0.0015 * m2 + 0.0006 * m3;
      tone += 0.09 * m1 + 0.08 * m2 + 0.06 * m3;
      H[i] = h; T[i] = tone;
    }
  }
  return { H, T };
}

function bakeGrain() {
  const { N, tile } = GRAIN, px = tile / N;
  const H = new Float32Array(N * N), T = new Float32Array(N * N);
  const pc = 0.016, nc = Math.round(tile / pc);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, u = (x + 0.5) * px, v = (y + 0.5) * px;
    const g1 = pnoise(u / tile * 160, v / tile * 160, 160, 51), g2 = pnoise(u / tile * 400, v / tile * 400, 400, 52);
    let h = 0.0003 * g1 + 0.00018 * g2;
    let tone = 0.5 + 0.12 * g2 + 0.18 * (hashI(x, y + 999) - 0.5);
    // vesicles: small round pits, denser in patches
    const dens = sstep(-0.2, 0.7, pnoise(u / tile * 6, v / tile * 6, 6, 53));
    const ci = Math.floor(u / pc), cj = Math.floor(v / pc);
    let pit = 0;
    for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
      const a = ((ci + k) % nc + nc) % nc, b = ((cj + j) % nc + nc) % nc;
      if (hashI(a + 100, b + 3) > 0.45 * dens + 0.05) continue;
      const cx = (ci + k + 0.2 + 0.6 * hashI(a, b + 200)) * pc, cy = (cj + j + 0.2 + 0.6 * hashI(a + 300, b)) * pc;
      const r = 0.0015 + 0.004 * hashI(a + 400, b) ** 2;
      const d = Math.sqrt((u - cx) * (u - cx) + (v - cy) * (v - cy)) / r;
      if (d < 1) pit = Math.max(pit, Math.sqrt(1 - d * d));
    }
    h -= 0.0014 * pit; tone -= 0.3 * pit;
    H[i] = h; T[i] = tone;
  }
  return pack(N, tile, H, T, DEC.grain);
}

function bakeGrit() {
  const { N, tile } = GRIT, px = tile / N;
  const H = new Float32Array(N * N), T = new Float32Array(N * N);
  const layers = [
    { c: 0.025, p: 0.75, r: [0.003, 0.009], s: 61 },
    { c: 0.0625, p: 0.55, r: [0.008, 0.022], s: 62 },
    { c: 0.125, p: 0.35, r: [0.02, 0.045], s: 63 },
  ];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, u = (x + 0.5) * px, v = (y + 0.5) * px;
    // sand between the stones
    let h = 0.0015 + 0.0008 * pnoise(u / tile * 200, v / tile * 200, 200, 64);
    let tone = 0.45 + 0.25 * (hashI(x + 77, y) - 0.5);
    for (const L of layers) {
      const nc = Math.round(tile / L.c), ci = Math.floor(u / L.c), cj = Math.floor(v / L.c);
      for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
        const a = ((ci + k) % nc + nc) % nc, b = ((cj + j) % nc + nc) % nc;
        if (hashI(a + L.s * 7, b) > L.p) continue;
        const cx = (ci + k + 0.25 + 0.5 * hashI(a, b + L.s)) * L.c, cy = (cj + j + 0.25 + 0.5 * hashI(a + L.s, b)) * L.c;
        const r = L.r[0] + (L.r[1] - L.r[0]) * hashI(a + 13, b + L.s);
        const ang = hashI(a + 17, b + L.s) * Math.PI, ca = Math.cos(ang), sa = Math.sin(ang);
        const el = 0.55 + 0.45 * hashI(a + 19, b + L.s);   // elongated, angular-ish (squashed)
        const du = u - cx, dv = v - cy;
        const pu = (du * ca + dv * sa) / r, pv = (-du * sa + dv * ca) / (r * el);
        const p2 = pu * pu, q2 = pv * pv, d = Math.sqrt(Math.sqrt(p2 * p2 + q2 * q2) * 0.5 + (p2 + q2) * 0.5);
        if (d < 1) {
          const hh = r * 0.7 * Math.sqrt(1 - d * d) + 0.001;
          if (hh > h) { h = hh; tone = 0.35 + 0.5 * hashI(a + 23, b + L.s) + 0.1 * (1 - d); }
        }
      }
    }
    H[i] = h; T[i] = tone;
  }
  return pack(N, tile, H, T, DEC.grit);
}

const cache = {};
// bake all three; the rock is split over a few module workers (it is most of the work), the grain
// and the grit are baked here meanwhile. Falls back to baking the rock here if workers fail.
export async function stoneTextures(THREE) {
  if (cache.rock) return cache;
  const t0 = performance.now();
  const N = ROCK.N, bands = 4, rows = N / bands;
  let jobs = null;
  try {
    jobs = [];
    for (let b = 0; b < bands; b++) {
      const w = new Worker(new URL('./stone-bake-worker.js', import.meta.url), { type: 'module' });
      jobs.push(new Promise((res, rej) => {
        w.onmessage = (e) => { res(e.data); w.terminate(); };
        w.onerror = (e) => { rej(e); w.terminate(); };
        w.postMessage({ y0: b * rows, y1: (b + 1) * rows });
      }));
    }
  } catch { jobs = null; }
  const mk = (data, n) => {
    const tex = new THREE.DataTexture(data, n, n, THREE.RGBAFormat, THREE.UnsignedByteType);
    tex.mipmaps = mips(data, n);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = false;
    tex.anisotropy = 8;
    tex.needsUpdate = true;
    return tex;
  };
  cache.grain = mk(bakeGrain(), GRAIN.N);
  cache.grit = mk(bakeGrit(), GRIT.N);
  const H = new Float32Array(N * N), T = new Float32Array(N * N);
  let parts = null;
  let viaWorkers = false;
  if (jobs) { try { parts = await Promise.all(jobs); viaWorkers = true; } catch { parts = null; } }
  if (!parts) { parts = []; for (let b = 0; b < bands; b++) parts.push(rockRows(b * rows, (b + 1) * rows)); }
  parts.forEach((p, b) => { H.set(p.H, b * rows * N); T.set(p.T, b * rows * N); });
  cache.rock = mk(pack(N, ROCK.tile, H, T, DEC.rock), N);
  cache.workers = viaWorkers;
  cache.ms = Math.round(performance.now() - t0);
  return cache;
}
