# Stormwall: the walk (playbook step 2, the first walkable slice)

Written 18 Nov 2026. The page is `surface/stormwall/` (a copy of the Dust Sea's `surface/walk/` page and its
three-line `main.js`, booting the shared engine on `worlds/stormwall/world.js`). The look it walks in is the
look test's round nine (`surface/stormwall-look/RESULTS.md`), unchanged. First person only: no figure, no trace,
no events, no sound yet, no link from the planet.

## Open it

On the local server (`/cur/` is the repo):

| | far | near (default) | after |
|---|---|---|---|
| stand (default) | `/cur/surface/stormwall/?time=far` | `/cur/surface/stormwall/` | `/cur/surface/stormwall/?time=after` |
| ledge | `?start=ledge&time=far` | `?start=ledge` | `?start=ledge&time=after` |
| edge | `?start=edge&time=far` | `?start=edge` | `?start=edge&time=after` |

Add `&r=webgl2` for the WebGL2 backend, `&reduced=1` for reduced motion, `&fps=1` for the readout. The Far,
Near and After buttons (and keys 1, 2, 3) change the time on the page.

- **stand**: the look test's standing pose, heading 0: the wall ahead, the lead about 25 m out, the towers.
- **ledge**: the look test's ledge pose, on the hummock of old ice behind.
- **edge**: at the ice edge facing the open sea: the last floe on bearing 24, 160 m out, 5 m from the water
  (found by marching `height.js` along the bearings into the open sector; `work/walk1/edge.mjs`).

The page opens on the look test's camera for the time in the URL (its pitch and its field of view: far 44,
near 60, after 46 degrees); changing the time on the page keeps the camera. `fov=N` overrides the field of view.

## How it is built

- **The world** (`world.js`) meets the contract in `engine/world.js`. `height` is the look test's verified
  `ground()[0]`; `heightD` is its slope over 0.35 m either side (a stride: a raft's edge a hand high is a step,
  not a wall). `figure: false`; `sound()` rejects (the engine shows "No sound"); the trace is a stand-in that
  draws nothing (`trace-none.js`); `events: []`. The walker's slide and climb limits are set for ice in
  `world.js` (no slide below 34 degrees, no climb above 38, no slip-face sink).
- **Open water** (a lead, a melt pool, the open sea): `blocked(x, z)` is true at water and within 0.25 m of
  it; the engine's walker stops at the bank and keeps the part of a step along it where one axis is clear.
- **The times** (`times.js`) are the three looks. Each is built as its own set of the look's materials (as the
  look test built each: near's lit seam is compiled only into near). A change of time goes through the
  engine's own path (its shadow stand-in bakes in 64 frames, then its blend starts); at the blend's start the
  scene renders the old frame onto a canvas over the stage, swaps in the new time and fades the canvas out
  (2.4 s; 0.4 s under reduced motion). The first change to a time builds its placed lights and compiles it:
  one frame of 65 to 100 ms; after that it is instant.
- **The ground** (`scene.js`): the look test's polar grid (1024 spokes, rings a pixel or so apart far off, out
  to 9 km), as a full ring with a centre vertex, 877k vertices. Its origin moves on a 5 cm world lattice (about
  a frame's walk). It is cut into four radial bands and 64 sectors of azimuth, laid sector after sector in each
  band's index buffer; every frame the frustum is tested against each sector's bounds on the CPU and each band
  draws the one run of sectors that holds what is seen (two draws when the run crosses north). So the vertex
  work is about the look's wedge whichever way you face, and nothing is missing at any turn rate or pitch.
- **The ridges' fine mesh**: laid in `ridge-worker.js` (the look's `buildRidgeMesh` over the full ring) about
  the eye, again whenever the eye is 3 m from where it was laid, and swapped in whole with its own origin
  (`uStripO` in `tsl-material.js`). No frame lays it.
- **Placed things** (`placements.js`): each time's sparks, rows of lights, towers and berg are placed once, in
  world coordinates. The look's own placement runs first exactly as it ran (same random stream, its standing
  camera, a 1440 x 900 frame), so the default start shows what the look test showed; every candidate it
  dropped only for being out of that view is kept too (numbers from a second stream), so the river of sparks
  runs on all round. Reflections are mirror images with the water's level; the GPU draws each where the eye
  sees it on the water, depth-tested (`makeStreaks` / `makeLights` with `mirror`). Towers further out are
  streamed by kilometre cell in `tower-worker.js` (none within 2.6 km of the origin, all within 7 km of the
  eye, rebuilt when you have gone 400 m).
- **The sky after the ground**, depth-tested, as in the look (the engine draws its sky first; the scene moves it).
- **Engine changes** (all optional, inert for the Dust Sea; its 16 held stills are byte-identical):
  `graphics().createScene(ctx)` (a world lays its own ground and per-frame scene; no clipmap is built),
  `figure: false`, `blocked(x, z)`, `times.DEFAULT_TIME`, and keys 1 to 3 name the world's own times.
- **`tsl-material.js`** takes `opts.walk` for the ridge mesh's own origin, the mirrored reflections, and the
  wall's face thinning out over its last 7 degrees where it turns edge-on (seen only when you look 80 or more
  degrees off the wall). Without it the look test's materials are built as before: its 12 stills are
  byte-identical.

## Measured (18 Nov 2026, headless Chrome, M5 Pro; logs in `sw/work/walk1/logs/`)

In short: standing at 2880 x 1800 facing the default heading the house limit figures (WebGPU batched,
WebGL2 GPU timer) are at or under 7.0 ms in every time (WebGPU 5.83 / 6.25 / 6.60, WebGL2 6.21 / 6.37 / 6.92 for
far / near / after). Facing other ways it costs more, up to 8.9 (WebGPU) and 9.4 (WebGL2) ms looking 90 or 180
degrees off: the look test only ever measured heading 0, and the ground shader is the cost. Walking a scripted 60 m path no frame is over 11.5 ms
after the first second on either backend; GPU and `height.js` agree to 1e-6 m along the path; the walk at the
lead stops at its bank on both backends; the console is empty on every page tried.

## Not done, or wrong in motion

- The hummock (the ledge) seen from the standing pose looking back is a 3.2 m near-vertical wall of ice with
  a sawtooth top: the look test never looked that way. It needs a look pass of its own.
- The wall ends: in far, looking 50 degrees or more right of the default heading, the wall stops in a soft
  vertical boundary (its own length, `half`); behind you there is no wall. The look test only looked one way.
- Distant raft edges and ridge silhouettes change by a pixel as the grid's origin moves (measured: a 2.7 cm
  move changes 1 to 3 thousand pixels by more than 8 levels at 1440 x 900, all on edges 20 to 150 m out); a
  ridge re-lay changes 1 to 2 thousand pixels along far ridge crests, every 3 m. Seen in motion it reads as the
  fine sparkle of far detail, not as a pop; judged on the clip, not proven invisible.
- The first change to each time costs one long frame (65 to 100 ms) behind the cross-fade.
