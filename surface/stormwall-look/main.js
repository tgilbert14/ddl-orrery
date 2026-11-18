// Stormwall, step 1: the look test. One still of the frozen sea under the wall, no loop.
//   look=far|near|after    the three times: the calm, the light has come, the trailing edge
//   ground=a               sea ice (round five; round four's B, the dry cracked plain, is retired)
//   pose=stand|ledge       standing on the ice, or on the hummock of old ice behind
//   r=webgpu|webgl2        WebGPURenderer on WebGPU, or the same with forceWebGL
//   seed=N                 where the sparks and the growths fall (default 1)
//   bench=1                time the frame: batched, synced, and (WebGL2) the GPU timer (see below)
//   clean=1                hide the readout (stills for the sheets)
// window.__lookTest.ready is set once the still is drawn (and the bench, if asked, has run).

import { ICE, GROUNDS, GRID, POSES, CAM, LOOKS, DEG, lookUniforms, riverOf } from '../worlds/stormwall/params.js';
import { ground, surface, edgeAt, vnoise } from '../worlds/stormwall/height.js';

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

// ---- the growths (round five): ice-crusted mineral spires. A rough column of dark mineral, leaning,
// knobbled, narrowing as it rises, its top broken or drawn to a point; on its windward side rime has
// grown out into the wind (thicker high up, feathered), and snow lies on its foot and ledges. Each
// spire is built in world space and all are merged into one static geometry (one draw, no instance
// buffer to upload each frame). Each vertex carries aBud: [phi / 2pi, height up the spire (m), rime
// 0..1, seam 0..1 (a faint light in a seam up one side, on some spires)].
const WIND = [Math.cos(ICE.windDeg * DEG), Math.sin(ICE.windDeg * DEG)];
const hash01 = (i) => { let h = Math.imul((i | 0) ^ 0x9e3779b9, 0x85ebca6b) >>> 0; h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function spireInto(out, r, base, H, R0, seamOn) {
  const NP = 22, NY = 30;
  const lean = [(r() - 0.5) * 0.16 + 0.05 * -WIND[0], (r() - 0.5) * 0.16 + 0.05 * -WIND[1]];
  const broken = r() < 0.55, ph0 = r() * 6.28, nF = 5 + Math.floor(r() * 5), seamPhi = r() * 6.28, seedT = Math.floor(r() * 1000);
  const sw = [r() * 6.28, 0.12 + 0.15 * r(), 2 + 3 * r()];
  const v0 = out.pos.length / 3;
  for (let j = 0; j <= NY; j++) {
    const t = j / NY;
    let y = H * t;
    let R = R0 * (1.25 - 0.95 * Math.pow(t, 0.8)) * (1 + sw[1] * Math.sin(t * sw[2] * 3.1 + sw[0]));
    const cap = broken ? 0.9 : 0.78;
    if (t > cap) { const c = (t - cap) / (1 - cap); R *= broken ? Math.sqrt(Math.max(1 - c * c, 0)) : 1 - c; if (broken) y = H * (cap + (1 - cap) * 0.3 * c); }
    if (j === 0) R *= 1.35;                                     // its foot spreads into the snow
    for (let i = 0; i <= NP; i++) {
      const phi = (i / NP) * Math.PI * 2, cp = Math.cos(phi), sp = Math.sin(phi);
      const knob = vnoise(cp * 2.1 + y * 1.3 + base[0], sp * 2.1 - y * 1.7 + base[2]) * 0.22 + vnoise(cp * 5 + y * 4, sp * 5 - y * 3.5) * 0.09;
      const fl = 0.08 * Math.sin(phi * nF + ph0 + 0.9 * vnoise(cp + y, sp - y));
      // rime: on the side facing into the wind (the wind blows toward WIND), feathered, more higher up
      const wind = -(cp * WIND[0] + sp * WIND[1]);
      const rime = Math.max(0, wind - 0.1) / 0.9 * (0.35 + 0.65 * Math.min(1, t * 1.8)) * (0.6 + 0.4 * vnoise(cp * 9 + y * 11, sp * 9 - y * 7));
      // broken ledges: the radius steps in and out at uneven heights
      const tier = 0.1 * (hash01(Math.floor(y * 2.3 + vnoise(cp * 1.3, sp * 1.3) * 0.6) + seedT) - 0.5);
      const k = 1 + knob + fl + tier + 0.55 * rime * (0.8 + 0.4 * vnoise(y * 23 + cp * 3, sp * 7));
      const rr = R * k;
      out.pos.push(base[0] + cp * rr + lean[0] * y, base[1] + y, base[2] + sp * rr + lean[1] * y);
      let dphi = Math.atan2(Math.sin(phi - seamPhi), Math.cos(phi - seamPhi));
      const seam = seamOn ? Math.exp(-(dphi * dphi) / 0.006) * (t > 0.2 && t < 0.8 ? 1 : 0) : 0;
      out.dat.push(i / NP, y, Math.min(1, rime * 1.6), seam);
    }
  }
  for (let j = 0; j < NY; j++) for (let i = 0; i < NP; i++) {
    const a = v0 + j * (NP + 1) + i, b = a + 1, c = a + NP + 1, d = c + 1;
    out.idx.push(a, c, b, b, c, d);
  }
  // close the top
  const top = out.pos.length / 3, last = v0 + NY * (NP + 1);
  let cx = 0, cy = 0, cz = 0;
  for (let i = 0; i < NP; i++) { cx += out.pos[(last + i) * 3]; cy += out.pos[(last + i) * 3 + 1]; cz += out.pos[(last + i) * 3 + 2]; }
  out.pos.push(cx / NP, cy / NP + (broken ? 0.01 : 0.03), cz / NP); out.dat.push(0, H, 0.5, 0);
  for (let i = 0; i < NP; i++) out.idx.push(last + i, top, last + i + 1);
}
function growthGeometry(THREE, out) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(out.pos), 3));
  g.setAttribute('aBud', new THREE.BufferAttribute(new Float32Array(out.dat), 4));
  g.setIndex(new THREE.BufferAttribute(out.pos.length / 3 > 65535 ? new Uint32Array(out.idx) : new Uint16Array(out.idx), 1));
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
  const eye = [ps.x, surface(ps.x, ps.z) + ps.eye, ps.z];
  const headingDeg = CAM.headingDeg;
  const values = lookUniforms(look, gName, headingDeg, [st.x, st.z]);

  // ---- renderer
  let THREE, renderer, mats, backend;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  try {
    THREE = await import('three/webgpu');
    const { createTslMaterials } = await import('../worlds/stormwall/tsl-material.js');
    const { iceTextures } = await import('../worlds/stormwall/ice-bake.js');
    renderer = new THREE.WebGPURenderer({ antialias: true, forceWebGL: rName === 'webgl2', powerPreference: 'high-performance' });
    const [, ice] = await Promise.all([renderer.init(), iceTextures(THREE)]);
    state.iceBake = { ms: ice.ms, workers: ice.workers };
    mats = createTslMaterials(values, ice);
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
    const v = new THREE.Vector3(x, surface(x, z) + 0.2, z).project(camera);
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

  // ---- sparks (round five): the light runs under the ice and breaks out as thin streaks only over
  // open water and where a crack reaches the surface: along the river, a few centimetres up, running
  // along the crack or the water's edge, or straight away from the wall; each seen in the water
  const lights = [], refl = [];
  const addLight = (p, radius, strength, kind) => {
    lights.push(p[0], p[1], p[2], radius, strength, kind, 0);
    const m = mirror(p);
    if (m) refl.push(m.Q[0], m.Q[1] + 0.003, m.Q[2], radius * m.ratio, strength * 0.3, kind, 0);
  };
  const SA = [], SB = [], SD = [], RA = [], RB = [], RD = [];
  const away = [-values.uWallN[0], -values.uWallN[1]];
  const lenK = look === 'near' ? 1 : 0.6;
  let sparks = 0, tries = 0;
  const nSp = L.river.count;
  while (sparks < nSp && tries < nSp * 60) {
    tries++;
    const a = -25 + 1100 * Math.pow(rnd(), 1.7);
    const c = R.amp * Math.sin(a / R.wl + R.ph) + R.amp * 0.4 * Math.sin(a / (R.wl * 0.37) + 1.3);
    const w = R.w0 * (1 + Math.max(a, 0) / R.grow);
    const gauss = Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(2 * Math.PI * rnd());
    const lat = c + gauss * w * 0.7071;
    const x = R.o[0] + R.d[0] * a - R.d[1] * lat, z = R.o[1] + R.d[1] * a + R.d[0] * lat;
    if ((x - eye[0]) * fwd[0] + (z - eye[2]) * fwd[1] < 1.2) continue;
    const g = ground(x, z);
    const water = g[1] > g[0] + 0.002;
    const [eu, ek] = edgeAt(x, z);
    // a crack reaching the surface: a plain seam, a refrozen lead's edge or a rafted edge, within a hand
    const crack = !water && ek !== 1 && ek !== 3 && eu < 0.12 + 0.25 * rnd();
    if (!water && !crack) continue;
    if (!inView(x, z)) continue;
    // direction of travel: along the crack or the water's edge (the level line of the edge distance),
    // else straight away from the wall
    let d = away;
    const e = 0.08, gx = edgeAt(x + e, z)[0] - eu, gz = edgeAt(x, z + e)[0] - eu;
    const gl = Math.hypot(gx, gz);
    if (gl > 1e-4 && (crack || eu < 1.5 + 2 * rnd())) { d = [-gz / gl, gx / gl]; if (d[0] * away[0] + d[1] * away[1] < 0) d = [-d[0], -d[1]]; }
    const tw = (rnd() - 0.5) * 0.35, ct = Math.cos(tw), st = Math.sin(tw);
    d = [d[0] * ct - d[1] * st, d[0] * st + d[1] * ct];
    const len = lenK * (0.12 + 0.75 * Math.pow(rnd(), 1.5)) * (crack ? 0.6 : 1);
    const lift = 0.012 + 0.05 * Math.pow(rnd(), 3);
    const tx = x - d[0] * len, tz = z - d[1] * len;
    const head = [x, surface(x, z) + lift, z], tail = [tx, surface(tx, tz) + lift, tz];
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

  // ---- growths: sparse clusters of spires on thick floes, none nearer than 25 m; a faint light in a
  // seam on some (far off, beyond 150 m, only a point of light shows it)
  const B = L.buds;
  const gOut = { pos: [], dat: [], idx: [] };
  let budCount = 0, seams = 0;
  for (let ci = 0; ci < B.clusters; ci++) {
    const r = 28 + 420 * Math.pow(rnd(), 1.15);
    const az = (headingDeg + (rnd() - 0.5) * 1.5 * (vfov * aspect > 60 ? 75 : 60)) * DEG;
    const cx = eye[0] + Math.cos(az) * r, cz = eye[2] + Math.sin(az) * r;
    const n = 2 + Math.floor(rnd() * 6);
    const big = 0.7 + 0.8 * rnd();
    for (let k = 0; k < n; k++) {
      const rr = 0.4 + 3.2 * Math.sqrt(rnd()), aa = rnd() * Math.PI * 2;
      const x = cx + Math.cos(aa) * rr, z = cz + Math.sin(aa) * rr;
      const g = ground(x, z);
      if (g[1] > g[0] - 0.01 || g[2] > 0.05 || g[3] > 0.1 || g[0] < 0.12) continue;   // thick floe, dry, not on a ridge
      const d = Math.hypot(x - eye[0], z - eye[2]);
      if (d < 25) continue;
      const H = big * (1.1 + 2.6 * Math.pow(rnd(), 1.4)) * (k === 0 ? 1.3 : 1);
      const seamOn = rnd() < B.open * 0.45;
      spireInto(gOut, rnd, [x, g[0] - 0.08, z], H, 0.16 + 0.1 * rnd() + 0.05 * H, seamOn);
      budCount++;
      if (seamOn) {
        seams++;
        if (d > 150) addLight([x, g[0] + 0.5 * H, z], 0.01, 0.35 + 0.3 * rnd(), 1);
      }
    }
  }
  // far rows: a few uneven lines of faint points of light running out across the ice toward the wall
  // (in near they are out beyond an uneven front)
  const [nRows, rowOut, rowGone] = B.rows;
  const wallAz = Math.atan2(values.uWallN[1], values.uWallN[0]);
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
      if (!inView(x, z, 1.05)) continue;
      addLight([x, g[0] + 1.2, z], 0.02, 0.9 + 0.8 * rnd(), 1);
    }
  }
  const cores = { length: seams };
  if (gOut.pos.length) {
    const mesh = new THREE.Mesh(growthGeometry(THREE, gOut), mats.makeBudMaterial());
    mesh.frustumCulled = false;
    scene.add(mesh);
  }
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

  mats.bakeFog(renderer);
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
    // (round five) three measures. batched: N frames back to back, the GPU drained once at the end
    // (throughput, as in rounds two to four). synced: the GPU drained after every frame (includes a
    // round trip each frame). gpu (WebGL2 only): the GPU's own time per synced frame, from timer
    // queries. On WebGL2 the batched figure is not a frame cost: frames queued to the canvas are
    // elided or stalled unpredictably (a sky-only frame measured 0.15 ms batched, 1.62 ms synced), so
    // the WebGL2 figure to read is gpu (or synced)
    const N = 200, NS = 100, WARM = 30, RUNS = 3;
    const frame = (i) => { aim(headingDeg + (i % 40) * 0.01); renderer.render(scene, camera); };
    for (let i = 0; i < WARM; i++) frame(i);
    await gpuFinish();
    const runs = [], sruns = [], gruns = [];
    for (let r = 0; r < RUNS; r++) {
      await nextFrame();
      const t0 = performance.now();
      for (let i = 0; i < N; i++) frame(i);
      await gpuFinish();
      runs.push((performance.now() - t0) / N);
    }
    const tq = gl && gl.getExtension('EXT_disjoint_timer_query_webgl2');
    for (let r = 0; r < RUNS; r++) {
      await nextFrame();
      const qs = [];
      const t0 = performance.now();
      for (let i = 0; i < NS; i++) {
        let qq = null;
        if (tq) { qq = gl.createQuery(); gl.beginQuery(tq.TIME_ELAPSED_EXT, qq); }
        frame(i);
        if (tq) { gl.endQuery(tq.TIME_ELAPSED_EXT); qs.push(qq); }
        await gpuFinish();
      }
      sruns.push((performance.now() - t0) / NS);
      if (tq) {
        for (let k = 0; k < 100 && !gl.getQueryParameter(qs[qs.length - 1], gl.QUERY_RESULT_AVAILABLE); k++) await nextFrame();
        const ok = !gl.getParameter(tq.GPU_DISJOINT_EXT);
        const ms = qs.map((qq) => gl.getQueryParameter(qq, gl.QUERY_RESULT) / 1e6);
        qs.forEach((qq) => gl.deleteQuery(qq));
        if (ok) gruns.push(median(ms));
      }
    }
    const f2 = (a) => a.map((x) => +x.toFixed(2));
    state.bench = { frames: N, runs: f2(runs), msPerFrameMedian: +median(runs).toFixed(2),
      synced: f2(sruns), syncedMedian: +median(sruns).toFixed(2),
      gpu: gruns.length ? f2(gruns) : null, gpuMedian: gruns.length ? +median(gruns).toFixed(2) : null };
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
    typeof b === 'object' ? `bench: batched ${b.msPerFrameMedian} ms/frame (${b.runs.join(', ')}); synced ${b.syncedMedian} (${b.synced.join(', ')})${b.gpu ? `; GPU timer ${b.gpuMedian} (${b.gpu.join(', ')})` : ''}` : 'bench: off (add bench=1)',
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
