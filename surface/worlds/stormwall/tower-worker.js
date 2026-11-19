// Stormwall walk: the towers further out, streamed by kilometre cell, built off the main thread
// (scene.js asks again when the eye has gone far from where the last set was built). None within
// `from` m of the world's origin (each time's own towers stand there), all within `reach` m of the eye.
// in: { id, eye: [x, z], cell, p, from, reach }   out: { id, eye, count, pos, normal, dat, idx }
import { ground, hash2 } from './height.js';
import { spireInto } from './growths.js';

function rng(seed) {   // (placements.js rng: the look test's stream)
  let a = (seed * 2654435761) >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const towerSeed = (ci, cj) => (hash2(ci * 7 + 11, cj * 13 - 5) * 4294967296) >>> 0;

self.onmessage = (e) => {
  const { id, eye: [ex, ez], cell: C, p, from, reach } = e.data;
  const out = { pos: [], dat: [], idx: [] };
  const c0 = [Math.floor(ex / C), Math.floor(ez / C)], n = Math.ceil(reach / C) + 1;
  let count = 0;
  for (let cj = c0[1] - n; cj <= c0[1] + n; cj++) for (let ci = c0[0] - n; ci <= c0[0] + n; ci++) {
    if (hash2(ci + 401, cj - 233) > p) continue;
    const x = (ci + 0.2 + 0.6 * hash2(ci - 19, cj + 7)) * C, z = (cj + 0.2 + 0.6 * hash2(ci + 3, cj - 77)) * C;
    if (Math.hypot(x, z) < from || Math.hypot(x - ex, z - ez) > reach) continue;
    const g = ground(x, z);
    if (g[0] < 0.05) continue;   // (not on open water)
    const r = rng(towerSeed(ci, cj));
    const H = 30 + 40 * r();
    spireInto(out, r, [x, Math.max(g[0], 0.2) - 0.06 * H - 0.5, z], H * 1.06, H * (0.15 + 0.07 * r()), false);
    count++;
  }
  const pos = new Float32Array(out.pos), dat = new Float32Array(out.dat), idx = new Uint32Array(out.idx);
  // vertex normals, area-weighted (as three's computeVertexNormals)
  const normal = new Float32Array(pos.length);
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
    const ux = pos[c] - pos[b], uy = pos[c + 1] - pos[b + 1], uz = pos[c + 2] - pos[b + 2];
    const vx = pos[a] - pos[b], vy = pos[a + 1] - pos[b + 1], vz = pos[a + 2] - pos[b + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const k of [a, b, c]) { normal[k] += nx; normal[k + 1] += ny; normal[k + 2] += nz; }
  }
  for (let k = 0; k < normal.length; k += 3) { const l = Math.hypot(normal[k], normal[k + 1], normal[k + 2]) || 1; normal[k] /= l; normal[k + 1] /= l; normal[k + 2] /= l; }
  self.postMessage({ id, eye: [ex, ez], count, pos, normal, dat, idx }, [pos.buffer, normal.buffer, dat.buffer, idx.buffer]);
};
