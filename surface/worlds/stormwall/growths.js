// Stormwall walk: the growths (rimed mineral towers) and the tabular bergs, as geometry built in world
// space on the CPU. Copied unchanged from the look test (surface/stormwall-look/main.js, round nine:
// spireInto, bergInto, growthGeometry), which keeps its own copy as the approved record.

import { ICE, DEG } from './params.js';
import { vnoise } from './height.js';

const WIND = [Math.cos(ICE.windDeg * DEG), Math.sin(ICE.windDeg * DEG)];
// (round eight) one fractured mass, not tiers on a pole: a continuous column whose section (two or three
// lobes, turning slowly with height) swells and narrows in long irregular bulges, bending as it rises; flat
// spalled faces cut into it (planes that clip the section over long stretches of height), irregular
// vertical cracks bite deep into it and wander, and the top is broken off along a tilted, jagged plane.
// No ledges between segments. Mostly sheathed in rime (the shader); the mineral shows on the lee
export function spireInto(out, r, base, H, R0, seamOn) {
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
export function bergInto(out, r, base, R, H) {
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
export function growthGeometry(THREE, out) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(out.pos), 3));
  g.setAttribute('aBud', new THREE.BufferAttribute(new Float32Array(out.dat), 4));
  g.setIndex(new THREE.BufferAttribute(out.pos.length / 3 > 65535 ? new Uint32Array(out.idx) : new Uint16Array(out.idx), 1));
  g.computeVertexNormals();
  return g;
}

