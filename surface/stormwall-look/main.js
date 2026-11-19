// Stormwall, step 1: the look test. One still of the frozen sea under the wall, no loop.
//   look=far|near|after    the three times: the calm, the light has come, the trailing edge
//   ground=a               sea ice (round five; round four's B, the dry cracked plain, is retired)
//   pose=stand|ledge       standing on the ice, or on the hummock of old ice behind
//   r=webgpu|webgl2        WebGPURenderer on WebGPU, or the same with forceWebGL
//   seed=N                 where the sparks and the growths fall (default 1)
//   bench=1                time the frame: batched, synced, and (WebGL2) the GPU timer (see below)
//   clean=1                hide the readout (stills for the sheets)
// window.__lookTest.ready is set once the still is drawn (and the bench, if asked, has run).

import { ICE, FORE, GROUNDS, GRID, RIDGE_MESH, POSES, CAM, LOOKS, DEG, lookUniforms, riverOf } from '../worlds/stormwall/params.js';
import { ground, surface, edgeAt, ridgeClear, vnoise, openness, fore } from '../worlds/stormwall/height.js';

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

// (round seven) the ridges' own mesh: a fine polar lattice about the eye (cells k r across, rings
// r_i = r0 (1 + k)^i, spokes every k radians, so neighbouring tiles share their vertices exactly), laid
// only in the tiles of tile x tile cells that a pressure ridge reaches. Heights come from the same
// vertex code as the grid. A tile is tested at its centre first: one nearer to no edge than a ridge's
// widest reach plus its own radius is skipped; else at 5 x 5 points for a ridge's edge near enough
// (only as far as the plates reach, wr at the tallest: beyond that the ridge is its drift, which the grid
// carries)
const RIDGE_REACH = ICE.ridgeH[1] * 1.7 * ICE.ridgeW + 0.6 + 0.2;   // (round eight: ridgeGrow, up to 1.7)
function buildRidgeMesh(THREE, eye, a0, a1) {
  const { k, kr, r0, r1, tile: T } = RIDGE_MESH;
  const nR = Math.ceil(Math.log(r1 / r0) / Math.log(1 + k * kr));
  const ringR = (i) => r0 * Math.pow(1 + k * kr, i);
  const j0 = Math.floor(a0 / k), j1 = Math.ceil(a1 / k);
  const pos = [], idx = [];
  let tiles = 0, tested = 0, rMin = Infinity, rMax = 0;
  const at = (i, j) => { const r = ringR(i), a = j * k; return [eye[0] + r * Math.cos(a), eye[2] + r * Math.sin(a)]; };
  for (let ti = 0; ti < nR; ti += T) {
    for (let tj = j0; tj < j1; tj += T) {
      const iE = Math.min(ti + T, nR), jE = Math.min(tj + T, j1);
      const [cx, cz] = at((ti + iE) / 2, (tj + jE) / 2);
      const rad = 0.75 * ringR(iE) * k * T * Math.max(kr, 1);   // (about half the tile's diagonal)
      if (edgeAt(cx, cz)[0] > RIDGE_REACH + rad + 0.6) continue;
      tested++;
      let hit = false;
      for (let a = 0; a <= 4 && !hit; a++) for (let b = 0; b <= 4 && !hit; b++) {
        const [x, z] = at(ti + (iE - ti) * a / 4, tj + (jE - tj) * b / 4);
        const [u, kind] = edgeAt(x, z);
        if (kind === 3 && u < RIDGE_REACH + rad * 0.5 && ridgeClear(x, z) > 0) hit = true;
      }
      if (!hit) continue;
      tiles++;
      const v0 = pos.length / 3, nj = jE - tj + 1;
      for (let i = ti; i <= iE; i++) {
        const r = ringR(i);
        rMin = Math.min(rMin, r); rMax = Math.max(rMax, r);
        for (let j = tj; j <= jE; j++) pos.push(r * Math.cos(j * k), 0, r * Math.sin(j * k));
      }
      for (let i = 0; i < iE - ti; i++) for (let j = 0; j < jE - tj; j++) {
        const a = v0 + i * nj + j, b = a + nj;
        idx.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
  }
  if (!tiles) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(idx), 1));
  return { geometry: g, vertices: pos.length / 3, triangles: idx.length / 3, tiles, tested, range: [rMin, rMax] };
}

// ---- the growths (round five): ice-crusted mineral spires. A rough column of dark mineral, leaning,
// knobbled, narrowing as it rises, its top broken or drawn to a point; on its windward side rime has
// grown out into the wind (thicker high up, feathered), and snow lies on its foot and ledges. Each
// spire is built in world space and all are merged into one static geometry (one draw, no instance
// buffer to upload each frame). Each vertex carries aBud: [phi / 2pi, height up the spire (m), rime
// 0..1, seam 0..1 (a faint light in a seam up one side, on some spires)].
const WIND = [Math.cos(ICE.windDeg * DEG), Math.sin(ICE.windDeg * DEG)];
const hash01 = (i) => { let h = Math.imul((i | 0) ^ 0x9e3779b9, 0x85ebca6b) >>> 0; h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
// (round eight) one fractured mass, not tiers on a pole: a continuous column whose section (two or three
// lobes, turning slowly with height) swells and narrows in long irregular bulges, bending as it rises; flat
// spalled faces cut into it (planes that clip the section over long stretches of height), irregular
// vertical cracks bite deep into it and wander, and the top is broken off along a tilted, jagged plane.
// No ledges between segments. Mostly sheathed in rime (the shader); the mineral shows on the lee
function spireInto(out, r, base, H, R0, seamOn) {
  const NP = 64, NR = 34;
  const seamPhi = r() * 6.28;
  const v0 = out.pos.length / 3;
  const sd = r() * 100;
  const lean = [(r() - 0.5) * 0.22, (r() - 0.5) * 0.22];
  const bend = [(r() - 0.5) * R0 * 0.9, (r() - 0.5) * R0 * 0.9, 1 + r() * 2];
  const th0 = r() * 6.28, thTurn = (r() - 0.5) * 2.0, l2 = 0.12 + 0.16 * r(), l3 = 0.06 + 0.12 * r(), th3 = r() * 6.28;
  const topA = r() * 6.28, topTilt = 0.08 + 0.14 * r();
  // spalled faces: [normal angle, from t, to t, depth (share of the radius)]
  const faces = [];
  for (let i = 0, n = 5 + Math.floor(r() * 4); i < n; i++) {
    const t0 = r() * 0.7, t1 = Math.min(1.05, t0 + 0.25 + r() * 0.6);
    faces.push([r() * 6.28, t0, t1, 0.72 + 0.2 * r()]);
  }
  // vertical cracks: [angle, from t, to t, depth, width, wander]
  const cracks = [];
  for (let i = 0, n = 3 + Math.floor(r() * 3); i < n; i++) {
    const t0 = r() * 0.6, t1 = Math.min(1.05, t0 + 0.3 + r() * 0.6);
    cracks.push([r() * 6.28, t0, t1, 0.12 + 0.18 * r(), 0.05 + 0.08 * r(), r() * 6.28]);
  }
  const sm = (a, b, x) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };
  for (let k = 0; k <= NR; k++) {
    const t = k === 0 ? 0.004 : k / NR;
    const y = H * t;
    const taper = 1 - 0.32 * t;
    const bulge = 1 + 0.16 * vnoise(t * 2.6 + sd, 1.7) + 0.07 * vnoise(t * 7.0 + sd, 5.3);
    const th = th0 + thTurn * t;
    const ox = bend[0] * Math.sin(t * bend[2]) + lean[0] * y, oz = bend[1] * Math.sin(t * bend[2] + 1.3) + lean[1] * y;
    for (let i = 0; i <= NP; i++) {
      const phi = (i / NP) * Math.PI * 2, cp = Math.cos(phi), sp = Math.sin(phi);
      const lob = 1 + l2 * Math.cos(2 * (phi - th)) + l3 * Math.cos(3 * phi + th3);
      const rough = 0.07 * vnoise(cp * 2.2 + y * 0.22 + sd, sp * 2.2 - y * 0.25) + 0.035 * vnoise(cp * 6 + y * 0.9, sp * 6 - y * 0.8 + sd);
      let rr = R0 * taper * bulge * lob * (1 + rough);
      // spalled faces: the section is clipped by a plane over a stretch of height (fading in and out)
      for (const [fa, f0, f1, fd] of faces) {
        const w = sm(f0, f0 + 0.06, t) * (1 - sm(f1 - 0.06, f1, t));
        const c = Math.cos(phi - fa);
        if (w > 0 && c > 0.05) { const lim = (R0 * taper * bulge * fd) / c; rr = Math.min(rr, rr + (lim - rr) * w); }
      }
      // vertical cracks: deep, narrow, wandering round as they rise
      for (const [ca, c0, c1, cd, cw, cs] of cracks) {
        const w = sm(c0, c0 + 0.08, t) * (1 - sm(c1 - 0.1, c1, t));
        let dp = phi - (ca + 0.25 * Math.sin(t * 5 + cs) + 0.08 * vnoise(t * 14, cs));
        dp = Math.atan2(Math.sin(dp), Math.cos(dp));
        rr *= 1 - cd * w * Math.exp(-(dp * dp) / (cw * cw * (0.6 + 0.8 * Math.abs(vnoise(t * 9 + cs, 2.2)))));
      }
      if (k === 0) rr *= 1.45;                      // its foot spreads into a drift
      let yy = y;
      if (k === NR) yy = H * (1 - topTilt * (0.5 + 0.5 * Math.cos(phi - topA))) + H * 0.05 * vnoise(cp * 3 + sd, sp * 3);
      out.pos.push(base[0] + cp * rr + ox, base[1] + yy, base[2] + sp * rr + oz);
      const wind = -(cp * WIND[0] + sp * WIND[1]);
      const rime = Math.min(1, Math.max(0, 0.5 + 0.45 * wind + 0.55 * vnoise(cp * 1.7 + y * 0.18 + sd, sp * 1.7 - y * 0.21)));
      const dphi = Math.atan2(Math.sin(phi - seamPhi), Math.cos(phi - seamPhi));
      const seam = seamOn ? Math.exp(-(dphi * dphi) / 0.004) * (t > 0.15 && t < 0.7 ? 1 : 0) : 0;
      out.dat.push(i / NP, y, rime, seam);
    }
  }
  for (let j = 0; j < NR; j++) for (let i = 0; i < NP; i++) {
    const a = v0 + j * (NP + 1) + i, b = a + 1, c = a + NP + 1, d = c + 1;
    out.idx.push(a, c, b, b, c, d);
  }
  const top = out.pos.length / 3, last = v0 + NR * (NP + 1);
  let cx = 0, cy = 0, cz = 0;
  for (let i = 0; i < NP; i++) { cx += out.pos[(last + i) * 3]; cy += out.pos[(last + i) * 3 + 1]; cz += out.pos[(last + i) * 3 + 2]; }
  out.pos.push(cx / NP, cy / NP - H * 0.02, cz / NP); out.dat.push(0, H, 0.8, 0);
  for (let i = 0; i < NP; i++) out.idx.push(last + i, top, last + i + 1);
}
// (round eight) a tabular berg on the open sea: an uneven outline (radius R) of cliffs H m tall, a little
// undercut at the waterline, a flat top that dips toward its edges; all pale ice (aBud.z 2 marks a berg).
// Round nine: more rings, each a little uneven (round eight's few rings shaded as horizontal bands), a
// top broken in a few low notches and a lower shelf, and a soft waterline (aBud.y in metres x 2 for the foot)
function bergInto(out, r, base, R, H) {
  const NP = 96, v0 = out.pos.length / 3, sd = r() * 100;
  const rings = [[0, 0.94], [0.04, 1.0], [0.2, 1.0], [0.4, 0.995], [0.6, 0.99], [0.8, 0.985], [0.93, 0.98], [0.985, 0.965], [1.0, 0.93], [1.012, 0.7], [1.016, 0.0]];
  for (const [t, k] of rings) {
    for (let i = 0; i <= NP; i++) {
      const phi = (i / NP) * Math.PI * 2, cp = Math.cos(phi), sp = Math.sin(phi);
      const rad = R * (1 + 0.22 * vnoise(cp * 1.3 + sd, sp * 1.3) + 0.08 * vnoise(cp * 4.5, sp * 4.5 + sd)) * (1 + 0.35 * cp * cp)
        * (1 + 0.025 * vnoise(cp * 9 + t * 3, sp * 9 - sd));
      // (its top is not level: it dips toward one end, a lower broken shelf runs along part of it, and
      // a few low notches break the line)
      const hk = 1 + 0.12 * vnoise(cp * 1.1 + sd, sp * 1.1 - sd) - 0.28 * Math.max(0, Math.cos(phi - sd)) ** 3
        - 0.1 * Math.max(0, vnoise(cp * 3.2 - sd, sp * 3.2 + 1.7)) ** 2;
      const y = H * t * hk * (1 + 0.04 * vnoise(cp * 6 + sd, sp * 6 + t * 2));
      out.pos.push(base[0] + cp * rad * k, base[1] + y, base[2] + sp * rad * k * 0.8);
      out.dat.push((i / NP) * 0.12, y * 2, 2, 0);
    }
  }
  for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < NP; i++) {
    const a = v0 + j * (NP + 1) + i, b = a + 1, c = a + NP + 1, d = c + 1;
    out.idx.push(a, c, b, b, c, d);
  }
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
  // (round seven) the ridges' own mesh, drawn first so the grid's drift under it is not shaded
  const t0R = performance.now();
  const rm = buildRidgeMesh(THREE, eye, headingDeg * DEG - wedge, headingDeg * DEG + wedge);
  state.ridgeMesh = rm ? { vertices: rm.vertices, triangles: rm.triangles, tiles: rm.tiles, tested: rm.tested, range: rm.range.map((v) => +v.toFixed(1)), ms: Math.round(performance.now() - t0R) } : null;
  if (rm) {
    const ridgeMesh = new THREE.Mesh(rm.geometry, mats.ridge);
    ridgeMesh.frustumCulled = false; ridgeMesh.renderOrder = -1;
    ridgeMesh.position.set(eye[0], 0, eye[2]);
    mats.set('uStripR', [RIDGE_MESH.r0 - 0.01, rm.range[1]]);
    scene.add(ridgeMesh);
  }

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
  // (round six) a reflection is drawn without the depth test (it lies under the water's surface), so
  // one whose point on the water is hidden from the eye by a ridge or a bank is dropped here: the
  // eye's line to it is tested against the ground at a few points (it drew a ghostly smear over the
  // near ridge in round five)
  const hidden = (Q) => {
    for (let k = 1; k <= 18; k++) {
      const t = 0.1 + 0.89 * (k / 18);
      const x = eye[0] + t * (Q[0] - eye[0]), y = eye[1] + t * (Q[1] - eye[1]), z = eye[2] + t * (Q[2] - eye[2]);
      if (surface(x, z) > y + 0.005) return true;
    }
    return false;
  };
  const mirror = (p) => {
    let Wl = ground(p[0], p[2], wl)[1];
    for (let it = 0; it < 2; it++) {
      if (Wl < -100 || p[1] <= Wl) return null;
      const img = [p[0], 2 * Wl - p[1], p[2]];
      const t = (eye[1] - Wl) / (eye[1] - img[1]);
      const Q = [eye[0] + t * (img[0] - eye[0]), Wl, eye[2] + t * (img[2] - eye[2])];
      const gq = ground(Q[0], Q[2], wl);
      if (gq[1] > gq[0] + 0.002 && Math.abs(gq[1] - Wl) < 1e-4 && !hidden(Q)) {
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
  const sparkPx = [];   // (where the first sparks are on screen, in % of the canvas, and how far: for the crop sheets)
  const nSp = L.river.count;
  // (round six) seek: where the river's narrow band crosses no water near enough (after), the search
  // widens across it (seek times its width) and runs longer, so the few asked for land on water or cracks
  const seek = L.river.seek ?? 1, maxTries = nSp * (seek > 1 ? 4000 : 60);
  while (sparks < nSp && tries < maxTries) {
    tries++;
    const a = -25 + 1100 * Math.pow(rnd(), 1.7);
    const c = R.amp * Math.sin(a / R.wl + R.ph) + R.amp * 0.4 * Math.sin(a / (R.wl * 0.37) + 1.3);
    const w = R.w0 * (1 + Math.max(a, 0) / R.grow);
    const gauss = Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(2 * Math.PI * rnd());
    const lat = c + gauss * w * 0.7071 * (seek > 1 && tries % 2 ? seek : 1);
    const x = R.o[0] + R.d[0] * a - R.d[1] * lat, z = R.o[1] + R.d[1] * a + R.d[0] * lat;
    if ((x - eye[0]) * fwd[0] + (z - eye[2]) * fwd[1] < 1.2) continue;
    const g = ground(x, z);
    const water = g[1] > g[0] + 0.002;
    const [eu, ek] = edgeAt(x, z);
    // a crack reaching the surface: a plain seam, a refrozen lead's edge or a rafted edge, within a hand
    const crack = !water && ek !== 1 && ek !== 3 && eu < 0.12 + 0.25 * rnd();
    if (!water && !crack) continue;
    if (openness(x, z) > 0.15) continue;   // (round eight: none out on the open sea)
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
    if (sparkPx.length < 40) { const v = new THREE.Vector3(...head).project(camera); sparkPx.push([Math.round((v.x * 0.5 + 0.5) * 100), Math.round((0.5 - v.y * 0.5) * 100), Math.round(dist)]); }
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

  // ---- growths (round six): one to three very large forms far out, half lost in the haze, each with a
  // few broken stumps about its foot; none nearer than B.near metres (standing). Scale comes from their
  // size, not from nearness. A faint light in a seam on some (beyond 150 m only a point of it shows)
  const B = L.buds;
  const gOut = { pos: [], dat: [], idx: [] };
  let budCount = 0, seams = 0;
  const halfH = (hfov / 2) / DEG;
  for (let fi = 0; fi < B.forms.length; fi++) {
    const [azF, rF, hF] = B.forms[fi];
    const az = (headingDeg + azF * halfH + (rnd() - 0.5) * 4) * DEG;
    const r = rF * (0.9 + 0.2 * rnd());
    const cx = eye[0] + Math.cos(az) * r, cz = eye[2] + Math.sin(az) * r;
    const n = 1 + Math.floor(rnd() * 3);
    for (let k = 0; k <= n; k++) {
      const main = k === 0;
      const rr = main ? 0 : hF * (0.35 + 0.6 * rnd()), aa = rnd() * Math.PI * 2;
      const x = cx + Math.cos(aa) * rr, z = cz + Math.sin(aa) * rr;
      const d = Math.hypot(x - eye[0], z - eye[2]);
      if (d < B.near) continue;
      const g = ground(x, z);
      const H = main ? hF * (0.85 + 0.3 * rnd()) : hF * (0.12 + 0.3 * rnd());
      const seamOn = main && rnd() < B.open * 0.6;
      spireInto(gOut, rnd, [x, Math.max(g[0], 0.2) - 0.06 * H - 0.5, z], H * 1.06, H * (0.15 + 0.07 * rnd()), seamOn);
      budCount++;
      if (seamOn) {
        seams++;
        if (d > 150) addLight([x, g[0] + 0.35 * H, z], 0.03, 0.3 + 0.2 * rnd(), 1);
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
  // (round eight) tabular bergs out on the open sea
  for (const [azB, dB, RB, HB] of ICE.open.bergs) {
    const az = (headingDeg + azB) * DEG;
    bergInto(gOut, rnd, [eye[0] + Math.cos(az) * dB, -0.4, eye[2] + Math.sin(az) * dB], RB, HB);
    budCount++;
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
    sparks, reflections: refl.length / 7 + RA.length / 3, buds: budCount, budsOpen: cores.length, sparkPx,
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
    `grid: ${grid.vertices.toLocaleString()} vertices; ridge mesh: ${state.ridgeMesh ? `${state.ridgeMesh.vertices.toLocaleString()} vertices in ${state.ridgeMesh.tiles} tiles, ${state.ridgeMesh.ms} ms to lay` : 'none'}; sparks ${sparks} (+${state.reflections} seen in the water); buds ${budCount} (${cores.length} open)`,
    `first frame: ${state.firstFrameMs} ms after navigation start (includes shader compile)`,
    pr?.error ? `height check: failed (${pr.error})` : `height check: GPU vs height.js at ${pr.points} points, max |dh| ${pr.maxDiff.toExponential(2)} m, max |dW| ${pr.maxDiffW.toExponential(2)} m${pr.ridge ? ` (64 of them over a ridge at ${pr.ridge.at}: |dh| ${pr.ridge.maxDiff.toExponential(2)} m)` : ''}`,
    typeof b === 'object' ? `bench: batched ${b.msPerFrameMedian} ms/frame (${b.runs.join(', ')}); synced ${b.syncedMedian} (${b.synced.join(', ')})${b.gpu ? `; GPU timer ${b.gpuMedian} (${b.gpu.join(', ')})` : ''}` : 'bench: off (add bench=1)',
  ]);
  state.ready = true;
}

async function runProbe(THREE, renderer, mats, eye, wl) {
  const wide = await probeAt(THREE, renderer, mats, [eye[0], eye[2]], 1, wl);
  // (round six) and 64 points over the nearest pressure ridge's blocks, about 4 cm apart (the wide
  // pattern rarely lands on one)
  let ridgeAt = null;
  for (let r = 4; r < 60 && !ridgeAt; r += 0.5) for (let a = -1; a <= 1 && !ridgeAt; a += 0.05) {
    const x = eye[0] + r * Math.cos(a), z = eye[2] + r * Math.sin(a);
    if (edgeAt(x, z)[1] === 3 && ground(x, z, wl)[2] > 0.5) ridgeAt = [x, z];
  }
  const rid = ridgeAt ? await probeAt(THREE, renderer, mats, ridgeAt, 0.04, wl) : null;
  // (round eight) and 64 points over the rafted lip's edge, and 64 over a fragment half drifted in
  // (round nine: on the lip's edge 40 percent along it, wherever FORE.lip puts it)
  const lipAt = [0, 1].map((k) => FORE.lip.a[k] + 0.4 * (FORE.lip.b[k] - FORE.lip.a[k]) - 0.12);
  const lip = await probeAt(THREE, renderer, mats, lipAt, 0.03, wl);
  let fragAt = null;
  for (let x = 5; x < 30 && !fragAt; x += 0.2) for (let z = -15; z < 15 && !fragAt; z += 0.2) {
    const P = FORE.lip, L = Math.hypot(P.b[0] - P.a[0], P.b[1] - P.a[1]);
    const dl = ((x - P.a[0]) * (P.b[1] - P.a[1]) - (z - P.a[1]) * (P.b[0] - P.a[0])) / L;
    if (Math.abs(dl) > 13 && fore(x, z) > 0.04) fragAt = [x - 0.2, z - 0.2];
  }
  const frg = fragAt ? await probeAt(THREE, renderer, mats, fragAt, 0.008, wl) : null;
  const all = [wide, rid, lip, frg].filter(Boolean);
  return { points: all.reduce((a, q) => a + q.points, 0), maxDiff: Math.max(...all.map((q) => q.maxDiff)), maxDiffW: wide.maxDiffW,
    ridge: rid ? { at: ridgeAt.map((v) => +v.toFixed(2)), maxDiff: rid.maxDiff, hRange: rid.hRange } : null,
    lip: { maxDiff: lip.maxDiff, hRange: lip.hRange },
    frag: frg ? { at: fragAt.map((v) => +v.toFixed(2)), maxDiff: frg.maxDiff, hRange: frg.hRange } : null };
}
async function probeAt(THREE, renderer, mats, org, sc, wl) {
  mats.set('uProbeO', org);
  mats.set('uProbeS', sc);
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
  let maxDiff = 0, maxDiffW = 0, points = 0, hMin = 1e9, hMax = -1e9;
  for (let i = 0; i < 64; i++) {
    const o = Math.floor(i / 8) * stride + (i % 8) * 4;
    const ix = Math.round(data[o + 2]), iy = Math.round(data[o + 3]);
    const x = org[0] + (ix * 13.7 - iy * 5.1) * sc, z = org[1] + (iy * 11.3 + ix * 2.9) * sc;
    const g = ground(x, z, wl);
    hMin = Math.min(hMin, g[0]); hMax = Math.max(hMax, g[0]);
    maxDiff = Math.max(maxDiff, Math.abs(data[o] - g[0]));
    // a point can sit on a tread edge where float and double floor() differ; count the level only
    // where both agree on the tread
    if (Math.abs(data[o + 1] - g[1]) < 0.3 || g[1] < -100) maxDiffW = Math.max(maxDiffW, g[1] < -100 ? Math.abs(data[o + 1] - g[1]) / 1e4 : Math.abs(data[o + 1] - g[1]));
    points++;
  }
  return { points, maxDiff, maxDiffW, hRange: [+hMin.toFixed(3), +hMax.toFixed(3)] };
}

if ([...q.keys()].length === 0) showIndex();
else run().catch((e) => poster('The look test stopped with an error.', e));
