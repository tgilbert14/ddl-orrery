// Stormwall walk: the ridges' own fine mesh, laid off the main thread (scene.js asks for it every few
// metres walked). The look test's buildRidgeMesh (stormwall-look/main.js, round seven) over the full
// ring of azimuths: a polar lattice about the origin (cells k r across, kr k r along the ray, spokes
// every k radians, so neighbouring tiles share their vertices exactly), laid only in the tiles of
// tile x tile cells that a pressure ridge's plates reach. Positions are relative to the origin.
// in: { id, origin: [x, z], r0, r1 }   out: { id, origin, pos (Float32Array), idx (Uint32Array), tiles, tested, range, ms }
import { ICE, RIDGE_MESH } from './params.js';
import { edgeAt, ridgeClear } from './height.js';

const RIDGE_REACH = ICE.ridgeH[1] * 1.7 * ICE.ridgeW + 0.6 + 0.2;   // (round eight: ridgeGrow, up to 1.7)

function lay(eye, r0, r1) {
  const { k, kr, tile: T } = RIDGE_MESH;
  const nR = Math.ceil(Math.log(r1 / r0) / Math.log(1 + k * kr));
  const ringR = (i) => r0 * Math.pow(1 + k * kr, i);
  const nS = Math.round((2 * Math.PI) / k);       // spokes round the full ring
  const ka = (2 * Math.PI) / nS;                   // (the spoke step, a whole number of them round)
  const pos = [], idx = [];
  let tiles = 0, tested = 0, rMin = Infinity, rMax = 0;
  const at = (i, j) => { const r = ringR(i), a = j * ka; return [eye[0] + r * Math.cos(a), eye[1] + r * Math.sin(a)]; };
  for (let ti = 0; ti < nR; ti += T) {
    for (let tj = 0; tj < nS; tj += T) {
      const iE = Math.min(ti + T, nR), jE = Math.min(tj + T, nS);
      const [cx, cz] = at((ti + iE) / 2, (tj + jE) / 2);
      const rad = 0.75 * ringR(iE) * ka * T * Math.max(kr, 1);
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
        for (let j = tj; j <= jE; j++) pos.push(r * Math.cos(j * ka), 0, r * Math.sin(j * ka));
      }
      for (let i = 0; i < iE - ti; i++) for (let j = 0; j < jE - tj; j++) {
        const a = v0 + i * nj + j, b = a + nj;
        idx.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
  }
  return { pos: new Float32Array(pos), idx: new Uint32Array(idx), tiles, tested, range: tiles ? [rMin, rMax] : [0, 0] };
}

self.onmessage = (e) => {
  const { id, origin, r0, r1 } = e.data;
  const t0 = performance.now();
  const m = lay(origin, r0, r1);
  m.ms = Math.round(performance.now() - t0);
  self.postMessage({ id, origin, ...m }, [m.pos.buffer, m.idx.buffer]);
};
