// Stormwall walk: the graphics the engine asks a world for (world.js graphics()), and the scene that
// follows the walker (createScene, the engine's optional hook).
//
// The look test drew one still from one eye. Walking needs:
//  - the ground grid about the eye (the look's polar grid: rings a pixel or so apart far off, 1024
//    spokes), now a full ring whose origin sits on a fixed world lattice (ORIGIN_STEP): the vertices do
//    not slide over the ice between steps of the lattice. It is cut into radial bands and 64 sectors of
//    azimuth, sector after sector in the index buffer, and each band draws only the run of sectors the
//    camera's frustum reaches (tested every frame on the CPU), so the vertex work is the look's wedge
//    whichever way, and however fast, the view turns, and nothing is ever missing under the feet;
//  - the ridges' own fine mesh, re-laid in a worker every RIDGE_RELAY metres walked and swapped in whole
//    (its own origin, uStripO), so no frame pays for it;
//  - each time's sparks, lights, towers and berg placed once in world coordinates (placements.js), and
//    towers further out streamed by kilometre cell, far off in the haze;
//  - the three times as three sets of the look's own materials (each time is built only for itself,
//    as the look test built it); (light1) a change of time is a change of light (light.js): the numbers
//    blended frame by frame into the set drawn, the incoming time's sky drawn over the outgoing one
//    through a window in the middle, the ground's set swapped at its middle (no cross-fade of the canvas).
// No shadow map: the look's ridge shadows are closed forms. The engine's map is fed a tiny stand-in.

import { createPuffsFor } from './spray.js';
import { createTslMaterials } from './tsl-material.js';
import { lookUniforms, GRID, RIDGE_MESH, LOOKS, POSES, DEG, WALK_SKY, FIGURE, UNIFORM_TYPES, GLINTS } from './params.js';
import * as LT from './light.js';
import { createFigureLight } from './figure-light.js';
import { placeLook } from './placements.js';
import { growthGeometry } from './growths.js';
import { ground, SEA_BANK, RAFT_WALK } from './height.js';
import { makeTransitShade, TSTATE, TU } from './transit-shade.js';

// (?prof=a,b: shading terms switched off for timing, scripts only: nodeck, norefl, nowall1, nowater, nounder, nofore, noopen, interior, nofar, reflexact, skymap, showdiff, noscud, nolost; calm1: c1n the rafted edges' noises, c1h their use, c1l the lead's bank, c1s the calm ground's shading terms, c1d the drift's fray, c1r a raft face's shade, c1z the lead's wider zone)
const PROF = new Set((typeof location !== 'undefined' ? new URLSearchParams(location.search).get('prof') || '' : '').split(','));

export const WALKGRID = {
  sectors: 64,                       // azimuth sectors (each 16 of the 1024 spokes)
  bands: [4, 30, 300],               // radial bands' edges (m): [0.2, 4), [4, 30), [30, 300), [300, rMax]
  bandTop: [6, 6, 8, 24],            // the highest ground in each band above the sea (m), for the frustum test
  ORIGIN_STEP: 0.05,                 // the grid's origin moves on this lattice (m): about a frame's walk
  RIDGE_RELAY: 3,                    // the ridge mesh is re-laid when the eye is this far from its origin (m)
  ridgeR: [RIDGE_MESH.r0, RIDGE_MESH.r1],
  // streamed towers (walk 3: rarer and further, so they are barely there in the haze, never a skyline)
  towerCell: 1000, towerP: 0.06, towerFrom: 3600, towerReach: 7000, towerMove: 400,
};

// the look's polar grid over the full ring, with a centre vertex; returns positions and, per band, the
// index buffer laid out sector after sector
function buildRing(THREE) {
  const S = GRID.segments, ratio = 1 + (2 * Math.PI) / S, radii = [];
  for (let r = GRID.r0; r < GRID.rMax; r += Math.max(r * (ratio - 1), GRID.ringK * r * r)) radii.push(r);
  radii.push(GRID.rMax);
  const NR = radii.length;
  const pos = new Float32Array((1 + NR * S) * 3);
  let o = 3;
  for (const r of radii) for (let j = 0; j < S; j++) { const a = (j / S) * 2 * Math.PI; pos[o++] = r * Math.cos(a); pos[o++] = 0; pos[o++] = r * Math.sin(a); }
  const vid = (i, j) => 1 + i * S + (j % S);
  // band edges as ring indices
  const edges = [0];
  for (const rb of WALKGRID.bands) { let i = 0; while (i < NR - 1 && radii[i] < rb) i++; edges.push(i); }
  edges.push(NR - 1);
  const nSec = WALKGRID.sectors, per = S / nSec;
  const bands = [];
  for (let b = 0; b < edges.length - 1; b++) {
    const i0 = edges[b], i1 = edges[b + 1];
    const fan = b === 0;
    const perSec = ((i1 - i0) * 2 + (fan ? 1 : 0)) * per * 3;   // indices in one sector
    const idx = new Uint32Array(perSec * nSec);
    let k = 0;
    for (let s = 0; s < nSec; s++) {
      for (let jj = 0; jj < per; jj++) {
        const j = s * per + jj;
        if (fan) { idx[k++] = 0; idx[k++] = vid(0, j + 1); idx[k++] = vid(0, j); }
        for (let i = i0; i < i1; i++) {
          const a = vid(i, j), a1 = vid(i, j + 1), c = vid(i + 1, j), c1 = vid(i + 1, j + 1);
          // (the look's winding: a, a+1, b / a+1, b+1, b)
          idx[k++] = a; idx[k++] = a1; idx[k++] = c;
          idx[k++] = a1; idx[k++] = c1; idx[k++] = c;
        }
      }
    }
    bands.push({ r0: b === 0 ? 0 : radii[i0], r1: radii[i1], idx, perSec, top: WALKGRID.bandTop[b] });
  }
  const posAttr = new THREE.BufferAttribute(pos, 3);
  for (const B of bands) {
    const ia = new THREE.BufferAttribute(B.idx, 1);
    B.geoms = [0, 1].map(() => { const g = new THREE.BufferGeometry(); g.setAttribute('position', posAttr); g.setIndex(ia); return g; });
  }
  return { bands, vertices: pos.length / 3, rings: NR, radii };
}

// the world's graphics (engine contract): materials made per time; the scene below
// opts.transit (events1): every time's materials carry the transit's shading (transit-shade.js)
export async function makeGraphics(opts = {}) {
  const THREE = await import('three/webgpu');
  const { iceTextures } = await import('./ice-bake.js');
  const { Fn, vec4 } = await import('three/tsl');
  const ice = await iceTextures(THREE, { walk: true });
  const looks = {};          // name -> { values, mats, extras, compiled }
  let active = null;
  let sceneApi = null;       // set by createScene: asks for a time once the scene exists
  const bake = new THREE.MeshBasicNodeMaterial({ depthTest: false, depthWrite: false });
  bake.fragmentNode = Fn(() => vec4(0.0, 0.0, 0.0, 1.0))();
  const dummy = new THREE.MeshBasicNodeMaterial();
  const stand = [POSES.stand.x, POSES.stand.z];
  // (fig1) the figure's ground hook (engine figure.js groundHook), when the engine asks for it (third
  // person): every time's ground and ridge materials are built with it; first person builds them as before
  let figHook = null, traceHook = null;
  const figLight = createFigureLight();
  // (events4) the figure's haze, for the transit to veil it toward the squall (no shader of the figure's changes); reset
  // writes the time's own values back
  TSTATE.light = LT.LIGHT;   // (light1: the transit reads the light's exposure and the figure's haze)
  TSTATE.fig = { haze: figLight.haze, horizon: figLight.U.uHorizon, reset: () => { const C = LT.LIGHT.cur; if (C) figLight.setLight(C.u, C.cloth); } };

  function lookOf(name) {
    if (!looks[name]) {
      const values = lookUniforms(name, 'a', 0, stand);
      const figure = figHook ? { hook: figHook, ...FIGURE[name] } : undefined;
      // (trace1) the walker's trace (trace.js hook) with the figure's ground: a walk started in third person
      const trace = figure && traceHook && !PROF.has('notrace') ? traceHook : null;
      const o = { walk: true, sky: WALK_SKY[name], prof: PROF, ...(figure ? { figure } : {}), ...(trace ? { trace } : {}) };
      looks[name] = { name, values, o, mats: createTslMaterials(values, ice, o), matsT: null, extras: null, extrasT: null, compiled: false, compiledT: false, fog: false, fogT: false };
    }
    return looks[name];
  }
  // (events1) each time's second set of materials, with the transit's shading (transit-shade.js; the lantern's uniforms
  // from transit.js graphics(), TSTATE.lamp). The scene draws it only while the squall or the light under the ice is
  // drawn: the calm frame is drawn by the calm set, exactly as before (the transit's code built into the calm shaders,
  // even behind branches never taken, cost 0.15 to 0.2 ms a frame on WebGPU and moved calm pixels). The last shading
  // made is kept for the figure's fog: its uniforms and the noise texture are shared by all
  const TRANSIT = opts.transit && !PROF.has('notransit');
  function matsTOf(L) {
    if (!L.matsT) L.matsT = createTslMaterials(L.values, ice, { ...L.o, transit: (fns) => (TSTATE.shade = makeTransitShade({ ...fns, lamp: TSTATE.lamp || null })) });
    return L.matsT;
  }
  // the names the engine writes that this world's shaders do not have (the shadow map, the time)
  const IGNORE = new Set(['uTime', 'uGroundY', 'uShMix', 'uShC', 'uShCB', 'uShPA', 'uShPB', 'uBakeC', 'uBakeSun1', 'uBakeSun2', 'uBakeK', 'uFill', 'uFade']);
  function createMaterials(values, opts = {}) {
    active = values.name;
    // (light1) a new set of graphics (the start, or after a lost device) starts at rest in the time asked for
    LT.jump(active);
    TSTATE.active = active;
    figHook = opts.walk?.figure || null;
    traceHook = opts.walk?.trace || null;
    const L = lookOf(active);
    if (TRANSIT) matsTOf(L);   // (now, so the figure's fog has its shading)
    figLight.setTime(L.values, L.name);
    return {
      // (fig1) uniforms: the figure's light (figure-light.js), the names the engine's figure reads; the
      // ground's own are each time's materials'. figureFinish: the figure in this world's tone map
      ground: dummy, sky: L.mats.sky, bake, uniforms: figLight.U, figureFinish: figLight.finish, figureLight: figLight.light, fns: {},
      set(name, v) {
        if (name === '__look') { if (sceneApi) sceneApi.want(v); return; }
        if (IGNORE.has(name)) return;
        // (light1) the time's own uniforms are light.js's (written by the scene, below), not the engine's
        if (name in UNIFORM_TYPES) return;
        for (const M of [looks[active].mats, looks[active].matsT]) if (M && name in M.uniforms) M.set(name, v);
      },
    };
  }

  async function createScene(ctx) {
    const { renderer, scene, sky, camera, reduced } = ctx;
    const isGPU = renderer.backend.isWebGPUBackend === true;
    // (?sw=a,b: switch parts off for timing, scripts only: nocull, noridge, nosparks, notowers, nosky, noground)
    const SW = new Set((ctx.url?.get('sw') || '').split(','));
    // the sky after the ground and the growths, depth-tested (the look's order: the wall's full detail
    // only where the ice does not cover it)
    sky.renderOrder = 1;
    if (SW.has('nosky')) sky.visible = false;
    const ring = buildRing(THREE);
    const meshes = [];
    for (const B of ring.bands) {
      B.meshes = B.geoms.map((g) => { const m = new THREE.Mesh(g, lookOf(active).mats.ground); m.frustumCulled = false; scene.add(m); meshes.push(m); return m; });
    }
    // (events1) the squall's veil over the sky (tsl-material.js skyVeil): drawn just inside the sky, only while it is
    // (worked out at half resolution into veilRT by veilHalf in a scene of its own, read by the veil at full resolution)
    const veilRT = TRANSIT ? new THREE.RenderTarget(2, 2, { type: THREE.HalfFloatType, depthBuffer: false }) : null;
    if (veilRT) { veilRT.texture.minFilter = veilRT.texture.magFilter = THREE.LinearFilter; veilRT.texture.generateMipmaps = false; }
    const veilOf = (L) => (L.skyVeilT ||= matsTOf(L).makeSkyVeil(veilRT.texture));
    const veil = TRANSIT ? new THREE.Mesh(sky.geometry, veilOf(lookOf(active))) : null;
    if (veil) { veil.scale.setScalar(0.995); veil.renderOrder = 2; veil.frustumCulled = false; veil.visible = false; scene.add(veil); }
    const vscene = TRANSIT ? new THREE.Scene() : null;
    const veilHalf = TRANSIT ? new THREE.Mesh(sky.geometry, matsTOf(lookOf(active)).skyVeilHalf) : null;
    if (veilHalf) { veilHalf.scale.setScalar(0.995); veilHalf.frustumCulled = false; vscene.add(veilHalf); }
    const ridge = new THREE.Mesh(new THREE.BufferGeometry(), lookOf(active).mats.ridge);
    ridge.frustumCulled = false; ridge.renderOrder = -1; ridge.visible = false;
    scene.add(ridge);
    const towers = { mesh: null, cell: null, count: 0 };
    let originOverride = null, ridgeHold = false;   // (scripts: the pop checks)
    let ridgeOn = false, deepCut = 0;   // (events1) deep in the squall: how many outer bands are not drawn
    let origin = null, stripO = [0, 0], stripR = [0, 0], ridgeJob = null, ridgeInfo = null, ridgeId = 0;
    const setAll = (name, v) => { for (const L of Object.values(looks)) { L.mats.set(name, v); if (L.matsT) L.matsT.set(name, v); } };
    // (events1) which set is drawn: the transit's while the squall or the light under the ice is
    let tMode = false;
    const cur = (L) => (tMode && L.matsT ? L.matsT : L.mats);

    // ---- the ridge mesh, laid in a worker
    let worker = null;
    try { worker = new Worker(new URL('./ridge-worker.js', import.meta.url), { type: 'module' }); } catch { worker = null; }
    let ridgeResolve = null;
    const takeRidge = (m) => {
      ridgeJob = null;
      const g = new THREE.BufferGeometry();
      if (m.tiles) {
        g.setAttribute('position', new THREE.BufferAttribute(m.pos, 3));
        g.setIndex(new THREE.BufferAttribute(m.idx, 1));
      }
      const old = ridge.geometry;
      ridge.geometry = g; old.dispose();
      ridge.visible = m.tiles > 0 && !SW.has('noridge');
      ridgeOn = ridge.visible;
      ridge.position.set(m.origin[0], 0, m.origin[1]);
      stripO = m.origin; stripR = m.tiles ? [WALKGRID.ridgeR[0] - 0.01, m.range[1]] : [0, 0];
      setAll('uStripO', stripO); setAll('uStripR', stripR);
      ridgeInfo = { tiles: m.tiles, vertices: m.pos.length / 3, ms: m.ms, origin: m.origin.map((v) => +v.toFixed(2)) };
      if (ridgeResolve) { const r = ridgeResolve; ridgeResolve = null; r(); }
    };
    if (worker) worker.onmessage = (e) => { if (e.data.id === ridgeId) takeRidge(e.data); };
    const askRidge = (o) => {
      ridgeId++;
      ridgeJob = { origin: o, id: ridgeId };
      if (worker) worker.postMessage({ id: ridgeId, origin: o, r0: WALKGRID.ridgeR[0], r1: WALKGRID.ridgeR[1] });
    };

    // ---- each time's placed things
    function extrasFor(L, T = false) {
      if (!T && L.extras) return L.extras;
      if (T && L.extrasT) return L.extrasT;
      const t0 = performance.now();
      // (edge pass) placed on the ground without the sea bank (height.js SEA_BANK): which candidates are water
      // decides the draws that follow, so a margin moved far off would move every spark, light and berg after it
      // (calm1: and without the walk's rafted edges, RAFT_WALK, for the same reason)
      const bankOn = SEA_BANK.on, raftOn = RAFT_WALK.on; SEA_BANK.on = false; RAFT_WALK.on = false;
      let P = L.P;
      if (!P) { try { P = placeLook(L.name, L.values, 1, { glints: true }); } finally { SEA_BANK.on = bankOn; RAFT_WALK.on = raftOn; } L.P = P; } else { SEA_BANK.on = bankOn; RAFT_WALK.on = raftOn; }
      const grp = new THREE.Group();
      const M = T ? matsTOf(L) : L.mats;
      // (light2) near's sparks as glints on dark water (params.js GLINTS; placed with them above)
      const gl = L.name === 'near' ? GLINTS : null;
      if (P.streaks.A.length) grp.add(M.makeStreaks(P.streaks.A.length / 3, P.streaks.A, P.streaks.B, P.streaks.D, false, false, gl));
      if (P.refl.A.length) grp.add(M.makeStreaks(P.refl.A.length / 3, P.refl.A, P.refl.B, P.refl.D, true, true, gl));
      const lit = [], refl = [];
      for (let i = 0; i < P.lights.length; i += 7) {
        const [x, y, z, rad, s, kind, W] = P.lights.slice(i, i + 7);
        lit.push([x, y, z, rad, s, kind, 0]);
        if (W > -100) refl.push([x, 2 * W - y, z, rad, s * 0.3, kind, W]);
      }
      const spr = (arr, reflections) => {
        if (!arr.length) return;
        const pos = new Float32Array(arr.length * 3), dat = new Float32Array(arr.length * 4);
        arr.forEach((a, i) => { pos.set(a.slice(0, 3), i * 3); dat.set(a.slice(3, 7), i * 4); });
        grp.add(M.makeLights(arr.length, pos, dat, reflections, reflections));
      };
      spr(lit, false); spr(refl, true);
      if (P.growths.pos.length) { const m = new THREE.Mesh(growthGeometry(THREE, P.growths), M.makeBudMaterial()); m.frustumCulled = false; grp.add(m); }
      // the streamed towers in this time's material (the geometry is shared)
      if (T) L.towerMatT = M.makeBudMaterial(); else L.towerMat = M.makeBudMaterial();
      if (SW.has('nosparks')) grp.children.forEach((c) => { if (!c.geometry?.attributes?.aBud) c.visible = false; });
      if (T) L.extrasT = grp; else { L.extras = grp; L.placed = { ...P.counts, ms: Math.round(performance.now() - t0) }; }
      return grp;
    }

    // ---- towers further out, streamed by kilometre cell (tower-worker.js): built off the main thread
    // when the eye has gone towerMove m from where the last set was built, and swapped in whole
    let tworker = null, towerId = 0, towerAsked = null;
    try { tworker = new Worker(new URL('./tower-worker.js', import.meta.url), { type: 'module' }); } catch { tworker = null; }
    let towerResolve = null;
    if (tworker) tworker.onmessage = (e) => {
      const m = e.data;
      if (m.id !== towerId) return;
      if (towers.mesh) { scene.remove(towers.mesh); towers.mesh.geometry.dispose(); towers.mesh = null; }
      towers.count = m.count; towers.centre = m.eye;
      if (m.count && !SW.has('notowers')) {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(m.pos, 3));
        g.setAttribute('normal', new THREE.BufferAttribute(m.normal, 3));
        g.setAttribute('aBud', new THREE.BufferAttribute(m.dat, 4));
        g.setIndex(new THREE.BufferAttribute(m.idx, 1));
        towers.mesh = new THREE.Mesh(g, tMode && looks[active].towerMatT ? looks[active].towerMatT : looks[active].towerMat);
        towers.mesh.frustumCulled = false;
        scene.add(towers.mesh);
      }
      if (towerResolve) { const r = towerResolve; towerResolve = null; r(); }
    };
    function streamTowers(ex, ez) {
      const T = WALKGRID;
      if (!tworker || (towerAsked && Math.hypot(ex - towerAsked[0], ez - towerAsked[1]) < T.towerMove)) return;
      towerAsked = [ex, ez];
      tworker.postMessage({ id: ++towerId, eye: [ex, ez], cell: T.towerCell, p: T.towerP, from: T.towerFrom, reach: T.towerReach });
    }

    // ---- the time on screen, and (light1) the change of light to another (light.js)
    // ground: the set whose ground (and ridge, placed things, towers, veil) is drawn; skyBase and skyOver (with its
    // weight beta): the sky, and the incoming time's sky over it through the change's window
    const LS = LT.LIGHT;
    const quadG = new THREE.PlaneGeometry(2, 2);
    let ground = active, skyBase = active, skyOverSet = null, beta = 0;
    let close = null;            // (a change asked for while a window is open) { base, over, beta, dir }: the window closes toward the nearer set over 1 s
    let pendingKey = null, lastDrive = -1e9, clockT = 0, frameN = 0, wasChanging = false;
    const skyOver = new THREE.Mesh(sky.geometry, dummy);
    skyOver.renderOrder = 1.5; skyOver.frustumCulled = false; skyOver.visible = false;
    sky.add(skyOver);   // (the sky's own transform: the dome's place and size)
    // the materials of the sets on screen
    function show() {
      const L = looks[ground];
      if (tMode && !L.compiledT) tMode = false;
      const M = cur(L);
      for (const m of meshes) m.material = M.ground;
      ridge.material = M.ridge;
      sky.material = looks[skyBase].mats.sky;
      if (veil && L.matsT) { veil.material = veilOf(L); veilHalf.material = L.matsT.skyVeilHalf; }
      for (const o of Object.values(looks)) { if (o.extras) o.extras.visible = o === L && !tMode; if (o.extrasT) o.extrasT.visible = o === L && tMode; }
      if (towers.mesh) towers.mesh.material = tMode ? L.towerMatT : L.towerMat;
      skyOver.visible = !!skyOverSet && !SW.has('nosky');
      if (skyOverSet) skyOver.material = looks[skyOverSet].mats.makeSkyOver();
      active = ground;
    }
    function prime(L) {
      for (const M of [L.mats, L.matsT]) {
        if (!M) continue;
        if (origin) M.set('uGridOrigin', origin);
        M.set('uStripO', stripO); M.set('uStripR', stripR);
      }
      if (!L.fog) { L.mats.bakeFog(renderer); L.fog = true; }
      if (L.matsT && !L.fogT) { L.matsT.bakeFog(renderer); L.fogT = true; }
    }
    // (events1) the transit's set for a time, compiled off the frame (a scene of stand-ins, as build below)
    async function ensureT(L) {
      if (!TRANSIT || L.compiledT || L.compilingT) return;
      L.compilingT = true;
      const MT = matsTOf(L);
      const grp = extrasFor(L, true);
      grp.visible = false;
      if (!grp.parent) scene.add(grp);
      prime(L);
      const tmp = new THREE.Scene();
      tmp.add(new THREE.Mesh(ring.bands[1].geoms[0], MT.ground), new THREE.Mesh(ring.bands[1].geoms[0], MT.ridge), new THREE.Mesh(sky.geometry, veilOf(L)), new THREE.Mesh(sky.geometry, MT.skyVeilHalf));
      const g2 = grp.clone(); g2.visible = true; tmp.add(g2);
      if (towers.mesh) tmp.add(new THREE.Mesh(towers.mesh.geometry, L.towerMatT));
      try { await Promise.race([renderer.compileAsync(tmp, camera), new Promise((res) => setTimeout(res, 1500))]); } catch { /* compiled on first use instead */ }
      L.compiledT = true; L.compilingT = false;
    }
    async function build(name) {
      const L = lookOf(name);
      if (L.compiled) return L;
      const grp = extrasFor(L);
      grp.visible = false;
      scene.add(grp);
      prime(L);
      // compile the time's materials before it is shown (a scene of stand-ins sharing the geometries)
      const tmp = new THREE.Scene();
      tmp.add(new THREE.Mesh(ring.bands[1].geoms[0], L.mats.ground), new THREE.Mesh(ring.bands[1].geoms[0], L.mats.ridge), new THREE.Mesh(sky.geometry, L.mats.sky));
      const g2 = grp.clone(); g2.visible = true; tmp.add(g2);
      if (towers.mesh) tmp.add(new THREE.Mesh(towers.mesh.geometry, L.towerMat));
      // (light1) and what a change of light draws with it: its sky over another's, its bakes over another's
      for (const m of L.mats.overMats()) tmp.add(new THREE.Mesh(m.side === THREE.BackSide ? sky.geometry : quadG, m));
      // (on WebGL2 compileAsync did not settle here: at most 1.5 s, then the first draw compiles what is left)
      try { await Promise.race([renderer.compileAsync(tmp, camera), new Promise((res) => setTimeout(res, 1500))]); } catch { /* compiled on first use instead */ }
      L.compiled = true;
      // (events1) and its transit set, before it is shown (an event's own change of time happens under the squall)
      if (TRANSIT) await ensureT(L);
      return L;
    }
    // a change asked for (keys, the engine): once the time's set is built
    function startChange(name, { driven = false } = {}) {
      if (!looks[name]?.compiled) return false;
      let from = ground;
      // (a window still open: it closes toward the nearer set over about a second, then the new change opens its own)
      if (skyOverSet && beta > 0 && beta < 1) {
        const nearer = beta >= 0.5 ? skyOverSet : skyBase;
        close = { base: skyBase, over: skyOverSet, beta, dir: beta >= 0.5 ? 1 : -1 };
        from = nearer;
      } else if (LS.s < 1 && LS.target !== ground && LS.s >= LT.swapAt()) from = LS.target;
      ground = from;
      LT.begin(name, { drawnFrom: from, driven, reduced: !!reduced });
      clockT = 0; wasChanging = true;
      return true;
    }
    function request(name, driven) {
      if (!LOOKS[name]) return false;
      if (!looks[name]?.compiled) { build(name).then(() => { if (!driven && pendingKey === name) { pendingKey = null; if (LS.target !== name || LS.driven) startChange(name); } }); return false; }
      return startChange(name, { driven });
    }
    sceneApi = { want(name) {
      if (!LOOKS[name]) return;
      // (the transit drives its own changes; a change it has begun is not begun again by the engine's echo of it)
      if (name === LS.target && (LS.driven || LS.s < 1 || name === ground)) return;
      pendingKey = name; if (request(name, false)) pendingKey = null;
    } };
    // (the transit) a change driven by its phase clock: s 0..1
    TSTATE.drive = (name, s) => {
      if (LS.target !== name || !LS.driven) { if (LS.target === name && LS.s >= 1) return; if (!request(name, true)) return; }
      LS.s = Math.max(LS.s, Math.min(1, s));
      lastDrive = performance.now();
    };
    // the deltas a set takes from the light (light.js: rest-exact: 1 and 0 at rest)
    const sst = LT.sstep;
    function writeSet(S) {
      const L = looks[S]; if (!L) return;
      const C = LS.cur, f = C.fig, F = LT.FIGN[S], s = LS.s, sw = LT.swapAt(), R = LT.LIGHT_T.ramp, [w0, w1] = LT.win();
      const changing = s < 1 && LS.from !== LS.target;
      const role = !changing ? 'same' : S === LS.from ? 'out' : S === LS.target ? 'in' : 'same';
      const gate = role === 'out' ? 1 - sst(sw - R, sw - 0.005, s) : role === 'in' ? sst(sw + 0.005, sw + R, s) : 1;
      const xg = role === 'out' ? 1 - sst(w0, sw, s) : role === 'in' ? sst(sw, w1, s) : 1;
      const aft = S === 'after';
      const figK = [aft ? (f.shK / F.shK) * gate : 1, aft ? (f.shAmb / F.shAmb) * gate : 1, f.skyK / F.skyK, f.glintK / F.glintK];
      const figK2 = [F.poolFall / f.poolFall, f.relief / F.relief, aft ? (f.trShade / F.trShade) * gate : 1, (F.seam ? f.seam : 1 - f.seam) * gate];
      const shL = aft && changing ? LT.shadowDir(s, role === 'in') : [0, 0, 0];
      const d = (a, b) => a.map((x, i) => x - b[i]);
      const sk1 = [...d(f.deckCol, F.deck.col), f.deckDark - F.deck.dark], sk2 = [...d(f.deckLit, F.deck.lit.slice(0, 3)), f.brkK - F.brk.k], sk3 = [...d(f.brkTint, F.brk.tint), 0];
      for (const M of [L.mats, L.matsT]) {
        if (!M) continue;
        for (const k in UNIFORM_TYPES) if (k !== 'uPxA') M.set(k, k === 'uSparkCol' || k === 'uBudCol' ? C.u[k].map((x) => x * xg) : C.u[k]);
        M.set('uFigK', figK); M.set('uFigK2', M === L.matsT && TSTATE.poolK !== undefined && TSTATE.poolK !== 1 ? [figK2[0] * TSTATE.poolK, figK2[1], figK2[2], figK2[3]] : figK2);   // (dome1: the transit's set only, the hold's wider pool) M.set('uShL', shL); M.set('uSkyD1', sk1); M.set('uSkyD2', sk2); M.set('uSkyD3', sk3);
      }
    }
    // every frame: the change's clock, the sets on screen, their numbers, the bakes
    function lightFrame(dt) {
      frameN++;
      // (an instant change, a script's: light.js jump) straight to the time, once its set is built
      if (LT.at() && !wasChanging && LS.target !== ground) {
        if (!looks[LS.target]?.compiled) { build(LS.target); return false; }
        close = null; wasChanging = true;
      }
      if (LS.s < 1) {
        if (LS.driven && performance.now() - lastDrive > 400) LS.driven = false;   // (the transit let it go: the clock finishes it)
        if (!LS.driven) LS.s = Math.min(1, LS.s + dt / LS.dur);
        if (close) {
          close.beta = Math.min(1, Math.max(0, close.beta + close.dir * dt / 1.0));
          if (close.beta <= 0 || close.beta >= 1) close = null;
          else LS.s = Math.min(LS.s, LT.win()[0] - 0.005);   // (the new window waits)
        }
      } else close = null;
      LT.tick(dt);
      const changing = !LT.at();
      if (!changing && !wasChanging) return false;
      LT.compute();
      const from = LS.from, T = LS.target, s = LS.s, [w0, w1] = LT.win();
      let base, over = null, b = 0, g;
      if (close) { base = close.base; over = close.over; b = close.beta; g = ground; }
      else if (from === T || s >= 1) { base = T; g = T; }
      else {
        b = sst(w0, w1, s);
        base = b >= 1 ? T : from; over = b > 0 && b < 1 ? T : null;
        g = s >= LT.swapAt() ? T : from;
      }
      const moved = g !== ground || base !== skyBase || over !== skyOverSet;
      ground = g; skyBase = base; skyOverSet = over; beta = b;
      TSTATE.active = T;
      if (moved) show();
      if (skyOverSet) looks[skyOverSet].mats.uSkyA.value = beta;
      for (const S of new Set([ground, skyBase, skyOverSet].filter(Boolean))) writeSet(S);
      figLight.setLight(LS.cur.u, LS.cur.cloth);
      for (const n of LT.NAMES) Object.assign(LT.LAMPS[n], s >= 1 ? LT.FIGN[n].lamp : LS.cur.lamp);
      // the fog strip and the water's sky: baked again from the numbers on screen (the other set's over it at its
      // weight in the sky), every few frames; at the change's end once, exactly
      const end = !changing;
      // (the wall's slow drift after a key's change: a quarter as often)
      if (end || frameN % (LT.LIGHT_T.rebake * (LS.s >= 1 ? 4 : 1)) === 0) {
        const G = looks[ground];
        // (the transit's set only while it is drawn; both at the end)
        const Ms = [G.mats, (tMode || end) && G.matsT].filter(Boolean);
        for (const M of Ms) M.bakeFog(renderer, camera);
        const O = skyOverSet && !end ? (ground === skyBase ? skyOverSet : skyBase) : null;
        const wO = ground === skyBase ? beta : 1 - beta;
        if (O && O !== ground && wO > 0.002) for (const M of Ms) looks[O].mats.bakeOver(renderer, M, wO, camera);
      }
      if (end) {
        // at rest: the time's own values exactly (the bakes above used them)
        wasChanging = false;
      }
      return true;
    }
    // (and each drawn once, off the frame: the first draw of a set's ground, its sky over another's and its bake over
    // another's made the pipelines then, a 25 ms frame at the window's start and at the swap)
    // (drawn inside a frame, before its own render, so the canvas never shows it)
    const warmQ = [];
    function warmOne() {
      const n = warmQ.shift(), L = looks[n];
      if (!L || L.warm || !LT.at()) return;
      const keep = [ground, skyBase, skyOverSet];
      ground = n; skyBase = n; skyOverSet = n; L.mats.uSkyA.value = 0;
      show();
      try { L.mats.bakeOver(renderer, L.mats, 0, camera); renderer.render(scene, camera); } catch { /* drawn on first use instead */ }
      [ground, skyBase, skyOverSet] = keep; show();
      L.warm = true;
    }
    async function prebuild() {
      for (const n of LT.NAMES) { await build(n); if (!looks[n].warm && !warmQ.includes(n)) warmQ.push(n); }
    }
    // (the scripts' view of it)
    const lightInfo = () => ({ target: LS.target, s: +LS.s.toFixed(4), q: +LS.q.toFixed(4), from: LS.from, driven: LS.driven, ground, skyBase, skyOver: skyOverSet, beta: +beta.toFixed(3), close: !!close });

    // ---- per frame
    const frustum = new THREE.Frustum(), pv = new THREE.Matrix4();
    const nSec = WALKGRID.sectors, dA = (2 * Math.PI) / nSec;
    const pt = new THREE.Vector3();
    const draws = ring.bands.map(() => ({ start: 0, count: 0 }));
    let cullKey = '';
    function cull() {
      camera.updateMatrixWorld();
      pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      // (only when the view or the grid has moved)
      const key = pv.elements.join(',') + origin.join(',');
      if (key === cullKey) return;
      cullKey = key;
      frustum.setFromProjectionMatrix(pv, camera.coordinateSystem);
      const P = frustum.planes;
      ring.bands.forEach((B, bi) => {
        const vis = new Uint8Array(nSec);
        // (the band about the feet: from the first ring, and no higher than a little over the eye; the
        // sectors behind are then out of the near plane)
        const rs = [Math.max(B.r0, GRID.r0), B.r1 * 1.002];
        // (within 4 m of the eye nothing stands more than a little over it, a ridge's plate or the hummock's
        // brink; within 30 m nothing more than 4 m over it)
        const top = bi === 0 ? Math.min(B.top, camera.position.y + 0.8) : bi === 1 ? Math.min(B.top, camera.position.y + 4) : B.top;
        const marg = B.r1 * (1 - Math.cos(dA / 4)) + 0.05;
        for (let s = 0; s < nSec; s++) {
          let inside = true;
          for (const pl of P) {
            let out = true;
            for (const r of rs) {
              for (const a of [s * dA, (s + 0.5) * dA, (s + 1) * dA]) {
                for (const y of [-1, top]) {
                  pt.set(origin[0] + r * Math.cos(a), y, origin[1] + r * Math.sin(a));
                  if (pl.distanceToPoint(pt) > -marg) { out = false; break; }
                }
                if (!out) break;
              }
              if (!out) break;
            }
            if (out) { inside = false; break; }
          }
          vis[s] = inside ? 1 : 0;
        }
        // the shortest run of sectors (round the ring) that holds every visible one: the complement of
        // the longest run of hidden ones
        let nVis = 0; for (const v of vis) nVis += v;
        let start = 0, count = nSec;
        if (SW.has('nocull')) nVis = nSec;
        if (nVis === 0) count = 0;
        else if (nVis < nSec) {
          let best = 0, bestEnd = 0, run = 0;
          for (let k = 0; k < 2 * nSec; k++) { if (!vis[k % nSec]) { run++; if (run > best) { best = Math.min(run, nSec); bestEnd = k; } } else run = 0; }
          start = (bestEnd + 1) % nSec; count = nSec - best;
        }
        if (SW.has('noground')) count = 0;
        const D = draws[bi]; D.start = start; D.count = count;
        const a = Math.min(count, nSec - start), b = count - a;
        B.geoms[0].setDrawRange(start * B.perSec, a * B.perSec); B.meshes[0].visible = a > 0;
        B.geoms[1].setDrawRange(0, b * B.perSec); B.meshes[1].visible = b > 0;
        B.vis = [a > 0, b > 0];
      });
    }

    function update(dt, cam) {
      const ex = cam.position.x, ez = cam.position.z, st = WALKGRID.ORIGIN_STEP;
      const o = originOverride || [Math.round(ex / st) * st, Math.round(ez / st) * st];
      if (!origin || o[0] !== origin[0] || o[1] !== origin[1]) {
        origin = o;
        setAll('uGridOrigin', origin);
        for (const m of meshes) m.position.set(origin[0], 0, origin[1]);
      }
      // (events1) the transit's set while the squall or the light under the ice is drawn (once compiled); the veil
      // follows the sky; deep in the squall the sky itself is not drawn
      if (TRANSIT) {
        const wantT = TU.on.value > 0.5 || TU.glow.value > 0.5;
        if (wantT !== tMode) { if (!wantT || looks[active].compiledT) { tMode = wantT; show(); if (tMode && !LT.at()) looks[active].matsT.bakeFog(renderer, camera); } else ensureT(looks[active]); }
        veil.position.copy(sky.position); veil.visible = tMode && TU.on.value > 0.5 && !TSTATE.dbg?.has('veil');
        if (veil.visible) {
          const w = Math.max(1, Math.ceil(renderer.domElement.width / 2)), h = Math.max(1, Math.ceil(renderer.domElement.height / 2));
          if (veilRT.width !== w || veilRT.height !== h) veilRT.setSize(w, h);
          veilHalf.position.copy(sky.position);
          const prev = renderer.getRenderTarget();
          renderer.setRenderTarget(veilRT); renderer.render(vscene, cam); renderer.setRenderTarget(prev);
        }
        sky.visible = !SW.has('nosky') && !(tMode && TU.skyGone.value > 0.5 && !SW.has('keepsky'));
      }
      const L = looks[active];
      if (L.matsT) L.matsT.set('uPxA', (2 * Math.tan((cam.fov * DEG) / 2)) / Math.max(1, renderer.domElement.height));
      L.mats.set('uPxA', (2 * Math.tan((cam.fov * DEG) / 2)) / Math.max(1, renderer.domElement.height));
      cull();
      // (events1) deep in the squall nothing far off gets through: the outer bands of the ground (from 300 m; from 30 m
      // once the snow 30 m off is all but opaque), the ridge mesh, the placed things and the streamed towers are not drawn;
      // the veil takes their pixels as it takes the sky's
      deepCut = 0;
      if (tMode && TU.skyGone.value > 0.5 && !SW.has('keepsky')) {
        const sg = TU.med.value.x * TU.med.value.w, dc = TU.med.value.y;
        deepCut = sg * (30 - dc / 2) > 4.5 ? 2 : 1;
      }
      ring.bands.forEach((B, bi) => { if (B.vis) { const off = bi >= ring.bands.length - deepCut; B.meshes[0].visible = B.vis[0] && !off; B.meshes[1].visible = B.vis[1] && !off; } });
      ridge.visible = ridgeOn && deepCut < 2;
      if (L.extrasT) L.extrasT.visible = tMode && deepCut === 0;
      if (towers.mesh) towers.mesh.visible = deepCut === 0;
      if (!ridgeHold && !ridgeJob && (!ridgeInfo || Math.hypot(ex - stripO[0], ez - stripO[1]) > WALKGRID.RIDGE_RELAY)) askRidge([Math.round(ex / st) * st, Math.round(ez / st) * st]);
      streamTowers(ex, ez);
      if (warmQ.length && LT.at()) warmOne();
      lightFrame(dt);
    }

    // ---- the start: the first time's materials, its placed things, the ridge mesh laid before the
    // first frame
    {
      const L = lookOf(active);
      const grp = extrasFor(L);
      scene.add(grp);
      camera.updateMatrixWorld();
      update(0, camera);
      prime(L);
      L.compiled = true;
      show();
      // (events1) the transit's set for the time on screen: at once for scripts (stills), else a few seconds after the start
      if (TRANSIT) { if (ctx.testMode) await ensureT(L); else setTimeout(() => ensureT(L), 2500); }
      // (light1) the other times' sets, built and compiled in the background a few seconds in, so a change of light
      // starts at once (scripts: __stormwall.prebuild())
      if (!ctx.testMode) setTimeout(() => { prebuild().catch(() => {}); }, 6000);
      // (both workers were asked in update above; wait for whichever has not answered yet)
      if (worker && !ridgeInfo) await new Promise((res) => { ridgeResolve = res; });
      if (tworker && towers.centre === undefined) await new Promise((res) => { towerResolve = res; });
      // every band's second draw (the run of sectors that wraps past north) is made ready now: the first
      // time one was drawn mid-walk it cost a 45 ms frame
      for (const m of meshes) m.visible = true;
      try { await Promise.race([renderer.compileAsync(scene, camera), new Promise((res) => setTimeout(res, 1500))]); } catch { /* compiled on first use instead */ }
      cullKey = '';
      cull();
    }

    // (scripts, ?test=1) the GPU formula against height.js at 64 points about org, sc apart (the look
    // test's probe pattern)
    async function probe(org, sc) {
      const M = looks[active].mats;
      M.set('uProbeO', org); M.set('uProbeS', sc);
      const sc2 = new THREE.Scene();
      const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), M.probe);
      quad.frustumCulled = false; sc2.add(quad);
      const rt = new THREE.RenderTarget(8, 8, { type: THREE.FloatType, depthBuffer: false });
      renderer.setRenderTarget(rt); renderer.render(sc2, new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)); renderer.setRenderTarget(null);
      const data = await renderer.readRenderTargetPixelsAsync(rt, 0, 0, 8, 8);
      rt.dispose(); quad.geometry.dispose();
      const stride = data.length > 256 ? (data.length - 32) / 7 : 32;
      let maxDiff = 0;
      for (let i = 0; i < 64; i++) {
        const o = Math.floor(i / 8) * stride + (i % 8) * 4;
        const ix = Math.round(data[o + 2]), iy = Math.round(data[o + 3]);
        const x = org[0] + (ix * 13.7 - iy * 5.1) * sc, z = org[1] + (iy * 11.3 + ix * 2.9) * sc;
        maxDiff = Math.max(maxDiff, Math.abs(data[o] - ground(x, z)[0]));
      }
      return maxDiff;
    }
    // (scripts) hold the grid's origin, or lay the ridge mesh about a given point and hold it there
    const relay = (o) => new Promise((res) => { ridgeHold = true; ridgeResolve = res; askRidge(o); });
    if (ctx.testMode) window.__stormwall = { probe, forceOrigin: (o) => { originOverride = o; }, relay, releaseRidge: () => { ridgeHold = false; }, prebuild, looks: () => looks, renderer, camera };

    return {
      update,
      info: () => ({ active, ring: { vertices: ring.vertices, rings: ring.rings, bands: ring.bands.length, draws: draws.map((d) => [d.start, d.count]) },
        origin, ridge: ridgeInfo, towers: towers.count, placed: Object.fromEntries(Object.entries(looks).filter(([, L]) => L.placed).map(([n, L]) => [n, L.placed])),
        backend: isGPU ? 'webgpu' : 'webgl2', light: lightInfo() }),
      dispose() { try { worker?.terminate(); tworker?.terminate(); } catch { /* gone */ } },
    };
  }

  return { createMaterials, createScene, createPuffs: createPuffsFor(figLight.finish) };
}
