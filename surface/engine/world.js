// The world the engine is running on. start(world) in main.js sets these once, before any engine
// module samples the ground; the modules import them as live bindings (walker.js, follow.js,
// pilgrim.js, figure.js), so there is one world per page and no engine module names a world.
//
// A world is a module (surface/worlds/<slug>/world.js) that exports:
//   name, slug          the world's name as the readout prints it, and the hub's slug
//   height(x, z)        the ground's height in metres (plain JavaScript, the same formula the GPU uses)
//   heightD(x, z)       [height, d/dx, d/dz]
//   findCrest()         a standing point: { x, z } on a crest near the origin
//   WIND                [x, z] unit vector the wind blows toward
//   params              { G, SH, SHMAP, SKY, CAM, GRID, ... }: the figure reads G.windDeg, the
//                       Pilgrim's own shadow march reads SH, the engine reads CAM, GRID, SHMAP, SKY
//   times               { TIME_NAMES, timeValues(name), applyBlend(set, a, b, f, groundY), SUN_OVERRIDE }
//   starts()            { top, third, first, figure }: where a walk starts in each view
//   graphics()          async: { createMaterials, trace, pour, puffs, air, events } (see main.js
//                       buildGraphics for what each must provide; pour and air may be null).
//                       events: [def, ...], the things that happen to you, each in its own
//                       worlds/<slug>/<event>.js; the def and Event contract is the header of
//                       engine/events.js (a single `event: def` is taken as one named 'storm')
//   sound()             async: the sound module, or a rejection when the world has none
// Optional (a world without them is run as the Dust Sea is):
//   figure              false: no figure yet (first person only; the Pilgrim is not made, V does nothing)
//   blocked(x, z)       true where the walker may not stand (Stormwall: open water); walker.js stops
//                       the walker at its edge (sliding along it where it can)
//   times.DEFAULT_TIME  the time a walk starts in (else 'dusk')
//   walker              { ...some of walker.js WALK }: this world's walker limits (Stormwall: ice, not
//                       sand), laid over WALK by main.js before the walker is made
//   graphics().createScene(ctx)  the world lays its own ground and what follows the walker (no clipmap);
//                       ctx { THREE, renderer, scene, sky, camera, mats, isGPU, reduced, testMode, url };
//                       returns { update(dt, camera) (every frame, before the render), info?(), dispose?() }
//   surface(x, z)       what the follow camera must stay above (Stormwall: the ice or the water's
//                       surface, whichever is higher); else height
//   follow              { ...some of follow.js FOLLOW }: this world's camera boom, laid over FOLLOW
//   lamp                { <time>: { pool, body, glow } }: the lantern in this world's times, laid over
//                       figure.js LAMP (whose names are the Dust Sea's)
//   wind(timeName, w, t)  the wind the figure feels: given the engine's { dir, strength, gust, sound },
//                       returns it as this world blows (per time); else the Dust Sea's from the walker
//   water(x, z)         true over open water (Stormwall's leads and sea): the follow camera keeps its boom's end
//                       over dry ground (follow.js FOLLOW.dry*: the boom shortens, then swings, eased); else none
//   ride                { ...some of ride.js RIDE }: how this world is ridden (Stormwall: skated), laid over RIDE
//   lights              { calls: '<event>', ...some of lights.js LIGHTS }: the lights to follow, their colours and
//                       spacing, and the event a full lantern calls (that event's def needs `call`); none without it
//   hintFirst           { desk, touch }: the controls line for view=first (else the Dust Sea's words)
//   hemPlane(x, z, heading)  [y, rise forward, rise right]: the plane the figure's hem is laid on, at the
//                       figure's centre (Stormwall: fitted to the ground under the hem, which on broken ice
//                       is not the slope at the centre); else height and heightD there
//   createMaterials may return figureFinish(col): the figure's tone map and encoding in this world's
//                       own curve (else the engine's ACES); figureLight { cloth(c), rigid(c) }: this world's
//                       own light on the figure (pilgrim.js createPilgrim light); and uniforms holding uSun1Dir/Col/Sky,
//                       uSun2*, uAmbSky, uAmbGround, uHorizon, uFill, uExposure for the figure's light
export const DEG = Math.PI / 180;
export let world = null;
export let height = null, heightD = null, findCrest = null, WIND = null, blocked = null, surface = null, hemPlane = null, water = null;
export let G = null, SH = null, CAM = null, GRID = null, SHMAP = null, SKY = null;

export function setWorld(w) {
  world = w;
  ({ height, heightD, findCrest, WIND } = w);
  blocked = w.blocked || null;
  surface = w.surface || w.height;
  hemPlane = w.hemPlane || null;
  water = w.water || null;
  ({ G, SH, CAM, GRID, SHMAP, SKY } = w.params);
}
