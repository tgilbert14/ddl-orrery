// Stormwall, step 1: the look test. One still of the tempest plain under the wall, no loop.
//   look=far|near|after    the three times: the calm, the light has come, the trailing edge
//   ground=a|b             A wet terraces (default), B dry cracked plain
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
    for (const gr of Object.keys(GROUNDS)) {
      for (const pose of Object.keys(POSES)) {
        const li = document.createElement('li');
        li.append(`${look} / ground ${gr.toUpperCase()} / ${pose}: `);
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

// a camera-centred polar grid (the Dust Sea look test's): rings spaced so cells stay about square
function buildGrid(THREE) {
  const S = GRID.segments;
  const ratio = 1 + (2 * Math.PI) / S;
  const radii = [];
  for (let r = GRID.r0; r < GRID.rMax; r *= ratio) radii.push(r);
  radii.push(GRID.rMax);
  const pos = new Float32Array((1 + radii.length * S) * 3);
  let o = 3;
  for (const r of radii) {
    for (let j = 0; j < S; j++) {
      const a = (j / S) * 2 * Math.PI;
      pos[o++] = r * Math.cos(a); pos[o++] = 0; pos[o++] = r * Math.sin(a);
    }
  }
  const idx = new Uint32Array((S + (radii.length - 1) * S * 2) * 3);
  let k = 0;
  for (let j = 0; j < S; j++) { idx[k++] = 0; idx[k++] = 1 + ((j + 1) % S); idx[k++] = 1 + j; }
  for (let i = 0; i < radii.length - 1; i++) {
    const a0 = 1 + i * S, b0 = 1 + (i + 1) * S;
    for (let j = 0; j < S; j++) {
      const j1 = (j + 1) % S;
      idx[k++] = a0 + j; idx[k++] = a0 + j1; idx[k++] = b0 + j;
      idx[k++] = a0 + j1; idx[k++] = b0 + j1; idx[k++] = b0 + j;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  return { geometry: g, vertices: pos.length / 3, triangles: idx.length / 3 };
}

// ---- the buds' shells: five stone plates on a lathe, overlapping when shut, splayed when open
const PROFILE = [[0.0, 0.0], [0.09, 0.005], [0.16, 0.035], [0.2, 0.09], [0.208, 0.15], [0.186, 0.22], [0.14, 0.29], [0.085, 0.34], [0.035, 0.37], [0.0, 0.385]];
function merge(THREE, geos) {
  let nv = 0, ni = 0;
  for (const g of geos) { nv += g.attributes.position.count; ni += g.index.count; }
  const pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3), idx = new Uint32Array(ni);
  let vo = 0, io = 0;
  for (const g of geos) {
    pos.set(g.attributes.position.array, vo * 3); nrm.set(g.attributes.normal.array, vo * 3);
    const gi = g.index.array;
    for (let i = 0; i < gi.length; i++) idx[io + i] = gi[i] + vo;
    vo += g.attributes.position.count; io += gi.length;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}
function budGeometry(THREE, openDeg) {
  const plates = [];
  const N = 5, step = (2 * Math.PI) / N;
  for (let i = 0; i < N; i++) {
    const swell = 1 + 0.035 * (i % 2) + 0.012 * i;            // plates overlap, each a little outside the last
    const open = openDeg > 0;
    const prof = PROFILE.map(([r, y]) => new THREE.Vector2(Math.max(r * swell * (open ? 1.08 : 1), 1e-3), y * (open ? 0.9 : 1)));
    const len = open ? step * 0.92 : step * 1.2;
    const phi0 = i * step + (open ? step * 0.04 : -step * 0.1);
    const g = new THREE.LatheGeometry(open ? prof.slice(0, -2) : prof.slice(0, -2).concat([new THREE.Vector2(0.05, 0.40), new THREE.Vector2(0.001, 0.47)]), 7, phi0, len);
    if (open) {
      const pm = phi0 + len / 2;
      const radial = new THREE.Vector3(Math.sin(pm), 0, Math.cos(pm));
      const axis = new THREE.Vector3(Math.cos(pm), 0, -Math.sin(pm));
      const hinge = radial.clone().multiplyScalar(0.07).setY(0.02);
      // pick the sense of the turn that tips the plate's top outward
      const tip = new THREE.Vector3(0, 0.45, 0).addScaledVector(radial, 0.08);
      const turn = (s) => new THREE.Matrix4().makeTranslation(hinge.x, hinge.y, hinge.z)
        .multiply(new THREE.Matrix4().makeRotationAxis(axis, s * (openDeg + 8 * (i % 3)) * DEG))
        .multiply(new THREE.Matrix4().makeTranslation(-hinge.x, -hinge.y, -hinge.z));
      const m = tip.clone().applyMatrix4(turn(1)).dot(radial) > tip.clone().applyMatrix4(turn(-1)).dot(radial) ? turn(1) : turn(-1);
      g.applyMatrix4(m);
    }
    // rough stone: every vertex pushed in or out by a noise of where it is (seam vertices agree)
    const pa = g.attributes.position;
    for (let v = 0; v < pa.count; v++) {
      const x = pa.getX(v), y = pa.getY(v), z = pa.getZ(v);
      const k = 1 + 0.09 * vnoise(x * 17 + y * 5 + 3.1, z * 17 - y * 11 + 1.7) + 0.05 * vnoise(x * 41 + 7.0, z * 41 + y * 23);
      pa.setXYZ(v, x * k, y * (1 + 0.04 * vnoise(x * 9, z * 9)), z * k);
    }
    g.computeVertexNormals();
    plates.push(g);
  }
  return merge(THREE, plates);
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
    renderer = new THREE.WebGPURenderer({ antialias: true, forceWebGL: rName === 'webgl2', powerPreference: 'high-performance' });
    await renderer.init();
    mats = createTslMaterials(values);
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
  sky.renderOrder = -1; sky.frustumCulled = false; sky.position.set(...eye);
  const grid = buildGrid(THREE);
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

  // ---- sparks: along the river, drawn to the cracks and the water's edge, low over the stone
  const lights = [], refl = [];
  const addLight = (p, radius, strength, kind) => {
    lights.push(p[0], p[1], p[2], radius, strength, kind, 0);
    const m = mirror(p);
    if (m) refl.push(m.Q[0], m.Q[1] + 0.003, m.Q[2], radius * m.ratio, strength * 0.3, kind, 0);
  };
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
    if (rnd() > 0.05 + 0.95 * Math.min(1, toCrack * toCrack + edge * 0.5)) continue;
    if (!inView(x, z)) continue;
    const top = Math.max(g[0], g[1]);
    const lift = 0.025 + 0.45 * Math.pow(rnd(), 3.5) + (gName === 'b' && ck[0] < GR.crackW1 ? -0.02 : 0);
    addLight([x, top + lift, z], 0.008 + 0.012 * rnd(), 1.5 + 6 * Math.pow(rnd(), 2), 0);
    sparks++;
  }

  // ---- buds: clusters on dry stone; shut near the sparks, open (a violet light inside) elsewhere
  const B = L.buds;
  const shut = [], open = [], cores = [];
  const m4 = new THREE.Matrix4(), qt = new THREE.Quaternion(), sc = new THREE.Vector3(), eu = new THREE.Euler();
  let budCount = 0;
  for (let ci = 0; ci < B.clusters; ci++) {
    const r = 7 + 520 * Math.pow(rnd(), 1.6);
    const az = (headingDeg + (rnd() - 0.5) * 1.6 * (vfov * aspect > 60 ? 75 : 60)) * DEG;
    const cx = eye[0] + Math.cos(az) * r, cz = eye[2] + Math.sin(az) * r;
    const n = 3 + Math.floor(rnd() * 9);
    for (let k = 0; k < n; k++) {
      const rr = 0.25 + 1.6 * Math.sqrt(rnd()), aa = rnd() * Math.PI * 2;
      const x = cx + Math.cos(aa) * rr, z = cz + Math.sin(aa) * rr;
      const g = ground(x, z, wl);
      if (g[1] > g[0] - 0.006) continue;                               // not in the water
      const e = 0.15, gx = ground(x + e, z, wl)[0] - g[0], gz = ground(x, z + e, wl)[0] - g[0];
      if (Math.hypot(gx, gz) / e > 0.35) continue;                     // not on a riser
      if (Math.hypot(x - eye[0], z - eye[2]) < 3) continue;
      const d = Math.hypot(x - eye[0], z - eye[2]);
      const s = 0.62 + 0.62 * rnd();
      let isOpen = true;
      if (B.closeR > 0) {
        // the lights go out in an uneven front from the wall's side toward the visitor: shut near,
        // out up to goneR (rows of points already dark), still lit beyond
        const lat = (x - eye[0]) * -fwd[1] + (z - eye[2]) * fwd[0];
        const front = B.goneR + 70 * Math.sin(lat / 23 + 1.1) + 40 * Math.sin(lat / 9.3);
        isOpen = d > front || (d > B.closeR && rnd() < B.open * 0.2);
      }
      eu.set((rnd() - 0.5) * 0.25, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.25);
      qt.setFromEuler(eu); sc.set(s, s * (0.85 + 0.3 * rnd()), s);
      m4.compose(new THREE.Vector3(x, g[0] - 0.025, z), qt, sc);
      (isOpen ? open : shut).push(m4.clone());
      budCount++;
      if (isOpen) {
        const core = [x, g[0] + 0.12 * s, z];
        cores.push(core);
        addLight([core[0], core[1] + 0.07 * s, core[2]], 0.022 * s, 1.1 + 0.8 * rnd(), 1);
      }
    }
  }
  const budGroup = new THREE.Group();
  const openDeg = look === 'after' ? 24 : 17;
  const mkInst = (geo, mats4, coreArr) => {
    if (!mats4.length) return null;
    const core = new Float32Array(mats4.length * 4);
    if (coreArr) coreArr.forEach((c, i) => core.set([c[0], c[1], c[2], 1], i * 4));
    const mesh = new THREE.InstancedMesh(geo, mats.makeBudMaterial(new THREE.InstancedBufferAttribute(core, 4)), mats4.length);
    mats4.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.frustumCulled = false;
    budGroup.add(mesh);
    return mesh;
  };
  mkInst(budGeometry(THREE, 0), shut, null);
  mkInst(budGeometry(THREE, openDeg), open, cores);
  if (cores.length) {
    const cm = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.045, 1), mats.coreMat, cores.length);
    cores.forEach((c, i) => cm.setMatrixAt(i, new THREE.Matrix4().makeTranslation(c[0], c[1], c[2])));
    cm.frustumCulled = false;
    budGroup.add(cm);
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
    sparks, reflections: refl.length / 7, buds: budCount, budsOpen: open.length,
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
    `grid: ${grid.vertices.toLocaleString()} vertices; sparks ${sparks} (+${state.reflections} seen in the water); buds ${budCount} (${open.length} open)`,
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
