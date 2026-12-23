// Stormwall walk: where each time's sparks, lights, towers and bergs stand, in world coordinates.
//
// The look test placed them once for its standing eye, inside its view (round nine, seed 1). A walker
// turns and moves, so here they are placed once per time in world coordinates and never move again:
//  - the look's own placement runs first, exactly as it ran (the same random stream, the same camera:
//    the standing pose, heading 0, the time's pitch and field of view, a 1440 x 900 frame), so the
//    default start shows the sparks, towers, rows of lights and the berg the look test showed;
//  - every candidate the look dropped only because it was out of that view (or under the feet) is kept
//    too, its own numbers drawn from a second stream, so the river of sparks and the rows of lights
//    run on all round you at the same density;
//  - reflections are not placed from the eye: each light over water keeps its mirror image and the
//    water's level, and the GPU draws it where the eye sees it on the water (tsl-material.js mirror).
// What stands far off and was placed by azimuth from the eye (the towers, the berg) is kept where the
// look put it. Towers further out are streamed by cell (scene.js).

import * as THREE from 'three/webgpu';
import { LOOKS, ICE, DEG, POSES, GLINTS, riverOf } from './params.js';
import { ground, surface, edgeAt, openness, hummock, HUMMOCK_ON } from './height.js';
import { spireInto, bergInto } from './growths.js';

// the look test's random stream (stormwall-look/main.js rng)
export function rng(seed) {
  let a = (seed * 2654435761) >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const LOOK_FRAME = [1440, 900];   // the look test's stills (the frame its views were placed in)
// (walk 2) the towers every time shares: [azimuth from the standing point (deg, 0 the default heading),
// distance (m), height (m), a seam of light, lost (walk 3: its top goes up into the cloud and is lost in it)].
// Walk 3: not a skyline. Spread round the whole circle at uneven bearings and distances, of strongly
// different sizes, so a 48-degree view holds one clear tower at most (and perhaps one more barely there in
// the haze), some headings none. The default view (heading 0) has one, off to the left, away from the berg
// (bearing 27); the largest, 400 m, stands 1.9 km off behind the left shoulder of the hummock, in near's
// pale break, its top lost in the cloud; the furthest is barely there
export const SHARED_TOWERS = [
  [-21, 820, 44, false, false],
  [94, 1500, 58, true, false],
  [158, 1900, 400, false, true],
  [243, 1100, 30, false, false],
  [300, 4200, 90, false, false],
];

// values: lookUniforms(look, 'a', 0, stand). Returns { streaks: { A, B, D }, refl: { A, B, D } (D.z: the
// water's level), lights: [x, y, z, radius, strength, kind, waterLevel] * n (waterLevel -1e4: none),
// growths: { pos, dat, idx }, counts }
export function placeLook(look, values, seed = 1, { glints = false } = {}) {
  const L = LOOKS[look];
  const ps = POSES.stand;
  const eye = [ps.x, surface(ps.x, ps.z) + ps.eye, ps.z];
  const headingDeg = 0;
  const aspect = LOOK_FRAME[0] / LOOK_FRAME[1];
  const vfov = L.vfov;
  const camera = new THREE.PerspectiveCamera(vfov, aspect, 0.1, 60000);
  camera.position.set(...eye);
  { const h = headingDeg * DEG, p = L.pitchDeg * DEG; camera.lookAt(eye[0] + Math.cos(h) * Math.cos(p), eye[1] + Math.sin(p), eye[2] + Math.sin(h) * Math.cos(p)); }
  camera.updateMatrixWorld(true);
  const hfov = 2 * Math.atan(Math.tan((vfov * DEG) / 2) * aspect);
  const rnd = rng(seed), rnd2 = rng(seed * 7919 + 13);
  const R = riverOf(values);
  const fwd = [Math.cos(headingDeg * DEG), Math.sin(headingDeg * DEG)];
  const v3 = new THREE.Vector3();
  const inView = (x, z, margin = 1.15) => {
    v3.set(x, surface(x, z) + 0.2, z).project(camera);
    return v3.z < 1 && Math.abs(v3.x) < margin && Math.abs(v3.y) < margin;
  };
  // the water a light is seen in: the level under it (-1e4 when none can lie there)
  const waterUnder = (p) => { const W = ground(p[0], p[2])[1]; return W < -100 || p[1] <= W ? -1e4 : W; };

  const lights = [];
  const addLight = (p, radius, strength, kind) => { lights.push(p[0], p[1], p[2], radius, strength, kind, waterUnder(p)); };

  // ---- sparks (the look's loop; the dropped-for-view candidates kept with their own stream)
  const SA = [], SB = [], SD = [], RA = [], RB = [], RD = [];
  const away = [-values.uWallN[0], -values.uWallN[1]];
  const lenK = look === 'near' ? 1 : 0.6;
  let sparks = 0, extra = 0, tries = 0;
  const nSp = L.river.count;
  const seek = L.river.seek ?? 1, maxTries = nSp * (seek > 1 ? 4000 : 60);
  // (light2) near's glints (GLINTS): their own numbers from a third stream, so every draw of the first two (and so
  // every light and berg after the sparks) is the one the look drew
  const G = glints && look === 'near' ? GLINTS : null, rnd3 = G ? rng(seed * 104729 + 71) : null;
  const swell = ((ICE.windDeg + 90) * DEG);
  const make = (x, z, water, crack, eu, r) => {
    let d = away;
    const e = 0.08, gx = edgeAt(x + e, z)[0] - eu, gz = edgeAt(x, z + e)[0] - eu;
    const gl = Math.hypot(gx, gz);
    const alongEdge = gl > 1e-4 && (crack || eu < 1.5 + 2 * r());
    if (alongEdge) { d = [-gz / gl, gx / gl]; if (d[0] * away[0] + d[1] * away[1] < 0) d = [-d[0], -d[1]]; }
    let tw = (r() - 0.5) * 0.35;
    // (on open water, a glint lies along the swell's crest there, not toward the wall)
    if (G && water && !alongEdge) {
      const a = swell + G.bend * (Math.sin(x / G.wl[0] + 0.6 * z / 13.1) + 0.6 * Math.sin(z / G.wl[1] - x / 17.9));
      d = [Math.cos(a), Math.sin(a)]; tw = (rnd3() - 0.5) * 2 * G.jit;
    }
    const ct = Math.cos(tw), st = Math.sin(tw);
    d = [d[0] * ct - d[1] * st, d[0] * st + d[1] * ct];
    let len = lenK * (0.12 + 0.75 * Math.pow(r(), 1.5)) * (crack ? 0.6 : 1);
    if (G) len = (G.len[0] + (G.len[1] - G.len[0]) * Math.pow(rnd3(), G.len[2])) * (crack ? 0.6 : 1);
    const lift = 0.012 + 0.05 * Math.pow(r(), 3);
    const tx = x - d[0] * len, tz = z - d[1] * len;
    const head = [x, surface(x, z) + lift, z], tail = [tx, surface(tx, tz) + lift, tz];
    const dist = Math.hypot(x - eye[0], z - eye[2]);
    let s = (1.2 + 4 * Math.pow(r(), 2)) * (0.25 + 0.75 * Math.exp(-dist / 260)) * (L.river.dim ?? 1);
    const hw = 0.0012 + 0.0016 * r();
    // (most dim, a few bright; a share blue-violet: aD.w, the shader's glint colour)
    let hue = 0;
    if (G) { s *= G.k * (G.dim + (1 - G.dim) * Math.pow(rnd3(), G.pow)); const b = rnd3(); hue = b < G.blue ? 0.35 + 0.65 * (b / G.blue) : 0; }
    // (walk 2: none on the hummock, whose old ice covers the floes' joints; its numbers are drawn all the same)
    if (HUMMOCK_ON.on && (hummock(x, z) > 0.005 || hummock(tx, tz) > 0.005)) return;
    SA.push(...tail); SB.push(...head); SD.push(hw, s, 0, hue);
    const W = waterUnder(head);
    if (W > -100) { RA.push(tail[0], 2 * W - tail[1], tail[2]); RB.push(head[0], 2 * W - head[1], head[2]); RD.push(hw, s * 0.35, W, hue); }
  };
  while (sparks < nSp && tries < maxTries) {
    tries++;
    const a = -25 + 1100 * Math.pow(rnd(), 1.7);
    const c = R.amp * Math.sin(a / R.wl + R.ph) + R.amp * 0.4 * Math.sin(a / (R.wl * 0.37) + 1.3);
    const w = R.w0 * (1 + Math.max(a, 0) / R.grow);
    const gauss = Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(2 * Math.PI * rnd());
    const lat = c + gauss * w * 0.7071 * (seek > 1 && tries % 2 ? seek : 1);
    const x = R.o[0] + R.d[0] * a - R.d[1] * lat, z = R.o[1] + R.d[1] * a + R.d[0] * lat;
    const under = (x - eye[0]) * fwd[0] + (z - eye[2]) * fwd[1] < 1.2;
    // (a candidate under the look's feet: its crack test from the second stream, so the first is untouched)
    const r = under ? rnd2 : rnd;
    const g = ground(x, z);
    const water = g[1] > g[0] + 0.002;
    const [eu, ek] = edgeAt(x, z);
    const crack = !water && ek !== 1 && ek !== 3 && eu < 0.12 + 0.25 * r();
    if (!water && !crack) continue;
    if (openness(x, z) > 0.15) continue;
    if (under || !inView(x, z)) { make(x, z, water, crack, eu, rnd2); extra++; continue; }
    make(x, z, water, crack, eu, rnd);
    sparks++;
  }

  // ---- growths. (walk 2) One world, one set of towers: the same forms at the same world positions in
  // every time (SHARED_TOWERS, built from their own stream), lit and hazed by the time. The look's own
  // per-time forms are still drawn from its stream and thrown away, so every number after them (the
  // rows of lights, the berg) is the one the look drew
  const B = L.buds;
  const gOut = { pos: [], dat: [], idx: [] };
  let budCount = 0, seams = 0;
  const halfH = (hfov / 2) / DEG;
  const nul = { pos: [], dat: [], idx: [] };
  for (let fi = 0; fi < B.forms.length; fi++) {
    const [, rF, hF] = B.forms[fi];
    rnd(); rnd();   // (its azimuth and distance)
    const n = 1 + Math.floor(rnd() * 3);
    for (let k = 0; k <= n; k++) {
      const main = k === 0;
      if (!main) { rnd(); }
      rnd();          // (a piece's offset and bearing; every piece of the look's forms is over 60 m out, so none was skipped)
      const H = main ? hF * (0.85 + 0.3 * rnd()) : hF * (0.12 + 0.3 * rnd());
      const seamOn = main && rnd() < B.open * 0.6;
      nul.pos.length = nul.dat.length = nul.idx.length = 0;
      spireInto(nul, rnd, [0, 0, 0], H * 1.06, H * (0.15 + 0.07 * rnd()), seamOn);
      if (seamOn && rF > 150) rnd();
    }
  }
  const tr = rng(4049);
  for (const [azT, rT, hT, seamT, lostT] of SHARED_TOWERS) {
    const az = azT * DEG;
    const cx = ps.x + Math.cos(az) * rT, cz = ps.z + Math.sin(az) * rT;
    const n = 1 + Math.floor(tr() * 3);
    for (let k = 0; k <= n; k++) {
      const main = k === 0;
      const rr = main ? 0 : hT * (0.35 + 0.6 * tr()), aa = tr() * Math.PI * 2;
      const x = cx + Math.cos(aa) * rr, z = cz + Math.sin(aa) * rr;
      const g = ground(x, z);
      // (walk 3: beside the tallest the broken pieces at its foot stay small, not a second tower)
      const H = main ? hT * (0.85 + 0.3 * tr()) : hT * (0.12 + 0.3 * tr()) * (lostT ? 0.3 : 1);
      const seamOn = main && seamT;
      const d0 = gOut.dat.length;
      spireInto(gOut, tr, [x, Math.max(g[0], 0.2) - 0.06 * H - 0.5, z], H * 1.06, H * (0.15 + 0.07 * tr()), seamOn);
      // (walk 3) a tower whose top is lost in the cloud: its rime share (aBud.z) carries 4 more (the shader's flag)
      if (main && lostT) for (let k = d0 + 2; k < gOut.dat.length; k += 4) gOut.dat[k] += 4;
      budCount++;
      if (seamOn) { seams++; addLight([x, g[0] + 0.35 * H, z], 0.03, 0.4, 1); }
    }
  }
  // far rows of lights out across the ice toward the wall (the look's; the ones out of its view kept)
  const [nRows, rowOut, rowGone] = B.rows;
  const wallAz = Math.atan2(values.uWallN[1], values.uWallN[0]);
  let rowLights = 0;
  for (let ri = 0; ri < nRows; ri++) {
    const az = wallAz + (rnd() - 0.5) * 1.5;
    const r0 = 90 + 260 * rnd();
    const lat0 = (rnd() - 0.5) * 0.7 * r0;
    const ox = eye[0] + Math.cos(az) * r0 - Math.sin(az) * lat0, oz = eye[2] + Math.sin(az) * r0 + Math.cos(az) * lat0;
    const dd = wallAz + (rnd() - 0.5) * 0.5, dx = Math.cos(dd), dz = Math.sin(dd);
    const gone = rowGone > 0 ? rowGone * (0.75 + 0.5 * rnd()) : Infinity;
    for (let u = 0; u < rowOut; u += 9 + 40 * Math.pow(rnd(), 2)) {
      const wig = 14 * Math.sin(u / 61 + ri) + 6 * (rnd() - 0.5);
      const x = ox + dx * u - dz * wig, z = oz + dz * u + dx * wig;
      const d = Math.hypot(x - eye[0], z - eye[2]);
      if (d > gone || rnd() < 0.3) continue;
      const g = ground(x, z);
      if (g[1] > g[0] - 0.006) continue;
      const vis = inView(x, z, 1.05);
      addLight([x, g[0] + 1.2, z], 0.02, 0.9 + 0.8 * (vis ? rnd() : rnd2()), 1);
      rowLights++;
    }
  }
  // tabular bergs out on the open sea
  for (const [azB, dB, RB, HB] of ICE.open.bergs) {
    const az = (headingDeg + azB) * DEG;
    bergInto(gOut, rnd, [eye[0] + Math.cos(az) * dB, -0.4, eye[2] + Math.sin(az) * dB], RB, HB);
    budCount++;
  }
  return {
    streaks: { A: new Float32Array(SA), B: new Float32Array(SB), D: new Float32Array(SD) },
    refl: { A: new Float32Array(RA), B: new Float32Array(RB), D: new Float32Array(RD) },
    lights, growths: gOut,
    counts: { sparks, sparksOutOfView: extra, reflections: RA.length / 3, buds: budCount, seams, rowLights, lights: lights.length / 7 },
  };
}
