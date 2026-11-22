// Stormwall look test: every number the ground, the sky, the wall and the lights use, in one place.
// height.js (JavaScript) and tsl-material.js (WebGPURenderer, both backends) read from here.
// Units: metres and radians; +y up. Azimuths: x toward z, so a positive relAz is to the right of
// the view heading on screen. Colours are linear RGB.

export const DEG = Math.PI / 180;

// ---------------------------------------------------------------- ground (round five: sea ice)
// The plain is pack ice over a black ocean (the owner, 18 Nov 2026). Floes are the cells of a warped
// Voronoi (cell metres a cell), each with its own freeboard and a slight tilt; a few are thin ice or
// (toward the open sea) gone. Every edge between two floes is one of: a plain step (a closed seam), an
// open lead (water, a rim of new grey ice), a refrozen lead (dark glassy ice a little lower), a
// pressure ridge (tilted broken blocks a metre or two high), or a rafted edge (one plate ridden over
// the next by a hand to a metre, its edge broken). Heights in metres above the sea.
export const ICE = {
  floe: { cell: 30, jit: 0.8, warpL: 90, warpA: 13, warp2L: 21, warp2A: 2.2 },
  level: [0.2, 0.42],      // a thick floe's freeboard
  tilt: 0.004,             // its tilt (m over m)
  thin: 0.06,              // a thin floe's freeboard
  pThin: 0.0,              // share of floes that are thin (round five: none; thin ice is in the leads)
  sea: -0.6,               // the "ground" under open water (the shader draws it as deep ocean)
  newIce: 0.012,           // the rim of new grey ice along an open lead
  refrozen: 0.03,          // a refrozen lead's surface
  // which kind an edge is: leads, refrozen leads and ridges run in long chains along the level lines
  // of slow noises taken at the edge's middle (lines: [wavelength m, offset x, offset z]; band: how near
  // the line, in noise units), with a few strays (p...); rafted edges are a share of the rest
  leadLine: [240, 4.12, -8.1], leadBand: 0.075, pLead: 0.03,
  ridgeLine: [150, -5.3, 2.9], refBand: 0.075, ridgeAt: 0.42, ridgeBand: 0.17, pRidge: 0.07, pRaft: 0.33,
  lead: [0.5, 11],         // an open lead's half width, narrowest to widest (m)
  rim: 0.4,                // its rim of new ice and slush (m; round six: thinner, 0.9 before)
  ref: [0.6, 5],           // a refrozen lead's half width
  ridgeH: [0.55, 1.3],     // a pressure ridge's sail height (round seven: low, mostly under 1.5 m; was 0.7 to 2.1)
  ridgeW: 1.9,             // its half width per metre of height (+ 0.6 m)
  // (round seven) its blocks are slabs and plates: long along the ridge, thin across it, each leaning
  // its own way (a steep tilt across: a plate on edge or leaning shows as a ramp up to a broken crest)
  block: [1.25, 0.5],      // its plates along and across (m)
  blockTilt: [0.7, 2.6],   // their tilt along and across (m over m, at most)
  blockSlope: 5.0,         // the steepest a step between two plates may be (m over m)
  ridgeFill: [0.6, 0.1],   // drifted snow over the ridge: a share of its height, and its wander
  ridgeRamp: 0.9,          // (round seven) the drift reaches this much further up the windward side
  // (round seven) where the visitor stands there is no ridge: none within r[0] m of the line between
  // the two poses, full beyond r[1] (a ridge there ends in a drifted joint)
  ridgeClear: [24, 34],
  raft: [0.6, 3.2],        // how far the overriding plate reaches over the other (m)
  raftRise: [0.08, 0.5],   // how far its edge stands over its own floe (a hand to most of a metre)
  rag: [0.24, 0.06],       // an edge's wander and its broken notches (m)
  // (calm1, the walk only: height.js RAFT_WALK, tsl-material.js WALK) a rafted plate's broken edge is not one even
  // step along its whole length: its brink wanders a further wander m over about wl m and is frayed by fray m over
  // frayL; its rise dies down to lo of itself in stretches (len m) and varies by vary with the fray; in other stretches a
  // drift ramp up to bury m wide lies against its face (the same noise as the low stretches), and everywhere its face slopes over up to slope m with
  // the wander (one noise for both: where the brink juts out its face is broken down further); the rise's stretches fade
  // out between fadeTop m onto the plate that rides over
  raftWalk: { wander: 0.3, wl: 2.2, fray: 0.1, frayL: 0.55, lo: 0.35, len: 3.2, vary: 0.35, bury: 1.1, slope: 0.3, fadeTop: [0.4, 1.6] },
  joint: 0.7,              // a plain joint between floes is a drift of snow this wide (m), not a cut step
  microF: [1 / 9, 1 / 2.7], microA: [0.06, 0.016],  // hummocks and drifts on a floe
  pPool: 0.22, pool: 0.03,  // share of floes with melt pools, and how far below the floe's level they lie
  // the open sea: far off, the floes thin out and go, in a sector about this heading
  // (round eight) wider and nearer: loose pack from about r[0] m, open sea beyond about r[1], a sector
  // about deg; bergs on it: [azimuth deg, distance m, radius m, height m] (round nine: the nearer one,
  // at 760 m, is gone: in near it read as a barge)
  open: { deg: 20, cos: [0.80, 0.94], r: [90, 240], bergs: [[27, 2100, 120, 19]] },
  // (edge pass, the third-person walk only: height.js SEA_BANK) where a floe has gone to open sea it went along
  // a level line of the openness, cut through the floe with no width at all: a cliff of 0.9 m the ground grid
  // drew as saw teeth along a ruler-straight line. Instead the floe goes down to the sea over a bank of half
  // width w (m) (wFar m more per metre from the eye on the GPU only, past w / wFar m: CPU and GPU agree about
  // the walker), at a distance from the level line measured in metres (the openness's own slope, in closed form),
  // the line broken by jag: waves [kx, kz (rad/m), phase, amplitude m] for its long wander, and a value noise
  // [wavelength m, amplitude m] for its broken run. (edge2) The jag's slope stays under 0.8 everywhere, so the line
  // never folds back on itself (edge1's, up to 2.3, closed on itself in small rings of ice standing in the water).
  // slump: along the margin the ice sags toward the water over shelf m inland of the bank, by up to max of its
  // freeboard, in bands [k1 rad/m, bent by k2, phase] a dozen metres across: the bank's face tall in places, slumped
  // to nothing in others
  seaBank: { w: 0.8, wFar: 0.012, jag: { waves: [[0.19, 0.13, 1.3, 1.6], [-0.17, 0.33, 4.1, 0.6]], noise: [6.0, 0.4] },
    slump: { k1: [0.43, -0.31], k2: [0.07, 0.11], ph: 1.7, max: 0.9, shelf: 2.5 } },
  // (calm1) an open lead's bank in a walk in third person (with the sea bank, height.js SEA_BANK): the floe goes down
  // to the rim of new ice over a bank w m wide (on the GPU as much wider as the sea bank widens with distance from the
  // eye), from the rim's middle outward, its brink moved by jag [m, wavelength m]; wet: where the bank has come down past
  // wet[0] of the way to the rim (moved by wet[1] per m of the jag) its ice is wet and dark (thin as a refrozen lead's)
  leadBank: { w: 0.9, jag: [[0.3, 2.7]], wet: [0.6, 0.6] },
  windDeg: -40,            // the wind blows toward this heading (sastrugi, scour, drifts, blowing snow,
                           // rime): from behind the visitor's right, so the rimed faces look back at them
};

// (round eight) the ground in front of the visitor, a closed form of its own laid over the floe (height.js
// fore and the shading), out to r m from the standing point:
//   seam: the lit fracture (near only; round nine: none in far and after). pts its line (x, z): it lies
//     on the drifted joint a faded ridge leaves (traced from height.js edgeAt), entering the view from the
//     right and running to the lead; branch a short fracture off it; half the bare strip's half width
//     (none, widest, m): it pinches out under drift for long stretches; wander its small-scale wander
//   lip: (round nine) a short, low rafted step off to the left, mostly drifted over: from a to b, the far
//     plate ridden up rise m at its broken edge, settling over back m, a drift tail tail m in its lee; in
//     stretches a ramp of drift up to bury m wide covers its face
//   frag: small ice fragments, mostly buried: one chance p per cell (m) between r[0] and r[1] m, half
//     size (m), height (m)
export const FORE = {
  r: 40,
  seam: {
    pts: [[4.0, 4.98], [7.0, 5.86], [10.0, 6.52], [13.0, 7.26], [16.0, 7.8], [19.0, 8.31], [22.0, 8.79], [24.5, 9.27], [27.2, 9.92]],
    branch: [[14.2, 7.42], [15.6, 6.55], [17.1, 6.1], [18.9, 5.3]],
    half: [0.0, 0.25], wander: 0.05,
  },
  lip: { a: [8.5, -6.8], b: [21.5, -12.6], rise: [0.05, 0.15], back: 1.4, tail: 1.6, wander: 0.25, bury: 1.1 },
  frag: { cell: 2.3, p: 0.09, r: [6, 30], size: [0.1, 0.28], h: [0.03, 0.09] },
};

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
  // (walk 2; walk 4 rebuilt) the walk's hummock in place of the ledge (the look test keeps the ledge): a grounded
  // pressure hummock about (x, z). Its own frame: a along the wind (ICE.windDeg, + downwind, the lee), b across.
  // drift: the snow over it, a mound H m high whose crest lies a0 m along, falling over Lw m to windward (short,
  // steep) and Ll m to the lee (a long drifted tail: the way up), Wb m to each side, warped (warpF, warpA).
  // tails: drift tails downwind of the pile [b, a from, length, height, half width] (m).
  // slabs: rafted, tilted slabs and blocks of old ice pushed up through it [a, b, turn (deg, from the wind),
  // half length, half width, height at its middle, rise along, rise across (m over m), the face's slope (m over
  // m)]: a top plane over a rectangle warped by one shared noise (edge: amplitude, cell m), falling away past its
  // outline at the face's slope (never plumb: a face a metre high spans several mesh cells where it is seen
  // from), its brink rounded over brink m, joined to the drift by a smooth maximum k m wide; the drift buries
  // most of each. lump: the drift's own lumps [m, cell m]. Its bound: everything is 0 beyond R m from (x, z).
  hummock: { x: -18, z: 0, R: 13, k: 0.45, edge: [0.45, 1.6], brink: 0.15, corner: 0.2, lump: [0.07, 2.4],
    drift: { H: 2.45, a0: -0.4, Lw: 5.2, Ll: 12, Wb: 6.4, warpF: 1 / 6, warpA: 0.8 },
    // (humm1) the wind-packed snow on it (m along the wind from the drift's crest, ac; b across): the crest's line wanders
    // (wander m over wanderL m); along it within b[0]..b[1] m of the middle (frayed by bWarp) a raised edge knife m high,
    // knifeW m each side; past lip m on the lee the drift drops by a share drop over dropW m (the cornice), less by up to
    // scallop where its noise (scallopL m along the crest) is low; the lee face under it fluted (flute m, fluteL m down the
    // slope and across); the windward slope grooved by sastrugi (sast m, sastL m along the wind and across)
    crest: { wander: 0.35, wanderL: 3.2, b: [3.2, 6.0], bWarp: 0.8, knife: 0.18, knifeW: 0.45, lip: 0.15, drop: 0.25, dropW: 0.45,
      scallop: 0.6, scallopL: 1.3, flute: 0.14, fluteL: [1.6, 0.6], sast: 0.1, sastL: [3.5, 0.75], way: [0.9, 1.9] },
    tails: [[-2.6, 1.5, 9.5, 0.75, 1.6], [2.3, 1.0, 7.0, 0.55, 1.4]],
    slabs: [
      [-1.0, 0.5, 25, 2.2, 1.5, 2.62, 0.09, -0.08, 1.05],       // the summit: a broad slab tilted a little (the ledge start)
      [-2.9, 3.0, -35, 2.0, 1.0, 2.0, 0.05, 0.62, 1.7],        // up on edge to windward: its edge on the skyline from the stand
      [-2.8, -2.1, 60, 1.8, 1.1, 2.0, -0.42, 0.3, 1.35],
      [-4.4, 0.9, 10, 1.7, 1.1, 1.35, 0.5, 0.05, 1.0],         // rafted, rising toward the pile
      [-0.6, -3.6, -20, 2.0, 1.1, 1.75, 0.2, 0.45, 1.15],
      [-2.2, 4.8, 15, 1.4, 0.9, 1.45, 0.15, 0.55, 1.5],        // leaning out at the windward end
      [-5.6, -2.4, 70, 1.2, 0.9, 0.6, 0.35, 0.3, 0.95],         // rubble at the windward foot, mostly buried
      [-5.7, 3.4, 30, 1.0, 0.8, 0.55, 0.05, 0.5, 0.95],
    ] },
  crackDeg: 64,         // the bedding: cracks run along this heading
  crack1: { along: 22, across: 6.5, seed: 0.37, warp: 4, warpL: 9, bend: 9, bendL: 41 },   // long major cracks (bend: a slow meander, m over m)
  crack2: { along: 6.0, across: 2.3, seed: 11.3, warp: 0.8, warpL: 4, bend: 2.2, bendL: 13 },  // short minor ones
  strata: 7.5,          // bands per metre of height on a riser's face
  // far ledges: rare low mesas out on the plain, a scale cue against the wall's foot. One chance per
  // cell (m); radius and height ranges; none within near of the origin (the standing ground)
  mesa: { cell: 1500, p: 0.42, r: [110, 300], h: [5, 16], near: 900, warp: 45 },
};

// the ground: since round five a single ground, sea ice (ground=a; round four's B, the dry cracked
// plain, is retired). wl: the sea's level; alb: the growths' mineral
export const GROUNDS = {
  a: { wl: 0, crackW1: 0, crackW2: 0, wet: 0, alb: [0.075, 0.078, 0.084], crackGlow: 1, crackDark: 0, deepW: 0 },
};

export const GRID = { segments: 1024, r0: 0.2, rMax: 9000, ringK: 4.6e-4 };   // ringK: far ring spacing, dr = ringK r^2 (round nine: back from 5.3e-4)
// (round seven) the ridges in the middle distance get their own fine mesh: a polar lattice about the
// eye whose cells are k r across and kr k r along the ray (a few pixels; seen from standing height a
// cell along the ray is a sliver, so fewer of them), from r0 to r1 m, laid only in tiles of tile x tile
// cells that a ridge's plates reach. The ground grid there carries only the ridge's drift, under it
export const RIDGE_MESH = { k: 0.0035, kr: 2.5, r0: 20, r1: 150, tile: 8, tw: 0.6 };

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
// (light2, the walk only: placements.js, scene.js) near's sparks drawn as glints of the wall's light on dark water,
// not a field of straight white dashes: shorter and varied (len m: the shortest and longest, the power that makes
// most short), most dim and a few bright (dim: the share the dimmest keeps; pow: how few are bright; k: overall), a
// share blue-violet (blue: the share, and the colour they take of the spark colour), laid along the swell's crests (a
// ground-fixed field about the crests' line across the wind, bending by bend rad over wl m, each turned up to jit rad);
// in the shader softer and tapered at both ends, and brightest looking toward the wall's light (path: the share kept
// looking away from it)
export const GLINTS = { len: [0.04, 0.5, 2.0], dim: 0.08, pow: 5, k: 1.0, blue: 0.45, blueCol: [0.5, 0.62, 1.2],
  bend: 0.55, wl: [9.7, 6.3], jit: 0.35, path: 0.25 };

// river: the sparks' band (see height.js river) in the view frame: amp, wl, ph, w0, grow, and how
// many sparks and how bright the glow they cast on the stone
// buds (round six: the growths): forms [[azimuth as a share of the half field of view, distance m,
// height m], ...], near (none nearer, m), open (chance of a seam light), veil (round seven: more haze
// over the forms nearer than about 700 m); rows: far bud lights in rows
// running out toward the wall [count, out to (m), lights out beyond (m, 0 none)]
export const LOOKS = {
  far: {
    pitchDeg: 2.2, vfov: 44, vfovPortrait: 64, exposure: 1.15,
    zenith: [0.04, 0.054, 0.088], horizon: [0.225, 0.258, 0.33],
    band: { col: [0.55, 0.60, 0.69], relAz: 115, pow: 2.2, fall: 9 },
    glow: { col: [0.43, 0.48, 0.57], relAz: 125, elev: 4, wide: 0.10, tight: 0.0, wideDeg: 40, tightDeg: 6 },
    key: { relAz: 125, elev: 9, col: [0.50, 0.54, 0.63] },
    ambSky: [0.165, 0.19, 0.245], ambGround: [0.05, 0.056, 0.068],
    wall: { relAz: -10, D: 38000, lean: 0, half: 60000, hazeY: [7500, 17000], high: [0.235, 0.27, 0.345], grow: 2600,
      shelf: { h: 1150, R: 820, front: 34500, tatter: 0.6 }, strip: { s0: 9000, s1: 16000, k: 0.55 },
      shelf3: { scallop: 0.35, pouch: 0.1, hang: 0.4, torn: 0.6, scud: 0.85, dissolve: 0.85 },   // (round eight: pouch 0.35 hung as drips)
      face3: { small: 0.35, striate: 0, fadeY: 5000, rim: 0.3, stretchY: 1.25, lightUp: 1.0 },
      towers: 0, rain: 0.6, col: [0.085, 0.10, 0.145], lit: [0.225, 0.265, 0.36], fringe: [0.25, 0.28, 0.36], under: [0.075, 0.085, 0.112], relief: 1.6,
      aerial: 1 / 120000, low: [0.15, 900], billow: [7000, 3000, 1100, 400], side: [0, 1] },
    sheets: [[-7000, 2400, 3400, 0.5], [9000, 3600, 3800, 0.3], [2000, 900, 2400, 0.32]],
    sheetCol: [0.70, 0.62, 1.30], wallGlow: [0.0, 0.0, 0.0],
    streak: [0, 9000, 30, 4000], streakCol: [0, 0, 0],
    fog: [1 / 32000, 1 / 18000],
    river: { amp: 6, wl: 55, ph: 0.6, w0: 1.4, grow: 300, count: 260, glow: 0.15, dim: 0.75 },
    buds: { forms: [[0.42, 520, 34], [-0.62, 900, 52], [0.05, 1700, 70]], near: 60, open: 1, rows: [6, 3200, 0] },
    mist: [0.0007, 0.9, 30, 1.12], rain: 0.35, blow: 0.12, sast: 1.0, waterSky: 0.7, skySide: 1.7, ripple: 0.5, shadow: 0.3,
  },
  near: {
    pitchDeg: 9, vfov: 60, vfovPortrait: 80, exposure: 1.8,
    zenith: [0.012, 0.013, 0.017], horizon: [0.032, 0.033, 0.040],
    band: { col: [0.13, 0.13, 0.15], relAz: 95, pow: 1.6, fall: 10 },
    glow: { col: [0, 0, 0], relAz: 0, elev: 0, wide: 0, tight: 0, wideDeg: 30, tightDeg: 5 },
    key: { relAz: 175, elev: 6, col: [0.05, 0.05, 0.06] },
    ambSky: [0.036, 0.042, 0.056], ambGround: [0.011, 0.013, 0.016],
    wall: { relAz: -4, D: 7400, lean: 34, half: 90000, hazeY: [60000, 90000], high: [0.05, 0.05, 0.06], grow: 3800,
      shelf: { h: 470, R: 560, front: 3600, tatter: 0.9 }, strip: { s0: 2600, s1: 5400, k: 1.0 },
      shelf3: { scallop: 0.7, pouch: 0.35, hang: 0.45, torn: 1, scud: 0.5, dissolve: 0.5 },
      towers: 0.45, rain: 1.0, rainLit: 3.0, col: [0.024, 0.025, 0.031], lit: [0.008, 0.008, 0.010], fringe: [0.055, 0.058, 0.066], under: [0.0018, 0.0019, 0.0026], relief: 1.3,
      aerial: 1 / 26000, low: [0.30, 260], billow: [1500, 640, 260, 110], side: [0, 1] },
    sheets: [[-3800, 2700, 1150, 0.42], [3200, 4100, 1300, 0.24], [600, 1500, 700, 0.2], [900, 200, 1700, 0.6]],
    sheetCol: [0.78, 0.66, 1.45], wallGlow: [0.03, 0.03, 0.052],
    streak: [0, 9000, 30, 4000], streakCol: [0, 0, 0],
    fog: [1 / 5600, 1 / 4200],
    river: { amp: 9, wl: 70, ph: 0.4, w0: 6, grow: 160, count: 5200, glow: 0.8 },
    buds: { forms: [[0.78, 380, 26], [-0.45, 1100, 60]], near: 60, open: 0.35, rows: [9, 2600, 1300], veil: 0.4 },
    rain: 1.0, blow: 0.3, sast: 1.2, skySide: 1.6, ripple: 0.15, shadow: 0.3, waterSky: 0.35,
  },
  after: {
    pitchDeg: 2.6, vfov: 46, vfovPortrait: 66, exposure: 1.2,
    zenith: [0.052, 0.050, 0.118], horizon: [0.25, 0.22, 0.275],
    band: { col: [0.95, 0.55, 0.32], relAz: 34, pow: 3.5, fall: 16 },
    glow: { col: [1.2, 0.58, 0.28], relAz: 34, elev: 0.6, wide: 0.30, tight: 0.9, wideDeg: 28, tightDeg: 5 },
    key: { relAz: 34, elev: 3, col: [0.95, 0.58, 0.36] },
    ambSky: [0.092, 0.112, 0.175], ambGround: [0.06, 0.058, 0.066],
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
    river: { amp: 5, wl: 50, ph: 2.0, w0: 1.6, grow: 400, count: 14, glow: 0.12, dim: 0.7, seek: 10 },
    buds: { forms: [[0.38, 640, 44], [-0.7, 420, 22], [0.9, 1400, 64]], near: 60, open: 1, rows: [6, 3000, 0] },
    mist: [0.0009, 1.0, 26, 1.08], rain: 0, sast: 1.15, skySide: 0.6, shadow: 1, waterSky: 0.25,
  },
};

// ---------------------------------------------------------------- (walk 2) the sky all round
// The look test only ever looked one way. Walking, the wall is a weather front, a long line that curves
// away and thins toward both ends, and the rest of the sky is a sky. Read only by the walk's materials
// (tsl-material.js opts.sky); the look test never reads these.
//   ends: per side of the wall (L: left of its centre line as seen from the eye, R: right), in degrees
//     from the wall's centre bearing: [fade from, fade to, curve from, distance at the end (times D)].
//     Past `curve from` the front lies further off (the face, the shelf and the foot alike, so it sinks
//     toward the horizon and into haze); between `fade from` and `fade to` it thins out, its outline
//     broken by its own billows and a slow noise, its upper parts first (rise: degrees earlier per
//     degree of elevation). keepLook: the look's own end on that side stays (after's right end is in its
//     default view). anvil [from, to] (degrees of elevation): a wall leaning over the eye (near) is not
//     faded above this, so its face goes on overhead as the anvil.
//   deck: the cloud over the rest of the sky, a layer h m up: cells scale m, cover threshold thr (lower:
//     more cloud), soft its edge, patch: broad thin and thick stretches; col, dark (its thick parts),
//     lit (light on the side of the cells toward light, a bearing in degrees and how much); relief;
//     fade: haze per metre along the ray (so it sinks into the horizon's own colour). It is absent
//     within a cone about the default view (clear [inner, outer] degrees about heading 0, pitch 4), where
//     the look's own sky is kept exactly.
//   brk: a break in the deck: bearing (deg), half width [inner, outer] (deg), top [inner, outer] (deg of
//     elevation), and the colour the sky takes low in it (tint, mixed by k)
//   lost: (walk 3) a tower that reaches the cloud goes into the sky over [from, to] degrees of elevation
//   hideDeck: the deck is not worked out where the front stands whole in front of it (a front with no
//     top: far, near); after's front has a top, so its deck is seen over it
export const WALK_SKY = {
  far: {
    ends: { L: [52, 112, 48, 3.2], R: [52, 112, 48, 3.2], rise: 1.4, rag: 9, anvil: null },
    deck: { h: 2600, scale: 2400, thr: 0.18, soft: 0.22, patch: 0.35, col: [0.15, 0.172, 0.222], dark: 0.62, lit: [0.07, 0.075, 0.09, 115], relief: 0.9, fade: 1 / 26000 },
    brk: { az: 115, w: [28, 70], top: [3, 12], tint: [0.50, 0.55, 0.63], k: 0.35 },
    clear: [50, 78], hideDeck: true,
    lost: [4.5, 10],
  },
  near: {
    ends: { L: [62, 128, 50, 3.6], R: [62, 128, 50, 3.6], rise: 0.9, rag: 10, anvil: [16, 46] },
    deck: { h: 1700, scale: 900, thr: 0.05, soft: 0.25, patch: 0.3, col: [0.020, 0.021, 0.027], dark: 0.45, lit: [0.030, 0.032, 0.042, 176], relief: 1.6, fade: 1 / 16000 },
    brk: { az: 176, w: [30, 78], top: [1.5, 12], tint: [0.072, 0.082, 0.104], k: 1.0,
      // (walk 3) the break varies along the horizon: open and brighter about hot [bearing, width], nearly
      // closed elsewhere (bright: its tint's strength [closed, open]). (walk 4) Below the deck, in the band
      // [shafts' top, all of it] (deg of elevation): the light low on the horizon uneven along it [its strength
      // as a share of the tint, up to (deg)]; win: where along the horizon [bearing, half width inner, outer] (deg); shafts of snow (shaft: [strength], shaftCol, lean: deg along the
      // horizon per deg of height, depth: where they end [lowest, highest] (deg; under 0 they reach the ice));
      // scud (strength, scudAt: the deck's base about which it hangs, deg)
      vary: { hot: [146, 26], bright: [0.55, 1.35], win: [190, 70, 105], band: [11, 13], glow: [1.9, 4.0], shaft: [0.92], shaftCol: [0.058, 0.063, 0.076],
        lean: 0.22, depth: [-3.0, 3.5], scud: 0.7, scudAt: 4.5,
        // (humm1) the shafts' variety: lean (its share wandering along the horizon), warp (their spacing, rad), width,
        // strength (the share of them that fades); base: the heavy low cloud base over the quarter looking south from
        // the stand (see tsl-material.js skyColor)
        vary2: { lean: 1.4, warp: 0.16, width: 0.45, strength: 0.7 },
        base: { win: [182, 38, 78], low: [3.2, 7.5], dark: [0.85, 0.55], k: 0.85, gap: 0.55, gapGlow: 1.5 } } },
    clear: [50, 76], hideDeck: true,
    lost: [4, 9.5],
  },
  after: {
    ends: { L: [42, 104, 38, 3.0], R: [200, 210, 200, 1], rise: 1.2, rag: 9, anvil: null, keepLook: 'R' },
    deck: { h: 5200, scale: 1900, thr: 0.58, soft: 0.16, patch: 0.45, col: [0.105, 0.098, 0.15], dark: 0.75, lit: [0.42, 0.24, 0.16, 34], relief: 0.8, fade: 1 / 60000 },
    brk: { az: 34, w: [55, 100], top: [25, 60], tint: [0, 0, 0], k: 0 },
    clear: [52, 80],
    lost: [5, 11],
  },
};

// ---------------------------------------------------------------- uniforms
const dir =(azDeg, elevDeg) => {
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
  uRipple: 'float', uPxA: 'float', uMist: 'vec4', uRain: 'vec4', uIce: 'vec4', uBudVeil: 'float', uOpen: 'vec4',
};

// Flatten a look and a ground variant into the uniform values the materials receive.
// stand: [x, z] where the river passes (beside the visitor's feet).
export function lookUniforms(lookName, groundName, headingDeg, stand) {
  return lookUniformsOf(LOOKS[lookName], groundName, headingDeg, stand);
}
// (light1) the same from a look's numbers (light.js passes a look blended between the times)
export function lookUniformsOf(L, groundName, headingDeg, stand) {
  const GR = GROUNDS[groundName], W = L.wall;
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
    uIce: [L.shadow ?? 1, L.blow ?? 0, L.sast ?? 1.15, L.skySide ?? 0],
    uBudVeil: L.buds.veil ?? 0,
    // (round eight) the water sky: the cloud base over the open sea darker (strength), in the sea's sector
    uOpen: [L.waterSky ?? 0, Math.cos((headingDeg + ICE.open.deg) * DEG), Math.sin((headingDeg + ICE.open.deg) * DEG), 0],
  };
  sheets.forEach((s, i) => { u[`uSheet${i}`] = s; });
  return u;
}

// the river's description for height.js river(), from the same values
export function riverOf(u) {
  return { o: u.uRiverO, d: u.uRiverD, amp: u.uRiverA[0], wl: u.uRiverA[1], ph: u.uRiverA[2], w0: u.uRiverA[3], grow: u.uRiverB[0] };
}

// ---------------------------------------------------------------- the figure (fig1: playbook step 3; fig2)
// The Pilgrim on the ice, per time. Directions are world-fixed (the looks' lights at heading 0).
//   shadow   its cast shadow on the ground: the direction toward the light it is cast from (azimuth,
//            elevation in degrees), which of the ground's lights it takes away ('key' or 'wall'), and
//            how much of it (0..1; 0 builds none). (fig2) far: none (an overcast casts no directional
//            shadow: only the contact shade and the soft sky occlusion under and beside the figure); near:
//            none (the front lights the sky, not the ice: the lantern's own pool and a faint occlusion);
//            after: the low warm key's quarter, the light taken as a broad source 9 degrees up (the bright sky
//            about a 3 degree sun), a shadow back toward the eye whose penumbra widens with the distance from
//            the hem (pen: m per m) and whose strength falls away over reach m. amb: the share of the sky's
//            light it takes too
//   sky      a soft occlusion of the sky's light about the figure (0..1), and how far it reaches (m),
//            pushed away from the brighter side of the sky by skew m
//   wind     the wind on the cloak and the lantern: strength 0..1.1 (the engine's scale) and how much
//            the gusts swing it; it blows toward ICE.windDeg (the sastrugi's wind) in every time
//   lamp     the lantern (engine figure.js LAMP): pool on the ground (linear, before exposure), the
//            glass's brightness and the glow sprite's (display values). A candle lantern is little against
//            far's daylight overcast and most in near's dark
//   pool     (fig2) the pool's own falloff (an extra exp(-d / fall)), how much the body shades it on its far
//            side from the lantern (0..1), and how far from the lantern it is worked out (m)
//   glint    the lantern's highlight in water (0..1)
//   glintIce (fig2) its highlight on bare ice: a streak toward the eye (k; the lobe's width across and along
//            the eye's bearing, in half-vector slope), strongest in near, none on snow
//   cloth    (fig2) the figure's own light (figure-light.js): amb (the sky and ground on it), sheen (the sky in
//            the wet cloth at grazing angles), key (a little diffuse from the key) and rim (a thin line on
//            the side toward a light behind or beside it), lamp and lampRim (the lantern on the cloth, gone
//            within tens of centimetres), rime (snow on what faces up and on the hem), eyes (their strength,
//            gone beyond a few metres), haze (the air between the eye and the figure, per metre)
//   trace    (trace1) the walker's trace on the ground (trace.js, the ground's opts.trace): relief (the trail's
//            slope in the snow's normal, 1 its true slope), tone (trodden snow this much darker: greyer), ao (a dent's
//            floor this much darker at full depth: it takes less of the sky), flat (its
//            sastrugi this much flatter where trodden), shade (how dark a dent's floor and near wall are toward the
//            key, 0: none built), scuff (bare ice: a faint dull, paler matte where scuffed), tick (bare ice: the
//            staff's pale tick), (light2) eye (the share of relief kept seen from eye height: the trough's long walls,
//            seen along their length at a grazing angle, read as a pale and a dark ruled band; the follow camera,
//            3 m up and more, keeps it all). How fast it goes is trace.js TRACE.tau (per time)
export const FIGURE = {
  far: { shadow: { az: 125, elev: 34, from: 'key', k: 0, amb: 0, reach: 6, pen: 0.06 }, sky: { k: 0.6, r: 1.15, skewAz: 115, skew: 0.15 },
    wind: { strength: 0.6, gust: 0.8 }, lamp: { pool: 0.3, body: 0.8, glow: 0.1 }, glint: 1,
    pool: { fall: 1.2, shade: 0.8, reach: 9 }, glintIce: { k: 2, across: 0.09, along: 0.14 },
    cloth: { amb: 1.0, sheen: 0.6, key: 0.6, rim: 0.4, lamp: 0.25, lampRim: 0.12, rime: 0.8, eyes: 0.5, haze: 0.007 },
    trace: { relief: 0.9, tone: 0, ao: 0, flat: 0.25, shade: 0, scuff: 0.35, tick: 0.12, eye: 0.2 } },
  near: { shadow: { az: -4, elev: 22, from: 'wall', k: 0, amb: 0, reach: 6, pen: 0.06 }, sky: { k: 0.4, r: 1.0, skewAz: -4, skew: 0.15 },
    wind: { strength: 1.05, gust: 1.0 }, lamp: { pool: 1.1, body: 1.0, glow: 0.35 }, glint: 1,
    pool: { fall: 1.5, shade: 0.85, reach: 12 }, glintIce: { k: 30, across: 0.09, along: 0.14 },
    cloth: { amb: 1.0, sheen: 0.4, key: 1.0, rim: 1.0, lamp: 0.3, lampRim: 0.35, rime: 1.0, eyes: 0.5, haze: 0.002 },
    trace: { relief: 3.0, tone: 0, ao: 0, flat: 0.25, shade: 0, scuff: 0.35, tick: 0.12, eye: 0.2 } },
  after: { shadow: { az: 34, elev: 9, from: 'key', k: 0.9, amb: 0.4, reach: 13, pen: 0.045 }, sky: { k: 0.35, r: 0.95, skewAz: 34, skew: 0.2 },
    wind: { strength: 0.3, gust: 0.5 }, lamp: { pool: 0.4, body: 0.9, glow: 0.18 }, glint: 1,
    pool: { fall: 1.2, shade: 0.85, reach: 9 }, glintIce: { k: 15, across: 0.09, along: 0.14 },
    cloth: { amb: 1.0, sheen: 0.35, key: 0.06, rim: 5.0, lamp: 0.25, lampRim: 0.2, rime: 0.6, eyes: 0.5, haze: 0.003 },
    trace: { relief: 1.3, tone: 0, ao: 0, flat: 0.25, shade: 0.4, scuff: 0.35, tick: 0.12, eye: 0.35 } },
};
export const figDir = (azDeg, elevDeg) => [Math.cos(elevDeg * DEG) * Math.cos(azDeg * DEG), Math.sin(elevDeg * DEG), Math.cos(elevDeg * DEG) * Math.sin(azDeg * DEG)];
