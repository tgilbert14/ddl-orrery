// Stormwall walk: the transit's shading (events1). The wall's passage over the visitor (transit.js) is drawn
// here, in a second set of the world's materials (tsl-material.js opts.transit; scene.js draws that set only while the
// squall or the light under the ice is, so a calm frame is drawn by the calm set exactly as before): over the ground
// and the ridge mesh at the mesh's vertices, over the sky as a veil at half resolution, over the towers and growths
// per pixel, the sparks and lights by its transmittance, and over the figure (the engine's event fog hook).
//
// The squall is a shaped body, not a simulation (the Dust Sea storm's method, storm.js): a slab of blown snow
// standing across the plain. Its leading face is a plane across the wall's bearing (TU.n.xy, the way it comes
// from) F metres from the visitor; its trailing face a plane across another bearing (TU.n.zw, the side the clear
// air comes back from), Tr metres off; each has a soft edge (El, Et) over which the snow thickens; it has a top
// (H, its outline dissolving by alpha). Opacity is a closed-form integral of the two clamped ramps along the view
// ray (no marching); a clear pocket about the camera (third person: the figure stays readable), the hold's dome
// (a soft round hole about the staff, a Gaussian's integral along the ray) and the blown snow ahead of the face (an exponential in distance
// from it and in height) are closed forms too. Inside, the snow has structure: four slices along the ray at fixed
// depths, each a noise in the wind's frame drifting with the wind and leaning, add slanting curtains with
// parallax. The light in it: darker overhead than at eye level, the light under the ice from below, the sheet
// light (a broad swell from one bearing) with the placed towers standing in it as dark shapes far larger than
// they are, the low warm light leaking in through the trailing edge, and the lantern's glow (the single-scattering
// integral of a point light along the ray). Colours are display values (the time's exposure is divided out), so
// the squall looks the same whichever time's materials draw it.
import * as THREE from 'three/webgpu';
import { If, select, float, vec2, vec3, vec4, uniform as uniform0, renderGroup, clamp, smoothstep, max, min, mix, abs, exp, pow, sqrt, atan, dot, length, normalize, cameraPosition } from 'three/tsl';
import { ICE, DEG, POSES } from './params.js';
import { SHARED_TOWERS } from './placements.js';

// (events3) every uniform of the squall is uploaded once a render, not once an object drawn: in the object group (TSL's
// default) the figure's materials carried ~35 of them, written for every draw, 0.35 ms a walking frame on WebGL2
const uniform = (v) => uniform0(v).setGroup(renderGroup);
const V2 = () => new THREE.Vector2(), V3 = () => new THREE.Vector3(), V4 = () => new THREE.Vector4();
// The uniforms, shared by every time's materials and the figure (written by transit.js every frame while live)
export const TU = {
  on: uniform(0),            // 1 while any of the squall is drawn (the shaders' branch)
  org: uniform(V3()),        // the visitor: x, ground y, z
  n: uniform(V4()),          // the leading face's normal (x, z: toward where it comes from), the trailing face's (z, w)
  front: uniform(V4()),      // F, Tr (m along each normal from the visitor), El, Et
  med: uniform(V4()),        // sigma inside (per m), the clear pocket's reach about the camera (m), the top H (m), presence 0..1
  med2: uniform(V4()),       // density share at the camera (for the pocket), blown snow ahead of the face (per m at it), its e-folding (m), height (m)
  cEye: uniform(V3()),       // the squall's light at eye level (display values)
  cUp: uniform(V3()),        // ... overhead
  cLow: uniform(V3()),       // ... from below (the light under the ice)
  cFace: uniform(V3()),      // the leading face seen from outside
  flash: uniform(V4()),      // the sheet light: envelope 0..1, its bearing (x, z), tower shadow strength
  flashCol: uniform(V3()),
  warm: uniform(V4()),       // the low warm light through the trailing edge: strength, its direction (x, y, z)
  warmCol: uniform(V3()),
  curt: uniform(V4()),       // curtains: clock (m advected), contrast, slant, slice scale (m)
  dome: uniform(V4()),       // the hold: x, z, radius (m), strength 0..1
  ring: uniform(V4()),       // (dome1) the drift piled at the dome's foot: x, z, amount 0..1, how far blown away 0..1
  gap: uniform(V4()),        // (dome1) the clearing's warm gap: exponent of its width, share of its height, the thin line on the ice, its opening 0..1
  bend: uniform(V2()),       // the leading face's bend along its length: amplitude (m), figure softening (share of tau over the figure)
  glow: uniform(0),          // 1 while the light under the ice (flood, runs or the strike's answer) is drawn
  flood: uniform(V4()),      // the flood under the ice: centre (m along floodD from the visitor), half width (m), strength, runs' strength
  floodD: uniform(V4()),     // its direction (x, z), runs' clock (m), sparkle 0..1
  answer: uniform(V4()),     // the strike's answer outside the squall: x, z, ring radius (m), strength
  answer2: uniform(V2()),    // its core glow, ring width (m)
  expo: uniform(1.0),        // the time's exposure (the figure's materials do not carry it)
  skyGone: uniform(0),
  dbgK: uniform(V4()),
  // the placed towers as the camera sees them this frame (transit.js): bearing (rad), elevation of their shade's top (rad),
  // its half width at the foot (rad), on (1 when the face has taken it)
  tw: [0, 1, 2, 3, 4].map(() => uniform(V4())),
  // (events2) and: the elevation of its foot (rad), its seed, how dark (nearer darker), the low snow's height at its foot (rad)
  tw2: [0, 1, 2, 3, 4].map(() => uniform(V4())),
  trag: uniform(0),          // (events2) the trailing face's rags along its length (m)       // (timing scripts only: x the face's texture, y the lantern's glow, z the top's rag off)
  dim: uniform(0),           // the light going as the face comes: near surfaces (ice, towers, figure) this much darker       // 1 when no ray reaches the sky (the sky's own function is skipped)
};
// (calm values: nothing drawn)
TU.front.value.set(1e5, 1e5, 80, 260);
TU.med.value.set(0.17, 7, 600, 0);
TU.dome.value.set(0, 0, 3.5, 0);
TU.gap.value.set(17, 1, 0, 1);

// state shared with scene.js (which time is on screen, and the next cross-fade's length) and transit.js
export const TSTATE = { active: null, light: null, drive: null };

// the placed towers (placements.js SHARED_TOWERS: [bearing, distance, height, ...] from the standing point): x, z,
// height, base radius (the spire's is about 0.18 of its height)
export const TOWERS = SHARED_TOWERS.map(([az, r, h]) => [POSES.stand.x + Math.cos(az * DEG) * r, POSES.stand.z + Math.sin(az * DEG) * r, h, 0.18 * h]);
// the wind (the world's: sastrugi, blowing snow), and across it
const WD = [Math.cos(ICE.windDeg * DEG), Math.sin(ICE.windDeg * DEG)];
// the depths of the curtain slices, as shares of TU.curt.w
const SLICES = [0.3, 0.75, 1.5];   // (three: a fourth, furthest, showed least and cost 0.1 ms on WebGL2)

// fns: { tnoise(vec2) -> -1..1 (the world's baked value noise, one lattice cell per unit), vnoise }
// lamp: { pos: vec4 uniform (x, y, z, pool intensity), col: vec3 uniform } or null
export function makeTransitShade({ tnoise, lamp = null }) {
  // the integral of clamp(a + b t, 0, 1) for t in [0, L] (no large numbers cancel: the ramp's own interval)
  const rampInt = (a, b, L) => {
    const sb = select(abs(b).lessThan(1e-6), float(1e-6), b).toVar();
    const t0 = a.negate().div(sb), t1 = float(1.0).sub(a).div(sb);
    const lo = clamp(min(t0, t1), 0.0, L).toVar(), hi = clamp(max(t0, t1), 0.0, L).toVar();
    const ones = select(sb.greaterThan(0.0), L.sub(hi), lo);
    return ones.add(hi.sub(lo).mul(a.add(sb.mul(lo.add(hi)).mul(0.5))));
  };
  // erf, closely enough (Winitzki: |error| under 2e-4)
  const erf = (x) => { const x2 = x.mul(x).toVar(); return sqrt(float(1.0).sub(exp(x2.negate().mul(x2.mul(0.147).add(4 / Math.PI)).div(x2.mul(0.147).add(1.0))))).mul(select(x.lessThan(0.0), float(-1.0), float(1.0))); };
  // the integral along a ray (from o, unit d, up to L) of a soft round hole of the snow about c: exp(-r^2 / R^2)
  const gaussInt = (o, d, c, R, L) => {
    const oc = c.sub(o).toVar();
    const tc = dot(oc, d).toVar();
    const h2 = max(dot(oc, oc).sub(tc.mul(tc)), 0.0);
    return exp(h2.div(R.mul(R)).negate()).mul(R).mul(Math.sqrt(Math.PI) / 2).mul(erf(L.sub(tc).div(R)).sub(erf(tc.negate().div(R))));
  };
  const nL = TU.n.xy, nT = TU.n.zw;
  const nP = vec2(nL.y.negate(), nL.x);   // along the leading face

  // The squall over col (a vec3 var, changed in place) for a view ray from ro along unit rd ending at dist.
  // o.expo: the time's exposure node; o.kind: 'ground' | 'sky' | 'thing' | 'figure' | 'glass'
  // o.alphaOut (a float var): the squall's own opacity is written there (the sky's veil: col starts black)
  // (events3) over the figure, a lean form: the slab's two ramps, the camera's pocket and the dome, at half density, in the
  // squall's own light; the full form built into the cloth's shaders cost WebGL2 about 0.35 ms a walking frame in calm
  function murkFig(col, { ro = cameraPosition, rd, dist, expo }) {
    If(TU.on.greaterThan(0.5), () => {
      const rel = ro.xz.sub(TU.org.xz);
      const L = min(dist, 200.0);
      const p = max(rampInt(dot(rel, nL).sub(TU.front.x).div(TU.front.z), dot(rd.xz, nL).div(TU.front.z), L)
        .add(rampInt(TU.front.y.sub(dot(rel, nT)).div(TU.front.w), dot(rd.xz, nT).negate().div(TU.front.w), L)).sub(L), 0.0).toVar();
      const Lb = min(L, TU.med.y);
      p.subAssign(TU.med2.x.mul(Lb.sub(Lb.mul(Lb).div(TU.med.y.mul(2.0)))).add(TU.dome.w.mul(min(L, TU.dome.z.mul(1.5)))));
      const a = float(1.0).sub(exp(max(p, 0.0).mul(TU.med.x).mul(TU.med.w).mul(TU.bend.y).negate()));
      const cm = mix(TU.cEye, TU.cUp, smoothstep(0.02, 0.75, rd.y)).add(TU.flashCol.mul(TU.flash.x).mul(0.5)).div(expo);
      col.assign(mix(col, cm, a));
    });
  }
  // (last1) wide: col is a vec4 whose w carries what a white surface's red becomes (the ground's vertices: one pass where
  // there were two, for col 0 and col 1; the squall is affine in the colour under it); every colour mixed or added into
  // col is widened with its own red
  function murk(col, { ro = cameraPosition, rd, dist, expo, kind = 'thing', alphaOut = null, wide = false, glow = kind !== 'glass' && kind !== 'figure' }) {
    if (kind === 'figure') return murkFig(col, { ro, rd, dist, expo });
    const X = wide ? (v) => vec4(v, v.x) : (v) => v;
    If(TU.on.greaterThan(0.5), () => {
      const org = TU.org;
      const L = min(dist, 30000.0).toVar();
      const rel = ro.xz.sub(org.xz).toVar();
      const u0 = dot(rel, nL).toVar(), ru = dot(rd.xz, nL).toVar();
      const v0 = dot(rel, nT).toVar(), rv = dot(rd.xz, nT).toVar();
      const y0 = ro.y.sub(org.y).toVar();
      const F = TU.front.x.toVar(), Tr = TU.front.y, El = TU.front.z, Et = TU.front.w;
      const H = TU.med.z;
      const sig = TU.med.x.mul(TU.med.w).toVar();
      // outside the leading face, looking toward it: where the ray enters it (its bend taken there)
      const tE = F.sub(u0).div(max(ru, 1e-4)).toVar();
      const outside = u0.lessThan(F).toVar();
      // (and whether the ray reaches the face at all: only then is the face's shape and look worked out; a ray looking
      // away from it met the face's plane millions of metres off, and its noises read there sampled the texture at random,
      // 3.4 ms a frame on WebGPU)
      const meets = (kind === 'figure' ? float(0.0).greaterThan(1.0) : outside.and(ru.greaterThan(1e-4)).and(tE.lessThan(L.add(400.0)))).toVar();
      const sE = dot(rel, nP).add(dot(rd.xz, nP).mul(tE)).toVar();
      If(meets.and(TU.bend.x.greaterThan(0.0)), () => {
        const bnd = tnoise(vec2(sE.div(900.0), 3.7)).mul(0.7).add(tnoise(vec2(sE.div(260.0), 8.1)).mul(0.3));
        F.addAssign(bnd.mul(TU.bend.x));
        tE.assign(F.sub(u0).div(max(ru, 1e-4)));
      });
      const yE = y0.add(rd.y.mul(tE)).toVar();
      // the top: a ray rising leaves the squall at its top
      const tTop = select(rd.y.greaterThan(1e-4), H.sub(y0).div(max(rd.y, 1e-4)), float(1e9));
      const Lm = max(min(L, tTop), 0.0).toVar();
      // the slab: the two ramps (inclusion and exclusion: they never overlap where either is under 1)
      const RL = rampInt(u0.sub(F).div(El), ru.div(El), Lm);
      // (events2) the trailing face is torn along its length (rags of murk, a gap under them), where a ray crosses it
      const TrE = Tr.toVar();
      if (kind !== 'figure') If(TU.trag.greaterThan(0.0).and(rv.greaterThan(1e-4)).and(v0.lessThan(Tr)), () => {
        const tT = min(Tr.sub(v0).div(rv), L).toVar();
        const sT = dot(rel, vec2(nT.y.negate(), nT.x)).add(dot(rd.xz, vec2(nT.y.negate(), nT.x)).mul(tT)).toVar();
        const yT = y0.add(rd.y.mul(tT));
        TrE.addAssign(tnoise(vec2(sT.div(150.0), yT.div(90.0).add(2.2))).mul(0.65).add(tnoise(vec2(sT.div(48.0), yT.div(30.0).add(6.6))).mul(0.35)).mul(TU.trag));
      });
      const RT = rampInt(TrE.sub(v0).div(Et), rv.negate().div(Et), Lm);
      const path = max(RL.add(RT).sub(Lm), 0.0).toVar();
      // the clear pocket about the camera: the density rises from none at the camera over DC metres
      const DC = TU.med.y, Lb = min(Lm, DC);
      path.subAssign(TU.med2.x.mul(Lb.sub(Lb.mul(Lb).div(DC.mul(2.0)))));
      // the hold's dome: a sphere about the staff's foot with the snow taken out, a little more of it at its rim
      If(TU.dome.w.greaterThan(0.0), () => {
        // (a soft round hole: no edge to draw, the air clearing toward the staff; its middle 1.6 m up)
        const c = vec3(TU.dome.x, org.y.add(1.6), TU.dome.y).toVar();
        // (polish1: clearer, 1.6 of the snow's mean taken out at its middle, was 1.3; the wall round it is the curtains')
        // (on the ground it is worked out at the mesh's vertices: far off, where its triangles are long, a ray grazing the
        // dome's middle drew bright rows at the horizon, so there it goes out by 16 to 30 m, where the snow hides the ground anyway)
        // (dome1: from 22 to 34 m, so the boom let out still sees it whole)
        const gD = kind === 'ground' ? smoothstep(34.0, 22.0, L) : float(1.0);
        // (dome1: the snow about it thicker while it holds, and the hole deeper and wider: 2.6 of the snow's mean at its
        // middle, so the snow between the follow camera and the dome is taken out along the rays that pass through it, and
        // the ground inside it is seen clear)
        path.mulAssign(TU.dome.w.mul(0.3).add(1.0));
        path.subAssign(gaussInt(ro, rd, c, TU.dome.z.mul(0.85), Lm).mul(2.2).mul(TU.dome.w).mul(gD));
      });
      const tau = max(path, 0.0).mul(sig).toVar();
      // the blown snow ahead of the face (outside it): its density falls off away from the face and with height
      if (kind !== 'figure') If(outside.and(TU.med2.y.greaterThan(0.0)), () => {
        const lam = TU.med2.z, hH = TU.med2.w;
        const len = min(Lm, select(ru.greaterThan(1e-4), tE, float(1e9))).toVar();
        const b = ru.div(lam).sub(rd.y.div(hH)).toVar();
        const bl = b.mul(len).toVar();
        const gI = select(abs(bl).lessThan(1e-3), len.mul(bl.mul(0.5).add(1.0)), exp(min(bl, 8.0)).sub(1.0).div(select(abs(b).lessThan(1e-9), float(1e-9), b)));
        tau.addAssign(TU.med2.y.mul(TU.med.w).mul(max(gI, 0.0)).mul(exp(min(u0.sub(F).div(lam).sub(y0.div(hH)), 4.0))));
      });
      if (kind === 'figure') tau.mulAssign(TU.bend.y);
      // its light: darker overhead, the light under the ice from below
      const up = smoothstep(0.02, 0.75, rd.y);
      const cm = mix(TU.cEye, TU.cUp, up).add(TU.cLow.mul(smoothstep(0.12, -0.45, rd.y))).toVar();
      // outside, the face: grey-white, paler and denser low, curtains in it leaning with the wind; it is lit by the
      // sheet light from within too
      If(meets.and(TU.dbgK.x.lessThan(0.5)), () => {
        const kOut = smoothstep(0.0, El.mul(0.6), F.sub(u0));
        // (events2) a body and a foot. The body: a darker towering mass in the shelf's shade, large slow billows (two broad
        // octaves, the largest lobes nearer, no fine streaks). The foot: a low, boiling, paler roll of snow blown off the ice,
        // tens of metres high and uneven along the front, running ahead in tongues
        const ss = sE.add(yE.mul(0.25)).toVar();
        const dr = TU.curt.x.mul(0.02);
        const bil = tnoise(vec2(ss.div(330.0).add(dr.mul(0.004)), yE.div(210.0).sub(dr.mul(0.003)).add(1.7))).mul(0.6)
          .add(tnoise(vec2(ss.div(115.0), yE.div(80.0).sub(dr.mul(0.008)).add(6.2))).mul(0.4)).toVar();
        const near = smoothstep(600.0, 80.0, tE).toVar();
        const big = tnoise(vec2(ss.div(50.0).add(dr.mul(0.02)), yE.div(42.0).sub(dr.mul(0.01)).add(2.9))).mul(near).mul(0.3);
        const body = TU.cFace.mul(mix(float(0.75), float(0.28), smoothstep(0.0, H.mul(0.7), yE))).mul(bil.mul(0.55).add(big).add(1.0));
        const hr = tnoise(vec2(sE.div(70.0).add(dr.mul(0.01)), 4.1)).mul(16.0).add(tnoise(vec2(sE.div(23.0).sub(dr.mul(0.02)), 9.3)).mul(8.0)).add(26.0).toVar();
        const roll = float(1.0).sub(smoothstep(hr.mul(0.55), hr.mul(1.35), yE)).toVar();
        const boil = tnoise(vec2(sE.div(14.0).sub(dr.mul(0.05)), yE.div(9.0).add(dr.mul(0.02)))).mul(0.25).add(1.0);
        const cF = mix(body, TU.cFace.mul(1.55).mul(boil), roll);
        cm.assign(mix(cm, cF, kOut));
      });
      // the sheet light: a broad swell from one bearing, brighter higher up; the placed towers stand in it (the ones
      // the face has taken) as dark shapes far larger than they are
      If(TU.flash.x.greaterThan(0.001), () => {
        const hz = rd.xz.div(max(length(rd.xz), 1e-4)).toVar();
        const sp = dot(hz, TU.flash.yz).mul(0.5).add(0.5);
        const lit = sp.mul(sp).mul(0.7).add(0.3).mul(smoothstep(-0.25, 0.55, rd.y).mul(0.3).add(0.7)).toVar();
        const shade = float(0.0).toVar();
        const azR = atan(rd.z, rd.x).toVar();
        const elR = atan(rd.y, length(rd.xz)).toVar();
        // (events2) each tower as a structure, not a smudge: its own blocky, broken profile (a wide base, stepped shoulders,
        // uneven left and right, a broken top, never a point), its edges firm, its foot on the ice and lost in the low snow;
        // its numbers (bearing, size, foot, how dark) the camera's, worked out on the CPU each frame
        // (not over the figure: built into its cloth's shader the shades moved two calm pixels on WebGL2 at the ledge)
        if (kind !== 'figure') TU.tw.forEach((tw, i) => If(tw.w.greaterThan(0.5), () => {
          const t2 = TU.tw2[i];
          const dA0 = azR.sub(tw.x).toVar();
          const dA = dA0.sub(float(2 * Math.PI).mul(dA0.div(2 * Math.PI).add(0.5).floor())).toVar();
          const k = elR.sub(t2.x).div(tw.y.sub(t2.x)).toVar();
          const side = select(dA.lessThan(0.0), float(0.0), float(1.0));
          const h = (c) => tnoise(vec2(t2.y.mul(7.0).add(c), side.mul(13.0).add(c * 3.0)));
          // (the shoulders: three steps up its height, each side its own; the top broken across its width)
          const s1 = h(1.1).mul(0.08).add(0.3), s2 = h(2.3).mul(0.1).add(0.58), s3 = h(3.7).mul(0.08).add(0.8);
          const wf = mix(float(1.0), h(4.4).mul(0.08).add(0.74), smoothstep(s1.sub(0.012), s1.add(0.012), k))
            .mul(mix(float(1.0), h(5.2).mul(0.1).add(0.72), smoothstep(s2.sub(0.012), s2.add(0.012), k)))
            .mul(mix(float(1.0), h(6.8).mul(0.1).add(0.68), smoothstep(s3.sub(0.012), s3.add(0.012), k))).toVar();
          // (its sides broken: jagged up its height at two scales, each side its own; a slight lean)
          const jag = tnoise(vec2(k.mul(9.0).add(t2.y), side.mul(5.0).add(1.3))).mul(0.12).add(tnoise(vec2(k.mul(31.0).add(t2.y), side.mul(7.0).add(4.1))).mul(0.06)).add(1.0);
          const w = tw.z.mul(wf).mul(jag);
          const dAl = dA.sub(tw.z.mul(k).mul(h(9.1).mul(0.35)));
          const across = dAl.div(tw.z).toVar();
          const topK = tnoise(vec2(across.mul(3.2).add(t2.y.mul(5.0)), 8.8)).mul(0.07).add(tnoise(vec2(across.mul(9.0), 2.2)).mul(0.03)).add(0.97);
          // (events3: edges softer the further it is (t2.z: how dark it is, by distance), lit snow drifting across its lower third)
          const soft = mix(float(0.22), float(0.05), t2.z);
          const inW = float(1.0).sub(smoothstep(w.mul(float(1.0).sub(soft)), w.mul(float(1.0).add(soft)), abs(dAl)));
          const inH = float(1.0).sub(smoothstep(topK.sub(soft.mul(0.2)), topK.add(soft.mul(0.2)), k)).mul(smoothstep(t2.x.sub(t2.w), t2.x, elR));
          const drift = smoothstep(-0.2, 0.6, tnoise(vec2(across.mul(1.7).add(TU.curt.x.mul(0.004)), k.mul(7.0).add(t2.y)))).mul(float(1.0).sub(smoothstep(0.1, 0.35, k))).mul(0.5);
          // (its foot lost in the low snow: fading over the snow's height down into the ice's own murk, no lower edge)
          const foot = smoothstep(t2.x, t2.x.add(t2.w.mul(2.0)), elR);
          shade.assign(max(shade, inW.mul(inH).mul(foot).mul(t2.z).mul(float(1.0).sub(drift))));
        }));
        // (the low snow over the ice lit brightest, a layer the towers' feet are lost in: uneven along the horizon, thicker in
        // places, gaps in others; never a ruled band)
        const lay = tnoise(vec2(azR.mul(4.0), 1.9)).mul(0.6).add(tnoise(vec2(azR.mul(13.0), 5.2)).mul(0.4)).toVar();
        // (micro1: lower and softer, on the ice below the horizon, its top torn at two scales across the bearing and its
        // strength broken in patches: it had been a ruler-straight pale bar at the lantern's height)
        const lh = lay.mul(0.03).add(0.045);
        const torn = tnoise(vec2(azR.mul(29.0), elR.mul(60.0).add(3.1))).mul(0.6).add(tnoise(vec2(azR.mul(71.0), elR.mul(140.0).add(8.4))).mul(0.4)).toVar();
        const lc = elR.add(0.03).sub(torn.mul(0.012)).toVar();
        const top = select(lc.greaterThan(0.0), lc.div(max(lh.mul(0.45), 0.006)), lc.div(max(lh, 0.008)));
        lit.addAssign(exp(top.mul(top).negate()).mul(smoothstep(-0.45, 0.25, lay)).mul(smoothstep(-0.7, 0.5, torn).mul(0.6).add(0.4)).mul(0.3));
        // (the snow between you and them is lit; they stay dark)
        cm.addAssign(TU.flashCol.mul(TU.flash.x).mul(lit).mul(float(1.0).sub(shade.mul(TU.flash.w))));
        cm.mulAssign(float(1.0).sub(shade.mul(TU.flash.w).mul(TU.flash.x).mul(0.35)));
      });
      // the low warm light leaking in through the trailing edge (forward scattering about its direction)
      if (kind !== 'figure') If(TU.warm.x.greaterThan(0.001), () => {
        const c = max(dot(rd, TU.warm.yzw), 0.0);
        // (events3: a gap on the horizon at the sun's bearing, wide and low, its top torn; the warm light raking along the ice
        // toward the eye; nothing warm higher than a few degrees)
        const hzW = rd.xz.div(max(length(rd.xz), 1e-4));
        const wd = normalize(TU.warm.yw);
        const az = max(dot(hzW, wd), 0.0);
        const wide = pow(az, 3.0).mul(tnoise(vec2(atan(hzW.y, hzW.x).mul(5.0), 6.6)).mul(0.35).add(0.75)).toVar();
        const el = atan(rd.y, length(rd.xz));
        // (events4: its top a wide soft boundary torn at three scales, the murk hanging into it in ragged curtains; graded
        // from the horizon at the sun's bearing; it widens over the phase, narrow at first)
        const azA = atan(hzW.y, hzW.x).toVar();
        const topW = tnoise(vec2(azA.mul(4.0), 2.4)).mul(0.02).add(tnoise(vec2(azA.mul(13.0), 7.7)).mul(0.012)).add(tnoise(vec2(azA.mul(37.0), 4.1)).mul(0.006)).add(0.055).mul(TU.gap.y).toVar();
        const hang = smoothstep(-0.1, 0.7, tnoise(vec2(azA.mul(9.0), el.mul(4.0).add(3.3))).mul(0.6).add(tnoise(vec2(azA.mul(23.0), el.mul(9.0).add(1.1))).mul(0.4))).mul(smoothstep(0.0, topW.mul(1.5), el)).mul(0.55);
        const up = float(1.0).sub(smoothstep(topW.mul(-0.3), topW.mul(2.6), el)).toVar();
        // (dome1: its width by the phase's clock, TU.gap.x the exponent: a few degrees at first, opening slowly; the rake on
        // the ice as narrow as the gap at first. Before it, a thin warm line along the ice at the horizon, broken along it)
        const gap = pow(az, TU.gap.x).mul(pow(up, 1.6)).mul(float(1.0).sub(hang)).mul(smoothstep(-0.12, 0.0, el)).mul(TU.gap.w);
        const rake = pow(az, max(TU.gap.x.mul(0.12), 2.0)).mul(smoothstep(0.0, -0.06, el)).mul(smoothstep(-0.5, -0.06, el)).mul(0.45).mul(TU.gap.w.mul(0.7).add(0.3));
        // (dome2: not a stroke. A low glow sitting on the horizon: 7 to 17 mrad deep by a slow noise along it (7 to 17 px at
        // 1440 x 900), its top ragged by two finer noises, falling into the ice below over 11 mrad (the ground's murk is worked out at its
        // vertices: a sharper fall drew the horizon's edge as a hard bright stroke); broad stretches of it dimmed by
        // the murk; fading out along the horizon by its bearing (no tips), dimmer than the lantern)
        cm.addAssign(TU.warmCol.mul(TU.warm.x.mul(gap.mul(0.9).add(rake))));
        // (only where it can show: while it is on, within about 26 degrees of the sun's bearing (pow(az, 45) under 0.01
        // beyond) and near the horizon; its four noises cost WebGL2 a few tenths of a millisecond over the whole sky)
        If(TU.gap.z.greaterThan(0.001).and(az.greaterThan(0.9)).and(abs(el).lessThan(0.08)), () => {
          const thk = smoothstep(-0.5, 0.7, tnoise(vec2(azA.mul(7.0), 5.1))).mul(0.01).add(0.007);
          const rag = tnoise(vec2(azA.mul(61.0), el.mul(90.0).add(2.0))).mul(0.35).add(tnoise(vec2(azA.mul(23.0), 8.4)).mul(0.3)).add(1.0);
          const eu = max(el.sub(0.002), 0.0).div(thk.mul(rag)), ed = min(el.sub(0.002), 0.0).div(0.011);
          const hide = smoothstep(-0.7, 0.5, tnoise(vec2(azA.mul(11.0), 1.3))).mul(0.65).add(0.35);
          const line = pow(az, 45.0).mul(exp(eu.mul(eu).add(ed.mul(ed)).negate())).mul(hide).mul(TU.gap.z).mul(0.45);
          cm.addAssign(TU.warmCol.mul(line));
        });
      });
      // (display values: the time's exposure taken out)
      cm.divAssign(expo);
      // the sheet light reaches what is near, too (the ice, the towers, the figure)
      if (kind !== 'sky' && kind !== 'glass') col.mulAssign(TU.flash.x.mul(0.7).add(1.0).mul(float(1.0).sub(TU.dim)));
      const col0 = col.toVar();
      const a = float(1.0).sub(exp(tau.negate())).toVar();
      // the face's top: dissolved by alpha (a broken outline, never a mix to the sky's colour)
      If(meets.and(TU.dbgK.z.lessThan(0.5)), () => {
        const rag = tnoise(vec2(sE.div(340.0), 5.0)).mul(0.6).add(tnoise(vec2(sE.div(95.0), 9.0)).mul(0.25));
        a.mulAssign(float(1.0).sub(smoothstep(H.mul(0.5), H.mul(1.02), yE.add(rag.mul(H).mul(0.3)))));
      });
      // (where the sky is not worked out, nothing of it may show: grazing rays at the horizon came out a hair thin)
      if (kind === 'sky') a.assign(max(a, TU.skyGone));
      col.assign(mix(col, X(cm), a));
      if (alphaOut) alphaOut.assign(a);
      // the curtains: slices of the snow near the eye (not over the figure: there, built into the cloth's shader, they
      // moved two of its calm pixels on WebGL2 at the ledge), each a noise in the wind's frame (drifting along it, leaning
      // with height), more snow or less than the mean; deflected round the hold's dome and absent inside it
      if (kind !== 'glass' && kind !== 'figure') If(TU.curt.y.greaterThan(0.0), () => {
        const dIn = clamp(u0.sub(F).div(El), 0.0, 1.0).mul(clamp(Tr.sub(v0).div(Et), 0.0, 1.0)).mul(TU.med.w).toVar();
        for (let i = SLICES.length - 1; i >= 0; i--) {
          const tk = TU.curt.w.mul(SLICES[i]).toVar();
          If(L.greaterThan(tk).and(dIn.greaterThan(0.01)), () => {
            const Q = ro.add(rd.mul(tk)).toVar();
            const qx = Q.xz.toVar();
            const dd = qx.sub(TU.dome.xy).toVar();
            const r2 = max(dot(dd, dd), 0.01);
            const R2 = TU.dome.z.mul(TU.dome.z).mul(TU.dome.w);
            qx.addAssign(dd.mul(R2.div(r2)).mul(1.6));
            const yq = Q.y.sub(org.y).toVar();
            // (dome1) streaming faster along the dome's rim (the air squeezed round it)
            // (dome2: no faster stream along the rim. dome1's (the clock x a Gaussian of the radius, 2.4x at the rim) made the
            // noise's coordinate change hundreds of times faster across the rim than the noise itself as the clock grew: fine
            // hard vertical bars, worse the longer the squall had run)
            // (dome2) while it holds, the curtains lean harder with the wind (`hl`) and break up in height (`hv`): seen from the
            // let-out boom, a slice's noise standing straight up drew a ring of vertical sheets round the figure, a shower curtain
            const hl = TU.curt.z.add(TU.dome.w.mul(0.6)), hv = TU.dome.w.mul(0.2).add(1.0 / 16.0);
            const al = dot(qx, vec2(WD[0], WD[1])).sub(TU.curt.x), ac = dot(qx, vec2(-WD[1], WD[0])).add(yq.mul(hl));
            // (the finer octave only in the nearest slice, where it is seen at all)
            const nz = (i === 0 ? tnoise(vec2(ac.div(3.4), al.div(9.0).add(yq.mul(hv)).add(i * 7.3))).mul(0.65).add(tnoise(vec2(ac.div(1.4).add(5.0), al.div(4.0).sub(yq.mul(hv.mul(2.3))).add(i * 3.1))).mul(0.35))
              : tnoise(vec2(ac.div(3.4), al.div(9.0).add(yq.mul(hv)).add(i * 7.3))).mul(0.85)).toVar();
            // (the curtains are strongest about the eye's height and low; overhead the snow is an even dark)
            // (micro1: gone by about 9 degrees up: higher, a slice at a fixed depth drew one curtain's sheet across the sphere
            // about the eye as a pale arch over the figure)
            nz.mulAssign(float(1.0).sub(smoothstep(0.0, 0.16, rd.y)));
            // (dome2: thinning out toward the figure over a wider, softer reach, 0.7 to 1.8 radii, was 0.85 to 1.3)
            const inDome = select(TU.dome.w.greaterThan(0.0), smoothstep(TU.dome.z.mul(0.7), TU.dome.z.mul(1.8), sqrt(r2)), float(1.0));
            // (events2) just outside the dome the snow streams thicker, wrapping round it: the pocket reads by contrast
            // (polish1: thicker, wider and streaming harder, so it reads from the follow camera too)
            const rim = exp(pow(sqrt(r2).sub(TU.dome.z.mul(1.25)).div(TU.dome.z.mul(0.45)), 2.0).negate()).mul(TU.dome.w).toVar();
            // (dome2: the rim's thickening 0.5, was 2.6, and its pale additive 0.05, was 0.2; its contrast held off the clamp, so soft)
            const k = nz.mul(rim.mul(0.5).add(1.0)).add(rim.mul(0.05)).mul(TU.curt.y.mul(float(1.0).sub(TU.dome.w.mul(0.3)))).mul(dIn).mul(inDome).mul(float(1.0).sub(exp(sig.mul(TU.curt.w).mul(-0.5))));
            const cS = cm.mul(1.35).add(TU.cLow.mul(0.4).div(expo));
            // (thinner: what lies behind the slice shows a little more: the snow beyond it over the surface)
            const behind = mix(X(cm), col0, exp(sig.mul(max(dist.sub(tk), 0.0)).negate()));
            col.assign(select(k.greaterThan(0.0), mix(col, X(cS), clamp(k, 0.0, 0.7)), mix(col, behind, clamp(k.negate().mul(0.6), 0.0, 0.5))));
          });
        }
      });
      // (polish1) the hold's wall: a standing wall of blown snow just outside the dome, streaming round it at eye level, where
      // a ray leaves the dome's cylinder (its far side: never between the eye and the staff when the eye is outside it). Soft
      // everywhere: thin where the ray grazes the cylinder, fading with height and toward the ground it meets, broken by noise
      if (kind !== 'glass' && kind !== 'figure') If(TU.dome.w.greaterThan(0.01), () => {
        const Rc = TU.dome.z.mul(1.3);
        const oc = ro.xz.sub(TU.dome.xy).toVar();
        const a2 = max(dot(rd.xz, rd.xz), 1e-4);
        const bq = dot(oc, rd.xz), cq = dot(oc, oc).sub(Rc.mul(Rc));
        const disc = bq.mul(bq).sub(a2.mul(cq)).toVar();
        If(disc.greaterThan(0.0), () => {
          const sq = sqrt(disc);
          const tw = bq.negate().add(sq).div(a2).toVar();
          const Q = ro.add(rd.mul(tw)).toVar();
          const yq = Q.y.sub(org.y);
          const dq = Q.xz.sub(TU.dome.xy);
          // streaming round the dome (along its circumference, with the wind's sense), leaning, two octaves
          const th = atan(dq.y, dq.x).mul(Rc);
          // (dome2: one way round at an even rate. It was the clock x `sp`, which way round the wind takes it here: `sp` changes
          // smoothly across the wall, and the clock (metres advected, hundreds of them) multiplied that into a coordinate that
          // ran through the noise many times a pixel: the fine, hard vertical bars round the pocket)
          const s1 = th.sub(TU.curt.x.mul(0.6)).toVar();
          // (dome2: leaning with the wind round it, not standing: the height mixed into the stream's coordinate)
          const nz = tnoise(vec2(s1.div(2.6).add(yq.mul(0.45)), yq.div(1.1).add(s1.mul(0.25)).add(4.4))).mul(0.6).add(tnoise(vec2(s1.div(0.9).add(yq.mul(0.9)).add(3.0), yq.div(0.6).add(9.7))).mul(0.4));
          const graze = smoothstep(0.0, 0.55, sq.div(sqrt(a2).mul(Rc)));
          // (micro1: its top torn along the circumference, 1 to 4.5 m, not level: a level top stood at the lantern's height
          // from the follow camera and in a flash drew a straight pale bar right across the frame)
          const topH = tnoise(vec2(s1.div(3.3).add(1.7), 7.9)).mul(0.65).add(tnoise(vec2(s1.div(1.1).add(4.2), 2.6)).mul(0.35)).mul(1.7).add(2.6).toVar();
          const band = smoothstep(-0.4, 0.4, yq).mul(float(1.0).sub(smoothstep(topH.mul(0.45), topH, yq)));
          const meet = smoothstep(tw.sub(2.5), tw.add(3.0), dist);
          // (dome1: thinner seen from above, the follow camera let out and tilted up: there its far side drew an arc over the pocket)
          const hi = mix(float(1.0), float(0.45), smoothstep(3.5, 7.5, ro.y.sub(org.y)));
          // (dome2: half as thick, 0.22 + 0.15, was 0.45 + 0.3: the pocket is read from the floor, not from a wall)
          const k = nz.mul(0.22).add(0.15).mul(graze).mul(band).mul(meet).mul(TU.dome.w).mul(TU.med.w).mul(hi).toVar();
          // lit from inside by the lantern a little, the squall's own light otherwise
          const cW = cm.mul(1.5).add(TU.cLow.mul(0.4).div(expo));
          col.assign(mix(col, X(cW), clamp(k, 0.0, 0.6)));
        });
      });
      // the lantern's glow in the snow (lampGlow below); over the ground not here at the mesh's vertices but per pixel
      // (micro1: far off, the mesh's long triangles interpolated its sharp peak along their rows into a bright horizontal
      // streak through the lantern)
      if (glow) lampGlow(col, { ro, rd, dist: L, X });
    });
  }

  // the lantern's glow in the snow: the single-scattering integral of a point light along the ray (an atan), dimmed by
  // the snow between it and the eye; a soft round halo, a little uneven about the lantern (one slow noise round it).
  // Called inside murk, and by the ground's fragment shader on its own (micro1)
  function lampGlow(col, { ro = cameraPosition, rd, dist, X = (v) => v }) {
    if (!lamp) return;
    If(TU.on.greaterThan(0.5).and(lamp.pos.w.greaterThan(0.0)).and(TU.dbgK.y.lessThan(0.5)), () => {
      const L = min(dist, 30000.0);
      const sig = TU.med.x.mul(TU.med.w);
      const dv = lamp.pos.xyz.sub(ro).toVar();
      const tc = dot(dv, rd).toVar();
      const h2 = max(dot(dv, dv).sub(tc.mul(tc)), 0.0025).toVar();
      const h = sqrt(h2).toVar();
      const I = atan(L.sub(tc).div(h), float(1.0)).sub(atan(tc.negate().div(h), float(1.0))).div(h);
      // (events2: a glow about the lantern, not a column: falls off fast away from it)
      const pv = rd.mul(tc).sub(dv);
      const un = tnoise(vec2(atan(pv.y, dot(pv.xz, vec2(rd.z, rd.x.negate()))).mul(1.3), 6.4)).mul(0.14).add(1.0);
      const att = exp(sig.mul(max(tc, 0.0)).mul(-0.85)).mul(exp(h.mul(un).div(-1.6)));
      col.addAssign(X(lamp.col.mul(lamp.pos.w).mul(I).mul(att).mul(sig).mul(0.3).mul(TU.med.w)));
    });
  }

  // the squall's transmittance alone (additive lights and sparks: what is left of them through the snow)
  function trans(rd, dist, ro = cameraPosition) {
    const T = float(1.0).toVar();
    If(TU.on.greaterThan(0.5), () => {
      const org = TU.org;
      const rel = ro.xz.sub(org.xz).toVar();
      const L = min(dist, 30000.0);
      const y0 = ro.y.sub(org.y);
      const tTop = select(rd.y.greaterThan(1e-4), TU.med.z.sub(y0).div(max(rd.y, 1e-4)), float(1e9));
      const Lm = max(min(L, tTop), 0.0).toVar();
      const u0 = dot(rel, nL), ru = dot(rd.xz, nL), v0 = dot(rel, nT), rv = dot(rd.xz, nT);
      const p = max(rampInt(u0.sub(TU.front.x).div(TU.front.z), ru.div(TU.front.z), Lm).add(rampInt(TU.front.y.sub(v0).div(TU.front.w), rv.negate().div(TU.front.w), Lm)).sub(Lm), 0.0);
      T.assign(exp(p.mul(TU.med.x).mul(TU.med.w).negate()));
    });
    return T;
  }

  // The light under the ice at a ground point xz (a float, 0 when nothing runs): the flood (a broad soft band moving
  // one way, its edges and strength wandering, parted round the hold's dome with a short wake), the runs before the
  // front (pulses travelling from the wall toward and past the visitor, along the river rv), and the strike's answer
  // (a glow under the staff, then a ring running out). x: flood and runs, y: the answer
  function underAt(xz, rv) {
    const ox = float(0.0).toVar(), oy = float(0.0).toVar();
    If(TU.glow.greaterThan(0.5), () => {
      const rel = xz.sub(TU.org.xz).toVar();
      const fd = TU.floodD.xy;
      const a = dot(rel, fd).toVar(), b = dot(rel, vec2(fd.y.negate(), fd.x)).toVar();
      // (last1) the flood's band only while it has strength (in the approach and the front only the runs show)
      If(TU.flood.z.greaterThan(0.0), () => {
      const wob = tnoise(vec2(b.div(55.0), 2.3)).mul(0.6).add(tnoise(vec2(b.div(17.0), 6.1)).mul(0.25)).toVar();
      const q = a.sub(TU.flood.x).add(wob.mul(TU.flood.y).mul(0.6)).div(TU.flood.y).toVar();
      // (events2: its front brighter and sharper, a long fading tail behind it: it is seen arriving and passing)
      const prof = select(q.greaterThan(0.0), exp(q.mul(q).mul(-1.6)), exp(q.div(1.0)));
      const band = prof.mul(tnoise(vec2(a.div(31.0), b.div(23.0)).add(vec2(4.0, 1.0))).mul(0.35).add(0.8)).mul(TU.flood.z).toVar();
      // (parted round the dome: none inside it, a short wake behind it along the flow)
      If(TU.dome.w.greaterThan(0.0), () => {
        const dd = xz.sub(TU.dome.xy).toVar();
        const da = dot(dd, fd), db = dot(dd, vec2(fd.y.negate(), fd.x));
        const R = TU.dome.z;
        const hole = smoothstep(R.mul(0.75), R.mul(1.35), length(dd));
        const wake = float(1.0).sub(exp(db.mul(db).div(R.mul(R).mul(0.8)).negate()).mul(smoothstep(0.0, R, da.negate())).mul(exp(da.div(R.mul(3.0)))).mul(0.85));
        const rim = exp(pow(length(dd).sub(R.mul(1.3)).div(R.mul(0.35)), 2.0).negate()).mul(0.5);
        band.assign(band.mul(mix(float(1.0), hole.mul(wake).add(rim), TU.dome.w)));
      });
      ox.assign(band);
      });
      // the runs: pulses of light along the current, travelling away from the wall (only while they have strength)
      If(TU.flood.w.greaterThan(0.0), () => {
      const pr = dot(rel, nL).add(TU.floodD.z).toVar();
      const pul = pow(tnoise(vec2(pr.div(38.0), b.div(70.0).add(9.0))).mul(0.5).add(0.5), 3.0);
      ox.addAssign(pul.mul(rv.add(0.2)).mul(TU.flood.w));
      });
      // the answer: under the staff, then a ring running out (only the fractures show it: the caller's structure)
      If(TU.answer.w.greaterThan(0.0), () => {
        const r = length(xz.sub(TU.answer.xy)).toVar();
        // (broken: a few arcs, not a drawn circle; the caller shows it mostly in the fractures)
        const dxz = xz.sub(TU.answer.xy);
        const arcs = smoothstep(-0.15, 0.55, tnoise(vec2(atan(dxz.y, dxz.x).mul(2.5), r.div(9.0).add(4.4))));
        const ring = exp(pow(r.sub(TU.answer.z).div(TU.answer2.y), 2.0).negate()).mul(exp(r.div(-16.0))).mul(arcs).mul(1.8);
        const core = exp(r.mul(r).div(-0.9)).mul(TU.answer2.x);
        oy.assign(ring.add(core).mul(TU.answer.w));
      });
    });
    return vec2(ox, oy);
  }

  return { U: TU, murk, trans, underAt, lampGlow };
}
