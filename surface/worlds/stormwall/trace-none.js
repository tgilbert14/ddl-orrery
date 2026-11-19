// Stormwall walk: no trace yet (the playbook's step 4: what the walker leaves behind on ice). The
// engine's trace contract, with nothing in it: stamps are dropped, nothing is drawn.
export const TRACE = { healMul: 1, N: 1, size: 1 };
export function createTrace() {
  return {
    hook: null, passes: 0, queued: 0, centre: [0, 0],
    stamp() {}, update() { return false; }, clear() {}, target() { return null; }, scarDisp: null,
  };
}
