// Stormwall look test: every number the ground, the sky, the wall and the lights use, in one place.
// height.js (JavaScript) and tsl-material.js (WebGPURenderer, both backends) read from here.
// Units: metres and radians; +y up. Azimuths: x toward z, so a positive relAz is to the right of
// the view heading on screen. Colours are linear RGB.

export const DEG = Math.PI / 180;

// ---------------------------------------------------------------- ground
export const G = {
  // the slow surface the terraces are cut from: a few metres over hundreds
  baseF: [1 / 640, 1 / 210, 1 / 61], baseA: [3.0, 1.2, 0.38], baseO: [3.3, 17.1, -5.9],
  step: 0.55,           // tread to tread (m): "a hand to a metre"
  riserW: 0.32,         // a riser's width across the ground (m), whatever the slope
  treadWarpF: 1 / 23, treadWarpA: 0.2, // the tread edges wander
  // (round four) broken edges: shifts of the tread's level that move only its edges, by about
  // a / |slope| metres (a few tens of centimetres): a wander (f1) and blocks (cells of about c1 m on a warped lattice, unblended,
  // so the edge jumps at their sides), both near only; at every distance a creased wander (f3)
  edge: { f1: 1 / 1.1, a1: 0.006, c1: 1.1, a2: 0.0035, f3: 1 / 3.3, a3: 0.009 },
  microF: [1 / 7.5, 1 / 2.1], microA: [0.07, 0.022], // relief on a tread; pools lie in its low places
  ledge: { x: -18, z: 0, r: 11, h: 3.2, edge: 0.35, warpF: 1 / 6, warpA: 2.4 },
  crackDeg: 64,         // the bedding: cracks run along this heading
  crack1: { along: 22, across: 6.5, seed: 0.37, warp: 4, warpL: 9, bend: 9, bendL: 41 },   // long major cracks (bend: a slow meander, m over m)
  crack2: { along: 6.0, across: 2.3, seed: 11.3, warp: 0.8, warpL: 4, bend: 2.2, bendL: 13 },  // short minor ones
  strata: 7.5,          // bands per metre of height on a riser's face
  // far ledges: rare low mesas out on the plain, a scale cue against the wall's foot. One chance per
  // cell (m); radius and height ranges; none within near of the origin (the standing ground)
  mesa: { cell: 1500, p: 0.42, r: [110, 300], h: [5, 16], near: 900, warp: 45 },
};

// the ground: A (wet terraces) is the world's ground since round two; B (dry cracked plain) stays as
// a switch (ground=b)
export const GROUNDS = {
  // A, wet terraces: about a third of the near ground under water, the stone wet everywhere
  // (round two: the owner chose A; it carries B's deep cracks as a detail on its dry stone: deepW is
  // the width of the deep dark core inside a major crack, where the sparks' light pools)
  a: { wl: -0.024, crackW1: 0.045, crackW2: 0.012, wet: 1.0, alb: [0.078, 0.080, 0.084], crackGlow: 0.75, crackDark: 0.05, deepW: 0.03 },
  // B, dry cracked plain: almost no water, deep wide cracks that carry the sparks
  b: { wl: -0.065, crackW1: 0.09, crackW2: 0.03, wet: 0.18, alb: [0.085, 0.079, 0.082], crackGlow: 1.0, crackDark: 0.04, deepW: 0.06 },
};

export const GRID = { segments: 1024, r0: 0.2, rMax: 9000, ringK: 4.1e-4 };   // ringK: far ring spacing, dr = ringK r^2

// where the visitor stands, and how the camera looks (the same ground in every look, so the looks
// compare like for like); the ledge pose stands on the ledge behind, near its front edge
export const POSES = {
  stand: { x: 0, z: 0, eye: 1.7 },
  ledge: { x: -11.5, z: 0, eye: 1.7 },
};
export const CAM = { headingDeg: 0, near: 0.1, far: 60000 };

// ---------------------------------------------------------------- the three looks
// wall: one wall of weather in three closed-form parts, each hit by the view ray in one division:
//   the face: a plane standing on its foot line D metres off, leaning lean degrees toward the camera,
//     with no top (above hazeY [start, full] it is lost in high haze of colour high);
//   the shelf: a long arcus roll ahead of the face, its flat underside at shelf.h metres from the
//     face back to its leading edge shelf.front metres off, its rounded front shelf.R metres tall,
//     a pale torn fringe hanging tatter (share of R) below its leading edge;
//   under the shelf: rain curtains down to the foot, ground haze at the foot, and at one end
//     (strip: S from s0 to s1, strength) a strip of paler lit rain.
// relAz of its centre line, half: half its length (m), grow: the height over which the billows
// double in size, relief: how strongly they are shaded, col / lit / fringe / under: colours,
// towers: strength of the long vertical towers and striations on the face, rain: contrast of the curtains, aerial: haze per metre, low: [strength, e-folding height],
// billow: the cloud cells (m), largest first. side: [strength, sign] of the low light raking one
// end of the face (after). sheets: light deep inside [S (m), height (m), radius (m), strength],
// broad and uneven (warped), lighting the billows' edges from behind; sheetCol their colour;
// wallGlow the share of it that reaches the ground. streak: thin high remnant cloud in the open sky
// [strength, altitude (m), heading (deg), length scale (m)], streakCol.
// river: the sparks' band (see height.js river) in the view frame: amp, wl, ph, w0, grow, and how
// many sparks and how bright the glow they cast on the stone
// buds: clusters, closeR (buds nearer than this are shut), goneR (lights out up to this far, in an
// uneven front), open (share of the shut ones that are only half shut); rows: far bud lights in rows
// running out toward the wall [count, out to (m), lights out beyond (m, 0 none)]
export const LOOKS = {
  far: {
    pitchDeg: 2.2, vfov: 44, vfovPortrait: 64, exposure: 1.15,
    zenith: [0.056, 0.061, 0.076], horizon: [0.27, 0.28, 0.305],
    band: { col: [0.60, 0.62, 0.66], relAz: 115, pow: 2.2, fall: 9 },
    glow: { col: [0.48, 0.50, 0.54], relAz: 125, elev: 4, wide: 0.10, tight: 0.0, wideDeg: 40, tightDeg: 6 },
    key: { relAz: 125, elev: 9, col: [0.55, 0.57, 0.62] },
    ambSky: [0.20, 0.21, 0.24], ambGround: [0.06, 0.062, 0.066],
    wall: { relAz: -10, D: 38000, lean: 0, half: 60000, hazeY: [7500, 17000], high: [0.30, 0.31, 0.34], grow: 2600,
      shelf: { h: 1150, R: 520, front: 34500, tatter: 0.55 }, strip: { s0: 9000, s1: 16000, k: 0.55 },
      shelf3: { scallop: 0.2, pouch: 0.2, hang: 0.25, torn: 0.35, scud: 0.6, dissolve: 0.6 },
      face3: { small: 0.35, striate: 0, fadeY: 5000, rim: 0.3, stretchY: 1.25, lightUp: 1.0 },
      towers: 0, rain: 0.6, col: [0.10, 0.105, 0.12], lit: [0.30, 0.31, 0.33], fringe: [0.30, 0.31, 0.34], under: [0.028, 0.03, 0.037], relief: 1.6,
      aerial: 1 / 120000, low: [0.15, 900], billow: [7000, 3000, 1100, 400], side: [0, 1] },
    sheets: [[-7000, 2400, 3400, 0.22], [9000, 3600, 3800, 0.14], [2000, 900, 2400, 0.14]],
    sheetCol: [0.70, 0.62, 1.30], wallGlow: [0.0, 0.0, 0.0],
    streak: [0, 9000, 30, 4000], streakCol: [0, 0, 0],
    fog: [1 / 32000, 1 / 18000],
    river: { amp: 6, wl: 55, ph: 0.6, w0: 1.4, grow: 300, count: 260, glow: 0.15, dim: 0.75 },
    buds: { clusters: 34, closeR: 0, goneR: 0, open: 1, rows: [9, 3200, 0] },
    mist: [0.0007, 0.9, 30, 1.12], rain: 0.35,
  },
  near: {
    pitchDeg: 9, vfov: 60, vfovPortrait: 80, exposure: 1.8,
    zenith: [0.012, 0.013, 0.017], horizon: [0.032, 0.033, 0.040],
    band: { col: [0.13, 0.13, 0.15], relAz: 95, pow: 1.6, fall: 10 },
    glow: { col: [0, 0, 0], relAz: 0, elev: 0, wide: 0, tight: 0, wideDeg: 30, tightDeg: 5 },
    key: { relAz: 175, elev: 6, col: [0.05, 0.05, 0.06] },
    ambSky: [0.038, 0.040, 0.052], ambGround: [0.012, 0.012, 0.015],
    wall: { relAz: -4, D: 7400, lean: 34, half: 90000, hazeY: [60000, 90000], high: [0.05, 0.05, 0.06], grow: 3800,
      shelf: { h: 470, R: 560, front: 3600, tatter: 0.9 }, strip: { s0: 2600, s1: 5400, k: 1.0 },
      shelf3: { scallop: 0.7, pouch: 0.35, hang: 0.45, torn: 1, scud: 0.8, dissolve: 0.5 },
      towers: 0.45, rain: 1.0, rainLit: 3.0, col: [0.024, 0.025, 0.031], lit: [0.008, 0.008, 0.010], fringe: [0.055, 0.058, 0.066], under: [0.0018, 0.0019, 0.0026], relief: 1.3,
      aerial: 1 / 26000, low: [0.30, 260], billow: [1500, 640, 260, 110], side: [0, 1] },
    sheets: [[-3800, 2700, 1150, 0.42], [3200, 4100, 1300, 0.24], [600, 1500, 700, 0.2], [900, 200, 1700, 0.6]],
    sheetCol: [0.78, 0.66, 1.45], wallGlow: [0.07, 0.06, 0.13],
    streak: [0, 9000, 30, 4000], streakCol: [0, 0, 0],
    fog: [1 / 5600, 1 / 4200],
    river: { amp: 9, wl: 70, ph: 0.4, w0: 3.5, grow: 160, count: 5200, glow: 0.7 },
    buds: { clusters: 44, closeR: 70, goneR: 260, open: 0.15, rows: [14, 2600, 1300] },
    rain: 1.0,
  },
  after: {
    pitchDeg: 2.6, vfov: 46, vfovPortrait: 66, exposure: 1.2,
    zenith: [0.058, 0.048, 0.115], horizon: [0.28, 0.22, 0.26],
    band: { col: [0.95, 0.55, 0.32], relAz: 34, pow: 3.5, fall: 16 },
    glow: { col: [1.2, 0.58, 0.28], relAz: 34, elev: 0.6, wide: 0.30, tight: 0.9, wideDeg: 28, tightDeg: 5 },
    key: { relAz: 34, elev: 3, col: [0.95, 0.58, 0.36] },
    ambSky: [0.13, 0.115, 0.16], ambGround: [0.075, 0.065, 0.062],
    wall: { relAz: -56, D: 22000, lean: -10, half: 90000, hazeY: [3600, 6800], high: [0.22, 0.18, 0.24], grow: 2400,
      shelf: { h: 700, R: 650, front: 18500, tatter: 0.6 }, strip: { s0: 3000, s1: 9000, k: 0.6 },
      shelf3: { scallop: 0.8, pouch: 0.12, hang: 0.55, torn: 0.8, scud: 0.6, dissolve: 0.7 },
      face3: { small: 0.2, striate: 0, topCut: 2600, rim: 0.4, stretchY: 2.2 },
      towers: 0, rain: 0.7, col: [0.09, 0.08, 0.11], lit: [0.78, 0.47, 0.30], fringe: [0.40, 0.30, 0.30], under: [0.035, 0.03, 0.045], relief: 1.1,
      aerial: 1 / 40000, low: [0.25, 700], billow: [4200, 1800, 700, 260], side: [1, 1] },
    sheets: [[-4000, 2600, 2000, 0.25], [-9000, 1200, 1400, 0.18]],
    sheetCol: [0.70, 0.55, 1.30], wallGlow: [0.0, 0.0, 0.0],
    streak: [0, 9500, 96, 14000], streakCol: [1.10, 0.66, 0.52],
    fog: [1 / 16000, 1 / 9000],
    river: { amp: 5, wl: 50, ph: 2.0, w0: 0.8, grow: 400, count: 55, glow: 0.04, dim: 0.7 },
    buds: { clusters: 50, closeR: 0, goneR: 0, open: 1, rows: [10, 3000, 0] },
    mist: [0.0009, 1.0, 26, 1.08], rain: 0,
  },
};

// ---------------------------------------------------------------- uniforms
const dir = (azDeg, elevDeg) => {
  const a = azDeg * DEG, e = elevDeg * DEG;
  return [Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a)];
};

export const UNIFORM_TYPES = {
  uExposure: 'float', uZenith: 'vec3', uHorizon: 'vec3', uBand: 'vec3', uBandDir: 'vec2', uBandK: 'vec4',
  uGlowDir: 'vec3', uGlowCol: 'vec3', uGlowW: 'vec4',
  uKeyDir: 'vec3', uKeyCol: 'vec3', uAmbSky: 'vec3', uAmbGround: 'vec3',
  uWallN: 'vec2', uWallT: 'vec2', uWallGeo: 'vec4', uWallTop: 'vec4', uWallHigh: 'vec3',
  uWallCol: 'vec3', uWallLit: 'vec3', uFringe: 'vec3', uUnder: 'vec3',
  uShelf: 'vec4', uStrip: 'vec4', uWallShape: 'vec4', uWallHaze: 'vec4', uBillow: 'vec4',
  uSheet0: 'vec4', uSheet1: 'vec4', uSheet2: 'vec4', uSheet3: 'vec4',
  uSheetCol: 'vec3', uWallGlow: 'vec3', uWallLDir: 'vec3', uFog: 'vec4',
  uStreak: 'vec4', uStreakCol: 'vec3', uShelf2: 'vec4', uFace2: 'vec4', uFace3: 'vec4', uFace4: 'vec4',
  uGround: 'vec4', uGround2: 'vec4', uAlb: 'vec3',
  uRiverO: 'vec2', uRiverD: 'vec2', uRiverA: 'vec4', uRiverB: 'vec4', uSparkCol: 'vec3', uBudCol: 'vec3',
  uRipple: 'float', uPxA: 'float', uMist: 'vec4', uRain: 'vec4',
};

// Flatten a look and a ground variant into the uniform values the materials receive.
// stand: [x, z] where the river passes (beside the visitor's feet).
export function lookUniforms(lookName, groundName, headingDeg, stand) {
  const L = LOOKS[lookName], GR = GROUNDS[groundName], W = L.wall;
  const S3 = { scallop: 1, pouch: 0.3, hang: 0.4, torn: 1, scud: 1, dissolve: 0.5, ...W.shelf3 };
  const F3 = { small: 1, striate: 1, topCut: 0, fadeY: 1e9, rim: 1, stretchY: 0.8, lightUp: 0, ...W.face3 };
  const wAz = (headingDeg + W.relAz) * DEG;
  const n = [Math.cos(wAz), Math.sin(wAz)];
  const t = [-n[1], n[0]];   // along the wall, toward the right as seen from the camera
  const sheets = [];
  for (let i = 0; i < 4; i++) sheets.push(L.sheets[i] || [0, 0, 1, 0]);
  const R = L.river;
  const right = [-Math.sin(headingDeg * DEG), Math.cos(headingDeg * DEG)];
  const sa = (headingDeg + L.streak[2]) * DEG;
  const u = {
    uExposure: L.exposure, uZenith: L.zenith, uHorizon: L.horizon,
    uBand: L.band.col, uBandDir: [Math.cos((headingDeg + L.band.relAz) * DEG), Math.sin((headingDeg + L.band.relAz) * DEG)],
    uBandK: [L.band.pow, L.band.fall, 0, 0],
    uGlowDir: dir(headingDeg + L.glow.relAz, L.glow.elev), uGlowCol: L.glow.col,
    uGlowW: [L.glow.wide, L.glow.tight, L.glow.wideDeg * DEG, L.glow.tightDeg * DEG],
    uKeyDir: dir(headingDeg + L.key.relAz, L.key.elev), uKeyCol: L.key.col,
    uAmbSky: L.ambSky, uAmbGround: L.ambGround,
    uWallN: n, uWallT: t, uWallGeo: [W.D, Math.tan(W.lean * DEG), W.grow, W.half],
    uWallTop: [W.hazeY[0], W.hazeY[1], W.side[0], W.side[1]], uWallHigh: W.high,
    uWallCol: W.col, uWallLit: W.lit, uFringe: W.fringe, uUnder: W.under,
    uShelf: [W.shelf.h, W.shelf.R, W.shelf.front, W.shelf.tatter], uStrip: [W.strip.s0, W.strip.s1, W.strip.k, 0],
    uWallShape: [W.rain, W.towers, W.rainLit ?? 0, 0], uWallHaze: [W.aerial, W.low[0], W.low[1], W.relief],
    uBillow: W.billow.map((s) => 1 / s),
    uSheetCol: L.sheetCol, uWallGlow: L.wallGlow, uWallLDir: dir(headingDeg + W.relAz, 22),
    uFog: [L.fog[0], L.fog[1], 0, 0],
    uStreak: [L.streak[0], L.streak[1], L.streak[3], 0], uStreakCol: L.streakCol,
    uShelf2: [S3.scallop, S3.pouch, S3.hang, S3.torn],
    uFace2: [F3.small, F3.striate, F3.topCut, F3.fadeY],
    uFace3: [F3.rim, F3.stretchY, S3.scud, S3.dissolve],
    uFace4: [F3.lightUp, 0, 0, 0],
    uGround: [GR.wl, GR.crackW1, GR.crackW2, GR.wet], uGround2: [GR.crackGlow, GR.crackDark, GR.deepW ?? 0, 0], uAlb: GR.alb,
    uRiverO: [stand[0] + right[0] * 3.5, stand[1] + right[1] * 3.5], uRiverD: [n[0], n[1]],
    uRiverA: [R.amp, R.wl, R.ph, R.w0], uRiverB: [R.grow, R.glow, Math.cos(sa), Math.sin(sa)],
    uSparkCol: [0.74, 0.64, 1.0], uBudCol: [0.62, 0.42, 1.0],
    uRipple: L.ripple ?? 1, uPxA: 0.001,
    uMist: L.mist ?? [0, 1, 30, 1], uRain: [L.rain ?? 0, 0, 0, 0],
  };
  sheets.forEach((s, i) => { u[`uSheet${i}`] = s; });
  return u;
}

// the river's description for height.js river(), from the same values
export function riverOf(u) {
  return { o: u.uRiverO, d: u.uRiverD, amp: u.uRiverA[0], wl: u.uRiverA[1], ph: u.uRiverA[2], w0: u.uRiverA[3], grow: u.uRiverB[0] };
}
