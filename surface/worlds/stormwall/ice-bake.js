// Stormwall (round five): the sea ice's detail, baked once into small tiling textures, so the ground
// shader reads scour, fractures, bubbles, sastrugi and frost in a few filtered fetches instead of
// computing them. Each texture is RGBA8 with its own mip chain (box filtered here), sampled with
// anisotropic filtering, so the detail fades by the pixel's own footprint and never shimmers.
// u runs along the wind (ICE.windDeg), v across it.
//   ice    1024 px over ICE_T.tile m (about a centimetre a texel): bare floe ice. R height, G and B the
//          height's slope along u and v (-1..1 scaled to 0..1), A tone (0.5 the mean). Wind-scoured
//          lines and shallow scallops along the wind, hairline fractures (only some edges of a fine
//          cracking open), refrozen seams (wider, smooth, slightly sunk), slow undulation.
//   iceB   the same tile: R an open hairline fracture, G a refrozen seam, B cloudiness (bubbles: 0
//          clear, 1 milky), A where snow gathers (hollows, and the lee of the scallops).
//   snow   512 px over SNOW_T.tile m: sastrugi (wind-cut ridges, a gentle windward face and a sharp lee
//          crest, broken along their length) and the snow's fine grain. R height, GB slope, A tone.
//   frost  512 px over FROST_T.tile m: frost grain, small bubbles, crystal glints. R height, GB slope,
//          A tone.

export const ICE_T = { N: 1024, tile: 12 };
export const SNOW_T = { N: 512, tile: 6.4 };
export const FROST_T = { N: 512, tile: 0.8 };
// height decode: h (m) = R * span + lo
export const DEC = { ice: [0.03, -0.018], snow: [0.12, -0.02], frost: [0.003, -0.0015] };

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
// periodic over Px cells in x and Py in y (anisotropic noises tile too)
function pnoise2(x, y, Px, Py, s = 0) {
  const fx0 = Math.floor(x), fy0 = Math.floor(y);
  const fx = x - fx0, fy = y - fy0;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const P = Math.max(Px, Py);
  const ix = ((fx0 % Px) + Px) % Px, iy = ((fy0 % Py) + Py) % Py, ix1 = (ix + 1) % Px, iy1 = (iy + 1) % Py;
  const L = lattice(P, s);
  const a = L[iy * P + ix], b = L[iy * P + ix1], c = L[iy1 * P + ix], d = L[iy1 * P + ix1];
  const ab = a + (b - a) * ux, cd = c + (d - c) * ux;
  return (ab + (cd - ab) * uy) * 2 - 1;
}
const pnoise = (x, y, P, s = 0) => pnoise2(x, y, P, P, s);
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
function pack4(N, a, b, c, d) {
  const out = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) {
    out[i * 4] = Math.round(Math.min(Math.max(a[i], 0), 1) * 255);
    out[i * 4 + 1] = Math.round(Math.min(Math.max(b[i], 0), 1) * 255);
    out[i * 4 + 2] = Math.round(Math.min(Math.max(c[i], 0), 1) * 255);
    out[i * 4 + 3] = Math.round(Math.min(Math.max(d[i], 0), 1) * 255);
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

// a Voronoi of jittered cells over the tile, periodic: Cu x Cv cells; returns, for a point, the
// distance to the nearest cell edge (m) and a number for that edge
function voroEdges(Cu, Cv, tile, seed) {
  const su = tile / Cu, sv = tile / Cv;
  const pts = [];
  for (let b = -2; b <= Cv + 1; b++) for (let a = -2; a <= Cu + 1; a++) {
    const iu = ((a % Cu) + Cu) % Cu, iv = ((b % Cv) + Cv) % Cv;
    pts.push([(a + 0.1 + 0.8 * hashI(iu + seed, iv)) * su, (b + 0.1 + 0.8 * hashI(iu, iv + seed)) * sv, hashI(iu + seed * 3, iv + 7)]);
  }
  const W = Cu + 4;
  const at = (a, b) => pts[(b + 2) * W + a + 2];
  const near = new Array(15);
  return (u, v) => {
    const a0 = Math.floor(u / su), b0 = Math.floor(v / sv);
    let best = 1e9, bc = null, n = 0;
    for (let j = -1; j <= 1; j++) for (let i = -2; i <= 2; i++) {
      const c = at(Math.min(Math.max(a0 + i, -2), Cu + 1), Math.min(Math.max(b0 + j, -2), Cv + 1));
      near[n++] = c;
      const d = (u - c[0]) * (u - c[0]) + (v - c[1]) * (v - c[1]);
      if (d < best) { best = d; bc = c; }
    }
    let edge = 1e9, key = 0;
    for (let m = 0; m < n; m++) {
      const c = near[m]; if (c === bc) continue;
      const du = c[0] - bc[0], dv = c[1] - bc[1], l = Math.sqrt(du * du + dv * dv);
      const e = ((c[0] + bc[0]) / 2 - u) * du / l + ((c[1] + bc[1]) / 2 - v) * dv / l;
      if (e < edge) { edge = e; key = (bc[2] + c[2]) % 1; }
    }
    return [edge, key, bc[2]];
  };
}

// rows y0..y1 of the ice tile (the bake is split into bands, one per worker): [H, T, frac, seam, cloud, hollow]
// (bare1) walk: the cloudiness (CL) and the hollows (HO) in streaks along the wind instead of round blobs; the look test
// passes nothing and bakes exactly as before
const CLK = -0.138;
export function iceRows(y0, y1, walk = false) {
  const { N, tile } = ICE_T, px = tile / N;
  const n = (y1 - y0) * N;
  const H = new Float32Array(n), T = new Float32Array(n), FR = new Float32Array(n), SE = new Float32Array(n), CL = new Float32Array(n), HO = new Float32Array(n);
  // fine cracking: cells a metre or two, longer across the wind; seams: a coarser set
  const fine = voroEdges(9, 7, tile, 101), coarse = voroEdges(4, 3, tile, 202);
  for (let y = y0; y < y1; y++) {
    for (let x = 0; x < N; x++) {
      const i = (y - y0) * N + x;
      const u = (x + 0.5) * px, v = (y + 0.5) * px;
      const U = u / tile, V = v / tile;
      // slow undulation and the hollows snow fills
      const und = 0.006 * pnoise(U * 4, V * 4, 4, 1) + 0.003 * pnoise(U * 11, V * 11, 11, 2);
      // wind scour: long shallow grooves along the wind, and scallops (short, steep on their lee)
      const sc1 = pnoise2(U * 6, V * 64, 6, 64, 3), sc2 = pnoise2(U * 18, V * 150, 18, 150, 4);
      const scal = pnoise2(U * 40, V * 28, 40, 28, 5);
      const scallop = Math.pow(Math.abs(scal), 0.7) * Math.sign(scal);
      let h = und + 0.0016 * sc1 + 0.0007 * sc2 + 0.0012 * scallop;
      let tone = 0.5 + 0.06 * sc1 + 0.04 * sc2;
      // (the fractures' fine warp, read here so the walk's cloudiness can use it too)
      const wu = 0.05 * pnoise(U * 30, V * 30, 30, 8), wv = 0.05 * pnoise(U * 30 + 13.7, V * 30, 30, 9);
      // cloudiness: milky bubble-rich patches and clearer, darker ice
      // (bare1, walk: round blobs of 1.7 m showed through the snow's cover as rounded lobes of bare ice. There the milky
      // ice lies in streaks along the wind (4 m by 1 m, then 1.5 m by 0.4 m), torn across it by the fractures' own
      // fine warp; the same two noise reads, mean and spread kept)
      const Vc = walk ? V + 0.25 * wv + 0.012 * sc1 + 2.5 * und : 0, Uc = walk ? U + 0.5 * wu : 0;
      // (lobes1, walk: 4 m streaks seen end-on ran toward the camera as one soft pale band in the bare glaze, and both
      // octaves lay on one wind-aligned lattice. Shorter (2.4 m by 1 m, 1.6 m by 0.4 m), each on its own sheared lattice
      // (+11 and -7 degrees off the wind, whole cells per tile so it still tiles); mean and spread kept)
      const cl = walk ? sstep(-0.45, 0.55, 0.72 * pnoise2((Uc + 0.2 * Vc) * 5, Vc * 12, 5, 12, 6) + 0.34 * pnoise2((Uc - 0.125 * Vc) * 8, Vc * 31, 8, 31, 7) + 0.25 * sc1 + CLK)
        : sstep(-0.45, 0.55, 0.7 * pnoise(U * 7, V * 7, 7, 6) + 0.3 * pnoise(U * 23, V * 23, 23, 7) + 0.25 * sc1);
      tone += 0.18 * (cl - 0.5);
      // hairline fractures: only some edges of the fine cracking are open, pinching out along them
      const [ef, kf] = fine(u + wu, v + wv);
      const openF = sstep(0.45, 0.7, kf) * sstep(-0.35, 0.5, pnoise(U * 20, V * 20, 20, 10));
      const fr = (1 - sstep(0.0, 0.0022 + 0.003 * openF, ef)) * openF;
      h -= 0.0012 * fr;
      // refrozen seams: wider, smooth, a little sunk and darker (clear ice, few bubbles)
      const [es, ks] = coarse(u + 2 * wu, v + 2 * wv);
      const seamOn = sstep(0.3, 0.55, ks);
      const sw = 0.025 + 0.03 * sstep(-0.3, 0.6, pnoise(U * 9, V * 9, 9, 11));
      const se = (1 - sstep(sw * 0.5, sw, es)) * seamOn;
      // (flush with the ice: a seam is a line of clearer, darker ice, not a groove)
      h -= 0.0004 * se;
      tone -= 0.12 * se;
      // the hollows (snow catches there) and the lee of the scallops
      // (bare1, walk: the hollows that catch snow are the scour's long troughs, not the round undulation)
      const ho = (walk ? sstep(0.0, -0.007, 0.0065 * pnoise2(U * 2, (V + 0.25 * wu) * 9, 2, 9, 12) + 0.0035 * pnoise2(U * 5, (V + 0.25 * wu) * 24, 5, 24, 13) - 0.0016) : sstep(0.0, -0.007, und)) * 0.7 + sstep(0.2, 0.7, -scal) * 0.3;
      H[i] = h; T[i] = tone; FR[i] = fr; SE[i] = se; CL[i] = cl * (1 - 0.8 * se); HO[i] = ho;
    }
  }
  return { H, T, FR, SE, CL, HO };
}

export function bakeSnow() {
  const { N, tile } = SNOW_T, px = tile / N;
  const H = new Float32Array(N * N), T = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, u = (x + 0.5) * px, v = (y + 0.5) * px, U = u / tile, V = v / tile;
    // sastrugi: cut by the wind, their crests run along it (u); across it (v) each rises gently and
    // falls steeply on its lee side, and they break off along their length
    // scattered crests, not a field of ripples: in cells stretched along the wind, some hold a crest,
    // a lens long along the wind, each its own length, width, height and place; across it the crest
    // rises gently on its windward side and drops steeply on its lee
    let crest = 0;
    for (const [cu, cv, p, sd] of [[5, 7, 0.32, 41], [9, 13, 0.28, 51], [16, 22, 0.22, 61]]) {
      const su = 1 / cu, sv = 1 / cv;
      const ci = Math.floor(U / su), cj = Math.floor(V / sv);
      for (let j = -1; j <= 1; j++) for (let k = -2; k <= 2; k++) {
        const a = ((ci + k) % cu + cu) % cu, bb = ((cj + j) % cv + cv) % cv;
        if (hashI(a + sd, bb) > p) continue;
        const cx = (ci + k + hashI(a, bb + sd)) * su, cy = (cj + j + hashI(a + sd * 2, bb)) * sv;
        const L = su * (0.45 + 0.9 * hashI(a + 3, bb + sd)), Wd = sv * (0.6 + 1.0 * hashI(a + 5, bb + sd));
        const du = (U - cx) / L, dv = (V - cy) / Wd + 0.35 * du * (hashI(a + 7, bb + sd) - 0.5);
        if (Math.abs(du) > 1) continue;
        const along = 1 - du * du;
        const x = dv;                                               // across: -1 windward foot .. 0 crest
        const prof = x < 0 ? Math.max(1 + x, 0) : Math.max(1 - x / 0.25, 0);
        crest = Math.max(crest, Math.pow(prof, 1.5) * along * (0.4 + 0.6 * hashI(a + 9, bb + sd)) * (cu > 10 ? 0.35 : cu > 5 ? 0.6 : 1));
      }
    }
    let h = 0.05 * crest + 0.004 * pnoise(U * 40, V * 40, 40, 24) + 0.012 * pnoise(U * 6, V * 6, 6, 25) + 0.006 * pnoise(U * 15, V * 15, 15, 27)
      + 0.0022 * pnoise(U * 110, V * 110, 110, 28) + 0.0012 * pnoise(U * 230, V * 230, 230, 29);
    // fine grain
    h += 0.0004 * (hashI(x, y + 333) - 0.5);
    const tone = 0.5 + 0.08 * pnoise(U * 30, V * 30, 30, 26) + 0.06 * (hashI(x + 5, y) - 0.5) + 0.06 * crest + 0.07 * pnoise(U * 120, V * 120, 120, 30);
    H[i] = h; T[i] = tone;
  }
  return pack(N, tile, H, T, DEC.snow);
}

// (near1, the walk only: the look test keeps bakeSnow's tile byte for byte) the snow as wind leaves it on sea ice,
// over a tile twice as wide: not one grain everywhere but kinds of surface in patches a few metres across. Most of it
// is wind-packed slab, smooth but for broad swells; drifted patches are rougher (short ripples across the wind and a
// fine grain); sastrugi stand in fields, not scattered evenly. Every profile is smooth (no flat facets with straight
// edges for the low sun to draw as blocks), every crest bends and each its own size. The mean and spread of the
// height over a metre or two is bakeSnow's, so the snow's cover (which reads the height) stays about where it was.
export const SNOWW_T = { N: 1024, tile: 12.8 };
const fieldS = (U, V) => sstep(0.18, 0.62, 0.65 * pnoise2(U * 3, V * 4, 3, 4, 71) + 0.35 * pnoise2(U * 7, V * 9, 7, 9, 72));
// the crests, per cell of each scale, decided once: [cells along, across, share present in a field, seed, height]
const SW_CRESTS = [[11, 16, 0.85, 41, 1], [20, 30, 0.7, 51, 0.6], [36, 56, 0.55, 61, 0.35]];
let swCells = null;
function snowWalkCells() {
  if (swCells) return swCells;
  swCells = SW_CRESTS.map(([cu, cv, p0, sd, k]) => {
    const c = new Array(cu * cv).fill(null);
    for (let bb = 0; bb < cv; bb++) for (let a = 0; a < cu; a++) {
      const ox = hashI(a, bb + sd), oy = hashI(a + sd * 2, bb);
      // (the field read at the crest's own place, so a crest is whole or absent)
      if (hashI(a + sd, bb) > p0 * (0.06 + 0.94 * fieldS((a + ox) / cu, (bb + oy) / cv))) continue;
      c[bb * cu + a] = { ox, oy, L: 0.4 + 0.9 * hashI(a + 3, bb + sd) ** 1.5, Wd: 0.7 + 0.6 * hashI(a + 5, bb + sd),
        ph: hashI(a + 11, bb + sd) * 6.283, fq: 0.8 + 0.9 * hashI(a + 13, bb + sd), lee: 0.12 + 0.14 * hashI(a + 15, bb + sd), sd2: a * 7 + bb * 131,
        amp: (0.35 + 0.65 * hashI(a + 9, bb + sd)) * k };
    }
    return { cu, cv, c };
  });
  return swCells;
}
export function snowWalkRows(y0, y1) {
  const { N, tile } = SNOWW_T, px = tile / N, cells = snowWalkCells();
  const H = new Float32Array((y1 - y0) * N), T = new Float32Array((y1 - y0) * N);
  for (let y = y0; y < y1; y++) for (let x = 0; x < N; x++) {
    const i = (y - y0) * N + x, U = (x + 0.5) * px / tile, V = (y + 0.5) * px / tile;
    // the kinds of surface: sastrugi fields (fS), rough drift (fR), the rest slab
    const fS = fieldS(U, V);
    const fR = sstep(-0.2, 0.45, 0.6 * pnoise2(U * 4, V * 5, 4, 5, 73) + 0.4 * pnoise2(U * 11, V * 13, 11, 13, 74)) * (1 - 0.7 * fS);
    // crests in cells stretched along the wind, none wider than its cell (each searched two cells either side
    // across and along, so none is cut off at a cell's edge)
    let crest = 0;
    for (const { cu, cv, c } of cells) {
      const ci = Math.floor(U * cu), cj = Math.floor(V * cv);
      for (let j = -2; j <= 2; j++) for (let kk = -2; kk <= 2; kk++) {
        const a = ((ci + kk) % cu + cu) % cu, bb = ((cj + j) % cv + cv) % cv, C = c[bb * cu + a];
        if (!C) continue;
        const du = (U * cu - (ci + kk + C.ox)) / C.L;
        if (du <= -1 || du >= 1) continue;
        // bent along its length by its own slow wave, not sheared straight
        // (and its brink frayed: a crest is eroded, not drawn)
        const dv = (V * cv - (cj + j + C.oy)) / C.Wd + 0.07 * Math.sin(du * C.fq + C.ph) - 0.07 * Math.sin(C.ph) + 0.03 * pnoise2(U * cu * 14, V * cv * 3, cu * 14, cv * 3, 79);
        if (dv <= -1 || dv >= C.lee) continue;
        // a windward face rising ever steeper to a crisp crest, and a steep lee easing out at its foot: curved
        // faces, so the low sun shades them by degrees, not as flat facets
        const t = Math.max(dv / C.lee, 0);
        const prof = dv < 0 ? Math.pow(1 + dv, 1.8) : (1 - t) * (1 - t);
        const along = (1 - du * du) * (1 - du * du);
        crest = Math.max(crest, prof * along * C.amp);
      }
    }
    // broad swells (a slab is never flat), the old tile's metre-scale relief, and the drift's ripples and grain
    const swell = 0.010 * pnoise2(U * 3, V * 4, 3, 4, 75) + 0.006 * pnoise2(U * 8, V * 10, 8, 10, 76);
    const mid = 0.011 * pnoise(U * 12, V * 12, 12, 25) + 0.004 * pnoise(U * 30, V * 30, 30, 27);
    const rip = pnoise2(U * 70, V * 14, 70, 14, 77) * sstep(-0.2, 0.5, pnoise2(U * 20, V * 9, 20, 9, 78));
    // (lobes1: the finest grain was 460 cells over 1024 texels, 2.2 texels a cell: at the tile's own Nyquist its slopes
    // were texel noise, and under the low sun the snow beside the walker crawled as it slid past. Its share moved into
    // the 220-cell grain (4.7 texels a cell), the grain's spread about kept)
    const grain = 0.0029 * pnoise(U * 220, V * 220, 220, 28);
    const rough = 0.002 * pnoise(U * 100, V * 100, 100, 80);
    const h = 0.0071 + 0.055 * crest + swell + mid * (0.6 + 0.45 * fR + 0.3 * fS) + 0.0025 * rip * fR + rough * (0.2 + 0.8 * fR) + grain * (0.5 + 1.1 * fR + 0.4 * fS);
    // the tone carries where thin snow catches (the walk's shader reads it more for the cover than the old tile's): a
    // ragged field over half a metre to a couple of metres, so a thinly covered stretch is broken, not bare or white
    // (snow2: in tongues and streamers along the wind, a few metres long and a fraction of that across, wandering
    // across the wind as they run, and frayed finer; near1's was round blobs of 0.7 to 0.9 m)
    const Vw = V + 0.018 * pnoise2(U * 4, V * 7, 4, 7, 84);
    // (lobes1: each octave on its own sheared lattice (+11, -9 and +4 degrees off the wind, whole cells per tile), so the
    // tongues are not combed parallel on one grid and their ends are not square; the finest octave longer for its width
    // (0.43 by 0.12 m, was 0.31 by 0.13) and the 8.5 cm round grain stretched along the wind: the small round holes)
    const ctch = 0.55 * pnoise2((U + 0.2 * Vw) * 5, Vw * 23, 5, 23, 81) + 0.32 * pnoise2((U - 2 / 13 * Vw) * 13, Vw * 47, 13, 47, 82) + 0.17 * pnoise2((U + 2 / 30 * Vw) * 30, Vw * 110, 30, 110, 83) + 0.08 * pnoise2(U * 60, V * 150, 60, 150, 85);
    const tone = 0.5073 + 0.214 * ctch + 0.04 * crest + 0.03 * fR * pnoise(U * 90, V * 90, 90, 30) - 0.02 * fS;
    H[i] = h; T[i] = tone;
  }
  return { H, T };
}

function bakeFrost() {
  const { N, tile } = FROST_T, px = tile / N;
  const H = new Float32Array(N * N), T = new Float32Array(N * N);
  const pc = 0.012, nc = Math.round(tile / pc);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, u = (x + 0.5) * px, v = (y + 0.5) * px, U = u / tile, V = v / tile;
    const g1 = pnoise(U * 120, V * 120, 120, 51), g2 = pnoise(U * 300, V * 300, 300, 52);
    let h = 0.0002 * g1 + 0.00012 * g2;
    let tone = 0.5 + 0.08 * g2 + 0.12 * (hashI(x, y + 999) - 0.5);
    // small bubbles and frost grains: round pits and bright points
    const ci = Math.floor(u / pc), cj = Math.floor(v / pc);
    let pit = 0, glint = 0;
    for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
      const a = ((ci + k) % nc + nc) % nc, b = ((cj + j) % nc + nc) % nc;
      const hb = hashI(a + 100, b + 3);
      if (hb > 0.35) continue;
      const cx = (ci + k + 0.2 + 0.6 * hashI(a, b + 200)) * pc, cy = (cj + j + 0.2 + 0.6 * hashI(a + 300, b)) * pc;
      const r = 0.001 + 0.003 * hashI(a + 400, b) ** 2;
      const d = Math.sqrt((u - cx) * (u - cx) + (v - cy) * (v - cy)) / r;
      if (d < 1) { if (hb < 0.12) glint = Math.max(glint, 1 - d); else pit = Math.max(pit, Math.sqrt(1 - d * d)); }
    }
    h -= 0.0008 * pit; tone += 0.25 * glint - 0.12 * pit;
    H[i] = h; T[i] = tone;
  }
  return pack(N, tile, H, T, DEC.frost);
}

const cache = {};
function mkTex(THREE, data, n) {
  const tex = new THREE.DataTexture(data, n, n, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.mipmaps = mips(data, n);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = false;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}
// bake all four; the ice tile is split over a few module workers (it is most of the work), the snow
// and the frost are baked here meanwhile. Falls back to baking the ice here if workers fail.
// (near1) opts.walk: the walk's own snow tile too (snowW), baked in bands by more workers alongside the ice
export async function iceTextures(THREE, opts = {}) {
  if (cache.ice && (!opts.walk || cache.snowW)) return cache;
  const t0 = performance.now();
  const N = ICE_T.N, bands = 4, rows = N / bands;
  const spawn = (msg) => new Promise((res, rej) => {
    const w = new Worker(new URL('./ice-bake-worker.js', import.meta.url), { type: 'module' });
    w.onmessage = (e) => { res(e.data); w.terminate(); };
    w.onerror = (e) => { rej(e); w.terminate(); };
    w.postMessage(msg);
  });
  const NW = SNOWW_T.N, rowsW = NW / bands;
  let jobsW = null;
  if (opts.walk && !cache.snowW) {
    try { jobsW = []; for (let b = 0; b < bands; b++) jobsW.push(spawn({ kind: 'snowW', y0: b * rowsW, y1: (b + 1) * rowsW })); } catch { jobsW = null; }
  }
  if (cache.ice) {
    await walkSnow(THREE, jobsW, bands, rowsW);
    return cache;
  }
  let jobs = null;
  try {
    jobs = [];
    for (let b = 0; b < bands; b++) jobs.push(spawn({ y0: b * rows, y1: (b + 1) * rows, walk: !!opts.walk }));
  } catch { jobs = null; }
  const mk = (data, n) => mkTex(THREE, data, n);
  cache.snow = mk(bakeSnow(), SNOW_T.N);
  cache.frost = mk(bakeFrost(), FROST_T.N);
  const K = ['H', 'T', 'FR', 'SE', 'CL', 'HO'];
  const all = Object.fromEntries(K.map((k) => [k, new Float32Array(N * N)]));
  let parts = null, viaWorkers = false;
  if (jobs) { try { parts = await Promise.all(jobs); viaWorkers = true; } catch { parts = null; } }
  if (!parts) { parts = []; for (let b = 0; b < bands; b++) parts.push(iceRows(b * rows, (b + 1) * rows, !!opts.walk)); }
  parts.forEach((p, b) => { for (const k of K) all[k].set(p[k], b * rows * N); });
  cache.ice = mk(pack(N, ICE_T.tile, all.H, all.T, DEC.ice), N);
  cache.iceB = mk(pack4(N, all.FR, all.SE, all.CL, all.HO), N);
  cache.workers = viaWorkers;
  if (opts.walk) await walkSnow(THREE, jobsW, bands, rowsW);
  cache.ms = Math.round(performance.now() - t0);
  return cache;
}
async function walkSnow(THREE, jobsW, bands, rowsW) {
  const NW = SNOWW_T.N;
  let parts = null;
  if (jobsW) { try { parts = await Promise.all(jobsW); } catch { parts = null; } }
  if (!parts) { parts = []; for (let b = 0; b < bands; b++) parts.push(snowWalkRows(b * rowsW, (b + 1) * rowsW)); }
  const H = new Float32Array(NW * NW), T = new Float32Array(NW * NW);
  parts.forEach((p, b) => { H.set(p.H, b * rowsW * NW); T.set(p.T, b * rowsW * NW); });
  cache.snowW = mkTex(THREE, pack(NW, SNOWW_T.tile, H, T, DEC.snow), NW);
}
