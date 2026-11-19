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
- **ledge**: on the top of the hummock of old ice behind (18 m back), a little toward its front: the raised view.
- **edge**: at the ice edge facing the open sea: the last floe on bearing 24, 160 m out, 5 m from the water
  (found by marching `height.js` along the bearings into the open sector; `work/walk1/edge.mjs`).

One camera in every time (walk 2): the Dust Sea's first-person field of view, 48 degrees (66 on a portrait
screen), and a starting pitch of 4 degrees (`world.js VIEW`). The look test keeps its own per-look cameras (far
44, near 60, after 46). `fov=N` overrides the field of view.

## How it is built

- **The world** (`world.js`) meets the contract in `engine/world.js`. `height` is the look test's verified
  `ground()[0]`; `heightD` is its slope over 0.35 m either side (a stride: a raft's edge a hand high is a step,
  not a wall). `figure: false`; `sound()` rejects (the engine shows "No sound"); the trace is a stand-in that
  draws nothing (`trace-none.js`); `events: []`. The walker's limits for ice are the world's `walker` block,
  which the engine lays over its `WALK` before it makes the walker (no slide below 34 degrees, no climb above
  38, no slip-face sink).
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
- **The hummock** (walk 2; `height.js hummock`, the same maths in `tsl-material.js`, `params.js G.hummock`):
  in the walk the look test's ledge (a 3.2 m slab) is replaced by a grounded mass of old pressure ice about
  (-18, 0), 3.1 m high: drifted flanks whose width wanders round it (6.4 m on the lee, up to 12 m on the
  windward side, a ramp), stretched along a 20-degree axis, a lower second lobe behind joined by drift, lumps
  under the snow, and two short broken faces of blue ice (plane cuts across a flank, 3.6 and 4.6 m long, with
  rounded brinks and drift aprons). Slopes over its area (`work/walk2/logs/hummock-slopes.log`): under 10 degrees 26
  percent (its top and the drift at its foot), 10 to 20 degrees 33, 20 to 30 degrees 20, 30 to 40 degrees 15,
  over 40 7 (the faces). The easiest way up is the windward ramp on bearing 155 from its centre, 28 degrees at
  its steepest. The floes' relief is buried under it, no sparks lie on it, the light under
  the ice does not show through it, and its flanks take snow (`humK` in the shading). `height.js` carries it
  only when the walk's `world.js` sets `HUMMOCK_ON` (the look test keeps the ledge).
- **The sky all round** (walk 2; `params.js WALK_SKY`, `tsl-material.js` with `opts.sky`): the look only ever
  looked one way. The wall is now a front that curves away toward both ends: past a bearing per side it lies
  further off (up to 3 to 3.6 times its distance, so it sinks toward the horizon and into haze), and it thins
  out over 50 to 70 degrees, its upper parts first, its outline broken by its own billows and a slow noise;
  where a face turns edge-on it thins out too. Near's face, leaning over the eye, goes on overhead as the anvil.
  After keeps its own right-hand end (it is in the default view). The rest of the sky is a deck of cloud per
  time (cells from the baked dome texture, a layer h m up, sinking into the horizon's colour with distance)
  with a break: far an overcast with the brighter band showing low under it; near the anvil's mammatus
  underside with a paler, colder break low behind; after broken cloud, clear toward the low warm light and
  blue-violet away from it. None of this reaches a cone of 50 degrees about the default view (heading 0,
  pitch 4), where the look's own sky is kept; the change in tone across the cone's edge is spread over 26
  degrees. The ground's haze strip and the water read the same sky; the fill light is still the look's, one
  colour all round.
- **The water's sky** (walk 2): the sky the water mirrors is baked once per time into a 2048 x 512 map of the
  upper hemisphere; the water reads it for rays outside the cone about the default view, and everywhere once
  the eye is 30 to 60 m from the standing point (the look's own water was only ever seen from there; mirroring
  the sky's function cost 1.5 ms at the ice edge). Within, it runs the sky's function as before.
- **Placed things** (`placements.js`): each time's sparks, rows of lights and berg are placed once, in
  world coordinates. The look's own placement runs first exactly as it ran (same random stream, its standing
  camera, a 1440 x 900 frame), so the default start shows what the look test showed; every candidate it
  dropped only for being out of that view is kept too (numbers from a second stream), so the river of sparks
  runs on all round. Reflections are mirror images with the water's level; the GPU draws each where the eye
  sees it on the water, depth-tested (`makeStreaks` / `makeLights` with `mirror`). Walk 2: one world, one set
  of towers: `SHARED_TOWERS`, four forms at fixed bearings and distances from the standing point (600 m to 1.75
  km), the same shapes in every time (their own random stream); the look's per-time forms are still drawn from
  its stream and thrown away, so the rows of lights and the berg are the look's. Towers further out are
  streamed by kilometre cell in `tower-worker.js` (none within 2.6 km of the origin, all within 7 km of the
  eye, rebuilt when you have gone 400 m).
- **The sky after the ground**, depth-tested, as in the look (the engine draws its sky first; the scene moves it).
- **Engine changes** (all optional, inert for the Dust Sea; its 16 held stills are byte-identical):
  `graphics().createScene(ctx)` (a world lays its own ground and per-frame scene; no clipmap is built),
  `figure: false`, `blocked(x, z)`, `times.DEFAULT_TIME`, keys 1 to 3 name the world's own times, and (walk 2)
  `world.walker`, laid over `WALK` in `main.js` before the walker is made.
- **Cost off the default heading** (walk 2): the wall's function runs only where it can be seen (not where the
  ray never meets the face, nor past the end of its fade); its small billows and turbulence fade sooner toward
  its ends; the deck is not worked out where a topless front stands whole in front of it; a ridge cleared
  about the standing point, and a rafted edge, take the ground's differences only where their shape lies;
  on the hummock and far off (a pixel over 5 cm of ground) the slope comes from the pixel quad. At the
  default heading these change the frame by 59 to 69 dB PSNR (the far slopes alone 41 to 47 dB): not visible
  at 1:1 (`work/walk2/dev/fcmp.png`). Timing switches for scripts: `?sw=nosky,noground,...`, `?prof=...`
  (`scene.js`).
- **`tsl-material.js`** takes `opts.walk` for the ridge mesh's own origin, the mirrored reflections, and the
  wall's face thinning out over its last 7 degrees where it turns edge-on (seen only when you look 80 or more
  degrees off the wall). Without it the look test's materials are built as before: its 12 stills are
  byte-identical.

## Measured (walk 2, 19 Nov 2026, headless Chrome, M5 Pro; logs and sheets in `sw/work/walk2/`)

- **Frame time standing at 2880 x 1800**, eight headings from each start in each time (WebGPU batched, WebGL2
  GPU timer; `logs/perf-stand-final.txt`). Every heading is at or under 7.5 ms except WebGL2 at the stand
  start looking 45 degrees right: far 7.51, near 7.66 (WebGPU there 6.93 and 7.11). The default heading: WebGPU
  5.89 / 6.28 / 6.41, WebGL2 6.32 / 6.70 / 6.96 (far / near / after). The worst WebGPU heading anywhere is
  7.11; edge and ledge are all under 6.6 on both backends. The laptop throttled its GPU during the long runs
  (whole pages at 1.6 to 4 times their cool figures); every figure over 7.4 was retried on a page of its own
  after a pause and the lowest try kept (`logs/perf-retry.jsonl`, `logs/perf-recheck-*.json`).
- **Walking the 60 m path** (synced frames after the first second, `logs/walk-*.json`): WebGPU mean 6.4 to 6.6
  ms, worst 9.5; WebGL2 mean 9.2 to 9.3, worst 14.1 (walk 1: 7.5 to 8.3 / 10.6 and 9.9 to 10.6 / 15.5).
- **Heights**: GPU against `height.js` along the path 1.0e-6 m; up the hummock's ramp 1.8e-5 m, over the
  hummock 1.4e-6 m; the walker walks up the windward ramp to within 0.43 m of the top (`logs/ramp-*.json`).
- **Water rule**: the walk at the lead stops at its bank, 0.02 m short of the water, on both backends.
- **Phone** (390 x 844, DPR 3, headless): loads and walks the 60 m path on both backends, console empty.
- **Gates**: the Dust Sea's 16 held stills byte-identical; the look test's 12 stills byte-identical; the console
  empty on every page. Default-heading parity with round nine (PSNR, 1440 x 900, `logs/parity.log`): with
  the look's own cameras 31.7 / 34.4 / 31.4 dB WebGPU (walk 1: 32.7 / 35.0 / 32.1); the difference is the
  shared towers and the far slopes. With the walk's one camera 23.5 / 18.6 / 23.4 dB: a different framing
  (`sheets/before-after-stand-*.jpg`, `parity/`).

## Not done, or wrong in motion

- WebGL2 at the stand start looking 45 degrees right is 7.51 (far) and 7.66 (near) ms: over the 7.5 limit.
- The hummock reads as a drifted mound with a few blue faces; its top is flat-ish and one face's brink is a
  row of small bumps seen from the south. Its slopes are mostly 10 to 30 degrees, not 20 to 40.
- Near's break behind meets the deck in a fairly straight line low on the horizon; far's front leaves faint
  vertical curtain streaks high in the sky as it fades.
- The floe edge by the water at the edge start (bottom left) shows curved pale streaks on its sloping bank
  and a fine bead of steps at the waterline. The streaks are the ice tile read standing up on a bank 1.4 m
  wide (shading, as on the default view's lead banks); the beads are the mesh. Left as they are.
- The fill light is one colour all round; it does not follow the deck or the break.
- Distant raft edges and ridge silhouettes change by a pixel as the grid's origin moves (measured: a 2.7 cm
  move changes 1 to 3 thousand pixels by more than 8 levels at 1440 x 900, all on edges 20 to 150 m out); a
  ridge re-lay changes 1 to 2 thousand pixels along far ridge crests, every 3 m. Seen in motion it reads as the
  fine sparkle of far detail, not as a pop; judged on the clip, not proven invisible.
- The first change to each time costs one long frame (65 to 100 ms) behind the cross-fade (now also the
  baking of its water's sky map).
