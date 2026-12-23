// sound.js: Stormwall's sound (playbook step 6). Plain Web Audio, every sample generated here: no audio
// files, no dependencies, no network, no AudioWorklet, no ScriptProcessor. The pattern is the Dust Sea's
// (surface/worlds/dust-sea/sound.js): the same contract, the same start / mute / hidden-page handling.
// The owner's taste: mysterious, near-horror; no melody, no chords, no rhythm, no pad. Dread from scale and
// emptiness, long quiet stretches, things far off that cannot be placed.
//
// Contract (the engine loads it through world.sound(); world.js passes `world`, the ground queries):
//   createSound(opts?) -> { start(), update(state), step(strength, e), land(strength), strike(), setMuted(bool),
//                           dispose(), stats() }
//   Nothing is created until start(), called from a user gesture: it creates and resumes the context at once,
//   builds the noise in later tasks and resolves true (running) or false (refused or unavailable: every call
//   is then a silent no-op). Never rejects.
//   update(state) once per frame. The engine's values: dt, windDirRel (where the wind comes from, relative to
//   facing), exposure, walkerSpeed, sliding, listenerYaw (the camera's heading), x, z (the walker), timeName,
//   timeTo and timeF (a change of time: where to, and how far the blend is), (light1) timeW (the light's own weights of
//   the three times, preferred), view ('third' | 'first').
//   The events' values (transit.js's sound() hook; all optional, all 0 at rest; see the README "Sound"):
//     squall       0..1  the squall's density at the listener (blown ice, the roar, the world closing in)
//     squallWind   0..1  the squall's own wind (on top of the time's)
//     flash        0..1  the sheet light's envelope; each rise is heard as a boom some seconds later
//     flashYaw     rad   (optional) the flash's world bearing; flashDist m (optional) its distance
//     under        0..1  the light under the ice at the listener
//     underYaw     rad   (optional) the world bearing it is going toward
//     dome         0..1  the staff's hold (the dome of stillness)
//   step(strength 0..1, e) once per footfall; e (optional) is the walker's foot event ({ x, z, run }): the
//   ground under it decides the sound (snow or bare ice); every other step the staff's foot (third person).
//
// Test hook: createSound({ context, seed, world, ice }) builds the same graph on a context you pass in (an
// OfflineAudioContext for rendering; ice: false, no ice voices unless test(kind) asks). With a passed context nothing listens to page visibility and dispose()
// does not close the context.
//
// No loops: every noise bed is a "scatter": short segments (3 to 9 s) of a noise buffer taken at random
// offsets and played at a slightly random rate, cross-faded at equal power, so no layer repeats on any
// period; every slow movement (gusts, breathing, the wall's swells, the ice's voices, the water's laps) is a
// seeded random process in JS. Layers at rest schedule nothing.
//
// Graph:
//   wind (body, two mid bands, hiss) + wall (sub, roar L/R) + water + ice voices (dry + reverb)
//        -> calm bus -> close (lowpass: the squall closes in) ─┐
//   squall grit, flash boom and hiss, the light under the ice ─┴-> outer bus -> dome (lowpass + duck) ─┐
//   steps, staff, cloak, lantern, the dome's ring and pressure -> near bus ──────────────────────────────┴->
//        mix -> DC block -> fade (start / hide) -> mute -> soft clip -> out

import { FIGURE, LOOKS, ICE, DEG } from './params.js';

const TAU = Math.PI * 2;
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const TIMES = ['far', 'near', 'after'];

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const uni = (rnd) => (rnd() * 2 - 1) * 1.732;
const gauss = (rnd) => (rnd() + rnd() + rnd() + rnd() - 2) * 1.732;

// ---- the mix: every level in one place (measured offline; see the README "Sound") -----------------------
export const MIX = {
  master: 0.85,
  // per time: the wind's character. Levels are at the time's own wind (params.js FIGURE[time].wind.strength);
  // the wind layers follow that strength (and a squall's) by the powers in `follow`
  time: {
    // far: thin, high, steady, almost a hiss with slow breathing; the wall a pressure, very low
    far: { body: 0.08, bodyF: 170, mid: 0.03, midF: [900, 1700], hiss: 0.09, hissF: [4200, 9500], breathe: 0.5, gust: 0.12,
      wallSub: 0.3, wallF: 40, wallHi: 0.015, roar: 0.0, roarF: 130, cloak: 0.5, iceGap: [15, 50], iceDist: [450, 3200],
      iceMix: [0.56, 0.44], lap: 0.8 },
    // near: heavy and low, gusts that lean on you; the wall a wide low roar behind the wind
    near: { body: 0.2, bodyF: 360, mid: 0.08, midF: [380, 900], hiss: 0.02, hissF: [2600, 6000], breathe: 0.15, gust: 0.9,
      wallSub: 0.24, wallF: 52, wallHi: 0.02, roar: 0.14, roarF: 160, cloak: 1.0, iceGap: [8, 28], iceDist: [300, 1800],
      iceMix: [0.57, 0.43], lap: 1.2 },
    // after: washed out, falling away; the wall receding
    after: { body: 0.09, bodyF: 150, mid: 0.025, midF: [300, 650], hiss: 0.02, hissF: [2200, 4800], breathe: 0.6, gust: 0.15,
      wallSub: 0.12, wallF: 34, wallHi: 0.006, roar: 0.03, roarF: 100, cloak: 0.35, iceGap: [30, 95], iceDist: [700, 4200],
      iceMix: [0.52, 0.48], lap: 0.6 },
  },
  windRef: 1.05,          // near's FIGURE wind strength: the levels above are scaled by (strength / its own)^follow
  follow: { body: 1.2, mid: 1.8, hiss: 1.0 },
  ice: { groan: 0.4, crack: 0.38, rev: 0.55 },   // the ice's voices at 300 m (peak gain); the reverb send
  water: { lap: 0.22, slosh: 0.16, swell: 0.06 },
  steps: { snow: 0.30, ice: 0.45, staffIce: 0.16, staffSnow: 0.12, creak: 0.012, chance: 0.12 },
  near: 0.5,              // the near bus (the walker is small)
  cloak: 0.022,
  squall: { roar: 0.22, grit: 0.07, close: 1100, wind: 0.6 },  // the roar and grit at squall 1; the calm bus's lowpass (Hz) there
  flash: { boom: 0.5, hiss: 0.02, delay: [4.5, 10] },        // the boom's peak; the electrical hiss at flash 1; delay (s) if no distance
  under: { tone: 0.22, noise: 0.09, shimmer: 0.03, duck: 0.6 },   // duck: the calm bed's gain while it passes under (-4.4 dB)
  dome: { duck: 0.1, lp: 380, ring: 0.004, press: 0.04 },        // the outer world at 10% (-20 dB) and under 380 Hz; the staff's ring
};

// the wall's bearing per time: the look's wall relAz (deg, to the right of heading 0)
const WALL_YAW = Object.fromEntries(TIMES.map((t) => [t, LOOKS[t].wall.relAz * DEG]));
const WIND_STRENGTH = Object.fromEntries(TIMES.map((t) => [t, FIGURE[t].wind.strength]));
const WIND_DIR = [Math.cos(ICE.windDeg * DEG), Math.sin(ICE.windDeg * DEG)];

// ---- noise material ---------------------------------------------------------------------------------------
function normaliseRms(d, target) {
  let s = 0, m = 0;
  for (let i = 0; i < d.length; i++) m += d[i];
  m /= d.length || 1;
  for (let i = 0; i < d.length; i++) { d[i] -= m; s += d[i] * d[i]; }
  const k = target / (Math.sqrt(s / d.length) || 1);
  for (let i = 0; i < d.length; i++) d[i] *= k;
}
function noiseBuffer(ctx, rnd, seconds, kind, channels, rate) {
  const n = Math.floor(rate * seconds);
  const buf = ctx.createBuffer(channels, n, rate);
  for (let c = 0; c < channels; c++) {
    const d = buf.getChannelData(c);
    if (kind === 'white') for (let i = 0; i < n; i++) d[i] = uni(rnd);
    else if (kind === 'pink') {
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < n; i++) {
        const w = uni(rnd);
        b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852;
        b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
        d[i] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362; b6 = w * 0.115926;
      }
    } else {   // brown, leaky
      let y = 0;
      for (let i = 0; i < n; i++) { y = (y + 0.03 * uni(rnd)) * 0.997; d[i] = y; }
    }
    normaliseRms(d, 0.3);
  }
  return { buf, len: seconds };
}
// a control signal (bipolar, peak 1), lowpassed at hz, at 3 kHz
function controlBuffer(ctx, rnd, seconds, hz) {
  const sr = 3000, n = Math.floor(sr * seconds);
  const buf = ctx.createBuffer(1, n, sr);
  const d = buf.getChannelData(0);
  const k = 1 - Math.exp(-TAU * hz / sr);
  let a = 0, b = 0, c = 0, peak = 0;
  for (let i = -sr; i < n; i++) { a += k * (uni(rnd) - a); b += k * (a - b); c += k * (b - c); if (i >= 0) { d[i] = c; peak = Math.max(peak, Math.abs(c)); } }
  for (let i = 0; i < n; i++) d[i] /= peak || 1;
  return { buf, len: seconds };
}
// soft clip: linear to 0.5, then a knee that never passes 0.62 (-4.2 dBFS)
function softClipCurve() {
  const n = 8193, c = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1, ax = Math.abs(x);
    c[i] = Math.sign(x) * (ax <= 0.5 ? ax : 0.5 + 0.12 * Math.tanh((ax - 0.5) / 0.12));
  }
  return c;
}
// equal-power fades for the scatters' cross-fades
const FADE_N = 64;
const FADE_IN = new Float32Array(FADE_N), FADE_OUT = new Float32Array(FADE_N);
for (let i = 0; i < FADE_N; i++) { const t = i / (FADE_N - 1); FADE_IN[i] = Math.sin(t * Math.PI / 2); FADE_OUT[i] = Math.cos(t * Math.PI / 2); }

// a one-pole lowpass / highpass over an array, in place (buffer synthesis)
function onePole(d, sr, hz, high = false) {
  const k = 1 - Math.exp(-TAU * hz / sr);
  let y = 0;
  for (let i = 0; i < d.length; i++) { y += k * (d[i] - y); d[i] = high ? d[i] - y : y; }
}
// a resonant bandpass (RBJ biquad) over an array, centre frequency per sample (fn(i) -> Hz)
function bandpassVar(d, sr, fn, Q) {
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < d.length; i++) {
    const w = TAU * fn(i) / sr, al = Math.sin(w) / (2 * Q), cw = Math.cos(w), a0 = 1 + al;
    const x = d[i];
    const y = (al * x - al * x2 + 2 * cw * y1 - (1 - al) * y2) / a0;
    x2 = x1; x1 = x; y2 = y1; y1 = y; d[i] = y;
  }
}
function peakNorm(d, target) {
  let p = 0, m = 0;
  for (let i = 0; i < d.length; i++) m += d[i];
  m /= d.length || 1;
  for (let i = 0; i < d.length; i++) { d[i] -= m; p = Math.max(p, Math.abs(d[i])); }
  const k = target / (p || 1);
  for (let i = 0; i < d.length; i++) d[i] *= k;
}
// soft ends so no buffer starts or stops on a step
function ends(d, sr, a = 0.004, b = 0.02) {
  const na = Math.max(1, Math.floor(sr * a)), nb = Math.max(1, Math.floor(sr * b));
  for (let i = 0; i < na && i < d.length; i++) d[i] *= i / na;
  for (let i = 0; i < nb && i < d.length; i++) d[d.length - 1 - i] *= i / nb;
}

// ---- the ice's voices (buffers, made when one is due) ----------------------------------------------------
// The groan: a floe taking strain. A sub-bass swell (28 to 46 Hz) with a slow pitch fall, inharmonic partials
// a laptop can play (2.03, 3.07, 4.6 x), and a stick-slip creak: irregular pulses of low noise near 4 x f0.
function groanBuffer(ctx, rnd) {
  const sr = 12000, D = lerp(4.5, 9, rnd()), n = Math.floor(sr * D);
  const buf = ctx.createBuffer(1, n, sr), d = buf.getChannelData(0);
  const f0 = lerp(28, 46, rnd()), fall = lerp(0.62, 0.84, rnd());
  const parts = [[1, 1], [2.03, 0.5], [3.07, 0.26], [4.6, 0.12]];
  const ph = parts.map(() => rnd() * TAU);
  const creak = new Float32Array(n);
  let nextPulse = lerp(0.05, 0.2, rnd()) * sr, pulseAmp = 0, pk = Math.exp(-1 / (sr * lerp(0.02, 0.05, rnd())));
  const pulseGap = [lerp(0.04, 0.09, rnd()), lerp(0.14, 0.35, rnd())];
  for (let i = 0; i < n; i++) {
    const t = i / sr, u = t / D;
    const env = smooth(0, 0.38, u) * (1 - smooth(0.55, 1, u));
    const f = f0 * (1 - (1 - fall) * smooth(0.1, 1, u));
    let s = 0;
    for (let k = 0; k < parts.length; k++) { ph[k] += TAU * f * parts[k][0] / sr; s += Math.sin(ph[k]) * parts[k][1]; }
    if (i >= nextPulse) { pulseAmp = Math.max(pulseAmp, lerp(0.3, 1, rnd())); nextPulse = i + lerp(pulseGap[0], pulseGap[1], rnd()) * sr; }
    pulseAmp *= pk;
    creak[i] = gauss(rnd) * pulseAmp * env;
    d[i] = s * env * (1 + 0.15 * pulseAmp);
  }
  bandpassVar(creak, sr, (i) => f0 * 4.2 * (1 - (1 - fall) * smooth(0.1, 1, i / n)), 2.2);
  let pc = 0; for (let i = 0; i < n; i++) pc = Math.max(pc, Math.abs(creak[i]));
  for (let i = 0; i < n; i++) d[i] += creak[i] * (0.45 / (pc || 1));
  ends(d, sr, 0.05, 0.2); peakNorm(d, 1);
  return buf;
}
// The crack: a dull crack somewhere distant. A short burst and a few sub-cracks (the fracture running), a low
// thump, and a long rumbling tail of low noise; the distance takes the top off.
function crackBuffer(ctx, rnd, dist) {
  const sr = 24000, D = lerp(2.5, 5, rnd()), n = Math.floor(sr * D);
  const buf = ctx.createBuffer(1, n, sr), d = buf.getChannelData(0);
  const hits = [[0, 1]];
  const nh = 2 + Math.floor(rnd() * 5);
  for (let h = 0; h < nh; h++) hits.push([lerp(0.008, 0.4, rnd()), lerp(0.2, 0.75, rnd())]);
  const burst = new Float32Array(n);
  for (const [t0, a] of hits) {
    const i0 = Math.floor(t0 * sr), tau = lerp(0.0015, 0.006, rnd());
    for (let i = i0; i < Math.min(n, i0 + sr * 0.05); i++) burst[i] += a * gauss(rnd) * Math.exp(-(i - i0) / (sr * tau));
  }
  onePole(burst, sr, lerp(1800, 3800, rnd()) * (1 - 0.6 * clamp(dist / 4000)));
  onePole(burst, sr, 120, true);
  const tail = new Float32Array(n);
  let y = 0;
  const tt = lerp(0.6, 1.6, rnd());
  for (let i = 0; i < n; i++) { const t = i / sr; y = (y + 0.04 * uni(rnd)) * 0.998; tail[i] = y * (1 - Math.exp(-t / 0.03)) * Math.exp(-t / tt); }
  onePole(tail, sr, 160); onePole(tail, sr, 25, true);
  let ph = 0;
  const thump = lerp(45, 70, rnd());
  for (let i = 0; i < n; i++) {
    const t = i / sr, f = thump * (1 - 0.35 * smooth(0, 0.25, t));
    ph += TAU * f / sr;
    d[i] = burst[i] * 0.9 + Math.sin(ph) * Math.exp(-t / 0.12) * (1 - Math.exp(-t / 0.004)) * 0.5;
  }
  let pt = 0; for (let i = 0; i < n; i++) pt = Math.max(pt, Math.abs(tail[i]));
  for (let i = 0; i < n; i++) d[i] += tail[i] * (0.9 / (pt || 1));
  ends(d, sr, 0.001, 0.2); peakNorm(d, 1);
  return buf;
}
// the reverb's impulse: a decaying stereo noise that darkens as it goes (the plain: far, open, a long tail)
function reverbBuffer(ctx, rnd, seconds) {
  const sr = ctx.sampleRate, n = Math.floor(sr * seconds);
  const buf = ctx.createBuffer(2, n, sr);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    let y = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const k = 1 - Math.exp(-TAU * lerp(7000, 700, Math.sqrt(t / seconds)) / sr);
      y += k * (uni(rnd) - y);
      d[i] = y * Math.exp(-t / (seconds * 0.28)) * (1 - Math.exp(-t / 0.03));
    }
    peakNorm(d, 0.25);
  }
  return buf;
}

// ---- water --------------------------------------------------------------------------------------------
// A lap: low slack water against the ice edge, a slow swell of low noise.
function lapBuffer(ctx, rnd) {
  const sr = 24000, a = lerp(0.18, 0.5, rnd()), b = lerp(0.5, 1.4, rnd()), D = a + b * 3, n = Math.floor(sr * D);
  const buf = ctx.createBuffer(1, n, sr), d = buf.getChannelData(0);
  let y = 0;
  for (let i = 0; i < n; i++) { const t = i / sr; y = (y + 0.05 * uni(rnd)) * 0.996; d[i] = y * (t < a ? Math.pow(Math.sin(t / a * Math.PI / 2), 2) : Math.exp(-(t - a) / b)); }
  const fc = lerp(260, 560, rnd());
  bandpassVar(d, sr, (i) => fc * (1 + 0.6 * Math.exp(-i / (sr * a * 2))), 0.9);
  // the slap where the swell meets the edge: a short burst of brighter noise near the crest
  const i0 = Math.floor(a * sr * lerp(0.7, 1.0, rnd())), sl = new Float32Array(n), ts = lerp(0.008, 0.025, rnd());
  for (let i = i0; i < Math.min(n, i0 + sr * 0.12); i++) sl[i] = gauss(rnd) * (1 - Math.exp(-(i - i0) / (sr * 0.002))) * Math.exp(-(i - i0) / (sr * ts));
  bandpassVar(sl, sr, () => 1400, 0.8);
  let pd = 0, ps = 0; for (let i = 0; i < n; i++) { pd = Math.max(pd, Math.abs(d[i])); ps = Math.max(ps, Math.abs(sl[i])); }
  const ks = lerp(0.25, 0.6, rnd()) * (pd || 1) / (ps || 1);
  for (let i = 0; i < n; i++) d[i] += sl[i] * ks;
  ends(d, sr, 0.01, 0.1); peakNorm(d, 1);
  return buf;
}
// A slosh: water under the ice's overhang, hollow (a resonant band that falls), with one or two low gulps
function sloshBuffer(ctx, rnd) {
  const sr = 24000, D = lerp(0.5, 1.1, rnd()), n = Math.floor(sr * D);
  const buf = ctx.createBuffer(1, n, sr), d = buf.getChannelData(0);
  const att = lerp(0.06, 0.18, rnd());
  for (let i = 0; i < n; i++) { const t = i / sr; d[i] = gauss(rnd) * (1 - Math.exp(-t / att)) * Math.exp(-t / (D * 0.3)); }
  const f0 = lerp(380, 650, rnd()), f1 = f0 * lerp(0.45, 0.65, rnd());
  bandpassVar(d, sr, (i) => lerp(f0, f1, smooth(0, 1, i / n)), lerp(5, 9, rnd()));
  const ng = rnd() < 0.6 ? 1 : 2;
  for (let g = 0; g < ng; g++) {
    const i0 = Math.floor(lerp(0.1, 0.6, rnd()) * n), f = lerp(110, 190, rnd());
    let ph = 0;
    for (let i = i0; i < Math.min(n, i0 + sr * 0.12); i++) { const t = (i - i0) / sr; ph += TAU * f * (1 + 0.3 * t / 0.12) / sr; d[i] += 0.4 * Math.sin(ph) * Math.exp(-t / 0.03) * (1 - Math.exp(-t / 0.004)); }
  }
  ends(d, sr, 0.01, 0.05); peakNorm(d, 1);
  return buf;
}

// ---- the flash's boom: slow, enormous, distant, low (no thunderclap) --------------------------------------
function boomBuffer(ctx, rnd) {
  const sr = 12000, D = lerp(8, 12, rnd()), n = Math.floor(sr * D);
  const buf = ctx.createBuffer(1, n, sr), d = buf.getChannelData(0);
  const att = lerp(0.9, 1.6, rnd()), dec = lerp(2.0, 3.2, rnd());
  let y = 0, a1 = 0, rl = 1, rlT = 1, rlTimer = 0;
  const noise = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    // a slow irregular roll inside it (seconds long swells, no rhythm)
    rlTimer -= 1 / sr; if (rlTimer <= 0) { rlT = lerp(0.55, 1.2, rnd()); rlTimer = lerp(0.4, 1.3, rnd()); }
    rl += (rlT - rl) * (1 / (sr * 0.35));
    y = (y + 0.04 * uni(rnd)) * 0.998;
    const env = Math.pow(smooth(0, att, t), 1.5) * (t < att ? 1 : Math.exp(-(t - att) / dec));
    noise[i] = y * env * rl;
  }
  onePole(noise, sr, 110); onePole(noise, sr, 90); onePole(noise, sr, 18, true);
  const f0 = lerp(34, 44, rnd());
  for (let i = 0; i < n; i++) {
    const t = i / sr, f = f0 * (1 - 0.3 * smooth(0, D * 0.6, t));
    a1 += TAU * f / sr;
    const env = Math.pow(smooth(0, att * 1.2, t), 2) * (t < att * 1.2 ? 1 : Math.exp(-(t - att * 1.2) / (dec * 0.8)));
    d[i] = (Math.sin(a1) + 0.35 * Math.sin(a1 * 2.07)) * env;
  }
  let pn = 0, pd = 0; for (let i = 0; i < n; i++) { pn = Math.max(pn, Math.abs(noise[i])); pd = Math.max(pd, Math.abs(d[i])); }
  for (let i = 0; i < n; i++) d[i] = d[i] * (0.45 / (pd || 1)) + noise[i] * (0.8 / (pn || 1));
  ends(d, sr, 0.05, 0.4); peakNorm(d, 1);
  return buf;
}

// ---- the walker ---------------------------------------------------------------------------------------
// Snow: a dry squeaking crunch. Cold snow under a foot: a stream of tiny grains (the crust breaking) and
// short stick-slip squeaks (damped tones, 0.9 to 2.4 kHz, a few milliseconds each) as the grains rub.
function snowStep(ctx, rnd, s, run) {
  const sr = ctx.sampleRate, D = (0.16 - 0.05 * run) * lerp(0.8, 1.25, rnd()) * (0.75 + 0.25 * s), n = Math.floor(sr * D);
  const buf = ctx.createBuffer(1, n, sr), d = buf.getChannelData(0);
  const ta = D * lerp(0.2, 0.35, rnd()), tdec = (D - ta) / lerp(2.6, 3.6, rnd());
  const rate = lerp(1500, 3000, rnd()) * (0.6 + 0.4 * s);
  const kG = Math.exp(-1 / (sr * lerp(0.0002, 0.0006, rnd())));
  let c = 0;
  const g = new Float32Array(n), sq = new Float32Array(n);
  let nextSq = Math.floor(lerp(0.1, 0.4, rnd()) * ta * sr);
  for (let i = 0; i < n; i++) {
    const t = i / sr, env = t < ta ? Math.pow(t / ta, 1.2) : Math.exp(-(t - ta) / tdec);
    if (rnd() < (rate * env) / sr) { const a = rnd(); c += a * a; }
    c *= kG;
    g[i] = gauss(rnd) * c;
    if (i >= nextSq && env > 0.25) {
      const f = lerp(900, 2400, rnd()), dur = lerp(0.003, 0.012, rnd()), a = lerp(0.4, 1, rnd()) * env;
      let ph = rnd() * TAU;
      for (let j = i; j < Math.min(n, i + dur * sr * 3); j++) { const tj = (j - i) / sr; ph += TAU * f * (1 + 0.15 * tj / dur) / sr; sq[j] += a * Math.sin(ph) * Math.exp(-tj / dur) * (1 - Math.exp(-tj / 0.0008)); }
      nextSq = i + Math.floor(lerp(0.006, 0.03, rnd()) * sr);
    }
  }
  onePole(g, sr, 300, true);
  const rms = (a) => { let q = 0; for (let i = 0; i < n; i++) q += a[i] * a[i]; return Math.sqrt(q / n) || 1; };
  const rg = rms(g), rq = rms(sq), mq = lerp(0.35, 0.6, rnd());
  for (let i = 0; i < n; i++) d[i] = g[i] / rg + mq * sq[i] / rq;
  ends(d, sr, 0.002, 0.008); normaliseRms(d, 0.2);
  return buf;
}
// Bare ice: a hard dull tick (a click and a short low body) and a short slip (a little hiss)
function iceStep(ctx, rnd, s, run) {
  const sr = ctx.sampleRate, D = lerp(0.14, 0.24, rnd()), n = Math.floor(sr * D);
  const buf = ctx.createBuffer(1, n, sr), d = buf.getChannelData(0);
  const click = new Float32Array(n), slip = new Float32Array(n);
  const tc = lerp(0.0015, 0.004, rnd());
  for (let i = 0; i < Math.min(n, sr * 0.03); i++) click[i] = gauss(rnd) * Math.exp(-i / (sr * tc));
  const fl = lerp(900, 1600, rnd());
  onePole(click, sr, fl); onePole(click, sr, fl * 1.4);   // dull: the tick's top taken off
  const f = lerp(140, 230, rnd());
  let ph = 0;
  const s0 = lerp(0.015, 0.035, rnd()), sl = lerp(0.07, 0.16, rnd()) * (1 + 0.5 * run);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    ph += TAU * f / sr;
    d[i] = click[i] * 2.5 + 0.9 * Math.sin(ph) * Math.exp(-t / 0.025) * (1 - Math.exp(-t / 0.001));
    slip[i] = t > s0 ? gauss(rnd) * Math.sin(Math.PI * clamp((t - s0) / sl)) : 0;
  }
  const fs = lerp(2500, 4500, rnd());
  bandpassVar(slip, sr, () => fs, 0.8);
  let p = 0; for (let i = 0; i < n; i++) p = Math.max(p, Math.abs(slip[i]));
  const ms = lerp(0.35, 0.6, rnd()) * (0.6 + 0.4 * s);
  for (let i = 0; i < n; i++) d[i] += slip[i] * (ms / (p || 1));
  ends(d, sr, 0.0005, 0.01); normaliseRms(d, 0.2);
  return buf;
}
// The staff's foot: a wooden knock (a few damped modes of a stick) with a faint ring on ice; in snow a soft stab
function staffBuffer(ctx, rnd, onIce) {
  const sr = ctx.sampleRate, D = onIce ? 0.5 : 0.12, n = Math.floor(sr * D);
  const buf = ctx.createBuffer(1, n, sr), d = buf.getChannelData(0);
  if (onIce) {
    const modes = [[lerp(330, 430, rnd()), 1, 0.035], [lerp(880, 1100, rnd()), 0.55, 0.02], [lerp(1650, 2150, rnd()), 0.3, 0.012]];
    const ring = [[lerp(2900, 4300, rnd()), 0.06, lerp(0.18, 0.35, rnd())], [lerp(5200, 6800, rnd()), 0.025, 0.12]];
    for (const [f, a, tau] of [...modes, ...ring]) {
      let ph = rnd() * TAU;
      for (let i = 0; i < n; i++) { const t = i / sr; ph += TAU * f / sr; d[i] += a * Math.sin(ph) * Math.exp(-t / tau) * (1 - Math.exp(-t / 0.0005)); }
    }
    for (let i = 0; i < Math.min(n, sr * 0.004); i++) d[i] += 0.5 * gauss(rnd) * Math.exp(-i / (sr * 0.0007));
  } else {
    const nz = new Float32Array(n);
    for (let i = 0; i < n; i++) { const t = i / sr; nz[i] = gauss(rnd) * (1 - Math.exp(-t / 0.004)) * Math.exp(-t / 0.018); }
    onePole(nz, sr, 900); onePole(nz, sr, 900);
    let ph = 0;
    for (let i = 0; i < n; i++) { const t = i / sr; ph += TAU * 95 / sr; d[i] = nz[i] * 3 + 0.4 * Math.sin(ph) * Math.exp(-t / 0.03) * (1 - Math.exp(-t / 0.003)); }
  }
  ends(d, sr, 0.0005, 0.02); peakNorm(d, 0.8);
  return buf;
}
// the lantern: the faintest metal creak (a ring's hinge), rare
function creakBuffer(ctx, rnd) {
  const sr = ctx.sampleRate, D = lerp(0.12, 0.3, rnd()), n = Math.floor(sr * D);
  const buf = ctx.createBuffer(1, n, sr), d = buf.getChannelData(0);
  let next = 0;
  for (let i = 0; i < n; i++) {
    if (i >= next) {
      const f = lerp(2200, 3600, rnd());
      let ph = 0;
      for (let j = i; j < Math.min(n, i + sr * 0.006); j++) { const tj = (j - i) / sr; ph += TAU * f / sr; d[j] += Math.sin(ph) * Math.exp(-tj / 0.0015); }
      next = i + Math.floor(lerp(0.004, 0.015, rnd()) * sr * (1 + 2 * (i / n)));
    }
  }
  for (let i = 0; i < n; i++) d[i] *= Math.sin(Math.PI * i / n);
  peakNorm(d, 0.6);
  return buf;
}

// ---- the ground under a foot, from the world's own functions ---------------------------------------------
// Bare ice where the ground is new, refrozen or thin ice (height.js ground()[3]), on a pressure ridge's broken
// faces, and in wind-cut patches on the floes (long along the wind); snow elsewhere. The patches are a JS
// value noise of the same shape as the shader's (tsl-material.js "bare patches are wind-cut"), not the same
// noise: the shader's is a baked texture with no CPU twin, so a step may say "snow" over a bare patch drawn on
// screen (and the reverse). Returns 0 (snow) .. 1 (bare ice).
export function makeGroundQuery(world) {
  if (!world || typeof world.ground !== 'function') return () => 0;
  const vn = world.vnoise || ((x, y) => Math.sin(x * 1.7 + Math.sin(y * 1.3)) * Math.cos(y * 1.1 - x * 0.4));
  return (x, z) => {
    const g = world.ground(x, z);
    if (g[3] >= 0.55) return 1;
    const a = x * WIND_DIR[0] + z * WIND_DIR[1], b = -x * WIND_DIR[1] + z * WIND_DIR[0];
    const patch = 0.62 * vn(a / 55 + 5, b / 4.5 + 2) + 0.3 * vn(a / 13, b / 1.3) + 0.25 * vn(x / 90, z / 90);
    const ridge = g[2] > 0.3 ? 0.35 : 0;
    return smooth(0.25, 0.45, patch * 0.8 + ridge - 0.05);
  };
}

// ---- the sound object -----------------------------------------------------------------------------------
export function createSound(opts = {}) {
  const external = opts.context || null;
  const world = opts.world || null;
  const seed = opts.seed != null ? opts.seed >>> 0 : (Math.random() * 4294967296) >>> 0;
  const rnd = mulberry32(seed);                     // beds, gusts
  const rndIce = mulberry32(seed ^ 0x5bd1e995);    // the ice's voices: their own stream
  const rndStep = mulberry32(seed ^ 0x9e3779b9);   // steps: their own, so walking never shifts the ice
  const rndWater = mulberry32(seed ^ 0x27d4eb2f);
  const rndEv = mulberry32(seed ^ 0x165667b1);
  const bareAt = makeGroundQuery(world);
  const bedGain = opts.bed === false ? 0 : 1;   // (test renders: an event's voice alone)

  let ctx = null, g = null, dead = false, muted = false, hidden = false, disposed = false, visHandler = null;
  let ready = Promise.resolve(false);
  const counts = { persistent: 0, live: 0, peakLive: 0, created: 0 };
  const iceLog = [];

  const st = {
    t: 0, yaw: 0, dirRel: 0, exposure: 0.5, speed: 0, sliding: 0, x: null, z: null, view: 'third',
    w: { far: 0, near: 1, after: 0 }, wIn: { far: 0, near: 1, after: 0 },
    gust: 1, gustT: 1, gustTimer: 0, gustTau: 1, gustB: 1, gustBT: 1, gustBTimer: 0,
    breath: 1, breathT: 1, breathTimer: 0, breathTau: 4,
    wallSw: 1, wallSwT: 1, wallSwTimer: 0, roarF: 1, roarFT: 1, roarFTimer: 0,
    squall: 0, squallIn: 0, squallWind: 0, flash: 0, flashArmed: true, flashYaw: null, flashDist: null,
    under: 0, underIn: 0, underYaw: null, underPrev: 0, underTrend: 0, underPass: 0,
    dome: 0, domeIn: 0, run: 0, sinceParams: 1, steps: 0,
    iceNext: null, water: { dist: 99, yaw: 0, sea: 0, ring: 0, found: [] }, waterNear: 0, lapNext: 0, sloshNext: 0,
    pendingBooms: [], shim: [1, 1, 1, 1], shimT: [1, 1, 1, 1], shimTimer: [0, 0, 0, 0], underDet: 1, underDetT: 1, underDetTimer: 0,
  };

  const now = () => ctx.currentTime;
  const set = (param, value, tau) => param.setTargetAtTime(value, now(), tau);
  // node bookkeeping (stats())
  function mk(fn) { counts.created++; return fn(); }
  function liveAdd(k) { counts.live += k; counts.peakLive = Math.max(counts.peakLive, counts.persistent + counts.live); }

  // ---- scatter: a noise bed that never loops (see the header)
  function scatter(entry, out, o = {}) {
    const seg = o.seg || [3, 9], xf = o.xf || 1.2, rate = o.rate || [0.94, 1.06], r = o.rnd || rnd;
    const S = { next: 0, on: false, cur: 0 };
    S.tick = (on) => {
      const t = now();
      if (!on) { S.on = false; return; }
      if (!S.on) { S.on = true; if (S.next < t) S.next = t; }
      if (S.next - t > 1.5) return;
      const t0 = Math.max(S.next, t + 0.01);
      const len = Math.max(xf + 0.2, lerp(seg[0], seg[1], r()));
      const pr = lerp(rate[0], rate[1], r());
      const need = (len + xf) * pr;
      const src = mk(() => ctx.createBufferSource());
      src.buffer = entry.buf; src.playbackRate.value = pr; src.loop = true;
      const gn = mk(() => ctx.createGain()); gn.gain.value = 0;
      gn.gain.setValueCurveAtTime(FADE_IN, t0, xf);
      gn.gain.setValueCurveAtTime(FADE_OUT, t0 + len, xf);
      src.connect(gn); gn.connect(out);
      src.start(t0, r() * Math.max(0.01, entry.len - need));
      src.stop(t0 + len + xf + 0.02);
      liveAdd(2); S.cur++;
      src.onended = () => { try { gn.disconnect(); } catch { /* gone */ } liveAdd(-2); S.cur--; };
      S.next = t0 + len;
    };
    return S;
  }
  // a one-shot buffer through a gain (and optional lowpass) into `out` (or a pan to `out`), cleaned up at its end
  function shot(buf, out, { gain = 1, rate = 1, lp = 0, pan = null, send = null, sendGain = 0, at = 0 } = {}) {
    const nodes = [];
    const src = mk(() => ctx.createBufferSource()); src.buffer = buf; src.playbackRate.value = rate; nodes.push(src);
    let head = src;
    if (lp) { const f = mk(() => ctx.createBiquadFilter()); f.type = 'lowpass'; f.frequency.value = lp; f.Q.value = 0.5; head.connect(f); head = f; nodes.push(f); }
    const v = mk(() => ctx.createGain()); v.gain.value = gain; head.connect(v); nodes.push(v);
    let tail = v;
    if (pan !== null) { const p = mk(() => ctx.createStereoPanner()); p.pan.value = clamp(pan, -1, 1); v.connect(p); tail = p; nodes.push(p); }
    tail.connect(out);
    if (send) { const s = mk(() => ctx.createGain()); s.gain.value = sendGain; tail.connect(s); s.connect(send); nodes.push(s); }
    liveAdd(nodes.length);
    src.onended = () => { for (const nd of nodes) { try { nd.disconnect(); } catch { /* gone */ } } liveAdd(-nodes.length); };
    src.start(now() + at);
    return src;
  }

  async function makeMaterial() {
    const yieldTask = () => new Promise((r) => setTimeout(r, 0));
    const sr = ctx.sampleRate;
    const jobs = [
      ['pinkS', () => noiseBuffer(ctx, rnd, 16, 'pink', 2, 24000)],    // the wind's body (stereo), the roar
      ['pinkM', () => noiseBuffer(ctx, rnd, 18, 'pink', 1, 24000)],    // the mid bands, the cloak
      ['white', () => noiseBuffer(ctx, rnd, 14, 'white', 1, Math.min(sr, 48000))],   // hiss, grit, shimmer, slide
      ['brown', () => noiseBuffer(ctx, rnd, 20, 'brown', 1, 8000)],    // the wall, the light's low noise, the dome's pressure
      ['ctl', () => ({ flutter: controlBuffer(ctx, rnd, 24, 9), grain: controlBuffer(ctx, rnd, 16, 40) })],
      ['rev', () => reverbBuffer(ctx, rnd, 3.4)],
    ];
    const m = {};
    for (const [k, fn] of jobs) { await yieldTask(); if (disposed) return null; m[k] = fn(); }
    return m;
  }

  function build(m) {
    const node = (fn) => { counts.persistent++; return fn(); };
    const gainN = (v) => node(() => { const n = ctx.createGain(); n.gain.value = v; return n; });
    const filt = (type, f, Q = 0.7) => node(() => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = Q; return n; });
    const panN = (p = 0) => node(() => { const n = ctx.createStereoPanner(); n.pan.value = p; return n; });
    const chain = (...ns) => { for (let i = 0; i < ns.length - 1; i++) ns[i].connect(ns[i + 1]); return ns[ns.length - 1]; };

    // master
    const clip = node(() => ctx.createWaveShaper()); clip.curve = softClipCurve(); clip.oversample = 'none';
    const mute = gainN(muted ? 0 : 1), fade = gainN(0), dc = filt('highpass', 16, 0.6), mix = gainN(MIX.master);
    chain(mix, dc, fade, mute, clip, ctx.destination);
    // buses
    const calm = gainN(1), close = filt('lowpass', 18000, 0.5), outer = gainN(1), domeLp = filt('lowpass', 20000, 0.5), domeV = gainN(1), nearB = gainN(MIX.near);
    chain(calm, close, outer); chain(outer, domeLp, domeV, mix); nearB.connect(mix);
    const rev = node(() => ctx.createConvolver()); rev.normalize = true; rev.buffer = m.rev;
    const revIn = gainN(1); chain(revIn, rev, calm);
    const evRevIn = gainN(1); const evRev = node(() => ctx.createConvolver()); evRev.normalize = true; evRev.buffer = m.rev; chain(evRevIn, evRev, outer);

    const L = {};
    // wind body: stereo pink, lowpassed twice, panned with the wind's side
    L.body = { v: gainN(0), lp: filt('lowpass', 300, 0.5), lp2: filt('lowpass', 390, 0.5), hp: filt('highpass', 40, 0.7), pan: panN() };
    chain(L.body.hp, L.body.lp, L.body.lp2, L.body.v, L.body.pan, calm);
    L.body.s = scatter(m.pinkS, L.body.hp, { seg: [4, 10] });
    // two mid bands, each its own gusts and turbulence (the flutter, through a scatter of its own)
    const mid = (fc) => {
      const o = { v: gainN(0), bp: filt('bandpass', fc, 0.8), pan: panN(), depth: gainN(0) };
      chain(o.bp, o.v, o.pan, calm);
      o.s = scatter(m.pinkM, o.bp);
      o.ds = scatter(m.ctl.flutter, o.depth, { seg: [5, 12], xf: 2 }); o.depth.connect(o.v.gain);
      return o;
    };
    L.midA = mid(600); L.midB = mid(1100);
    // the hiss: high, thin
    L.hiss = { v: gainN(0), hp: filt('highpass', 3000, 0.6), lp: filt('lowpass', 8000, 0.5), pan: panN() };
    chain(L.hiss.hp, L.hiss.lp, L.hiss.v, L.hiss.pan, calm);
    L.hiss.s = scatter(m.white, L.hiss.hp);
    // the wall: a sub-bass pressure (brown under 40 to 55 Hz) and a faint band above it a laptop can play
    L.wall = { v: gainN(0), lp: filt('lowpass', 45, 0.6), lp2: filt('lowpass', 60, 0.5), hp: filt('highpass', 18, 0.7), hiV: gainN(0), hiBp: filt('bandpass', 110, 1.2), pan: panN() };
    chain(L.wall.hp, L.wall.lp, L.wall.lp2, L.wall.v, L.wall.pan, calm);
    chain(L.wall.hiBp, L.wall.hiV, L.wall.pan);
    const wallIn = gainN(1); wallIn.connect(L.wall.hp); wallIn.connect(L.wall.hiBp);
    L.wall.s = scatter(m.brown, wallIn, { seg: [5, 12], xf: 2.5 });
    // the roar (near, and the squall): stereo, wide, its band slowly moving
    L.roar = { v: gainN(0), bp: filt('bandpass', 160, 0.6), lp: filt('lowpass', 500, 0.5) };
    chain(L.roar.bp, L.roar.lp, L.roar.v, outer);
    L.roar.s = scatter(m.pinkS, L.roar.bp, { seg: [4, 9] });
    // squall grit: blown ice, a high band fluttering with the grain
    L.grit = { v: gainN(0), bp: filt('bandpass', 3800, 0.7), depth: gainN(0), pan: panN() };
    chain(L.grit.bp, L.grit.v, L.grit.pan, outer);
    L.grit.s = scatter(m.white, L.grit.bp);
    L.grit.ds = scatter(m.ctl.grain, L.grit.depth, { seg: [3, 7], xf: 1 }); L.grit.depth.connect(L.grit.v.gain);
    // the flash's electrical hiss
    L.elec = { v: gainN(0), hp: filt('highpass', 6500, 0.7), lp: filt('lowpass', 12000, 0.5), depth: gainN(0) };
    chain(L.elec.hp, L.elec.lp, L.elec.v, outer);
    L.elec.s = scatter(m.white, L.elec.hp);
    L.elec.ds = scatter(m.ctl.grain, L.elec.depth, { seg: [3, 7], xf: 1 }); L.elec.depth.connect(L.elec.v.gain);
    // the light under the ice: a low tone of three inharmonic partials gliding together (36, 104, 219 Hz: no fifths, no
    // octaves, none near another, so nothing beats),
    // a wide low noise left and right, and a glassy shimmer on top (narrow bands of noise, 2.3 to 5.8 kHz)
    L.under = { v: gainN(0), lp: filt('lowpass', 260, 0.5), pan: panN(), oscs: [], nV: gainN(0), nLp: filt('lowpass', 90, 0.6), nL: panN(-0.8), nR: panN(0.8), sh: [], shV: gainN(0) };
    chain(L.under.lp, L.under.v, L.under.pan, outer);
    // (partials far apart, each in its own band, so no two beat: a first try with 36 and 49.7 Hz beat at 13.7 Hz, a growl)
    for (const [f, a] of [[36, 1], [103.9, 0.5], [219.4, 0.22]]) {
      const o = node(() => ctx.createOscillator()); o.type = 'sine'; o.frequency.value = f;
      const og = gainN(a * 0.4); chain(o, og, L.under.lp); o.start(now()); L.under.oscs.push([o, f]);
    }
    const unL = gainN(1), unR = gainN(1);
    chain(unL, L.under.nL, L.under.nV); chain(unR, L.under.nR, L.under.nV); chain(L.under.nV, L.under.nLp, L.under.pan);
    L.under.sL = scatter(m.brown, unL, { seg: [4, 9] }); L.under.sR = scatter(m.brown, unR, { seg: [4, 9] });
    const shIn = gainN(1);
    for (const f of [2310, 3170, 4420, 5830]) { const bp = filt('bandpass', f, 28), gv = gainN(0); chain(shIn, bp, gv, L.under.shV); L.under.sh.push(gv); }
    L.under.shV.connect(L.under.pan);
    L.under.shS = scatter(m.white, shIn);
    // water: the laps and sloshes are one-shots into this pan; the open sea's slow swell a bed
    L.water = { pan: panN(), swV: gainN(0), swLp: filt('lowpass', 260, 0.6), swHp: filt('highpass', 50, 0.7) };
    L.water.pan.connect(calm);
    chain(L.water.swHp, L.water.swLp, L.water.swV, L.water.pan);
    L.water.s = scatter(m.brown, L.water.swHp, { seg: [4, 10] });
    // the cloak in the wind (near the ears), and a slide on ice
    L.cloak = { v: gainN(0), bp: filt('bandpass', 700, 0.9), depth: gainN(0) };
    chain(L.cloak.bp, L.cloak.v, nearB);
    L.cloak.s = scatter(m.pinkM, L.cloak.bp);
    L.cloak.ds = scatter(m.ctl.flutter, L.cloak.depth, { seg: [4, 9], xf: 1.5 }); L.cloak.depth.connect(L.cloak.v.gain);
    L.slide = { v: gainN(0), bp: filt('bandpass', 2600, 0.7) };
    chain(L.slide.bp, L.slide.v, nearB);
    L.slide.s = scatter(m.white, L.slide.bp);
    // the dome: a faint high ring from the staff (inharmonic, each partial wandering), a close low pressure
    L.dome = { ring: gainN(0), oscs: [], pV: gainN(0), pLp: filt('lowpass', 70, 0.6) };
    for (const [f, a] of [[2967, 1], [4411, 0.6], [6229, 0.35]]) {
      const o = node(() => ctx.createOscillator()); o.type = 'sine'; o.frequency.value = f;
      const og = gainN(a); chain(o, og, L.dome.ring); o.start(now()); L.dome.oscs.push([o, og, a, f]);
    }
    L.dome.ring.connect(nearB);
    chain(L.dome.pLp, L.dome.pV, nearB);
    L.dome.ps = scatter(m.brown, L.dome.pLp, { seg: [5, 10], xf: 2 });

    const iceBus = gainN(1); iceBus.connect(calm);
    const stepBus = gainN(1); stepBus.connect(nearB);
    g = { m, clip, mute, fade, mix, calm, close, outer, domeLp, domeV, nearB, revIn, evRevIn, L, iceBus, stepBus };
  }

  // ---- slow random processes (JS, seeded): gusts, breathing, the wall's swells, the roar's band --------------
  function walkProc(dt, key, keyT, keyTimer, pick, tauOf) {
    st[keyTimer] -= dt;
    if (st[keyTimer] <= 0) { const [v, hold] = pick(); st[keyT] = v; st[keyTimer] = hold; }
    st[key] += (st[keyT] - st[key]) * (1 - Math.exp(-dt / tauOf()));
  }
  function advance(dt, P) {
    const sq = st.squall;
    // gusts: mostly moderate, sometimes a proper gust that leans on you, sometimes a lull; faster in the squall
    st.gustTimer -= dt;
    if (st.gustTimer <= 0) {
      const r = rnd();
      st.gustT = r < 0.2 ? lerp(1.3, 1.65, rnd()) : r < 0.36 ? lerp(0.5, 0.72, rnd()) : lerp(0.82, 1.12, rnd());
      st.gustTau = st.gustT > st.gust ? lerp(0.7, 1.8, rnd()) : lerp(1.8, 3.8, rnd());
      st.gustTimer = lerp(1.5, 7.5, rnd()) * (1 - 0.5 * sq);
    }
    st.gust += (st.gustT - st.gust) * (1 - Math.exp(-dt / (st.gustTau * (1 - 0.4 * sq)))) ;
    walkProc(dt, 'gustB', 'gustBT', 'gustBTimer', () => [lerp(0.7, 1.3, rnd()), lerp(0.9, 4.5, rnd())], () => 1.2);
    // far's breathing: seconds-long rises and falls of the hiss
    walkProc(dt, 'breath', 'breathT', 'breathTimer', () => { st.breathTau = lerp(2.5, 6, rnd()); return [lerp(0.45, 1.35, rnd()), lerp(4, 14, rnd())]; }, () => st.breathTau);
    // the wall's slow swells (far: the "slow beating", irregular), the roar's moving band
    walkProc(dt, 'wallSw', 'wallSwT', 'wallSwTimer', () => [lerp(0.35, 1.5, rnd()), lerp(3, 11, rnd())], () => 2.8);
    walkProc(dt, 'roarF', 'roarFT', 'roarFTimer', () => [lerp(0.6, 1.6, rnd()), lerp(2.5, 8, rnd())], () => 2.2);
    walkProc(dt, 'underDet', 'underDetT', 'underDetTimer', () => [lerp(0.985, 1.015, rndEv()), lerp(2, 6, rndEv())], () => 2.5);
    for (let k = 0; k < 4; k++) {
      st.shimTimer[k] -= dt;
      if (st.shimTimer[k] <= 0) { st.shimT[k] = Math.pow(rndEv(), 2) * 1.6; st.shimTimer[k] = lerp(0.6, 3.2, rndEv()); }
      st.shim[k] += (st.shimT[k] - st.shim[k]) * (1 - Math.exp(-dt / 0.7));
    }
  }

  // the time's character, mixed by the weights (a change of time blends it)
  function timeParams() {
    const out = {};
    const w = st.w;
    for (const t of TIMES) {
      const T = MIX.time[t];
      for (const k in T) {
        const v = T[k];
        if (Array.isArray(v)) { if (!out[k]) out[k] = v.map(() => 0); for (let i = 0; i < v.length; i++) out[k][i] += v[i] * w[t]; }
        else out[k] = (out[k] || 0) + v * w[t];
      }
    }
    out.strength = TIMES.reduce((s, t) => s + WIND_STRENGTH[t] * w[t], 0);
    // the wall's bearing: the weighted mean direction
    const cx = TIMES.reduce((s, t) => s + Math.cos(WALL_YAW[t]) * w[t], 0), cz = TIMES.reduce((s, t) => s + Math.sin(WALL_YAW[t]) * w[t], 0);
    out.wallYaw = Math.atan2(cz, cx);
    return out;
  }

  function applyParams(first) {
    const tau = first ? 0.05 : 0.15;
    const P = timeParams();
    const L = g.L;
    const sq = st.squall, dome = st.dome;
    const face = Math.cos(st.dirRel), faceN = 0.5 + 0.5 * face, side = Math.sin(st.dirRel);
    // the wind at the ears: the time's own strength (and the squall's on top), its level by the powers in `follow`
    const k = (P.strength + MIX.squall.wind * st.squallWind) / MIX.windRef;
    const kOwn = P.strength / MIX.windRef || 1;
    const gustD = P.gust + 0.5 * sq;
    const gust = 1 + (st.gust - 1) * gustD;
    const expo = 0.85 + 0.3 * st.exposure;
    const lvl = (base, pw) => base * Math.pow(k / kOwn, pw) * expo;
    const bodyL = lvl(P.body, MIX.follow.body) * gust * (0.85 + 0.15 * faceN);
    set(L.body.v.gain, bodyL, tau);
    const bodyF = P.bodyF * (0.85 + 0.3 * Math.min(gust, 1.6)) * (1 + 0.3 * sq);
    set(L.body.lp.frequency, bodyF, tau); set(L.body.lp2.frequency, bodyF * 1.3, tau);
    set(L.body.pan.pan, 0.25 * side, tau);
    for (const [o, f, gB] of [[L.midA, P.midF[0], st.gust], [L.midB, P.midF[1], st.gustB]]) {
      const l = lvl(P.mid, MIX.follow.mid) * (1 + (gB - 1) * gustD) * (0.6 + 0.4 * faceN);
      set(o.v.gain, l, tau); set(o.depth.gain, l * 0.45, tau);
      set(o.bp.frequency, f * (0.85 + 0.25 * Math.min(gB, 1.6)) * (0.9 + 0.2 * faceN), tau);
    }
    set(L.midA.pan.pan, clamp(0.55 * side + 0.1, -1, 1), tau); set(L.midB.pan.pan, clamp(0.45 * side - 0.15, -1, 1), tau);
    const breathe = 1 + (st.breath - 1) * P.breathe;
    const hissL = lvl(P.hiss, MIX.follow.hiss) * breathe * (0.7 + 0.3 * faceN) * (1 - 0.7 * sq);
    set(L.hiss.v.gain, hissL, tau);
    set(L.hiss.hp.frequency, P.hissF[0], tau); set(L.hiss.lp.frequency, P.hissF[1] * (0.8 + 0.2 * faceN), tau);
    set(L.hiss.pan.pan, 0.6 * side, tau);
    // the wall: its pressure swelling irregularly, panned to its bearing (a little duller behind)
    const rel = P.wallYaw - st.yaw, behind = 0.5 - 0.5 * Math.cos(rel);
    set(L.wall.v.gain, P.wallSub * st.wallSw * (1 - 0.5 * sq), 0.4);
    set(L.wall.hiV.gain, P.wallHi * (0.6 + 0.4 * st.wallSw) * (1 - 0.3 * behind), 0.4);
    set(L.wall.lp.frequency, P.wallF * (0.85 + 0.25 * st.wallSw), 0.4);
    set(L.wall.pan.pan, 0.55 * Math.sin(rel), tau);
    // the roar: the time's (near) and the squall's
    const roarL = Math.max(P.roar * (0.7 + 0.3 * st.roarF), MIX.squall.roar * Math.pow(sq, 0.8) * (0.75 + 0.35 * st.gust));
    set(L.roar.v.gain, roarL, 0.3);
    set(L.roar.bp.frequency, lerp(P.roarF, 260, sq) * st.roarF, 0.5);
    set(L.roar.lp.frequency, lerp(420, 900, sq), 0.5);
    // the squall: grit, and the calm world closing in (its top lost)
    const gr = MIX.squall.grit * Math.pow(sq, 1.2) * (0.6 + 0.5 * st.gust);
    set(L.grit.v.gain, gr, tau); set(L.grit.depth.gain, gr * 0.85, tau);
    set(L.grit.bp.frequency, lerp(4200, 3000, sq) * (0.9 + 0.2 * faceN), tau);
    set(L.grit.pan.pan, 0.4 * side, tau);
    set(g.close.frequency, lerp(18000, MIX.squall.close, Math.pow(sq, 0.6)), 0.4);
    // the flash's hiss, while the light is up
    const el = MIX.flash.hiss * st.flash;
    set(L.elec.v.gain, el, 0.08); set(L.elec.depth.gain, el * 0.9, 0.08);
    // the light under the ice: rising it is a little brighter and higher, going away lower and darker
    const u = st.under, trend = st.underTrend;
    const pitch = (1 + 0.035 * clamp(trend) - 0.07 * clamp(-trend)) * st.underDet;
    for (const [o, f] of L.under.oscs) set(o.frequency, f * pitch, 0.6);
    set(L.under.v.gain, MIX.under.tone * Math.pow(u, 1.3), 0.4);
    set(L.under.nV.gain, MIX.under.noise * Math.pow(u, 1.1), 0.4);
    set(L.under.lp.frequency, 120 + 180 * u * (1 + 0.4 * clamp(trend)), 0.5);
    set(g.calm.gain, lerp(1, MIX.under.duck, Math.pow(u, 1.5)) * bedGain, 0.6);
    set(L.under.nLp.frequency, 60 + 60 * u, 0.5);
    set(L.under.shV.gain, MIX.under.shimmer * Math.pow(u, 1.5) * (1 + 0.6 * clamp(trend)), 0.4);
    for (let i = 0; i < 4; i++) set(L.under.sh[i].gain, st.shim[i], 0.3);
    const upan = st.underYaw !== null ? 0.7 * Math.sin(st.underYaw - st.yaw) : lerp(-0.6, 0.6, st.underPass);
    set(L.under.pan.pan, upan, 0.8);
    // water: near open water, a slow swell at the sea's edge (the laps and sloshes are one-shots)
    const wn = st.waterNear;
    set(L.water.swV.gain, MIX.water.swell * wn * st.water.sea * (0.7 + 0.3 * P.strength), 0.5);
    set(L.water.pan.pan, 0.7 * Math.sin(st.water.yaw - st.yaw), 0.3);
    // the walker: the cloak in the wind; a slide
    const cl = MIX.cloak * P.cloak * Math.pow(k, 1.3) * (0.6 + 0.6 * clamp(st.speed / 3)) * (0.8 + 0.4 * st.gust) * (1 - 0.85 * dome);
    set(L.cloak.v.gain, cl, tau); set(L.cloak.depth.gain, cl * 0.6, tau);
    set(L.cloak.bp.frequency, 550 + 450 * Math.min(k, 1.6) + 200 * clamp(st.speed / 3), tau);
    // (the ride: a blade's hiss, higher and harder with speed)
    set(L.slide.v.gain, 0.08 * st.sliding * (1 + 0.6 * clamp((st.speed - 5) / 12)), 0.1);
    if (st.speed > 5) set(L.slide.bp.frequency, 2000 + 1700 * clamp((st.speed - 5) / 12), 0.15); else set(L.slide.bp.frequency, 2600, 0.3);
    // the dome: the outer world as if a door closed (fast down, slower back), the staff's ring, a close pressure
    const dT = st.domeIn > st.dome ? 0.25 : 0.6;
    set(g.domeV.gain, lerp(1, MIX.dome.duck, dome), dT);
    set(g.domeLp.frequency, lerp(20000, MIX.dome.lp, Math.pow(dome, 0.5)), dT);
    set(L.dome.ring.gain, MIX.dome.ring * dome, 0.8);
    for (let i = 0; i < L.dome.oscs.length; i++) {
      const [o, og, a, f] = L.dome.oscs[i];
      set(og.gain, a * (0.4 + 0.6 * st.shim[(i + 1) % 4] / 1.6), 0.6);
      set(o.frequency, f * (1 + 0.004 * (st.shim[(i + 2) % 4] - 0.8)), 1.5);   // each partial wanders a few hertz: no held tone
    }
    set(L.dome.pV.gain, MIX.dome.press * dome, 0.5);
    st.P = P;
  }

  // ---- the ice's voices: seeded, sparse, placed out on the plain --------------------------------------------
  function scheduleIce(P, first) {
    const gap = P.iceGap;
    st.iceNext = st.t + (first ? lerp(4, gap[0] * 0.8, rndIce()) : lerp(gap[0], gap[1], Math.pow(rndIce(), 1.3)));
  }
  function iceVoice(P, kindArg) {
    const r = rndIce(), mixP = P.iceMix, tot = mixP[0] + mixP[1];
    const kind = kindArg || (r * tot < mixP[0] ? 'groan' : 'crack');
    const dist = lerp(P.iceDist[0], P.iceDist[1], Math.pow(rndIce(), 0.8));
    const bearing = rndIce() * TAU;
    return playIce(kind, dist, bearing);
  }
  function playIce(kind, dist, bearing) {
    if (kind !== 'groan' && kind !== 'crack') return null;   // the ice has two voices (the high ping was taken out)
    const A = MIX.ice[kind] * clamp(Math.pow(300 / dist, 0.6), 0.15, 1) * (1 - 0.8 * st.squall);
    const buf = kind === 'groan' ? groanBuffer(ctx, rndIce) : crackBuffer(ctx, rndIce, dist);
    const lp = kind === 'groan' ? 600 : 600 + 11000 * Math.exp(-dist / 1400);
    const pan = 0.85 * Math.sin(bearing - st.yaw);
    const send = MIX.ice.rev * clamp(0.35 + dist / 3000, 0.35, 1.2);
    shot(buf, g.iceBus, { gain: A, lp, pan, send: g.revIn, sendGain: send });
    const v = { kind, t: +st.t.toFixed(2), dist: Math.round(dist), bearing: +bearing.toFixed(2), gain: +A.toFixed(3) };
    iceLog.push(v); if (iceLog.length > 50) iceLog.shift();
    return v;
  }

  // ---- water: where it is (the world's own `water` query, a ring of probes), and its laps -------------------
  const RADII = [1.5, 3.5, 7, 13];
  function probeWater() {
    if (!world || typeof world.water !== 'function' || st.x === null) { st.waterNear = 0; return; }
    const W = st.water, r = RADII[W.ring];
    if (W.ring === 0) W.found = [];
    if (world.water(st.x, st.z)) W.found.push([0, 0]);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * TAU;
      if (world.water(st.x + r * Math.cos(a), st.z + r * Math.sin(a))) W.found.push([r, a]);
    }
    W.ring = (W.ring + 1) % RADII.length;
    if (W.ring === 0) {
      if (W.found.length) {
        let best = W.found[0];
        for (const f of W.found) if (f[0] < best[0]) best = f;
        let cx = 0, cz = 0;
        for (const f of W.found) if (f[0] <= best[0] + 2) { cx += Math.cos(f[1]); cz += Math.sin(f[1]); }
        W.dist = best[0]; W.yaw = Math.atan2(cz, cx);
        const sx = st.x + Math.max(best[0], 3) * Math.cos(W.yaw), sz = st.z + Math.max(best[0], 3) * Math.sin(W.yaw);
        // (the openness is exactly 0 in the pack, so any at all is the open sea's margin: the floes there go at about 0.07)
        W.sea = typeof world.openness === 'function' ? smooth(0.005, 0.06, world.openness(sx, sz)) : 0;
      } else { W.dist = 99; W.sea = 0; }
    }
  }
  function water(dt, P) {
    st.waterNear += ((W2near(st.water.dist)) - st.waterNear) * (1 - Math.exp(-dt / 0.8));
    const wn = st.waterNear * (1 - 0.7 * st.dome);
    if (wn < 0.02) return;
    const slack = P.lap * (1 + st.water.sea * 0.6);
    if (st.t >= st.lapNext) {
      shot(lapBuffer(ctx, rndWater), g.L.water.pan, { gain: MIX.water.lap * wn * lerp(0.5, 1.1, rndWater()) * Math.min(slack, 1.3), rate: lerp(0.85, 1.1, rndWater()) });
      st.lapNext = st.t + lerp(0.9, 3.8, Math.pow(rndWater(), 0.8)) / Math.max(0.5, slack);
    }
    if (st.t >= st.sloshNext) {
      if (wn > 0.35) shot(sloshBuffer(ctx, rndWater), g.L.water.pan, { gain: MIX.water.slosh * wn * lerp(0.5, 1, rndWater()), send: g.revIn, sendGain: 0.15 });
      st.sloshNext = st.t + lerp(2.5, 11, rndWater());
    }
  }
  const W2near = (d) => 1 - smooth(1.5, 14, d);

  // ---- the flash's boom: heard some seconds after the light ---------------------------------------------
  function flashes() {
    if (st.flash > 0.15 && st.flashArmed) {
      st.flashArmed = false;
      const d = st.flashDist ? st.flashDist / 343 : lerp(MIX.flash.delay[0], MIX.flash.delay[1], rndEv());
      st.pendingBooms.push({ at: st.t + d, yaw: st.flashYaw, dist: st.flashDist || d * 343 });
    } else if (st.flash < 0.05) st.flashArmed = true;
    for (const b of st.pendingBooms) if (!b.done && st.t >= b.at) {
      b.done = true;
      const pan = b.yaw !== null ? 0.6 * Math.sin(b.yaw - st.yaw) : lerp(-0.3, 0.3, rndEv());
      const A = MIX.flash.boom * clamp(Math.pow(2500 / Math.max(b.dist, 500), 0.5), 0.5, 1.3);
      shot(boomBuffer(ctx, rndEv), g.outer, { gain: A, pan, send: g.evRevIn, sendGain: 0.25 });
    }
    st.pendingBooms = st.pendingBooms.filter((b) => !b.done);
  }

  // ---- visibility (as the Dust Sea) --------------------------------------------------------------------------
  function onVisibility() {
    if (!ctx || dead || external) return;
    hidden = document.hidden;
    if (hidden) {
      if (g) { g.fade.gain.cancelScheduledValues(now()); set(g.fade.gain, 0, 0.03); }
      setTimeout(() => { if (hidden && ctx && ctx.state === 'running') ctx.suspend().catch(() => {}); }, 250);
    } else {
      const p = ctx.state === 'running' ? Promise.resolve() : ctx.resume();
      p.then(() => { if (!hidden && g && ctx && ctx.state === 'running') { g.fade.gain.cancelScheduledValues(now()); set(g.fade.gain, 1, 0.25); } }).catch(() => {});
    }
  }

  function fail() {
    dead = true;
    if (ctx && !external) { try { ctx.close().catch(() => {}); } catch { /* closed */ } }
    g = null;
  }

  function start() {
    if (dead || disposed) return Promise.resolve(false);
    try {
      if (!ctx) {
        if (external) ctx = external;
        else {
          const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
          if (!AC) { dead = true; return Promise.resolve(false); }
          ctx = new AC();
          if (typeof document !== 'undefined') { visHandler = onVisibility; document.addEventListener('visibilitychange', visHandler); hidden = document.hidden; }
        }
        // resume() inside the gesture, before any other work
        const resumed = external || ctx.state === 'running' || hidden ? Promise.resolve() : ctx.resume();
        ready = makeMaterial().then((m) => {
          if (!m || disposed) return false;
          build(m);
          applyParams(true);
          g.fade.gain.setValueAtTime(0, now());
          g.fade.gain.setTargetAtTime(hidden ? 0 : 1, now() + 0.02, 0.8);   // a slow fade in: no onset
          return true;
        }).catch(() => { fail(); return false; });
        return Promise.all([ready, resumed.catch(() => {})]).then(([ok]) => !!ok && !dead && (!!external || ctx.state === 'running'));
      }
      if (external) return ready;
      const again = ctx.state === 'running' || hidden || ctx.state === 'closed' ? Promise.resolve() : ctx.resume();
      return Promise.all([ready, again.catch(() => {})]).then(([ok]) => !!ok && !dead && ctx.state === 'running');
    } catch { fail(); return Promise.resolve(false); }
  }

  const fin = (v) => Number.isFinite(v);
  function update(state) {
    if (!state) return;
    const dt = clamp(Number(state.dt) || 0, 0, 0.25);
    st.t += dt;
    if (fin(state.windDirRel)) st.dirRel = state.windDirRel;
    if (fin(state.exposure)) st.exposure = clamp(state.exposure);
    if (fin(state.walkerSpeed)) st.speed = Math.max(0, state.walkerSpeed);
    if (fin(state.sliding)) st.sliding = clamp(state.sliding);
    if (fin(state.listenerYaw)) st.yaw = state.listenerYaw;
    if (fin(state.x) && fin(state.z)) { st.x = state.x; st.z = state.z; }
    if (state.view) st.view = state.view;
    // the time: its weights, blended as the picture blends (the engine's timeF), then eased
    if (state.timeName && MIX.time[state.timeName]) {
      const wIn = { far: 0, near: 0, after: 0 };
      const f = fin(state.timeF) ? clamp(state.timeF) : 0;
      // (light1) the light's own weights of the three times, where the world gives them (a change of light is the world's)
      if (state.timeW && TIMES.every((t) => fin(state.timeW[t]))) for (const t of TIMES) wIn[t] = clamp(state.timeW[t]);
      else if (state.timeTo && MIX.time[state.timeTo] && state.timeTo !== state.timeName) { wIn[state.timeName] += 1 - f; wIn[state.timeTo] += f; }
      else wIn[state.timeName] = 1;
      st.wIn = wIn;
    }
    for (const t of TIMES) st.w[t] += (st.wIn[t] - st.w[t]) * (1 - Math.exp(-dt / 0.8));
    // the events (eased; none of them may jump)
    if (fin(state.squall)) st.squallIn = clamp(state.squall); else st.squallIn = 0;
    st.squall += (st.squallIn - st.squall) * (1 - Math.exp(-dt / 0.8));
    st.squallWind += ((fin(state.squallWind) ? clamp(state.squallWind) : 0) - st.squallWind) * (1 - Math.exp(-dt / 0.8));
    st.flash = fin(state.flash) ? clamp(state.flash) : 0;
    st.flashYaw = fin(state.flashYaw) ? state.flashYaw : null;
    st.flashDist = fin(state.flashDist) ? Math.max(0, state.flashDist) : null;
    st.underIn = fin(state.under) ? clamp(state.under) : 0;
    st.under += (st.underIn - st.under) * (1 - Math.exp(-dt / 0.6));
    st.underYaw = fin(state.underYaw) ? state.underYaw : null;
    const dU = (st.under - st.underPrev) / Math.max(dt, 1e-3); st.underPrev = st.under;
    st.underTrend += (clamp(dU * 6, -1, 1) - st.underTrend) * (1 - Math.exp(-dt / 1.5));
    if (st.under > 0.02) st.underPass = Math.min(1, st.underPass + dt / 14); else if (st.under < 0.005) st.underPass = 0;
    st.domeIn = fin(state.dome) ? clamp(state.dome) : 0;
    st.dome += (st.domeIn - st.dome) * (1 - Math.exp(-dt / (st.domeIn > st.dome ? 0.15 : 0.5)));
    const runT = smooth(2.2, 3.6, st.speed);
    st.run += (runT - st.run) * (1 - Math.exp(-dt / 0.3));
    advance(dt);

    if (!ctx || !g || dead || disposed) return;
    if (!external && (ctx.state !== 'running' || hidden)) return;
    try {
      const P = st.P || timeParams();
      // the beds: each scatter keeps a segment ahead while its layer is heard (a silent layer schedules nothing)
      const L = g.L;
      const on = (v) => v > 1e-4;
      L.body.s.tick(true); L.midA.s.tick(true); L.midA.ds.tick(true); L.midB.s.tick(true); L.midB.ds.tick(true); L.hiss.s.tick(true);
      L.wall.s.tick(true);
      L.roar.s.tick(on(P.roar) || on(st.squall));
      L.grit.s.tick(on(st.squall)); L.grit.ds.tick(on(st.squall));
      L.elec.s.tick(st.flash > 0.001); L.elec.ds.tick(st.flash > 0.001);
      L.under.sL.tick(on(st.under)); L.under.sR.tick(on(st.under)); L.under.shS.tick(on(st.under));
      L.water.s.tick(st.waterNear * st.water.sea > 0.01);
      L.cloak.s.tick(true); L.cloak.ds.tick(true);
      L.slide.s.tick(st.sliding > 0.01);
      L.dome.ps.tick(on(st.dome));
      // the ice
      if (st.iceNext === null) { scheduleIce(P, true); if (opts.ice === false) st.iceNext = Infinity; }
      if (st.t >= st.iceNext) { if (st.dome < 0.5) iceVoice(P); scheduleIce(P, false); }
      // water
      probeWater();
      water(dt, P);
      flashes();
      st.sinceParams += dt;
      if (st.sinceParams < 0.03) return;   // about 30 parameter updates a second
      st.sinceParams = 0;
      applyParams(false);
    } catch { /* never throw into the render loop */ }
  }

  const alive = () => ctx && g && !dead && !disposed && (external || (ctx.state === 'running' && !hidden));
  function step(strength, e) {
    if (!alive()) return;
    try {
      const s = clamp(Number(strength) || 0);
      if (s <= 0.01) return;
      const x = e && fin(e.x) ? e.x : st.x, z = e && fin(e.z) ? e.z : st.z;
      const bare = x === null ? 0 : bareAt(x, z);
      const onIce = rndStep() < bare;
      const run = st.run;
      const S = MIX.steps;
      const quiet = 1 - 0.6 * st.squall;
      const buf = onIce ? iceStep(ctx, rndStep, s, run) : snowStep(ctx, rndStep, s, run);
      shot(buf, g.stepBus, { gain: (onIce ? S.ice : S.snow) * Math.pow(s, 1.2) * lerp(0.8, 1.1, rndStep()) * quiet, rate: lerp(0.92, 1.1, rndStep()), pan: (st.steps % 2 ? 1 : -1) * lerp(0.03, 0.1, rndStep()) });
      st.steps++;
      // the staff's foot every other step (third person: the Pilgrim plants it), a little after the foot
      if (st.view === 'third' && st.steps % 2 === 0) {
        shot(staffBuffer(ctx, rndStep, onIce), g.stepBus, { gain: (onIce ? S.staffIce : S.staffSnow) * lerp(0.75, 1.05, rndStep()) * quiet, rate: lerp(0.95, 1.05, rndStep()), pan: 0.12, at: lerp(0.02, 0.06, rndStep()) });
        if (rndStep() < S.chance * (1 + 2 * run)) shot(creakBuffer(ctx, rndStep), g.stepBus, { gain: S.creak, pan: -0.1, at: lerp(0.08, 0.2, rndStep()) });
      }
    } catch { /* silent */ }
  }
  function land(strength) {
    if (!alive()) return;
    try {
      const s = clamp(Number(strength) || 0);
      const bare = st.x === null ? 0 : bareAt(st.x, st.z);
      const buf = bare > 0.5 ? iceStep(ctx, rndStep, 1, 0) : snowStep(ctx, rndStep, 1, 0);
      shot(buf, g.stepBus, { gain: 0.35 * (0.4 + 0.6 * s), rate: lerp(0.7, 0.8, rndStep()), lp: 1400 });
    } catch { /* silent */ }
  }
  // the staff strike (standing): the staff thumped down; on ice its ring is heard
  function strike() {
    if (!alive()) return;
    try {
      const bare = st.x === null ? 0 : bareAt(st.x, st.z);
      const onIce = bare > 0.5;
      shot(staffBuffer(ctx, rndStep, onIce), g.stepBus, { gain: (onIce ? MIX.steps.staffIce : MIX.steps.staffSnow) * 1.6, rate: 0.9 });
      shot(onIce ? iceStep(ctx, rndStep, 0.8, 0) : snowStep(ctx, rndStep, 0.8, 0), g.stepBus, { gain: 0.15, rate: 0.8, lp: 1600 });
    } catch { /* silent */ }
  }

  // the lantern takes a light (engine lights.js; k 0..1, how full it is): a breath through frost over a low swell that
  // deepens as it fills. No bell, no tune
  function gather(k = 0) {
    if (!alive()) return;
    try {
      const t0 = now(), r = rndStep(), q = clamp(k);
      const src = ctx.createBufferSource(); src.buffer = gatherNoise(); src.loop = true;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 2.2;
      bp.frequency.setValueAtTime(700 + 200 * r, t0); bp.frequency.exponentialRampToValueAtTime(2300 + 600 * r, t0 + 0.26);
      const v = ctx.createGain(); v.gain.setValueAtTime(0.0001, t0); v.gain.exponentialRampToValueAtTime(0.06, t0 + 0.24); v.gain.setTargetAtTime(0.0001, t0 + 0.25, 0.06);
      src.connect(bp); bp.connect(v); v.connect(g.stepBus); src.start(t0, r); src.stop(t0 + 0.8);
      const o = ctx.createOscillator(), og = ctx.createGain(); o.type = 'sine';
      o.frequency.setValueAtTime(66 - 20 * q + 4 * r, t0); o.frequency.linearRampToValueAtTime(55 - 18 * q, t0 + 1.0);
      og.gain.setValueAtTime(0.0001, t0); og.gain.exponentialRampToValueAtTime(0.1 + 0.1 * q, t0 + 0.22); og.gain.setTargetAtTime(0.0001, t0 + 0.26, 0.24);
      o.connect(og); og.connect(g.stepBus); o.start(t0); o.stop(t0 + 1.8);
      o.onended = () => { try { v.disconnect(); og.disconnect(); } catch { /* gone */ } };
    } catch { /* silent */ }
  }
  let gatherBuf = null;
  function gatherNoise() {
    if (gatherBuf) return gatherBuf;
    gatherBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const d = gatherBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = rndStep() * 2 - 1;
    return gatherBuf;
  }

  function setMuted(m) {
    muted = !!m;
    if (!ctx || !g || dead) return;
    try { g.mute.gain.cancelScheduledValues(now()); set(g.mute.gain, muted ? 0 : 1, muted ? 0.06 : 0.25); } catch { /* silent */ }
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    if (visHandler && typeof document !== 'undefined') document.removeEventListener('visibilitychange', visHandler);
    if (!ctx || !g) { dead = true; if (ctx && !external && ctx.state !== 'closed') ctx.close().catch(() => {}); return; }
    const c = ctx, graph = g;
    try { graph.fade.gain.cancelScheduledValues(c.currentTime); graph.fade.gain.setTargetAtTime(0, c.currentTime, 0.03); } catch { /* silent */ }
    const finish = () => {
      for (const [o] of graph.L.under.oscs) { try { o.stop(); } catch { /* not started */ } }
      for (const [o] of graph.L.dome.oscs) { try { o.stop(); } catch { /* not started */ } }
      try { graph.clip.disconnect(); } catch { /* gone */ }
      if (!external && c.state !== 'closed') c.close().catch(() => {});
    };
    if (external || c.state !== 'running') finish(); else setTimeout(finish, 200);
    dead = true;
  }

  // (scripts) node counts, and the ice's voices on demand for the test page
  function stats() { return { ...counts, ice: iceLog.slice(), state: ctx ? ctx.state : 'none', water: { ...st.water, near: st.waterNear }, w: { ...st.w } }; }
  function test(kind, dist = 600, bearing = 0) { if (!alive()) return null; return playIce(kind, dist, bearing); }

  return { start, update, step, land, strike, gather, setMuted, dispose, stats, test };
}
