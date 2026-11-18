// Stormwall, step 1: the look test. One still of the tempest plain under the wall, no loop.
//   look=far|near|after    the three times: the calm, the light has come, the trailing edge
//   ground=a|b             A wet terraces (the world's ground), B dry cracked plain (a switch only)
//   pose=stand|ledge       standing on the plain, or on the low ledge behind
//   r=webgpu|webgl2        WebGPURenderer on WebGPU, or the same with forceWebGL
//   seed=N                 where the sparks and the buds fall (default 1)
//   bench=1                time uncapped throughput (200 frames, three runs, median)
//   clean=1                hide the readout (stills for the sheets)
// window.__lookTest.ready is set once the still is drawn (and the bench, if asked, has run).

import { G, GROUNDS, GRID, POSES, CAM, LOOKS, DEG, lookUniforms, riverOf } from '../worlds/stormwall/params.js';
import { ground, surface, cracks, vnoise } from '../worlds/stormwall/height.js';

const RENDERERS = ['webgpu', 'webgl2'];
const q = new URLSearchParams(location.search);
const readoutEl = document.getElementById('readout');
const state = (window.__lookTest = { ready: false });

function show(lines) { readoutEl.textContent = lines.filter(Boolean).join('\n'); }

function poster(msg, err) {
  const p = document.getElementById('poster');
  p.hidden = false;
  p.querySelector('p').textContent = msg;
  state.error = String(err?.message || err || msg);
  state.ready = true;
  show(['look test did not start', state.error]);
}

function showIndex() {
  const nav = document.getElementById('index');
  nav.hidden = false;
  readoutEl.hidden = true;
  const list = nav.querySelector('ul');
  for (const look of Object.keys(LOOKS)) {
    for (const gr of ['a']) {
      for (const pose of Object.keys(POSES)) {
        const li = document.createElement('li');
        li.append(`${look} / ${pose}: `);
        for (const r of RENDERERS) {
          for (const bench of [false, true]) {
            const a = document.createElement('a');
            a.href = `?look=${look}&ground=${gr}&pose=${pose}&r=${r}${bench ? '&bench=1' : ''}`;
            a.textContent = bench ? `${r} bench` : r;
            li.append(a, ' ');
          }
        }
        list.append(li);
      }
    }
  }
  state.ready = true;
}

// a camera-centred polar grid (the Dust Sea look test's): rings spaced so cells stay about square near.
// (round four) only the wedge of azimuths the camera can see (a0..a1, radians), at the same density
// as the full ring had: the full ring's vertex shading, three quarters of it off screen, was a third
// of the frame. A walking build would turn the wedge with the camera.
function buildGrid(THREE, a0, a1) {
  const S = GRID.segments;
  const ratio = 1 + (2 * Math.PI) / S;
  const radii = [];
  // (round four) past about 15 m the rings are spaced to stay a pixel or so apart on screen (seen
  // from standing height a ring step dr at r spans about eye * dr / r^2), not square: square cells
  // there are many rings to a pixel, and the ground's shading was paid several times over per pixel
  for (let r = GRID.r0; r < GRID.rMax; r += Math.max(r * (ratio - 1), GRID.ringK * r * r)) radii.push(r);
  radii.push(GRID.rMax);
  const n = Math.ceil(((a1 - a0) / (2 * Math.PI)) * S) + 1;   // vertices across the wedge
  const pos = new Float32Array(radii.length * n * 3);
  let o = 0;
  for (const r of radii) {
    for (let j = 0; j < n; j++) {
      const a = a0 + ((a1 - a0) * j) / (n - 1);
      pos[o++] = r * Math.cos(a); pos[o++] = 0; pos[o++] = r * Math.sin(a);
    }
  }
  const idx = new Uint32Array((radii.length - 1) * (n - 1) * 6);
  let k = 0;
  for (let i = 0; i < radii.length - 1; i++) {
    const a = i * n, b = (i + 1) * n;
    for (let j = 0; j < n - 1; j++) {
      idx[k++] = a + j; idx[k++] = a + j + 1; idx[k++] = b + j;
      idx[k++] = a + j + 1; idx[k++] = b + j + 1; idx[k++] = b + j;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  return { geometry: g, vertices: pos.length / 3, triangles: idx.length / 3 };
}

// ---- the buds (round four): mineral growths, not pods. A column of weathered stone like tufa or a
// barnacle: fluted with uneven vertical ridges, ringed with growth bands, bulging and narrowing as it
// rises, leaning, its top rounded or broken off, its foot sunk in a skirt of grit. Matte, the stone's
// own colour. Three variants. Each vertex carries aBud: [phi / 2pi, height 0..1, cavity 0..1, seam
// 0..1]; an open bud's light shows only as a faint seam up one side.
function budGeometry(THREE, variant) {
  const NP = 20, NY = 18, H = 0.58;
  const r = rng(91 + variant * 17);
  const nR = 7 + Math.floor(r() * 5), ph0 = r() * 6.28, lean = (r() - 0.5) * 0.18, broken = r() < 0.67;
  const swell = [r() * 6.28, 0.08 + 0.1 * r()], seamPhi = r() * 6.28;
  const pos = [], dat = [];
  for (let j = 0; j <= NY; j++) {
    const t = j / NY;
    // the profile: a skirt of grit at the foot, then the column, then the top
    let y, R;
    if (t < 0.16) { const u = t / 0.16; y = -0.07 + 0.13 * u; R = 0.30 - 0.13 * Math.pow(u, 0.6); }
    else {
      const u = (t - 0.16) / 0.84;
      y = 0.06 + (H - 0.06) * u;
      R = 0.2 * (1 - 0.5 * u) * (1 + swell[1] * Math.sin(u * 5.2 + swell[0]));
      const cap = broken ? 0.9 : 0.8;
      if (u > cap) { const c = (u - cap) / (1 - cap); R *= Math.sqrt(Math.max(1 - c * c, 0)) * (broken ? 1 : 1); if (broken) y = 0.06 + (H - 0.06) * (cap + (1 - cap) * 0.35 * c); }
    }
    for (let i = 0; i <= NP; i++) {
      const phi = (i / NP) * Math.PI * 2, cp = Math.cos(phi), sp = Math.sin(phi);
      const skirt = t < 0.16 ? 1 - t / 0.16 : 0;
      const wob = vnoise(cp * 1.7 + y * 2 + variant * 3, sp * 1.7 - y * 2.5);
      const fl = Math.pow(Math.abs(Math.sin(phi * nR / 2 + ph0 + 0.8 * wob)), 0.6);     // flutes
      const band = Math.sin(y * 46 + 2.5 * vnoise(cp * 2 + 7, sp * 2 + y * 3));            // growth rings
      const pit = vnoise(cp * 6 + y * 9 + variant, sp * 6 - y * 7);
      const k = 1 + (1 - skirt) * (0.13 * (fl - 0.6) + 0.035 * band + 0.06 * pit) + skirt * 0.25 * vnoise(cp * 3 + 9, sp * 3);
      const cav = Math.min(Math.max((1 - fl) * 0.7 + (0.5 - 0.5 * band) * 0.3, 0), 1) * (1 - skirt);
      let dphi = Math.atan2(Math.sin(phi - seamPhi), Math.cos(phi - seamPhi));
      const seam = Math.exp(-(dphi * dphi) / 0.01) * (t > 0.3 && t < 0.85 ? 1 : 0);
      const rr = R * k;
      pos.push(cp * rr + lean * Math.max(y, 0), y, sp * rr);
      dat.push(i / NP, Math.max(t - 0.16, 0) / 0.84, cav, seam);
    }
  }
  const idx = [];
  for (let j = 0; j < NY; j++) for (let i = 0; i < NP; i++) {
    const a = j * (NP + 1) + i, b = a + 1, c = a + NP + 1, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  // close the top
  const top = pos.length / 3;
  const last = NY * (NP + 1);
  let cx = 0, cy = 0, cz = 0;
  for (let i = 0; i < NP; i++) { cx += pos[(last + i) * 3]; cy += pos[(last + i) * 3 + 1]; cz += pos[(last + i) * 3 + 2]; }
  pos.push(cx / NP, cy / NP + (broken ? 0.005 : 0.02), cz / NP); dat.push(0, 1, 0.3, 0);
  for (let i = 0; i < NP; i++) idx.push(last + i, top, last + i + 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('aBud', new THREE.BufferAttribute(new Float32Array(dat), 4));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const median = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));
function rng(seed) {
  let a = (seed * 2654435761) >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

async function run() {
  const rName = q.get('r') || 'webgpu';
  const look = q.get('look') || 'far';
  const gName = q.get('ground') || 'a';
  const pose = q.get('pose') || 'stand';
  const seed = /^\d+$/.test(q.get('seed') || '') ? +q.get('seed') : 1;
  const bench = q.get('bench') === '1';
  if (!RENDERERS.includes(rName) || !LOOKS[look] || !GROUNDS[gName] || !POSES[pose]) {
    poster(`unknown look: r=${rName} look=${look} ground=${gName} pose=${pose}`);
    return;
  }
  const L = LOOKS[look], GR = GROUNDS[gName], wl = GR.wl;
  Object.assign(state, { requested: rName, look, ground: gName, pose, seed, bench: bench ? 'pending' : 'off' });

  // ---- where to stand
  const ps = POSES[pose], st = POSES.stand;
  const eye = [ps.x, surface(ps.x, ps.z, wl) + ps.eye, ps.z];
  const headingDeg = CAM.headingDeg;
  const values = lookUniforms(look, gName, headingDeg, [st.x, st.z]);

  // ---- renderer
  let THREE, renderer, mats, backend;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  try {
    THREE = await import('three/webgpu');
    const { createTslMaterials } = await import('../worlds/stormwall/tsl-material.js');
    const { stoneTextures } = await import('../worlds/stormwall/stone-bake.js');
    renderer = new THREE.WebGPURenderer({ antialias: true, forceWebGL: rName === 'webgl2', powerPreference: 'high-performance' });
    const [, stone] = await Promise.all([renderer.init(), stoneTextures(THREE)]);
    state.stoneBake = { ms: stone.ms, workers: stone.workers };
    mats = createTslMaterials(values, stone);
    const isGPU = renderer.backend.isWebGPUBackend === true;
    backend = isGPU ? 'WebGPU (WebGPURenderer, TSL)' : 'WebGL2 (WebGPURenderer, TSL)';
    if (rName === 'webgpu' && !isGPU) { backend += ' - FELL BACK: WebGPU did not start'; state.fellBack = true; }
  } catch (e) {
    try { renderer?.dispose(); } catch { /* nothing to free */ }
    poster('Neither WebGPU nor WebGL2 started on this browser.', e);
    return;
  }
  state.backend = backend;
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // the shaders tone-map and encode themselves
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.setPixelRatio(dpr);
  renderer.setSize(window.innerWidth, window.innerHeight);
  document.getElementById('stage').append(renderer.domElement);

  const aspect = window.innerWidth / window.innerHeight;
  const vfov = aspect < 1 ? L.vfovPortrait : L.vfov;
  const camera = new THREE.PerspectiveCamera(vfov, aspect, CAM.near, CAM.far);
  camera.position.set(...eye);
  const aim = (hDeg) => {
    const h = hDeg * DEG, p = L.pitchDeg * DEG;
    camera.lookAt(eye[0] + Math.cos(h) * Math.cos(p), eye[1] + Math.sin(p), eye[2] + Math.sin(h) * Math.cos(p));
  };
  aim(headingDeg);
  camera.updateMatrixWorld(true);
  mats.set('uPxA', (2 * Math.tan((vfov * DEG) / 2)) / renderer.domElement.height);

  // ---- scene: sky sphere first, the ground grid, the buds, the lights
  const scene = new THREE.Scene();
  const sky = new THREE.Mesh(new THREE.SphereGeometry(40000, 64, 32), mats.sky);
  sky.renderOrder = 1; sky.frustumCulled = false; sky.position.set(...eye);   // after the opaque ground and buds
  const hfov = 2 * Math.atan(Math.tan((vfov * DEG) / 2) * aspect);
  const wedge = hfov / 2 + 14 * DEG;
  const grid = buildGrid(THREE, headingDeg * DEG - wedge, headingDeg * DEG + wedge);
  const groundMesh = new THREE.Mesh(grid.geometry, mats.ground);
  groundMesh.frustumCulled = false;
  groundMesh.position.set(eye[0], 0, eye[2]);
  mats.set('uGridOrigin', [eye[0], eye[2]]);
  scene.add(sky, groundMesh);

  const rnd = rng(seed);
  const R = riverOf(values);
  const fwd = [Math.cos(headingDeg * DEG), Math.sin(headingDeg * DEG)];
  const camV = new THREE.Vector3(...eye);
  const inView = (x, z, margin = 1.15) => {
    const v = new THREE.Vector3(x, surface(x, z, wl) + 0.2, z).project(camera);
    return v.z < 1 && Math.abs(v.x) < margin && Math.abs(v.y) < margin;
  };
  // where a light at p is seen in the water: the mirror image across the level of the water it
  // would be seen in, and the point on that water the eye looks at (null when there is no water there)
  const mirror = (p) => {
    let Wl = ground(p[0], p[2], wl)[1];
    for (let it = 0; it < 2; it++) {
      if (Wl < -100 || p[1] <= Wl) return null;
      const img = [p[0], 2 * Wl - p[1], p[2]];
      const t = (eye[1] - Wl) / (eye[1] - img[1]);
      const Q = [eye[0] + t * (img[0] - eye[0]), Wl, eye[2] + t * (img[2] - eye[2])];
      const gq = ground(Q[0], Q[2], wl);
      if (gq[1] > gq[0] + 0.002 && Math.abs(gq[1] - Wl) < 1e-4) {
        const ratio = Math.hypot(Q[0] - eye[0], Q[1] - eye[1], Q[2] - eye[2]) / Math.hypot(img[0] - eye[0], img[1] - eye[1], img[2] - eye[2]);
        return { Q, ratio };
      }
      Wl = gq[1];
    }
    return null;
  };

  // ---- sparks: thin filaments along the river, running away from the wall along the cracks, the
  // ledges' edges and the water's edge, a few centimetres over the stone; each seen in the water
  const lights = [], refl = [];
  const addLight = (p, radius, strength, kind) => {
    lights.push(p[0], p[1], p[2], radius, strength, kind, 0);
    const m = mirror(p);
    if (m) refl.push(m.Q[0], m.Q[1] + 0.003, m.Q[2], radius * m.ratio, strength * 0.3, kind, 0);
  };
  const SA = [], SB = [], SD = [], RA = [], RB = [], RD = [];
  const away = [-values.uWallN[0], -values.uWallN[1]];
  const CXc = Math.cos(G.crackDeg * DEG), CZc = Math.sin(G.crackDeg * DEG);
  const crackT = (CXc * away[0] + CZc * away[1] >= 0) ? [CXc, CZc] : [-CXc, -CZc];
  const lenK = look === 'near' ? 1 : 0.6;
  let sparks = 0, tries = 0;
  const nSp = L.river.count;
  while (sparks < nSp && tries < nSp * 40) {
    tries++;
    const a = -25 + 1100 * Math.pow(rnd(), 1.7);
    const c = R.amp * Math.sin(a / R.wl + R.ph) + R.amp * 0.4 * Math.sin(a / (R.wl * 0.37) + 1.3);
    const w = R.w0 * (1 + Math.max(a, 0) / R.grow);
    const gauss = Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(2 * Math.PI * rnd());
    const lat = c + gauss * w * 0.7071;
    const x = R.o[0] + R.d[0] * a - R.d[1] * lat, z = R.o[1] + R.d[1] * a + R.d[0] * lat;
    if ((x - eye[0]) * fwd[0] + (z - eye[2]) * fwd[1] < 1.2) continue;
    const ck = cracks(x, z);
    const g = ground(x, z, wl);
    const edge = Math.exp(-Math.abs(g[1] - g[0]) / 0.012);           // the water's edge
    const toCrack = Math.exp(-ck[0] / (GR.crackW1 * 4 + 0.15)) * 0.8 + Math.exp(-ck[1] / 0.12) * 0.25;
    if (rnd() > 0.04 + 0.96 * Math.min(1, toCrack * toCrack + edge * 0.5)) continue;
    if (!inView(x, z)) continue;
    // direction of travel: along the crack, or along the water's edge, else straight away from the wall
    let d = away;
    if (toCrack > edge * 0.6 && toCrack > 0.25) d = crackT;
    else if (edge > 0.3) {
      const e = 0.05, gx = ground(x + e, z, wl)[0] - g[0], gz = ground(x, z + e, wl)[0] - g[0];
      const gl = Math.hypot(gx, gz);
      if (gl > 1e-6) { d = [-gz / gl, gx / gl]; if (d[0] * away[0] + d[1] * away[1] < 0) d = [-d[0], -d[1]]; }
    }
    const tw = (rnd() - 0.5) * 0.35, ct = Math.cos(tw), st = Math.sin(tw);
    d = [d[0] * ct - d[1] * st, d[0] * st + d[1] * ct];
    const len = lenK * (0.12 + 0.75 * Math.pow(rnd(), 1.5));
    const lift = 0.012 + 0.05 * Math.pow(rnd(), 3) + (gName === 'b' && ck[0] < GR.crackW1 ? -0.01 : 0);
    const tx = x - d[0] * len, tz = z - d[1] * len;
    const head = [x, surface(x, z, wl) + lift, z], tail = [tx, surface(tx, tz, wl) + lift, tz];
    const dist = Math.hypot(x - eye[0], z - eye[2]);
    // far streaks dim (a dense band of them must not add up to white at the horizon)
    const s = (1.2 + 4 * Math.pow(rnd(), 2)) * (0.25 + 0.75 * Math.exp(-dist / 260)) * (L.river.dim ?? 1);
    const hw = 0.0012 + 0.0016 * rnd();
    SA.push(...tail); SB.push(...head); SD.push(hw, s, 0, 0);
    const m = mirror(head);
    if (m) {
      const W = m.Q[1];
      RA.push(tail[0], 2 * W - tail[1], tail[2]); RB.push(head[0], 2 * W - head[1], head[2]); RD.push(hw, s * 0.35, 0, 0);
    }
    sparks++;
  }
  const streakOf = (A, Bv, D, reflections) => {
    if (!A.length) return;
    scene.add(mats.makeStreaks(A.length / 3, new Float32Array(A), new Float32Array(Bv), new Float32Array(D), reflections));
  };
  streakOf(SA, SB, SD, false);
  streakOf(RA, RB, RD, true);

  // ---- buds: clusters on dry stone; shut near the sparks, open (a violet light inside) elsewhere
  const B = L.buds;
  const NV = 3, inst = [[], [], []], cores = [];
  const m4 = new THREE.Matrix4(), qt = new THREE.Quaternion(), sc = new THREE.Vector3(), eu = new THREE.Euler();
  let budCount = 0;
  for (let ci = 0; ci < B.clusters; ci++) {
    // (round four) none nearer than about 25 m, most beyond 60 m
    const r = 25 + 520 * Math.pow(rnd(), 0.85);
    const az = (headingDeg + (rnd() - 0.5) * 1.6 * (vfov * aspect > 60 ? 75 : 60)) * DEG;
    const cx = eye[0] + Math.cos(az) * r, cz = eye[2] + Math.sin(az) * r;
    const n = 3 + Math.floor(rnd() * 8);
    for (let k = 0; k < n; k++) {
      const rr = 0.15 + 1.1 * Math.sqrt(rnd()), aa = rnd() * Math.PI * 2;
      const x = cx + Math.cos(aa) * rr, z = cz + Math.sin(aa) * rr;
      const g = ground(x, z, wl);
      if (g[1] > g[0] - 0.006) continue;                               // not in the water
      const e = 0.15, gx = ground(x + e, z, wl)[0] - g[0], gz = ground(x, z + e, wl)[0] - g[0];
      if (Math.hypot(gx, gz) / e > 0.35) continue;                     // not on a riser
      if (Math.hypot(x - eye[0], z - eye[2]) < 24) continue;
      const d = Math.hypot(x - eye[0], z - eye[2]);
      const s = 0.7 + 0.6 * rnd();
      let isOpen = true;
      if (B.closeR > 0) {
        // the lights go out in an uneven front from the wall's side toward the visitor: shut near,
        // out up to goneR (rows of points already dark), still lit beyond
        const lat = (x - eye[0]) * -fwd[1] + (z - eye[2]) * fwd[0];
        const front = B.goneR + 70 * Math.sin(lat / 23 + 1.1) + 40 * Math.sin(lat / 9.3);
        isOpen = d > front || (d > B.closeR && rnd() < B.open * 0.2);
      }
      // irregular in height and lean, sunk a little in the grit
      eu.set((rnd() - 0.5) * 0.4, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.4);
      const sy = s * (0.5 + 0.8 * Math.pow(rnd(), 1.5));
      qt.setFromEuler(eu); sc.set(s * (0.8 + 0.4 * rnd()), sy, s * (0.8 + 0.4 * rnd()));
      m4.compose(new THREE.Vector3(x, g[0] - 0.05 * s, z), qt, sc);
      inst[Math.floor(rnd() * NV) % NV].push([m4.clone(), isOpen ? 1 : 0]);
      budCount++;
      if (isOpen) {
        cores.push(1);
        // far off a bud is only a point of light; nearer, only its faint seam shows it
        if (d > 120) addLight([x, g[0] + 0.45 * sy, z], 0.01, 0.5 + 0.4 * rnd(), 1);
      }
    }
  }
  // ---- far rows: lines of bud lights running out across the plain toward the wall, points only
  // (scale: they shrink to nothing long before the wall's foot). In near the lights are out beyond
  // an uneven front: the closing has already passed out there.
  const [nRows, rowOut, rowGone] = B.rows;
  const wallAz = Math.atan2(values.uWallN[1], values.uWallN[0]);
  for (let ri = 0; ri < nRows; ri++) {
    const az = wallAz + (rnd() - 0.5) * 1.5;
    const r0 = 60 + 220 * rnd();
    const lat0 = (rnd() - 0.5) * 0.7 * r0;
    const ox = eye[0] + Math.cos(az) * r0 - Math.sin(az) * lat0, oz = eye[2] + Math.sin(az) * r0 + Math.cos(az) * lat0;
    const dd = wallAz + (rnd() - 0.5) * 0.5, dx = Math.cos(dd), dz = Math.sin(dd);
    const gone = rowGone > 0 ? rowGone * (0.75 + 0.5 * rnd()) : Infinity;
    for (let u = 0; u < rowOut; u += 5 + 9 * rnd()) {
      const wig = 6 * Math.sin(u / 47 + ri) ;
      const x = ox + dx * u - dz * wig, z = oz + dz * u + dx * wig;
      const d = Math.hypot(x - eye[0], z - eye[2]);
      if (d > gone || rnd() < 0.15) continue;
      const g = ground(x, z, wl);
      if (g[1] > g[0] - 0.006) continue;
      if (!inView(x, z, 1.05)) continue;
      addLight([x, g[0] + 0.35, z], 0.02, 1.6 + 1.0 * rnd(), 1);
    }
  }

  const budGroup = new THREE.Group();
  for (let v = 0; v < NV; v++) {
    const list = inst[v];
    if (!list.length) continue;
    const core = new Float32Array(list.length * 4);
    list.forEach(([, o], i) => core.set([0, 0, 0, o], i * 4));
    const mesh = new THREE.InstancedMesh(budGeometry(THREE, v), mats.makeBudMaterial(new THREE.InstancedBufferAttribute(core, 4)), list.length);
    list.forEach(([m], i) => mesh.setMatrixAt(i, m));
    mesh.frustumCulled = false;
    budGroup.add(mesh);
  }
  scene.add(budGroup);
  const spriteOf = (arr, reflections) => {
    const n = arr.length / 7;
    if (!n) return null;
    const pos = new Float32Array(n * 3), dat = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      pos.set(arr.slice(i * 7, i * 7 + 3), i * 3);
      dat.set(arr.slice(i * 7 + 3, i * 7 + 7), i * 4);
    }
    const s = mats.makeLights(n, pos, dat, reflections);
    scene.add(s);
    return s;
  };
  spriteOf(lights, false);
  spriteOf(refl, true);

  const isGPU = renderer.backend?.isWebGPUBackend === true;
  const gl = isGPU ? null : renderer.backend.gl;
  const px = new Uint8Array(4);
  const gpuFinish = async () => {
    if (isGPU) await renderer.backend.device.queue.onSubmittedWorkDone();
    else gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  };

  // ---- first frame (includes shader compile)
  renderer.render(scene, camera);
  await gpuFinish();
  state.firstFrameMs = Math.round(performance.now());
  Object.assign(state, {
    canvas: [renderer.domElement.width, renderer.domElement.height],
    css: [window.innerWidth, window.innerHeight], dpr,
    camera: { x: +eye[0].toFixed(2), y: +eye[1].toFixed(3), z: +eye[2].toFixed(2), headingDeg, pitchDeg: L.pitchDeg, vfov },
    grid: { vertices: grid.vertices, triangles: grid.triangles },
    sparks, reflections: refl.length / 7 + RA.length / 3, buds: budCount, budsOpen: cores.length,
  });

  try { state.probe = await runProbe(THREE, renderer, mats, eye, wl); } catch (e) { state.probe = { error: String(e?.message || e) }; }

  if (bench) {
    const N = 200, WARM = 30, RUNS = 3;
    const frame = (i) => { aim(headingDeg + (i % 40) * 0.01); renderer.render(scene, camera); };
    for (let i = 0; i < WARM; i++) frame(i);
    await gpuFinish();
    const runs = [];
    for (let r = 0; r < RUNS; r++) {
      await nextFrame();
      const t0 = performance.now();
      for (let i = 0; i < N; i++) frame(i);
      await gpuFinish();
      runs.push((performance.now() - t0) / N);
    }
    state.bench = { frames: N, runs: runs.map((x) => +x.toFixed(2)), msPerFrameMedian: +median(runs).toFixed(2) };
  }

  aim(headingDeg);
  renderer.render(scene, camera);
  await gpuFinish();
  await nextFrame(); await nextFrame();

  const b = state.bench, pr = state.probe;
  show([
    `Stormwall look test - ${look}, ground ${gName.toUpperCase()}, ${pose}, seed ${seed}`,
    `renderer asked: ${rName}; running on: ${backend}`,
    `canvas: ${state.canvas[0]} x ${state.canvas[1]} px (CSS ${state.css[0]} x ${state.css[1]}, DPR ${dpr})`,
    `grid: ${grid.vertices.toLocaleString()} vertices; sparks ${sparks} (+${state.reflections} seen in the water); buds ${budCount} (${cores.length} open)`,
    `first frame: ${state.firstFrameMs} ms after navigation start (includes shader compile)`,
    pr?.error ? `height check: failed (${pr.error})` : `height check: GPU vs height.js at ${pr.points} points, max |dh| ${pr.maxDiff.toExponential(2)} m, max |dW| ${pr.maxDiffW.toExponential(2)} m`,
    typeof b === 'object' ? `bench: ${b.msPerFrameMedian} ms/frame median of ${b.runs.join(', ')} (${b.frames} frames each; throughput, GPU drained after N back-to-back frames)` : 'bench: off (add bench=1)',
  ]);
  state.ready = true;
}

async function runProbe(THREE, renderer, mats, eye, wl) {
  mats.set('uProbeO', [eye[0], eye[2]]);
  const scene = new THREE.Scene();
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mats.probe);
  quad.frustumCulled = false;
  scene.add(quad);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const rt = new THREE.RenderTarget(8, 8, { type: THREE.FloatType, depthBuffer: false });
  renderer.setRenderTarget(rt); renderer.render(scene, cam); renderer.setRenderTarget(null);
  const data = await renderer.readRenderTargetPixelsAsync(rt, 0, 0, 8, 8);
  rt.dispose();
  const stride = data.length > 256 ? (data.length - 32) / 7 : 32;
  let maxDiff = 0, maxDiffW = 0, points = 0;
  for (let i = 0; i < 64; i++) {
    const o = Math.floor(i / 8) * stride + (i % 8) * 4;
    const ix = Math.round(data[o + 2]), iy = Math.round(data[o + 3]);
    const x = eye[0] + ix * 13.7 - iy * 5.1, z = eye[2] + iy * 11.3 + ix * 2.9;
    const g = ground(x, z, wl);
    maxDiff = Math.max(maxDiff, Math.abs(data[o] - g[0]));
    // a point can sit on a tread edge where float and double floor() differ; count the level only
    // where both agree on the tread
    if (Math.abs(data[o + 1] - g[1]) < 0.3 || g[1] < -100) maxDiffW = Math.max(maxDiffW, g[1] < -100 ? Math.abs(data[o + 1] - g[1]) / 1e4 : Math.abs(data[o + 1] - g[1]));
    points++;
  }
  return { points, maxDiff, maxDiffW };
}

if ([...q.keys()].length === 0) showIndex();
else run().catch((e) => poster('The look test stopped with an error.', e));
