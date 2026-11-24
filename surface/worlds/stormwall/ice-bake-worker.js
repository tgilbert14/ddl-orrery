// Stormwall: one band of the ice bake (or, near1, of the walk's snow tile), off the main thread (see ice-bake.js)
import { iceRows, snowWalkRows } from './ice-bake.js';
self.onmessage = (e) => {
  const r = e.data.kind === 'snowW' ? snowWalkRows(e.data.y0, e.data.y1) : iceRows(e.data.y0, e.data.y1, !!e.data.walk);
  self.postMessage(r, Object.values(r).map((a) => a.buffer));
};
