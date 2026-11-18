// Stormwall: one band of the rock bake, off the main thread (see stone-bake.js)
import { rockRows } from './stone-bake.js';
self.onmessage = (e) => {
  const { H, T } = rockRows(e.data.y0, e.data.y1);
  self.postMessage({ H, T }, [H.buffer, T.buffer]);
};
