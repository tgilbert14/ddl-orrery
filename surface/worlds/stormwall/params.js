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
  microF: [1 / 7.5, 1 / 2.1], microA: [0.07, 0.022], // relief on a tread; pools lie in its low places
  ledge: { x: -18, z: 0, r: 11, h: 3.2, edge: 0.35, warpF: 1 / 6, warpA: 2.4 },
  crackDeg: 64,         // the bedding: cracks run along this heading
  crack1: { along: 22, across: 6.5, seed: 0.37, warp: 4, warpL: 9 },   // long major cracks
  crack2: { along: 6.0, across: 2.3, seed: 11.3, warp: 0.8, warpL: 4 },  // short minor ones
  strata: 7.5,          // bands per metre of height on a riser's face
};

// the two ground variants for the owner to choose between
export const GROUNDS = {
  // A, wet terraces: about a third of the near ground under water, the stone wet everywhere
  a: { wl: -0.024, crackW1: 0.03, crackW2: 0.012, wet: 1.0, alb: [0.050, 0.048, 0.056], crackGlow: 0.0, crackDark: 0.25 },
  // B, dry cracked plain: almost no water, deep wide cracks that carry the sparks
  b: { wl: -0.065, crackW1: 0.09, crackW2: 0.03, wet: 0.18, alb: [0.085, 0.079, 0.082], crackGlow: 1.0, crackDark: 0.04 },
};

export const GRID = { segments: 1024, r0: 0.2, rMax: 9000 };

// where the visitor stands, and how the camera looks (the same ground in every look, so the looks
// compare like for like); the ledge pose stands on the ledge behind, near its front edge
export const POSES = {
  stand: { x: 0, z: 0, eye: 1.7 },
  ledge: { x: -11.5, z: 0, eye: 1.7 },
};
export const CAM = { headingDeg: 0, near: 0.1, far: 60000 };

// ---------------------------------------------------------------- the three looks
// wall: relAz of its centre line, D distance of its foot (m), lean (deg, + toward the camera),
// H mean top height (m), half: half its length (m), shelf: the paler torn lip [height, thickness],
// rain: the contrast of the rain curtains under the lip, topSoft: how far down the top dissolves (m),
// aerial: haze per metre between the eye and the wall, low: [strength, e-folding height] of its own
// haze low down, billow: the cloud cells (m), largest first
// sheets: light deep inside the wall [s along the wall from its centre (m), height (m), radius (m),
// strength]; sheetCol their colour; wallGlow the share of it that reaches the ground (from the wall)
// river: the sparks' band (see height.js river) in the view frame: amp, wl, ph, w0, grow, and how
// many sparks and how bright the glow they cast on the stone
// buds: clusters, closeR (buds nearer than this are shut), goneR (lights out up to this far, in an
// uneven front), open (share of the shut ones that are only half shut)
export const LOOKS = {
  far: {
    pitchDeg: 1.2, vfov: 44, vfovPortrait: 64, exposure: 1.15,
    zenith: [0.050, 0.055, 0.095], horizon: [0.26, 0.27, 0.35],
    band: { col: [0.62, 0.64, 0.74], relAz: 115, pow: 2.2, fall: 9 },
    glow: { col: [0.5, 0.52, 0.62], relAz: 125, elev: 4, wide: 0.10, tight: 0.0, wideDeg: 40, tightDeg: 6 },
    key: { relAz: 125, elev: 9, col: [0.55, 0.57, 0.68] },
    ambSky: [0.20, 0.21, 0.29], ambGround: [0.035, 0.035, 0.045],
    wall: { relAz: -14, D: 40000, lean: 0, H: 9000, half: 40000, shelf: [1500, 560], rain: 0.55, topSoft: 1500,
      col: [0.018, 0.018, 0.036], lit: [0.13, 0.13, 0.17], fringe: [0.24, 0.24, 0.31], relief: 0.35,
      aerial: 1 / 90000, low: [0.4, 1600], billow: [2600, 1100, 420, 160] },
    sheets: [[-5200, 3200, 1900, 0.35], [6800, 2600, 1500, 0.22], [1500, 5200, 2600, 0.18]],
    sheetCol: [0.70, 0.62, 1.30], wallGlow: [0.0, 0.0, 0.0],
    fog: [1 / 32000, 1 / 18000],
    river: { amp: 6, wl: 55, ph: 0.6, w0: 1.4, grow: 300, count: 700, glow: 0.25 },
    buds: { clusters: 70, closeR: 0, goneR: 0, open: 1 },
  },
  near: {
    pitchDeg: 7.5, vfov: 58, vfovPortrait: 78, exposure: 1.5,
    zenith: [0.010, 0.010, 0.020], horizon: [0.045, 0.043, 0.068],
    band: { col: [0.13, 0.125, 0.17], relAz: 95, pow: 1.6, fall: 10 },
    glow: { col: [0, 0, 0], relAz: 0, elev: 0, wide: 0, tight: 0, wideDeg: 30, tightDeg: 5 },
    key: { relAz: 175, elev: 6, col: [0.06, 0.06, 0.08] },
    ambSky: [0.030, 0.030, 0.055], ambGround: [0.008, 0.008, 0.012],
    wall: { relAz: -26, D: 3800, lean: 17, H: 16000, half: 7600, shelf: [720, 240], rain: 1.0, topSoft: 2200,
      col: [0.065, 0.062, 0.11], lit: [0.03, 0.03, 0.05], fringe: [0.10, 0.10, 0.13], relief: 0.8,
      aerial: 1 / 20000, low: [0.35, 700], billow: [1900, 780, 310, 125] },
    sheets: [[-2600, 900, 700, 0.6], [900, 1500, 900, 0.3], [3300, 800, 650, 0.45], [-5200, 1500, 900, 0.25]],
    sheetCol: [0.78, 0.64, 1.45], wallGlow: [0.08, 0.068, 0.15],
    fog: [1 / 3000, 1 / 1400],
    river: { amp: 9, wl: 70, ph: 0.4, w0: 3.5, grow: 160, count: 9000, glow: 0.8 },
    buds: { clusters: 90, closeR: 70, goneR: 260, open: 0.15 },
  },
  after: {
    pitchDeg: 1.8, vfov: 46, vfovPortrait: 66, exposure: 1.2,
    zenith: [0.060, 0.040, 0.135], horizon: [0.30, 0.20, 0.30],
    band: { col: [0.95, 0.52, 0.30], relAz: 34, pow: 3.5, fall: 16 },
    glow: { col: [1.2, 0.58, 0.28], relAz: 34, elev: 0.6, wide: 0.30, tight: 0.9, wideDeg: 28, tightDeg: 5 },
    key: { relAz: 34, elev: 3, col: [0.95, 0.55, 0.32] },
    ambSky: [0.14, 0.10, 0.22], ambGround: [0.05, 0.034, 0.04],
    wall: { relAz: -58, D: 9500, lean: -8, H: 12500, half: 13000, shelf: [900, 300], rain: 0.7, topSoft: 1800,
      col: [0.07, 0.05, 0.12], lit: [0.42, 0.22, 0.15], fringe: [0.32, 0.20, 0.24], relief: 0.5,
      aerial: 1 / 32000, low: [0.3, 1200], billow: [2000, 850, 330, 130] },
    sheets: [[-3000, 3500, 1800, 0.35], [2500, 2200, 1200, 0.25]],
    sheetCol: [0.70, 0.55, 1.30], wallGlow: [0.0, 0.0, 0.0],
    fog: [1 / 16000, 1 / 9000],
    river: { amp: 5, wl: 50, ph: 2.0, w0: 0.8, grow: 400, count: 150, glow: 0.05 },
    buds: { clusters: 110, closeR: 0, goneR: 0, open: 1 },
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
  uWallN: 'vec2', uWallT: 'vec2', uWallGeo: 'vec4', uWallCol: 'vec3', uWallLit: 'vec3', uFringe: 'vec3',
  uWallShape: 'vec4', uWallHaze: 'vec4', uBillow: 'vec4',
  uSheet0: 'vec4', uSheet1: 'vec4', uSheet2: 'vec4', uSheet3: 'vec4', uSheet4: 'vec4', uSheet5: 'vec4',
  uSheetCol: 'vec3', uWallGlow: 'vec3', uWallLDir: 'vec3', uFog: 'vec4',
  uGround: 'vec4', uGround2: 'vec4', uAlb: 'vec3',
  uRiverO: 'vec2', uRiverD: 'vec2', uRiverA: 'vec4', uRiverB: 'vec4', uSparkCol: 'vec3', uBudCol: 'vec3',
  uRipple: 'float', uPxA: 'float',
};

// Flatten a look and a ground variant into the uniform values the materials receive.
// stand: [x, z] where the river passes (beside the visitor's feet).
export function lookUniforms(lookName, groundName, headingDeg, stand) {
  const L = LOOKS[lookName], GR = GROUNDS[groundName], W = L.wall;
  const wAz = (headingDeg + W.relAz) * DEG;
  const n = [Math.cos(wAz), Math.sin(wAz)];
  const t = [-n[1], n[0]];   // along the wall, toward the right as seen from the camera
  const sheets = [];
  for (let i = 0; i < 6; i++) sheets.push(L.sheets[i] || [0, 0, 1, 0]);
  const R = L.river;
  const right = [-Math.sin(headingDeg * DEG), Math.cos(headingDeg * DEG)];
  const u = {
    uExposure: L.exposure, uZenith: L.zenith, uHorizon: L.horizon,
    uBand: L.band.col, uBandDir: [Math.cos((headingDeg + L.band.relAz) * DEG), Math.sin((headingDeg + L.band.relAz) * DEG)],
    uBandK: [L.band.pow, L.band.fall, 0, 0],
    uGlowDir: dir(headingDeg + L.glow.relAz, L.glow.elev), uGlowCol: L.glow.col,
    uGlowW: [L.glow.wide, L.glow.tight, L.glow.wideDeg * DEG, L.glow.tightDeg * DEG],
    uKeyDir: dir(headingDeg + L.key.relAz, L.key.elev), uKeyCol: L.key.col,
    uAmbSky: L.ambSky, uAmbGround: L.ambGround,
    uWallN: n, uWallT: t, uWallGeo: [W.D, Math.tan(W.lean * DEG), W.H, W.half],
    uWallCol: W.col, uWallLit: W.lit, uFringe: W.fringe,
    uWallShape: [W.shelf[0], W.shelf[1], W.rain, W.topSoft], uWallHaze: [W.aerial, W.low[0], W.low[1], W.relief],
    uBillow: W.billow.map((s) => 1 / s),
    uSheetCol: L.sheetCol, uWallGlow: L.wallGlow, uWallLDir: dir(headingDeg + W.relAz, 22),
    uFog: [L.fog[0], L.fog[1], 0, 0],
    uGround: [GR.wl, GR.crackW1, GR.crackW2, GR.wet], uGround2: [GR.crackGlow, GR.crackDark, 0, 0], uAlb: GR.alb,
    uRiverO: [stand[0] + right[0] * 3.5, stand[1] + right[1] * 3.5], uRiverD: [n[0], n[1]],
    uRiverA: [R.amp, R.wl, R.ph, R.w0], uRiverB: [R.grow, R.glow, 0, 0],
    uSparkCol: [0.74, 0.62, 1.0], uBudCol: [0.62, 0.42, 1.0],
    uRipple: L.ripple ?? 1, uPxA: 0.001,
  };
  sheets.forEach((s, i) => { u[`uSheet${i}`] = s; });
  return u;
}

// the river's description for height.js river(), from the same values
export function riverOf(u) {
  return { o: u.uRiverO, d: u.uRiverD, amp: u.uRiverA[0], wl: u.uRiverA[1], ph: u.uRiverA[2], w0: u.uRiverA[3], grow: u.uRiverB[0] };
}
