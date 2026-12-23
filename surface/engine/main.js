// The surface engine: one walkable page, booted on a world with start(world) (the world contract is
// at the top of world.js; the Dust Sea's is surface/worlds/dust-sea/world.js, and surface/walk/ is
// the page that boots it). WebGPURenderer on WebGPU, or its WebGL2 backend with ?r=webgl2; the poster
// when neither starts. The world brings the ground, sky, light and shadow bake (createMaterials),
// the times of day, what the walker leaves behind (trace, pour, puffs), the air and the events that
// happen to you (run by events.js); this folder brings the walker (walker.js), a ground mesh that follows you without
// swimming (clipmap.js), shadows re-baked while you walk (shadows.js), the figure (figure.js,
// pilgrim.js), the follow camera (follow.js), the controls (input.js), the frame loop, the governor,
// device loss and the script's handle (window.__walk).
//
// URL switches: time=day|dusk|ember, r=webgpu|webgl2, fps=1 (readout), reduced=1 (as if the system
// asked for reduced motion), mute=1, dpr=N (fix the pixel ratio; the governor is off),
// grid=N (clipmap cells a side), slices=N (shadow bake spread), test=1 (no loop until a script asks).
// view=first: the first-person walk as it was before the Pilgrim (the default is third person: the
// Pilgrim, pilgrim.js, followed by a spring camera, follow.js, with sand puffs, puffs.js). V switches
// between the two at runtime.
// <event>=off|now|fast, for each of the world's events by name (on the Dust Sea ?storm=, storm.js):
// never; its first phase a few seconds after ready; every phase and the schedule at 4x. events=off:
// none of them. seed=N seeds their schedules. With test=1 there is no schedule unless the URL asks.
// Figure look test (opt-in): figure=a|b|c places a static figure at the end of a 20 m trail and
// switches to a third-person camera, shot=behind|wide|side (see figure.js). Without figure= nothing
// below changes.

import { setWorld, DEG } from './world.js';
import { createWalker, raycastGround, WALK } from './walker.js';
import { RIDE } from './ride.js';
import { createInput } from './input.js';
import { createDirector, createEventGraphics, eventDefs } from './events.js';

export async function start(world) {
  setWorld(world);
  const { CAM, GRID } = world.params;
  const { WIND, height } = world;
  const { timeValues, applyBlend, TIME_NAMES, SUN_OVERRIDE } = world.times;

  const q = new URLSearchParams(location.search);
  const reduced = q.get('reduced') === '1' || matchMedia('(prefers-reduced-motion: reduce)').matches;
  const showFps = q.get('fps') === '1';
  const testMode = q.get('test') === '1';
  const soundLog = q.get('soundlog') === '1';
  const forceWebGL = q.get('r') === 'webgl2';
  const polar = q.get('mesh') === 'polar';
  const fixedDpr = /^\d(\.\d+)?$/.test(q.get('dpr') || '') ? Math.min(2, +q.get('dpr')) : null;
  // sun=time,bearing,elev (tuning only): move a time's pale sun
  { const m = /^(day|dusk|ember),(-?[\d.]+),(-?[\d.]+)$/.exec(q.get('sun') || ''); if (m) SUN_OVERRIDE[m[1]] = [+m[2], +m[3]]; }
  // (a world may name its own first time, world.times.DEFAULT_TIME; the Dust Sea's is dusk)
  const startName = TIME_NAMES.includes(q.get('time')) ? q.get('time') : (world.times.DEFAULT_TIME || 'dusk');
  const FIGURE = /^[abc]$/.test(q.get('figure') || '') ? q.get('figure') : null;
  // a world without the figure yet (world.figure === false): first person only, no Pilgrim, V does nothing
  const FIGURELESS = world.figure === false;
  let shotName = ['behind', 'wide', 'side'].includes(q.get('shot')) ? q.get('shot') : 'behind';
  const TIME_FADE = 3.0;
  const START_VIEW = FIGURE || FIGURELESS ? 'first' : q.get('view') === 'first' ? 'first' : 'third';
  let viewMode = START_VIEW;

  const $ = (id) => document.getElementById(id);
  const stage = $('stage'), readoutEl = $('readout'), hintEl = $('hint'), posterEl = $('poster'), eventLineEl = $('event-line');
  if (showFps) readoutEl.hidden = false;
  document.body.classList.toggle('touch', matchMedia('(pointer: coarse)').matches);

  // the far fog closes before the clipmap's coarsest level ends (it reaches 6144 m)
  GRID.rMax = 6000;

  // ---------------------------------------------------------------- the walker
  // where the world starts a walk (world.starts()): first person and the figure look test share one
  // standing point, third person has its own
  const STARTS = world.starts();
  // (a world may set its own walker limits, world.walker: laid over walker.js WALK once, before the walker is made)
  if (world.walker) Object.assign(WALK, world.walker);
  // (and its own ride, world.ride, over ride.js RIDE)
  if (world.ride) Object.assign(RIDE, world.ride);
  const startPose = START_VIEW === 'third' ? STARTS.third : STARTS.first;
  const walker = createWalker({ ...startPose, reducedMotion: reduced });
  const ws = walker.state;

  let timeNow = timeValues(startName);  // the time of day on screen (suns 1 and 2)
  let timeFade = null;                  // { to, phase: 'baking' | 'fading', t, map }
  let pendingTime = null;

  const API = (window.__walk = { ready: false, backend: null, error: null, reduced, world, events: { foot: 0, slide: 0, leap: 0, land: 0 }, losses: 0 });
  // the world's events (events.js): the director and every event's state outlive a lost device; made
  // with the graphics the first time (the defs come with them). ?<name>= is read by the director.
  const SEED = /^\d{1,10}$/.test(q.get('seed') || '') ? +q.get('seed') : null;
  let director = null;
  // third person: the figure's heading (turned toward where it wants to go at a limited rate)
  let figYaw = ws.yaw, figAngVel = 0, animTime = 0;
  let pourKick = 0;   // the crest leap: a landing on a slip face feeds the pour for a moment
  let traceC = null, travelDir = [Math.cos(ws.yaw), Math.sin(ws.yaw)];

  // ---------------------------------------------------------------- sound (another module; optional)
  let soundMod = null, sound = null, muted = q.get('mute') === '1';
  const muteBtn = $('mute');
  world.sound().then((m) => { soundMod = m; }).catch(() => { soundMod = false; muteBtn.disabled = true; muteBtn.textContent = 'No sound'; });
  function onGesture() {
    if (sound || !soundMod || typeof soundMod.createSound !== 'function') return;
    try { sound = soundMod.createSound(); sound.start(); sound.setMuted(muted); } catch { sound = null; }
  }
  function setMuteLabel() { muteBtn.textContent = muted ? 'Sound off' : 'Sound on'; muteBtn.setAttribute('aria-pressed', String(muted)); }
  setMuteLabel();
  muteBtn.addEventListener('click', () => { muted = !muted; setMuteLabel(); onGesture(); try { sound?.setMuted(muted); } catch { /* no sound */ } });

  // ---------------------------------------------------------------- controls
  let hintGone = false;
  const input = createInput(stage, {
    onTime: (n) => userTime(n),
    onGesture,
    onFirstMove: () => { if (!hintGone) { hintGone = true; hintEl.classList.add('gone'); } },
    onView: () => setView(viewMode === 'third' ? 'first' : 'third'),
    times: TIME_NAMES,
  });
  // (a world may give its own words for first person, world.hintFirst; else the Dust Sea's)
  if (START_VIEW === 'first' && !FIGURE && !FIGURELESS) hintEl.querySelector('.desk-only').textContent = world.hintFirst?.desk || 'Click to look around. W A S D to walk, Shift to run. Click the sand to walk there.';
  if (START_VIEW === 'first' && !FIGURE && !FIGURELESS) hintEl.querySelector('.touch-only').textContent = world.hintFirst?.touch || 'Left thumb walks, right thumb looks. Tap the sand to walk there.';
  for (const b of document.querySelectorAll('[data-time]')) b.addEventListener('click', () => { onGesture(); userTime(b.dataset.time); });
  // the ride's button (touch): held; a keyboard press holds it too
  const rideEl = document.querySelector('#ride button');
  if (rideEl) {
    const set = (on) => { rideEl.classList.toggle('on', on); input.ride(on); if (on) onGesture(); };
    rideEl.addEventListener('pointerdown', (e) => { e.preventDefault(); rideEl.setPointerCapture?.(e.pointerId); set(true); });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture', 'blur']) rideEl.addEventListener(n, () => set(false));
    rideEl.addEventListener('keydown', (e) => { if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); set(true); } });
    rideEl.addEventListener('keyup', () => set(false));
    rideEl.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  function markTimeButtons(name) { for (const b of document.querySelectorAll('[data-time]')) b.setAttribute('aria-pressed', String(b.dataset.time === name)); }
  markTimeButtons(startName);

  // ---------------------------------------------------------------- graphics
  let G = null;              // everything that dies with a device
  let running = false, onScreen = true, paused = testMode;
  let simTime = 0, lastNow = 0;
  const intervals = [];      // [timestamp ms, interval ms] over the last second
  const works = [];          // CPU ms in tick(), last second
  let govSlow = 0, govFast = 0, govLast = 0;
  const dprCap = Math.min(window.devicePixelRatio || 1, 2);
  let dpr = fixedDpr ?? dprCap;

  function poster(msg, err) {
    posterEl.hidden = false;
    posterEl.querySelector('.why').textContent = msg;
    API.error = String(err?.message || err || msg);
    API.ready = true;
    stage.hidden = true;
  }

  async function buildGraphics() {
    const THREE = await import('three/webgpu');
    const WG = await world.graphics();   // the world's graphics-bound modules
    const { createMaterials } = WG;
    const clip = await import('./clipmap.js');
    const traceMod = WG.trace;
    const shMod = await import('./shadows.js');
    const air = WG.air || null;
    const { SHMAP } = world.params;
    const figMod = FIGURE ? await import('./figure.js') : null;
    // the world's events: not in the figure look test
    if (!director) director = createDirector({ defs: FIGURE ? [] : eventDefs(WG), seed: SEED, url: q, testMode, reduced, world });
    const pilMod = FIGURE || FIGURELESS ? null : await import('./pilgrim.js');
    // (a world may light the lantern for its own times, world.lamp, laid over figure.js LAMP)
    if (pilMod && world.lamp) Object.assign((await import('./figure.js')).LAMP, world.lamp);
    const figShade = figMod ? figMod.createFigureShading() : pilMod ? (await import('./figure.js')).createFigureShading({ fade: true }) : null;
    // view=first keeps the ground's shader as it was: the figure's shadow, contact and lantern pool
    // are only compiled into the ground when the walk starts in third person (V later shows the
    // Pilgrim without them)
    const groundFig = figShade && (figMod || START_VIEW === 'third') ? figShade : null;
    // third person: the trail must read about 40 m back, so the world's trace has a second set of
    // numbers (a larger window at the same texel, slower healing); the first-person view keeps its own
    if (START_VIEW === 'third' && !FIGURE && traceMod.TRACE_THIRD) Object.assign(traceMod.TRACE, traceMod.TRACE_THIRD);

    if (/^\d{3}$/.test(q.get('grid') || '')) clip.CLIP.n = Math.max(64, Math.round(+q.get('grid') / 8) * 8);
    if (/^\d{1,3}$/.test(q.get('slices') || '')) shMod.SHADOW.slices = Math.max(1, +q.get('slices'));

    const renderer = new THREE.WebGPURenderer({ antialias: true, forceWebGL, powerPreference: 'high-performance' });
    try { await renderer.init(); } catch (e) { try { renderer.dispose(); } catch { /* nothing */ } throw e; }
    const isGPU = renderer.backend.isWebGPUBackend === true;
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace;   // the shaders tone-map and encode
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.setPixelRatio(dpr);
    renderer.setSize(Math.max(1, window.innerWidth), Math.max(1, window.innerHeight));
    stage.append(renderer.domElement);

    const makeShadowRT = () => {
      const rt = new THREE.RenderTarget(SHMAP.w, SHMAP.h, { depthBuffer: false, generateMipmaps: false, type: THREE.HalfFloatType, format: THREE.RGFormat });
      rt.texture.type = THREE.HalfFloatType; rt.texture.format = THREE.RGFormat;
      rt.texture.minFilter = THREE.LinearFilter; rt.texture.magFilter = THREE.LinearFilter;
      rt.texture.wrapS = THREE.RepeatWrapping; rt.texture.wrapT = THREE.ClampToEdgeWrapping;
      return rt;
    };
    const rtA = makeShadowRT(), rtB = makeShadowRT();
    // third person: the pour (sand avalanching down a slip face around a slide), folded into the trace
    const pour = START_VIEW === 'third' && !FIGURE && WG.pour ? WG.pour.createPour(renderer) : null;
    const trace = traceMod.createTrace(renderer, pour);
    const uCam = clip.createClipUniform();
    const values = { ...timeNow, uGroundY: ws.ground };
    // the events' graphics: their hooks in the ground and sky shaders, their sky drawn at half
    // resolution (?skyfull=1 keeps it in the sky shader), their fog over the figure
    const EG = createEventGraphics(director, { renderer, shade: figShade, lamp: figShade ? { pos: figShade.uLamp, col: figShade.uLampCol } : null, reduced, skyFull: q.get('skyfull') === '1' });
    const eventSky = EG.skyPass;
    const mats = createMaterials(values, {
      shadows: 'map', normal: 'analytic', ripples: true,
      walk: {
        groundPosition: polar ? null : ({ height }) => clip.clipmapPosition(height, uCam, clip.CLIP.n, pour ? (xz) => pour.disp(xz).add(trace.scarDisp(xz)) : null),
        shadowTexB: rtB.texture,
        trace: trace.hook,
        air: q.get('air') === '0' || !air ? null : air.airHook,
        ...(groundFig ? { figure: groundFig.groundHook } : {}),
        ...(EG.ground ? { event: EG.ground } : {}),
        ...(eventSky ? { eventSky: eventSky.hook } : EG.skyFull ? { eventSkyFull: EG.skyFull } : {}),
      },
    }, rtA.texture);

    if (pour) pour.setHeight(mats.fns.heightD);
    const scene = new THREE.Scene();
    const { SKY } = world.params;
    const sky = new THREE.Mesh(new THREE.SphereGeometry(SKY.rSky, 64, 32), mats.sky);
    sky.renderOrder = -1; sky.frustumCulled = false;
    mats.ground.side = THREE.DoubleSide;
    // mesh=polar (evidence only): the look test's camera-centred polar grid, moved with the walker
    // a world that lays its own ground (graphics().createScene, below) gets no clipmap
    const cm = WG.createScene ? null : polar ? buildPolar(THREE, GRID) : clip.buildClipmap(clip.CLIP.n);
    const ground = cm ? new THREE.Mesh(cm.geometry, mats.ground) : null;
    if (ground) { ground.frustumCulled = false; scene.add(sky, ground); } else scene.add(sky);

    const camera = new THREE.PerspectiveCamera(48, Math.max(1, window.innerWidth) / Math.max(1, window.innerHeight), CAM.near, CAM.far);
    // the world's own scene (optional, graphics().createScene(ctx) -> { update(dt, camera), info?(),
    // dispose?() }): its ground and anything else that follows the walker, updated every frame
    // before the render
    const worldScene = WG.createScene ? await WG.createScene({ THREE, renderer, scene, sky, camera, mats, isGPU: renderer.backend.isWebGPUBackend === true, reduced, testMode, url: q }) : null;
    const shadows = shMod.createShadows({ renderer, THREE, mats, rtA, rtB, webgl: !isGPU });
    const gl = isGPU ? null : renderer.backend.gl;
    const px = new Uint8Array(4);
    const drain = async () => {
      if (isGPU) await renderer.backend.device.queue.onSubmittedWorkDone();
      else gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    };
    const g = { THREE, renderer, isGPU, mats, scene, sky, ground, camera, shadows, trace, pour, uCam, rtA, rtB, cm, drain, clip, traceMod, shMod, eventSky, EG, world: worldScene,
      backend: isGPU ? 'WebGPU (WebGPURenderer, TSL)' : 'WebGL2 (WebGPURenderer, TSL)' };
    if (pilMod) {
      const fog = EG.fog;
      // (mats.figureFinish: the world's own tone map for the figure, else the engine's; mats.figureLight: the
      // world's own light on it, else the Dust Sea's)
      g.pil = pilMod.createPilgrim({ U: mats.uniforms, shade: figShade, scene, reduced, fog, eyes: q.has('eyes') ? Math.max(0, +q.get('eyes') || 0) : 0.22, ...(mats.figureFinish ? { finish: mats.figureFinish } : {}), ...(mats.figureLight ? { light: mats.figureLight } : {}) });
      g.puffs = WG.puffs.createPuffs({ U: mats.uniforms, shade: figShade, scene, fog });
      const followMod = await import('./follow.js');
      // (a world may set its own camera boom, world.follow, laid over FOLLOW once)
      if (world.follow) Object.assign(followMod.FOLLOW, world.follow);
      g.follow = followMod.createFollow({ reduced });
      g.follow.setYaw(figYaw);
      g.pil.setVisible(viewMode === 'third');
      // the lights to follow (lights.js): off for scripts unless ?lights=1, off with ?lights=0
      if (world.lights && q.get('lights') !== '0' && (!testMode || q.get('lights') === '1')) g.lights = (await import('./lights.js')).createLights({ scene, reduced, opts: world.lights, seed: SEED ?? 1 + Math.floor(Math.random() * 1e6) });
    }
    EG.makeParticles({ U: mats.uniforms, scene, fns: mats.fns });
    if (figMod) {
      g.fig = figMod.createFigure({ kind: FIGURE, U: mats.uniforms, shade: figShade, scene });
      g.persp = camera;
      g.ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
    }
    if (!forceWebGL && !isGPU) g.backend += ' - fell back: WebGPU did not start';

    renderer.onDeviceLost = (info) => { onDeviceLost(info); };
    return g;
  }

  function setAllTime(groundY) { applyBlend(G.mats.set, timeNow, null, 0, groundY); }

  let lookOv = null;   // a script may look elsewhere for a frame without turning the walker
  let camOv = null;    // a script may place the third-person camera itself (stills): { p, t, fov }
  function placeCamera() {
    if (G.pil) G.pil.setTime(timeNow.name);
    if (G.pil && viewMode === 'third' && camOv) {   // a script's fixed camera (stills only)
      const cam = G.camera, o = camOv;
      cam.position.set(o.p[0], o.p[1], o.p[2]); cam.lookAt(o.t[0], o.t[1], o.t[2]);
      if (o.fov && cam.fov !== o.fov) { cam.fov = o.fov; cam.updateProjectionMatrix(); }
      G.sky.position.copy(cam.position); G.uCam.value.set(o.p[0] + meshOff[0], o.p[2] + meshOff[1]);
      return;
    }
    if (G.pil && viewMode === 'third') {
      const F = G.follow.state, c = F.cam, cam = G.camera;
      cam.position.set(c[0], c[1], c[2]);
      const h = lookOv ? lookOv.headingDeg * DEG : F.viewYaw, p = lookOv ? lookOv.pitchDeg * DEG : F.viewPitch;
      cam.lookAt(c[0] + Math.cos(h) * Math.cos(p), c[1] + Math.sin(p), c[2] + Math.sin(h) * Math.cos(p));
      // the ride: the view leans with a carve and opens with speed (neither under reduced motion)
      if (F.roll) cam.rotateZ(-F.roll);
      const open = reduced ? 0 : F.ride * Math.min(1, ws.rideSpeed / 18) ** 1.5, fv = (cam.aspect < 1 ? CAM.vfovPortrait : CAM.vfov) + 13 * open;
      fovOpen += (fv - (cam.aspect < 1 ? CAM.vfovPortrait : CAM.vfov) - fovOpen) * 0.06; if (fovOpen < 0.01) fovOpen = 0;
      const fn = (cam.aspect < 1 ? CAM.vfovPortrait : CAM.vfov) + fovOpen;
      if (Math.abs(cam.fov - fn) > 1e-4) { cam.fov = fn; cam.updateProjectionMatrix(); }
      G.sky.position.set(c[0], c[1], c[2]);
      G.uCam.value.set(c[0] + meshOff[0], c[2] + meshOff[1]);
      return;
    }
    if (G.fig) { G.fig.setTime(timeNow.name); if (G.fig.state.placed) { placeShot(); return; } }
    const e = walker.eye();
    const cam = G.camera;
    cam.position.set(e[0], e[1], e[2]);
    const h = lookOv ? lookOv.headingDeg * DEG : ws.yaw, p = lookOv ? lookOv.pitchDeg * DEG : ws.pitch;
    cam.lookAt(e[0] + Math.cos(h) * Math.cos(p), e[1] + Math.sin(p), e[2] + Math.sin(h) * Math.cos(p));
    G.sky.position.set(e[0], e[1], e[2]);
    const mx = e[0] + meshOff[0], mz = e[2] + meshOff[1];
    G.uCam.value.set(mx, mz);
    if (polar) { G.ground.position.set(mx, 0, mz); G.mats.set('uGridOrigin', [mx, mz]); }
  }
  let callT = 0;          // seconds the lights stay out while a called event is on its way
  let fovOpen = 0;        // the ride's wider view (degrees)
  let meshOff = [0, 0];   // evidence only: move the ground mesh without moving the view

  // ---------------------------------------------------------------- figure look test (figure= only)
  // The spot is the world's (world.starts().figure: on the Dust Sea the dusk look's crest, the figure
  // 2.6 m short of the brink, having walked 20 m up the windward face at the dusk heading, 48: the
  // pale sun ahead-left, the wind from behind right). Shots are placed relative to the figure: bearing
  // from the figure to the camera (relative to its heading), distance, height above the camera's own
  // ground; then either a heading and pitch (behind: look past the figure) or aimed at the figure
  // plus offsets.
  const FIG_HEADING = STARTS.figure.headingDeg;
  const FIG_END = STARTS.figure.end;
  const FIG_TRAIL = STARTS.figure.trail;
  const SHOTS = {
    behind: { bearing: 188, dist: 8, up: 2.6, yaw: -9, pitch: 2.5, fov: 44 },
    wide: { bearing: 245, dist: 28, up: 0.8, aim: 1.0, yaw: 12, pitch: -1, fov: 40 },
    side: { bearing: -105, dist: 6, up: 1.3, aim: 0.95, yaw: 15, pitch: -5, fov: 46 },
  };
  let shotOv = {};
  let outline = null;   // 'back' | 'side': the figure alone on grey, orthographic, at a fixed scale
  function placeShot() {
    const F = G.fig.state, cam = G.camera, h = F.headingDeg * DEG;
    if (outline) {
      const b = h + (outline === 'back' ? Math.PI : Math.PI / 2), H = 3.4, a = window.innerWidth / Math.max(1, window.innerHeight);
      const cx = F.x + Math.cos(b) * 20, cz = F.z + Math.sin(b) * 20, cy = F.y + 1.25;
      Object.assign(cam, { left: -H * a / 2, right: H * a / 2, top: H / 2, bottom: -H / 2 });
      cam.updateProjectionMatrix();
      cam.position.set(cx, cy, cz); cam.lookAt(F.x, cy, F.z);
      G.uCam.value.set(cx, cz);
      return;
    }
    const s = { ...SHOTS[shotName], ...shotOv }, b = h + s.bearing * DEG;
    const cx = F.x + Math.cos(b) * s.dist, cz = F.z + Math.sin(b) * s.dist, cy = height(cx, cz) + s.up;
    let yaw = h + s.yaw * DEG, p = s.pitch * DEG;
    if (s.aim !== undefined) {
      const dx = F.x - cx, dz = F.z - cz;
      yaw = Math.atan2(dz, dx) + s.yaw * DEG;
      p = Math.atan2(F.y + s.aim - cy, Math.hypot(dx, dz)) + s.pitch * DEG;
    }
    cam.position.set(cx, cy, cz);
    cam.lookAt(cx + Math.cos(yaw) * Math.cos(p), cy + Math.sin(p), cz + Math.sin(yaw) * Math.cos(p));
    if (cam.fov !== s.fov) { cam.fov = s.fov; cam.updateProjectionMatrix(); }
    G.sky.position.set(cx, cy, cz);
    G.uCam.value.set(cx, cz);
  }
  // drive the walker 20 m to the spot with the script handle, then stand the figure where it stopped
  async function figureWalk() {
    const h = FIG_HEADING * DEG, f = [Math.cos(h), Math.sin(h)];
    G.fig.resetTrail();
    outline = null;
    API.setPose({ x: FIG_END.x - f[0] * FIG_TRAIL, z: FIG_END.z - f[1] * FIG_TRAIL, headingDeg: FIG_HEADING, pitchDeg: -4 });
    const d0 = ws.distance;
    API.hold({ fwd: 1 });
    for (let n = 0; n < 3000 && ws.distance - d0 < FIG_TRAIL - 0.3; n++) await API.step(1, { drain: n % 30 === 29 });
    API.release();
    await API.step(45, { drain: false });
    await G.drain();
    G.fig.place(ws.x, height(ws.x, ws.z) - 0.02, ws.z, ((ws.yaw / DEG) % 360 + 360) % 360);
    placeCamera();
    return { x: ws.x, z: ws.z, headingDeg: G.fig.state.headingDeg, walked: +(ws.distance - d0).toFixed(2), steps: API.events.foot, triangles: G.fig.triangles };
  }

  // the look test's polar grid (mesh=polar)
  function buildPolar(THREE, GR) {
    const S = 1024, ratio = 1 + (2 * Math.PI) / S, radii = [];
    for (let r = 0.25; r < GR.rMax; r *= ratio) radii.push(r);
    radii.push(GR.rMax);
    const pos = new Float32Array((1 + radii.length * S) * 3);
    let o = 3;
    for (const r of radii) for (let j = 0; j < S; j++) { const a = (j / S) * 2 * Math.PI; pos[o++] = r * Math.cos(a); pos[o++] = 0; pos[o++] = r * Math.sin(a); }
    const idx = new Uint32Array((S + (radii.length - 1) * S * 2) * 3);
    let k = 0;
    for (let j = 0; j < S; j++) { idx[k++] = 0; idx[k++] = 1 + ((j + 1) % S); idx[k++] = 1 + j; }
    for (let i = 0; i < radii.length - 1; i++) {
      const a0 = 1 + i * S, b0 = 1 + (i + 1) * S;
      for (let j = 0; j < S; j++) { const j1 = (j + 1) % S; idx[k++] = a0 + j; idx[k++] = a0 + j1; idx[k++] = b0 + j; idx[k++] = a0 + j1; idx[k++] = b0 + j1; idx[k++] = b0 + j; }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    return { geometry: g, levels: 0, vertices: pos.length / 3, triangles: idx.length / 3, reach: GR.rMax };
  }

  function resize() {
    if (!G) return;
    if (G.fig && outline) { placeShot(); }
    const w = window.innerWidth, h = window.innerHeight;
    // A window with no size (a tab opened in the background, a collapsed pane) has no canvas to draw to:
    // WebGPU rejects a 0x0 swap chain on every frame. Stop the loop until there is a size again.
    if (!(w > 0 && h > 0)) { syncLoop(); return; }
    G.renderer.setPixelRatio(dpr);
    G.renderer.setSize(w, h);
    G.camera.aspect = w / h;
    G.camera.fov = w / h < 1 ? CAM.vfovPortrait : CAM.vfov;
    G.camera.updateProjectionMatrix();
    syncLoop();
  }
  window.addEventListener('resize', resize);

  // ---------------------------------------------------------------- time of day
  // the visitor's own change (keys 1 to 3, the buttons): a live event hears it first (events1: the transit ends)
  function userTime(name) { if (director && TIME_NAMES.includes(name)) director.timeKey(name); setTime(name); }
  function setTime(name, instant = false) {
    if (!TIME_NAMES.includes(name)) return;
    markTimeButtons(name);
    if (!G) { timeNow = timeValues(name); return; }
    if (timeFade) { pendingTime = name; return; }
    if (name === timeNow.name) return;
    const to = timeValues(name);
    // (a world whose times change continuously runs the change itself: for the engine it is instant; a script's
    // instant change is passed on as one)
    if (instant || world.times.continuous) {
      timeNow = to;
      if (instant) world.times.jump?.(name);
      setAllTime(ws.ground);
      G.shadows.cancelJobs(); G.shadows.reset([ws.x, ws.z], timeNow.shadow);
      return;
    }
    timeFade = { to, phase: 'baking', t: 0, map: -1 };
    G.shadows.beginTime([ws.x, ws.z], to.shadow, (map) => { timeFade.phase = 'fading'; timeFade.map = map; });
  }
  function updateTime(dt) {
    if (!timeFade || timeFade.phase !== 'fading') return;
    // (a live event may ask the blend to wait while it eases what is seen of it out)
    if (timeFade.t === 0 && director && director.holdTime()) return;
    timeFade.t += dt;
    const f = Math.min(1, timeFade.t / TIME_FADE), ff = f * f * (3 - 2 * f);
    applyBlend(G.mats.set, timeNow, timeFade.to, ff, ws.ground);
    if (f >= 1) {
      timeNow = timeFade.to;
      G.shadows.finishTime(timeFade.map);
      timeFade = null;
      setAllTime(ws.ground);
      if (pendingTime && pendingTime !== timeNow.name) { const n = pendingTime; pendingTime = null; setTime(n); }
      else { pendingTime = null; markTimeButtons(timeNow.name); }
    }
  }

  // ---------------------------------------------------------------- one frame
  function pick(ndcX, ndcY) {
    const THREE = G.THREE;
    const v = new THREE.Vector3(ndcX, ndcY, 0.5).unproject(G.camera).sub(G.camera.position).normalize();
    const o = G.camera.position;
    return raycastGround([o.x, o.y, o.z], [v.x, v.y, v.z]);
  }

  let lastTap = null;
  // the trace window: centred on the walker in first person; in third person 10 m behind along the
  // direction of travel (so the trail reads ~40 m back), moved only when that point is 1.5 m away
  function traceCentre() {
    if (viewMode !== 'third' || START_VIEW !== 'third') { traceC = null; return [ws.x, ws.z]; }
    const sp = Math.hypot(ws.vx + ws.sx, ws.vz + ws.sz);
    if (sp > 0.3) { travelDir = [(ws.vx + ws.sx) / sp, (ws.vz + ws.sz) / sp]; }
    const want = [ws.x - travelDir[0] * 10, ws.z - travelDir[1] * 10];
    if (!traceC || Math.hypot(want[0] - traceC[0], want[1] - traceC[1]) > 1.5) traceC = want;
    return traceC;
  }
  function windNow() {
    const w = walker.wind(animTime);
    const gust = Math.max(0, Math.min(1, 0.5 + 0.35 * Math.sin(animTime * 0.37) * Math.sin(animTime * 0.13 + 1.7) + 0.3 * Math.sin(animTime * 1.1 + Math.sin(animTime * 0.29) * 2)));
    let out = { dir: WIND, strength: Math.min(1.1, 0.25 + w.windSpeed / 8), gust, sound: w };
    // (a world may blow its own wind for the figure, per time: world.wind)
    if (world.wind) out = world.wind(timeNow.name, out, animTime);
    // a live event's wind, mixed in (it may stream the cloak, and dim or brighten the lantern)
    return director ? director.wind(out, G && G.pil ? { lamp: G.pil.state.lamp, cam: G.camera.position } : {}) : out;
  }
  // a live event's push on the walker (keyed as walker.js takes it), or null
  function eventWalk() { return director ? director.walk() : null; }
  // place the figure and the camera without advancing time (start, a new pose, a view switch)
  function primeThird() {
    if (!G || !G.pil || viewMode !== 'third') return;
    G.pil.update(0, ws, { heading: figYaw, angVel: 0, wind: windNow(), t: animTime, wish: null });
    G.follow.update(0, { x: ws.x, z: ws.z, ground: ws.ground, speed: 0, sliding: 0, running: 0, travelYaw: null }, {});
  }
  function setView(mode) {
    if (!G || !G.pil || mode === viewMode) return;
    viewMode = mode;
    if (mode === 'first') { ws.yaw = figYaw; ws.pitch = -4 * DEG; G.pil.setVisible(false); G.puffs.clear(); G.puffs.sprite.visible = false; }
    else { figYaw = ws.yaw; figAngVel = 0; G.follow.setYaw(ws.yaw); G.follow.state.init = false; G.pil.reset(); G.pil.setVisible(true); primeThird(); }
    if (G.camera.fov !== (window.innerWidth / Math.max(1, window.innerHeight) < 1 ? CAM.vfovPortrait : CAM.vfov)) resize();
    placeCamera();
  }
  // the staff strike (F or Space, a long press on touch): only standing. The Pilgrim plants the staff,
  // the sand takes a ring and a puff, a dry thud; then the world's events hear it (three in time
  // call the colossus; a strike that cannot call is still felt, and nothing comes)
  function strike() {
    if (ws.speed > 0.3 || ws.sliding > 0.1 || ws.airborne) return;
    API.events.strike = (API.events.strike || 0) + 1;
    API.lastStrikeFrame = API.frames || 0;
    const third = G.pil && viewMode === 'third';
    let tip = [ws.x + Math.cos(ws.yaw) * 0.5, ws.z + Math.sin(ws.yaw) * 0.5];
    if (third) { const p = G.pil.strike(); tip = [p[0], p[2]]; }
    const ex = ws.exposure;
    G.trace.stamp({ type: 'slide', x0: tip[0], z0: tip[1], x1: tip[0], z1: tip[1], depth: 0.05, width: 0.05, exposure: ex });
    for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2, b = a + Math.PI / 5, r = 0.32; G.trace.stamp({ type: 'slide', x0: tip[0] + Math.cos(a) * r, z0: tip[1] + Math.sin(a) * r, x1: tip[0] + Math.cos(b) * r, z1: tip[1] + Math.sin(b) * r, depth: 0.008, width: 0.05, berm: 0.4, exposure: ex }); }
    if (third && G.puffs) G.puffs.land({ x: tip[0], z: tip[1], vy: 0.6, speed: 0, dirX: Math.cos(ws.yaw), dirZ: Math.sin(ws.yaw), exposure: ex }, windNow());
    const called = director ? director.strike({ x: tip[0], z: tip[1] }) : false;
    try { sound?.strike?.(); } catch { /* no sound */ }
    API.lastStrike = { called };
  }
  // a live event's line, once as it begins, in the DOM (polite; nothing in the canvas)
  let announced = null;
  function announce() {
    const n = director.live;
    if (n === announced) return;
    announced = n;
    const ev = n ? director.event(n) : null, line = ev && ev.announce ? ev.announce() : '';
    if (line && eventLineEl) { eventLineEl.textContent = line; eventLineEl.classList.add('on'); clearTimeout(announce.t); announce.t = setTimeout(() => eventLineEl.classList.remove('on'), 8000); }
    // while an event is live the controls hint bar is hidden (it comes back when the event ends)
    if (hintEl) hintEl.classList.toggle('event', !!n);
  }
  // the line goes early once the event says so (the colossus: before anything of it stands in the sky)
  function lineCheck() {
    const n = director.live, ev = n ? director.event(n) : null;
    if (ev && ev.lineDone && eventLineEl && eventLineEl.classList.contains('on') && ev.lineDone()) eventLineEl.classList.remove('on');
  }
  function tickThird(dt, intent) {
    const F = G.follow;
    const look = { dx: (intent.lookX || 0) + (intent.turn || 0) * 1.7 * dt, dy: intent.lookY || 0 };
    const [cfx, cfz] = F.forward, crx = -cfz, crz = cfx;
    const wish = [cfx * (intent.fwd || 0) + crx * (intent.strafe || 0), cfz * (intent.fwd || 0) + crz * (intent.strafe || 0)];
    // the figure turns toward where it wants to go: limited rate, eased in and out (no snapping)
    let want = null;
    const riding = ws.riding === 1;
    if (riding) want = ws.rideYaw; else
    if (Math.hypot(wish[0], wish[1]) > 0.05) want = Math.atan2(wish[1], wish[0]);
    else if (ws.target && Math.hypot(ws.target.x - ws.x, ws.target.z - ws.z) > 0.35) want = Math.atan2(ws.target.z - ws.z, ws.target.x - ws.x);
    else if (intent.target) want = Math.atan2(intent.target.z - ws.z, intent.target.x - ws.x);
    const spd = Math.hypot(ws.vx, ws.vz);
    const maxRate = riding ? 5 : spd < 0.5 ? 4.2 : 3.0 + 1.2 * ws.running;
    const targetVel = want === null ? 0 : Math.max(-maxRate, Math.min(maxRate, Math.atan2(Math.sin(want - figYaw), Math.cos(want - figYaw)) * 5));
    figAngVel += (targetVel - figAngVel) * (1 - Math.exp(-dt / 0.12));
    figYaw = Math.atan2(Math.sin(figYaw + figAngVel * dt), Math.cos(figYaw + figAngVel * dt));
    ws.yaw = figYaw;
    // climbing, the steps are shorter (third person only: the walker's default stride is unchanged)
    // the crest leap is third person only (intent.leap)
    const events = walker.update(dt, { wish, run: intent.run, target: intent.target, cancelTarget: intent.cancelTarget, face: true, reducedMotion: reduced, climbStride: 2.2, leap: true, glide: intent.glide, glideGo: intent.glideGo, ...eventWalk() });
    ws.yaw = figYaw;
    const wind = windNow();
    for (const e of events) if (e.type === 'land') G.pil.land(e);
    const stamps = G.pil.update(dt, ws, { heading: figYaw, angVel: figAngVel, wind, t: animTime, wish: [ws.wishX, ws.wishZ], act: director ? director.figure() : null });
    for (const st of stamps) G.trace.stamp(st);
    for (const e of events) {
      if (e.type === 'leap' || e.type === 'skip') { e.noPrint = true; if (e.type === 'skip') G.puffs.land({ ...e, vy: -3, dirX: Math.cos(ws.rideYaw), dirZ: Math.sin(ws.rideYaw) }, wind); continue; }
      if (e.type !== 'land') continue;
      e.noPrint = true;
      const k = Math.min(1, Math.max(0, (Math.abs(e.vy) - 1) / 4));
      // one dent, a short skid along the way it was going: carved (a berm of almost nothing, so no
      // raised ring), lightly darkened as disturbed sand
      const len = 0.3 + 0.15 * k;
      G.trace.stamp({ type: 'slide', x0: e.x, z0: e.z, x1: e.x + e.dirX * len, z1: e.z + e.dirZ * len, depth: 0.025 + 0.03 * k, width: 0.3 + 0.1 * k, berm: 0.01, scar: 0.12, exposure: e.exposure });
      // the burst (sand thrown by the landing is the interaction, so it stays under reduced motion)
      G.puffs.land(e, wind);
      // onto a slip face: the face lets go under the landing and runs from there
      if (e.slip) pourKick = Math.max(pourKick, 0.8 + 0.4 * k);
    }
    for (const e of events) {
      if (e.type !== 'foot') continue;
      const sm = G.pil.foot(e, ws);
      if (sm) G.trace.stamp(sm);
      if (!reduced && !(e.slide > 0.5)) G.puffs.foot(e, wind, [e.dirX, e.dirZ]);
    }
    const rideNow = ws.riding === 1;
    const tv = rideNow ? ws.rideYaw : Math.hypot(ws.vx, ws.vz) > 0.3 ? Math.atan2(ws.vz, ws.vx) : null;
    const sd = timeNow.uSun1Dir, sh = Math.hypot(sd[0], sd[2]) || 1;
    F.update(dt, { x: ws.x, z: ws.z, ground: ws.ground, speed: Math.hypot(ws.vx + ws.sx, ws.vz + ws.sz), sliding: rideNow ? 0 : ws.sliding, running: ws.running, travelYaw: tv,
      slide: rideNow ? [0, 0] : [ws.sx, ws.sz], riding: rideNow, vel: [ws.sx, ws.sz], carve: ws.carve, sun: [sd[0] / sh, sd[2] / sh], wind: WIND, airborne: ws.airborne, airHeight: ws.airHeight,
      ...(director ? director.camera() : {}) }, look);
    // the slide scar: no prints while sliding, a broad shallow groove with raised edges instead,
    // scaled with the slide speed (first person keeps the walker's own trough)
    const out = [];
    for (const e of events) {
      if (e.type === 'foot' && e.slide > 0.5) { e.noPrint = true; out.push(e); continue; }
      // it fades in over the brink and out as the slide dies (no stamp with a full-depth round end)
      if (e.type === 'slide') { const k = ws.sliding, fin = Math.min(1, Math.max(0, (k - 0.15) / 0.3)); out.push({ ...e, depth: (0.035 + 0.04 * k) * fin, width: 0.28 + 0.2 * k, berm: 0.85 * fin + 0.01, scar: (0.12 + 0.18 * k) * (0.3 + 0.7 * fin) }); continue; }
      out.push(e);
    }
    return out;
  }
  // reduced motion: the slide view is a cut, cross-faded from a still of the frame before it
  let fadeEl = null, fadeT = 0;
  const FADE = 0.4;
  const prevPose = { p: null, q: null };
  function crossFadeCut() {
    const cam = G.camera, c = G.renderer.domElement;
    if (!prevPose.p) return;
    const p = cam.position.clone(), qn = cam.quaternion.clone();
    cam.position.copy(prevPose.p); cam.quaternion.copy(prevPose.q); cam.updateMatrixWorld(true);
    G.eventSky?.render(cam);
    G.renderer.render(G.scene, cam);
    if (!fadeEl) {
      fadeEl = document.createElement('canvas');
      fadeEl.style.pointerEvents = 'none';
      stage.append(fadeEl);
    }
    fadeEl.width = c.width; fadeEl.height = c.height;
    try { fadeEl.getContext('2d').drawImage(c, 0, 0); fadeT = FADE; } catch { fadeT = 0; }
    fadeEl.style.opacity = fadeT > 0 ? '1' : '0';
    cam.position.copy(p); cam.quaternion.copy(qn); cam.updateMatrixWorld(true);
  }
  function tickFade(dt) {
    if (!fadeEl || fadeT <= 0) return;
    fadeT = Math.max(0, fadeT - dt);
    fadeEl.style.opacity = String(fadeT / FADE);
  }

  // a live event's light, after the time of day has written its own: its shaders' uniforms, and the
  // time's uniforms on their way through its modify (it may dim and tint them). When it ends,
  // the time's own values are written back once. Then the events' particles (they hide when off).
  function applyEventLight(dt) {
    if (!director) return;
    const fading = timeFade && timeFade.phase === 'fading';
    const f = fading ? Math.min(1, timeFade.t / TIME_FADE) : 0, ff = f * f * (3 - 2 * f), b = fading ? timeFade.to : null;
    const c = G.camera.position;
    director.light({
      base: () => {
        const mixv = (k) => (b ? timeNow[k].map((x, i) => x + (b[k][i] - x) * ff) : timeNow[k]);
        return { sun1Col: mixv('uSun1Col'), sun2Col: mixv('uSun2Col'), sun1Dir: b && ff > 0.5 ? b.uSun1Dir : timeNow.uSun1Dir, sun2Dir: b && ff > 0.5 ? b.uSun2Dir : timeNow.uSun2Dir,
          ambSky: mixv('uAmbSky'), horizon: mixv('uHorizon') };
      },
      at: { x: ws.x, ground: ws.ground, z: ws.z }, cam: [c.x, c.y, c.z],
      blend: (modify) => applyBlend((name, v) => G.mats.set(name, modify(name, v)), timeNow, b, ff, ws.ground),
      restore: () => { if (!fading) setAllTime(ws.ground); },
    });
    G.EG.particles(dt, G.camera);
  }

  function tick(dt) {
    const t0 = performance.now();
    if (G.pil) { if (!prevPose.p) { prevPose.p = G.camera.position.clone(); prevPose.q = G.camera.quaternion.clone(); } else { prevPose.p.copy(G.camera.position); prevPose.q.copy(G.camera.quaternion); } }
    const intent = G.fig && G.fig.state.placed ? {} : input.read();
    if (intent.strike && !G.fig) strike();
    if (intent.tap) {
      const hit = pick(intent.tap.ndcX, intent.tap.ndcY);
      if (hit) { intent.target = { x: hit.x, z: hit.z }; lastTap = { x: hit.x, z: hit.z }; }
    }
    animTime += dt;
    // the events' clocks; an event may wipe every track (the trace and the pour), or ask for
    // a cut (cross-faded from the frame before)
    let evCut = false;
    if (director) {
      const c = G.camera.position, ce = G.camera.matrixWorld.elements;
      // (and the time of day: its name, and while it changes, where it is going and how far the blend is)
      const tf = timeFade && timeFade.phase === 'fading' ? Math.min(1, timeFade.t / TIME_FADE) : 0;
      const r = director.update(dt, { x: ws.x, z: ws.z, ground: ws.ground, cam: [c.x, c.y, c.z], yaw: Math.atan2(-ce[10], -ce[8]), view: viewMode,
        suns: [timeNow.uSun1Dir, timeNow.uSun2Dir], cols: [timeNow.uSun1Col, timeNow.uSun2Col],
        timeName: timeNow.name, timeTo: timeFade ? timeFade.to.name : null, sunsTo: timeFade ? [timeFade.to.uSun1Dir, timeFade.to.uSun2Dir] : null, timeF: tf * tf * (3 - 2 * tf) });
      announce(); lineCheck();
      if (r.cleared) { G.trace.clear(); G.pour?.clear(); traceC = null; }
      evCut = r.cut;
      // (events1) an event may change the time of day, by the engine's own blend
      if (r.time) setTime(r.time);
    }
    const third = G.pil && viewMode === 'third';
    const ew = third ? null : eventWalk();
    const events = third ? tickThird(dt, intent) : walker.update(dt, ew ? { ...intent, reducedMotion: reduced, ...ew } : { ...intent, reducedMotion: reduced });
    for (const e of events) {
      if (!e.noPrint) G.trace.stamp(e);
      // No step sound while sliding: the slide voice carries it, and the sound module's levels assume the two do not overlap.
      if (e.type === 'foot') { API.events.foot++; if (!(e.slide > 0.5)) { try { sound?.step(e.strength, e); } catch { /* no sound */ } } }
      else if (e.type === 'land') { API.events.land++; API.lastLand = e; try { sound?.land?.(Math.min(1, Math.max(0.3, (Math.abs(e.vy) + 0.3 * e.speed) / 5.5))); } catch { /* no sound */ } }
      else if (e.type === 'leap') { API.events.leap++; API.lastLeap = e; }
      else API.events.slide++;
    }
    if (G.fig) G.fig.trail(events, ws, G.trace);
    if (!reduced) simTime += dt;
    placeCamera();
    if (third && G.follow.state.cut) { G.follow.state.cut = false; crossFadeCut(); }
    else if (evCut) crossFadeCut();
    tickFade(dt);
    if (third) {
      // the key sun for the sand's sprites: whichever of the two is brighter
      const c1 = timeNow.uSun1Col, c2 = timeNow.uSun2Col, b1 = c1[0] + c1[1] + c1[2], b2 = c2[0] + c2[1] + c2[2];
      G.puffs.update(dt, ws, windNow(), G.camera, reduced, b1 >= b2 ? timeNow.uSun1Dir : timeNow.uSun2Dir);
    }
    if (G.lights) {
      const lp = G.pil.state.lamp, L = G.lights;
      const r = L.update(dt, ws, third ? Math.atan2(G.follow.forward[1], G.follow.forward[0]) : ws.yaw, third ? lp : { x: ws.x, y: ws.eyeY - 0.4, z: ws.z }, G.camera, window.innerHeight, !!director && (director.busy() || callT > 0));
      if (r.took) { try { sound?.gather?.(L.count / L.need); } catch { /* no sound */ } API.events.light = (API.events.light || 0) + r.took; }
      // full: it calls the giant as soon as one can come, and is spent as it answers
      if (callT > 0) callT -= dt;
      else if (L.full && director && L.calls && director.summon(L.calls)) { L.spend(); callT = 6; }
      G.pil.state.fill = L.glow;
    }
    updateTime(dt);
    applyEventLight(dt);
    const fogBase = ws.ground;
    const f = timeFade && timeFade.phase === 'fading' ? null : timeNow;
    if (f) { G.mats.set('uFog', [f.uFog[0], f.uFog[1], f.uFog[2], fogBase]); G.mats.set('uGroundY', fogBase); }
    const bakeDid = G.shadows.update(dt, [ws.x, ws.z], [ws.vx + ws.sx, ws.vz + ws.sz], timeNow.shadow, reduced);
    // figure look test: the prints do not heal, so the 20 m approach reads as if just walked
    pourKick *= Math.exp(-dt / 0.3);
    if (pourKick < 0.03) pourKick = 0;
    if (G.pour) G.pour.update(dt, { x: ws.x, z: ws.z, sx: ws.sx, sz: ws.sz, amount: third ? Math.max(ws.riding ? (ws.slopeDeg > 24 && !ws.airborne ? 0.8 : 0) : ws.sliding, pourKick) : 0, speed: Math.hypot(ws.vx + ws.sx, ws.vz + ws.sz) });
    const tc = traceCentre();
    G.traceMod.TRACE.healMul = director ? director.trace().healMul : 1;
    // (a world's trace may age by the time on screen, or under reduced motion by the distance walked, and lay its own
    // marks along the walker's path: the sixth argument; the Dust Sea's ignores it)
    const traceDid = G.trace.update(dt, tc[0], tc[1], !G.fig, false, { time: timeNow.name, reduced, walked: ws.distance, x: ws.x, z: ws.z, airborne: !!ws.airborne });
    G.mats.set('uTime', simTime);
    G.world?.update(dt, G.camera);
    G.eventSky?.render(G.camera);
    G.renderer.render(G.scene, G.camera);
    try {
      const wnd = walker.wind(simTime);
      const ce = G.camera.matrixWorld.elements;   // the listener faces where the camera does
      // (sound1) and where the walker is, the time of day (and while it changes, where to and how far the blend is) and
      // the view: a world's sound may read the ground and the time (Stormwall's does; the Dust Sea's ignores them)
      const tfS = timeFade && timeFade.phase === 'fading' ? Math.min(1, timeFade.t / TIME_FADE) : 0;
      const si = { windSpeed: wnd.windSpeed, windDirRel: wnd.windDirRel, exposure: ws.exposure, walkerSpeed: ws.speed, sliding: ws.riding ? (ws.airborne ? 0 : Math.min(1, 0.25 + ws.rideSpeed / 16 + 0.3 * Math.abs(ws.carve))) : ws.sliding, listenerYaw: Math.atan2(-ce[10], -ce[8]),
        x: ws.x, z: ws.z, timeName: timeNow.name, timeTo: timeFade ? timeFade.to.name : null, timeF: tfS * tfS * (3 - 2 * tfS), view: viewMode,
        // (a world whose times change continuously gives the light's own weights of its times)
        ...(world.times.weights ? { timeW: world.times.weights() } : {}),
        ...(director ? director.sound() : {}) };
      if (soundLog) API.lastSoundIn = si;   // ?soundlog=1: a script renders the same sound offline
      sound?.update({ dt, ...si });
    } catch { /* no sound */ }
    const work = performance.now() - t0;
    return { work, bake: bakeDid, trace: traceDid };
  }

  function frame(now) {
    const dt = lastNow ? (now - lastNow) / 1000 : 1 / 60;
    if (lastNow) { intervals.push([now, now - lastNow]); }
    lastNow = now;
    while (intervals.length && intervals[0][0] < now - 1000) intervals.shift();
    const r = tick(Math.min(dt, 0.1));
    API.frames = (API.frames || 0) + 1;
    works.push([now, r.work]);
    while (works.length && works[0][0] < now - 1000) works.shift();
    governor(now);
    if (showFps && now - (frame.lastReadout || 0) > 250) { frame.lastReadout = now; readout(); }
    if (!API.firstFrame) { API.firstFrame = Math.round(performance.now()); }
  }

  const median = (a) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
  function frameStats() {
    const iv = intervals.map((x) => x[1]);
    return { medianMs: +median(iv).toFixed(2), worstMs: +(iv.length ? Math.max(...iv) : 0).toFixed(2), frames: iv.length,
      workMedianMs: +median(works.map((x) => x[1])).toFixed(2) };
  }
  function governor(now) {
    if (fixedDpr || now - govLast < 1000) return;
    govLast = now;
    const st = frameStats();
    if (st.frames < 5) return;
    if (st.medianMs > 20) { govSlow++; govFast = 0; } else if (st.medianMs < 14) { govFast++; govSlow = 0; } else { govSlow = 0; govFast = 0; }
    if (govSlow >= 2 && dpr > 1) { dpr = Math.max(1, +(dpr - 0.25).toFixed(2)); govSlow = 0; resize(); }
    if (govFast >= 8 && dpr < dprCap) { dpr = Math.min(dprCap, +(dpr + 0.25).toFixed(2)); govFast = 0; resize(); }
  }

  function bakeLabel() {
    const s = G.shadows, j = s.job;
    if (j) return `${j.purpose === 'time' ? 'baking for the new time' : 'baking ahead'} ${j.slice}/${j.slices}`;
    if (s.stats.state === 'cross-fade') return `cross-fade ${(s.mix * 100).toFixed(0)}%`;
    return `idle (map ${'AB'[s.current]}, ${s.stats.bakes} bakes)`;
  }
  function readout() {
    const st = frameStats();
    const c = G.renderer.domElement;
    readoutEl.textContent = [
      `${world.name} walk - ${G.backend}`,
      `pixel ratio ${dpr}${fixedDpr ? ' (fixed)' : ` (cap ${dprCap})`}, canvas ${c.width} x ${c.height}`,
      `frame ${st.medianMs} ms median, ${st.worstMs} ms worst (last second, ${st.frames} frames); work ${st.workMedianMs} ms`,
      `shadows: ${bakeLabel()}`,
      G.pil ? `view: ${viewMode}${viewMode === 'third' ? `, boom ${G.follow.state.L.toFixed(1)} m (to ${G.follow.state.Lt.toFixed(1)}), raised ${G.follow.state.raised.toFixed(2)} m, puffs ${G.puffs.live}, staff ${G.pil.state.mode}` : ''}` : 'view: figure look test',
      `prints: ${API.events.foot} steps, trace passes ${G.trace.passes}`,
      `at ${ws.x.toFixed(1)}, ${ws.z.toFixed(1)}  heading ${(((ws.yaw / DEG) % 360) + 360) % 360 | 0}  ${ws.speed.toFixed(1)} m/s  slope ${ws.slopeDeg.toFixed(0)}  slide ${ws.sliding.toFixed(2)}`,
      timeFade ? `time: ${timeNow.name} -> ${timeFade.to.name} (${timeFade.phase})` : `time: ${timeNow.name}`,
      ...(director ? director.readout(G.EG.byName) : []),
    ].join('\n');
  }

  // ---------------------------------------------------------------- loop scheduling
  function wantRun() { return !!G && !paused && !document.hidden && onScreen && window.innerWidth > 0 && window.innerHeight > 0; }
  function syncLoop() {
    const want = wantRun();
    if (want && !running) { lastNow = 0; G.renderer.setAnimationLoop(frame); running = true; }
    else if (!want && running) { G.renderer.setAnimationLoop(null); running = false; }
    API.running = running;
  }
  document.addEventListener('visibilitychange', syncLoop);
  const io = new IntersectionObserver((ents) => { onScreen = ents.some((e) => e.isIntersecting); syncLoop(); });
  io.observe(stage);

  // ---------------------------------------------------------------- device loss
  let rebuilding = false;
  async function onDeviceLost(info) {
    if (rebuilding) return;
    rebuilding = true;
    API.losses++;
    API.lastLoss = { api: info?.api, reason: info?.reason || null };
    const old = G; G = null;
    if (running) { try { old.renderer.setAnimationLoop(null); } catch { /* lost */ } running = false; }
    try { old.world?.dispose?.(); } catch { /* lost */ }
    try { old.renderer.domElement.remove(); old.renderer.dispose(); } catch { /* lost */ }
    if (API.losses > 2) { rebuilding = false; poster('The graphics device was lost and could not be restarted.', 'device lost three times'); return; }
    try { await startGraphics(); } catch (e) { poster('The graphics device was lost and could not be restarted.', e); }
    rebuilding = false;
  }

  async function startGraphics() {
    G = await buildGraphics();
    if (!API.events.list) eventApi();
    API.backend = G.backend;
    timeFade = null;
    setAllTime(ws.ground);
    primeThird();
    placeCamera();
    resize();
    G.shadows.reset([ws.x, ws.z], timeNow.shadow);
    G.trace.update(0, ws.x, ws.z, false, true);   // compiles the trace pass
    G.shadows.warm();                              // compiles the sliced bake
    G.pour?.warm();                                // compiles the pour (third person)
    G.eventSky?.render(G.camera, true);            // compiles the events' sky passes
    G.world?.update(0, G.camera);                  // the world's own scene, laid for the start
    G.renderer.render(G.scene, G.camera);
    await G.drain();
    if (G.fig && !testMode) { hintEl.hidden = true; await figureWalk(); }
    posterEl.hidden = true;
    stage.hidden = false;
    API.ready = true;
    API.clipmap = G.cm ? { n: G.clip.CLIP.n, levels: G.cm.levels, vertices: G.cm.vertices, triangles: G.cm.triangles, reach: G.cm.reach } : null;
    if (G.world?.info) API.scene = () => G.world.info();
    syncLoop();
  }

  // ---------------------------------------------------------------- the script's handle
  const r3 = (v) => Math.round(v * 1000) / 1000;
  API.state = () => ({
    x: r3(ws.x), z: r3(ws.z), headingDeg: r3(((ws.yaw / DEG) % 360 + 360) % 360), pitchDeg: r3(ws.pitch / DEG),
    eyeY: r3(walker.eye()[1]), ground: r3(ws.ground), groundPoint: r3(ws.groundPoint),
    eyeAboveGround: r3(walker.eye()[1] - ws.groundPoint), sink: r3(ws.sink), bob: r3(ws.bob),
    speed: r3(ws.speed), sliding: r3(ws.sliding), slopeDeg: r3(ws.slopeDeg), running: r3(ws.running), exposure: r3(ws.exposure),
    airborne: ws.airborne, airTime: r3(ws.airTime), airHeight: r3(ws.airHeight),
    distance: r3(ws.distance), steps: ws.steps, target: ws.target ? { x: r3(ws.target.x), z: r3(ws.target.z) } : null,
    time: timeNow.name, timeFade: timeFade ? { to: timeFade.to.name, phase: timeFade.phase, t: r3(timeFade.t) } : null,
    bake: G ? { state: G.shadows.stats.state, job: G.shadows.job, current: G.shadows.current, mix: r3(G.shadows.mix), bakes: G.shadows.stats.bakes, slicesRun: G.shadows.stats.slicesRun, centres: G.shadows.centres } : null,
    trace: G ? { passes: G.trace.passes, queued: G.trace.queued, centre: G.trace.centre, ...(G.trace.stats ? { stats: G.trace.stats } : {}) } : null,
    view: G && G.pil ? viewMode : FIGURE ? 'figure-test' : viewMode,
    cam: G ? { x: r3(G.camera.position.x), y: r3(G.camera.position.y), z: r3(G.camera.position.z), aboveGround: r3(G.camera.position.y - height(G.camera.position.x, G.camera.position.z)),
      boom: G.follow ? r3(G.follow.state.L) : null, boomTarget: G.follow ? r3(G.follow.state.Lt) : null, yawDeg: G.follow ? r3(G.follow.state.yaw / DEG) : null, elevDeg: G.follow ? r3(G.follow.state.elev / DEG) : null,
      raised: G.follow ? r3(G.follow.state.raised) : null, shortened: G.follow ? G.follow.state.shortened : null,
      slideView: G.follow ? r3(G.follow.state.sm) : null, pitchDeg: G.follow ? r3(G.follow.state.viewPitch / DEG) : null } : null,
    figure: G && G.pil ? { headingDeg: r3(((figYaw / DEG) % 360 + 360) % 360), ...G.pil.state } : null,
    puffs: G && G.puffs ? G.puffs.live : null,
    storm: director && director.has('storm') ? (({ phase, t, k }) => ({ phase, t: r3(t), k }))(director.state('storm')) : null,
    events: director ? Object.fromEntries(Object.entries(director.state()).map(([n, v]) => [n, { phase: v.phase, t: r3(v.t) }])) : {},
    frame: frameStats(), dpr, backend: API.backend, running, locked: input.locked, lockRefused: input.lockRefused,
    canvas: G ? [G.renderer.domElement.width, G.renderer.domElement.height] : null, hintGone, sound: sound ? (muted ? 'muted' : 'on') : (soundMod === false ? 'unavailable' : 'not started'),
  });
  API.hold = (intent) => input.hold(intent);
  API.strike = () => input.strike();
  if (FIGURE) {
    API.figure = {
      walk: () => figureWalk(),
      shot: (name, ov = {}) => { if (SHOTS[name]) shotName = name; shotOv = ov; outline = null; G.camera = G.persp; G.ground.visible = G.sky.visible = true; G.scene.background = null; resize(); placeCamera(); },
      outline: (view) => {
        outline = view; G.camera = G.ortho; G.ground.visible = G.sky.visible = false;
        G.scene.background = new G.THREE.Color().setRGB(0.5, 0.5, 0.5);
        placeCamera();
      },
      info: () => ({ kind: FIGURE, shot: shotName, ...G.fig.state, triangles: G.fig.triangles, lamp: G.fig.lamp }),
    };
  }
  // the events, for scripts: __walk.events keeps the step counters (foot, slide, leap, land) and gains
  // list(), start(name, { scale, at, bearing, dist }), skipTo(name, phase), hold(name, bool) (stops the
  // phase clock: an event held for a timing run), state(name?). And one wrapper per event by name
  // (__walk.storm, ...): start(o), state() -> { phase, t, ..., next }, skipTo(phase), hold(bool),
  // raw() (its state, with the clock's phase, t, scale, next writable), plus the event's own api
  // (the storm: visibility() in m). Made when the director is (the first graphics).
  function eventApi() {
    Object.assign(API.events, {
      list: () => director.list(),
      start: (n, o = {}) => director.start(n, o),
      skipTo: (n, ph) => director.skipTo(n, ph),
      hold: (n, h = true) => director.hold(n, h),
      state: (n) => director.state(n),
    });
    for (const n of director.list()) {
      if (n in API && !API[n]?.isEvent) continue;
      const own = director.event(n)?.api || {};
      API[n] = {
        isEvent: true,
        start: (o = {}) => director.start(n, o),
        state: () => { const s = director.state(n); return { ...s, t: r3(s.t), next: s.next !== null ? r3(s.next) : null }; },
        skipTo: (ph) => director.skipTo(n, ph),
        hold: (h = true) => director.hold(n, h),
        raw: () => director.raw(n),
        ...own,
      };
    }
  }
  API.lookOverride = (v) => { lookOv = v; };
  API.cameraOverride = (v) => { camOv = v; if (!v && G) resize(); };
  API.setView = (m) => setView(m);
  // orbit the camera as a script; holdS keeps it from swinging back behind the walker for that long
  API.orbit = (yawDeg, elevDeg, holdS = 0) => { if (!G || !G.follow) return; const F = G.follow.state; if (yawDeg !== undefined && yawDeg !== null) F.yaw = yawDeg * DEG; if (elevDeg !== undefined && elevDeg !== null) F.elev = elevDeg * DEG; F.sinceLook = -holdS; };
  API.meshOffset = (v) => { meshOff = v || [0, 0]; };
  // (scripts) a world point on the canvas: CSS pixels from the top left, and whether it is in front of the camera
  API.project = (x, y, z) => { if (!G) return null; const v = new G.THREE.Vector3(x, y, z).project(G.camera); return [(v.x + 1) / 2 * window.innerWidth, (1 - v.y) / 2 * window.innerHeight, v.z < 1]; };
  // (timing scripts) hide the figure's meshes while its ground (shadow, pool) stays as it is
  API.figureMeshes = (v) => { if (G && G.pil) for (const m of G.pil.meshes) m.visible = !!v; };
  API.release = () => input.release();
  API.pause = () => { paused = true; syncLoop(); };
  API.resume = () => { paused = false; syncLoop(); };
  API.setPose = (p) => {
    walker.setPose(p);
    figYaw = ws.yaw; figAngVel = 0; traceC = null; pourKick = 0;
    if (G && G.pil) { G.pil.reset(); G.puffs.clear(); G.follow.setYaw(p.camYawDeg !== undefined ? p.camYawDeg * DEG : ws.yaw); G.follow.state.init = false; G.follow.state.still = 0; G.follow.resetSlide(); G.lights?.clear(); primeThird(); }
    if (G) { placeCamera(); G.shadows.cancelJobs(); G.shadows.reset([ws.x, ws.z], timeNow.shadow); if (p.clearTrace !== false) { G.trace.clear(); G.pour?.clear(); } const tc = traceCentre(); G.trace.update(0, tc[0], tc[1], false); }
  };
  API.lights = { list: () => (G && G.lights ? G.lights.list() : []), get count() { return G && G.lights ? G.lights.count : 0; }, add: (n) => G.lights?.add(n) };
  API.setTime = (name, instant = true) => setTime(name, instant);
  // step n frames at a fixed dt with the loop paused; each frame is timed from its start until the
  // GPU has finished it (so the figure is the frame's cost, not a vsync interval)
  API.step = async (n = 1, { dt = 1 / 60, drain = true, every = 0 } = {}) => {
    const out = { ms: [], bake: [], trace: [], samples: [] };
    for (let i = 0; i < n; i++) {
      const t0 = performance.now();
      const r = tick(dt);
      API.frames = (API.frames || 0) + 1;
      if (drain) await G.drain();
      out.ms.push(+(performance.now() - t0).toFixed(3));
      out.bake.push(r.bake === 'slice' ? 1 : r.bake === 'fade' ? 2 : 0);
      out.trace.push(r.trace ? 1 : 0);
      if (every && i % every === 0) out.samples.push(API.state());
    }
    return out;
  };
  // render the current state again (after a pose or a time change) and wait for the GPU
  API.render = async () => { placeCamera(); const tc = traceCentre(); G.trace.update(0, tc[0], tc[1], false); G.world?.update(0, G.camera); G.eventSky?.render(G.camera); G.renderer.render(G.scene, G.camera); await G.drain(); };
  API.loseDevice = () => {
    if (!G) return false;
    if (G.isGPU) { const d = G.renderer.backend.device; onDeviceLost({ api: 'WebGPU', reason: 'test' }); try { d.destroy(); } catch { /* gone */ } }
    else { const ext = G.renderer.backend.gl.getExtension('WEBGL_lose_context'); if (ext) ext.loseContext(); else onDeviceLost({ api: 'WebGL', reason: 'test' }); }
    return true;
  };
  // the trace map's deepest texel near a world point (checks the v-flip and the window maths)
  API.traceProbe = async (x, z, r = 0.6) => {
    const T = G.traceMod.TRACE, rt = G.trace.target();
    const data = await G.renderer.readRenderTargetPixelsAsync(rt, 0, 0, T.N, T.N);
    const c = G.trace.centre, N = T.N, texel = T.size / N;
    const rowLen = data.length / N;   // WebGPU pads rows
    let best = 0, bi = -1, bj = -1;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const raw = data[j * rowLen + i * 4];
      const v = data instanceof Uint16Array ? G.THREE.DataUtils.fromHalfFloat(raw) : raw;
      if (v < best) { best = v; bi = i; bj = j; }
    }
    // texel (i, j) in the read-back, as world x, z under each of the two row orders
    const wx = c[0] + ((bi + 0.5) / N - 0.5) * T.size;
    const wzA = c[1] + ((bj + 0.5) / N - 0.5) * T.size, wzB = c[1] + ((N - bj - 0.5) / N - 0.5) * T.size;
    return { deepest: best, i: bi, j: bj, worldX: wx, worldZifRowsUp: wzA, worldZifRowsDown: wzB, expect: { x, z }, texel, typed: data.constructor.name };
  };

  // the trace map's contents: the largest dent, rim, disturbance and scar anywhere in it, and how many
  // texels hold anything (the check that an event leaves the sand clean)
  API.traceStats = async () => {
    const T = G.traceMod.TRACE, rt = G.trace.target();
    const d = await G.renderer.readRenderTargetPixelsAsync(rt, 0, 0, T.N, T.N);
    const rowLen = d.length / T.N, f = (v) => (d instanceof Uint16Array ? G.THREE.DataUtils.fromHalfFloat(v) : v);
    let dent = 0, rim = 0, dis = 0, scar = 0, n = 0;
    for (let j = 0; j < T.N; j++) for (let i = 0; i < T.N; i++) {
      const o = j * rowLen + i * 4, r = f(d[o]), g = f(d[o + 1]), a = f(d[o + 3]);
      dent = Math.min(dent, r); rim = Math.max(rim, r); dis = Math.max(dis, g); scar = Math.max(scar, a);
      if (Math.abs(r) > 1e-4 || g > 0.005 || a > 0.005) n++;
    }
    return { dent, rim, disturbed: dis, scar, texelsMarked: n, texels: T.N * T.N };
  };

  // the pour's contents: mass, stopped sand and speed, summed and at their largest (debugging)
  API.pourStats = async () => {
    if (!G || !G.pour) return null;
    const rt = G.pour.target(), N = rt.width;
    const d = await G.renderer.readRenderTargetPixelsAsync(rt, 0, 0, N, N);
    const rowLen = d.length / N, f = (v) => (d instanceof Uint16Array ? G.THREE.DataUtils.fromHalfFloat(v) : v);
    let mSum = 0, mMax = 0, dSum = 0, dMax = 0, vMax = 0, n = 0;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const o = j * rowLen + i * 4, m = f(d[o]), dd = f(d[o + 1]), v = Math.hypot(f(d[o + 2]), f(d[o + 3]));
      mSum += m; dSum += dd; if (m > mMax) mMax = m; if (dd > dMax) dMax = dd; if (v > vMax) vMax = v; if (m > 0.05) n++;
    }
    return { on: G.pour.active, passes: G.pour.passes, mSum: +mSum.toFixed(1), mMax: +mMax.toFixed(3), cellsOver5: n, dSum: +dSum.toFixed(1), dMax: +dMax.toFixed(3), vMax: +vMax.toFixed(2) };
  };

  // the two shadow maps' contents, summarised by row bands (debugging and the regression check)
  API.mapStats = async () => {
    const out = [];
    for (const rt of [G.rtA, G.rtB]) {
      const d = await G.renderer.readRenderTargetPixelsAsync(rt, 0, 0, rt.width, rt.height);
      const rowLen = d.length / rt.height, bands = [];
      for (let b = 0; b < 8; b++) {
        let mn = Infinity, mx = -Infinity, nan = 0, n = 0;
        for (let j = Math.floor(b * rt.height / 8); j < Math.floor((b + 1) * rt.height / 8); j += 7) for (let i = 0; i < rt.width; i += 13) {
          const raw = d[j * rowLen + i * 2]; const v = d instanceof Uint16Array ? G.THREE.DataUtils.fromHalfFloat(raw) : raw;
          if (Number.isNaN(v)) nan++; else { mn = Math.min(mn, v); mx = Math.max(mx, v); } n++;
        }
        bands.push([+mn.toFixed(3), +mx.toFixed(3), nan, n]);
      }
      out.push({ len: d.length, type: d.constructor.name, rowLen, bands });
    }
    return out;
  };

  // ---------------------------------------------------------------- go
  startGraphics().catch((e) => {
    poster(forceWebGL ? 'WebGL2 did not start on this browser.' : 'Neither WebGPU nor WebGL2 started on this browser.', e);
  });
}
