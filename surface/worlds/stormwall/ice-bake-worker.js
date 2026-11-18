// Stormwall: one band of the ice bake, off the main thread (see ice-bake.js)
import { iceRows } from './ice-bake.js';
self.onmessage = (e) => {
  const r = iceRows(e.data.y0, e.data.y1);
  self.postMessage(r, Object.values(r).map((a) => a.buffer));
};
