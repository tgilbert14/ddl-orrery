# Stormwall: the walk (playbook steps 2 and 3: the first walkable slice, the figure)

Written 18 Nov 2026; walk 3 (19 Nov 2026) re-placed the towers, reshaped the hummock and broke up near's sky
behind (see "Walk 3" below); walk 4 (19 Nov 2026) took the dashed lines off the ice, rebuilt the hummock as a
pressure hummock and gave near's sky behind shafts of snow (see "Walk 4"). The page is `surface/stormwall/` (a copy of the Dust Sea's `surface/walk/` page and its
three-line `main.js`, booting the shared engine on `worlds/stormwall/world.js`). The look it walks in is the
look test's round nine (`surface/stormwall-look/RESULTS.md`), unchanged. Since fig1 the Pilgrim in third person is the
default (see "The figure" and its second pass, fig2); no trace, no events, no sound yet, no link from the planet.

## Open it

On the local server (`/cur/` is the repo):

| | far | near (default) | after |
|---|---|---|---|
| stand (default) | `/cur/surface/stormwall/?time=far` | `/cur/surface/stormwall/` | `/cur/surface/stormwall/?time=after` |
| ledge | `?start=ledge&time=far` | `?start=ledge` | `?start=ledge&time=after` |
| edge | `?start=edge&time=far` | `?start=edge` | `?start=edge&time=after` |

Add `&r=webgl2` for the WebGL2 backend, `&reduced=1` for reduced motion, `&fps=1` for the readout. The Far,
Near and After buttons (and keys 1, 2, 3) change the time on the page.

- **stand**: the look test's standing pose, heading 0: the wall ahead, the lead about 25 m out, one tower off to the left.
- **ledge**: on the highest point of the hummock of old ice behind (18 m back; walk 3: the top of its highest
  hump, 3.0 m over the ice under it, at (-17.9, -0.6)): the raised view.
- **edge**: at the ice edge facing the open sea: the last floe on bearing 24, 160 m out, 5 m from the water
  (found by marching `height.js` along the bearings into the open sector; `work/walk1/edge.mjs`).

One camera in every time (walk 2): the Dust Sea's first-person field of view, 48 degrees (66 on a portrait
screen), and a starting pitch of 4 degrees (`world.js VIEW`). The look test keeps its own per-look cameras (far
44, near 60, after 46). `fov=N` overrides the field of view.

## How it is built

- **The world** (`world.js`) meets the contract in `engine/world.js`. `height` is the look test's verified
  `ground()[0]`; `heightD` is its slope over 0.35 m either side (a stride: a raft's edge a hand high is a step,
  not a wall). `figure: false`; `sound()` rejects (the engine shows "No sound"); the trace is a stand-in that
  draws nothing (`trace-none.js`; since trace1 the trace is `trace.js`, see "The walker's trace"); `events: []`. The walker's limits for ice are the world's `walker` block,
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
- **The hummock** (walk 2, reshaped in walk 3: see below; `height.js hummock`, the same maths in `tsl-material.js`, `params.js G.hummock`):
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
  of towers: `SHARED_TOWERS` at fixed bearings and distances from the standing point (walk 3: five, see below),
  the same shapes in every time (their own random stream); the look's per-time forms are still drawn from
  its stream and thrown away, so the rows of lights and the berg are the look's. Towers further out are
  streamed by kilometre cell in `tower-worker.js` (walk 3: one cell in 17, none within 3.6 km of the origin,
  all within 7 km of the eye, rebuilt when you have gone 400 m).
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

## Walk 3 (19 Nov 2026): the towers, the hummock, near's sky behind

Sheets and logs in `sw/work/walk3/` (`sheets/around-stand-webgpu.jpg`, `sheets/hummock.jpg`,
`sheets/before-after-default-{far,near,after}.jpg`, `sheets/map.png`).

- **The towers** (`placements.js SHARED_TOWERS`, now [bearing, distance, height, seam, lost]): not a row of
  posts. Five, at uneven bearings round the whole circle and of very different sizes: 44 m at 820 m on bearing
  -21 (the default view's one tower, left of centre, 48 degrees from the berg at 27); 58 m at 1.5 km on 94
  (with its seam of light); 400 m at 1.9 km on 158 (behind the hummock's left shoulder, in near's break); 30 m
  at 1.1 km on 243; 90 m at 4.2 km on 300 (barely there). In a 48-degree window turned through all 360
  headings, 125 hold none, 225 one, 10 two (the default one and the 4.2 km one; `logs/coverage48.log`). The
  largest is marked lost: in `tsl-material.js makeBudMaterial` (walk only, aBud.z + 4 as the flag) above an
  elevation per time (`WALK_SKY[time].lost`, far 4.5 to 10 degrees, near 4 to 9.5, after 5 to 11) it goes
  into the time's baked sky map along a ragged edge torn by bands of scud, so its top is lost in the cloud;
  the broken pieces at its foot are kept small. The streamed towers are rarer and further (`scene.js`: one
  cell in 17, from 3.6 km), so they stay in the haze. The round-eight form is unchanged.
- **The hummock** (`params.js G.hummock`, `height.js hummock`, the same maths in `tsl-material.js`): no
  plateau and no flat top. Its highest hump is a rounded peak (the outline's warp, which had cut a flat top
  wherever it was strongly negative, fades out over the middle 4 m); the crest runs on along the 20-degree
  axis as a broken ridge of three unequal humps: 1.85 m, 3.0 m and 2.3 m (with saddles of 1.3 and 2.0 m;
  `work/walk3/hum.mjs`). One short broken face of blue ice, low on the north-east flank (a third of the way
  up), drifted over along its length so it shows as a few ragged spalls; its brink no longer rounds where the
  face fades out (that drew grooves over the top). The south face and its row of bumps are gone. Its flanks are
  drifted over except where steeper than about 48 degrees (bare patches on the gentler flanks read as dark
  windows), and the spalls are pale glacier blue, not grey. Total height 3.0 m over the ice under it (3.32 m
  above the sea's level); the `ledge` start is on its highest point, (-17.9, -0.6). Slopes over its area: under
  10 degrees 15 percent, 10 to 20 35, 20 to 30 27, 30 to 40 18, over 40 5. The GPU skips a face where it fades
  to nothing along its length and a hump where it cannot reach (the result is the same): cheaper than walk 2.
- **Near's sky behind** (`params.js WALK_SKY.near.brk.vary`, `tsl-material.js breakOf`/`skyColor`): the break
  varies along the horizon: open and brightest about bearing 146 (26 degrees wide, a slow noise on it),
  nearly closed toward 200 to 250, its height and brightness both following. Under the deck's lower edge in
  the break hang ragged scud (torn cells, denser toward the deck) and grey shafts of snow hanging to different
  depths, some to the horizon; a shaft is darker than the open break and paler than the deck where it is
  closed. The far ice's haze takes the same sky (the haze strip is baked from it), so it is paler under the
  open sector and darker where the break is closed. None of it reaches the default view's cone, and far and
  after are unchanged.

### Gates (walk 3)

- The look test's 12 stills byte-identical (`logs/look-gate.log`); the Dust Sea's 16 held stills
  byte-identical (no engine or shared file changed; `logs/ds-gate-summary.log`).
- Frame time standing at 2880 x 1800 (`logs/perf-final.txt`; a figure worse than walk 2's was retried on a page
  of its own after a pause and the lowest try kept, `logs/perf-retry.jsonl`; the laptop throttled to 1.5 to 5
  times on long runs). Stand, near, eight headings: WebGPU 6.06 6.54 6.11 5.50 5.42 5.47 5.69 5.82 (walk 2:
  6.28 7.11 6.60 6.00 5.69 5.57 6.09 6.06); WebGL2 6.37 6.92 6.40 5.90 6.00 5.75 5.93 6.05 (walk 2: 6.70 7.66
  7.05 6.57 6.38 5.94 6.28 6.41). Ledge, near (its new place): WebGPU 5.35 5.46 5.06 4.53 4.41 4.02 4.74 5.13;
  WebGL2 5.98 6.10 5.64 5.11 5.04 4.53 5.34 5.75 (each under walk 2's at its old place). The default heading:
  WebGPU 5.56 / 6.06 / 6.07, WebGL2 5.93 / 6.37 / 6.58 (far / near / after). Every figure at or under walk 2's;
  the two WebGL2 figures over 7.5 (stand, 45 right) are now 6.92 (near) and not measured in far. These were
  taken with two broken faces on the hummock; it now has one (less work), rechecked at stand 135 / 180 / 225
  and ledge 0 / 45 on both backends: within 0.1 ms of the table, lower or equal (`logs/` and the pass's report).
- Height agreement over the hummock: 5632 probe points over it, GPU against `height.js`, max |dh| 3.8e-5 m on
  both backends (`logs/hummock-dh.log`); along the 60 m path 1.0e-6 m. The walker goes up the windward ramp
  to 0.6 m from the summit, 2.4 cm below it, on both backends (`logs/ramp-*.json`).
- Console empty on every page this pass opened.

## Walk 4 (19 Nov 2026): no dashed lines, a pressure hummock, near's sky behind

Sheets, logs and scripts in `sw/work/walk4/` (`sheets/around-stand-{webgpu,webgl2}.jpg`, `sheets/hummock.jpg`,
`sheets/lines-before-after.jpg`, `sheets/near-behind.jpg`, `sheets/default-before-after.jpg`,
`sheets/clip-near-turn.mp4`; "before" is walk 3, fcbaa84, served from a worktree of its own).

- **The dashed lines on the ice** (walk only, `tsl-material.js`): the cause was pixel quads whose four pixels
  took the ice's slope by different branches. The slope is taken four ways (the closed form inside a floe,
  the pixel quad's differences far off (walk 2, 28df7bd) and on the hummock (walk 2, 91da5e6), differences at
  the pixel near an edge), and where a quad's pixels parted between them its edge pixels came out dark: a
  dotted line along the outer edge of every edge's zone (the diagonal lines in far h000/h045, after h045,
  near h000) and round the hummock's foot. The same dots on both backends; walk 1 (2e03a12) and the look test
  have neither quad branch and are clean. Two things made it worse: both quad slopes were lazily built and so
  first taken inside their branches, and the far one, once moved up, was laid after the branches that read
  it (TSL lays statements in the order they are made). Now: the branch is the same for the whole pixel quad
  (a quad that parts takes the closed form, or differences at the pixel if it touches the hummock; a lane
  learns that its quad parts from the differences of a flag), the far slope is assigned before the branches,
  the hummock's slope is taken by differences of the hummock alone at the pixel (its height carried out of
  the ground in the water slot as -200 less it, walk only), its snow and colour fade in with its own height
  (they had jumped at its outline), the snow crust's slope is spread over a few pixels where a pixel spans
  more than a few centimetres, and on the hummock the snow's edge has a fixed width and no crust (across the
  silhouette of a crest over its own far flank a quad spans two surfaces).
- **The hummock** (`params.js G.hummock`, `height.js hummock`, the same maths in `tsl-material.js`): rebuilt as
  a pressure hummock in the wind's frame. A drift mound 2.45 m high, short and steep to windward (5.2 m), a
  long lee tail (12 m) toward the stand's right that is the way up, two drift tails, and eight tilted slabs
  and blocks of old ice pushed up through it: each a top plane over a warped rectangle with rounded corners
  (0.2 m), falling away past its outline at its own slope (0.95 to 1.7, never plumb) under a brink rounded
  over 0.15 m, joined to the drift by a smooth maximum whose rounding fades out where either is 0 (a plain
  smooth maximum of 0 and 0 lifts the ice by k/4: twelve of them had made a 0.23 m plinth). From the stand
  the crest is lopsided and broken: raised slab edges and a leaning slab on the left (windward), the drift
  falling away to the right. On it the snow is decided by steepness broken by a noise in the face's own plane
  (along it and up it), so bare ice shows only as ragged spalls on the steepest faces (the drift's textures,
  read flat, drew vertical teeth down a face; whole faces bare read as windows). Its highest point is a slab
  edge 2.89 m over the ice under it (3.19 m above the sea); the `ledge` start is the highest place one can
  stand, on the summit slab at (-17.2, -0.05), 2.8 m over the ice, sloping 4 degrees. Slopes over its area:
  under 10 degrees 14 percent, 10-20 21, 20-30 28, 30-40 17, over 40 20 (the slab faces). It ends 12 m from its
  centre (R 13). The GPU skips a slab beyond the distance where it is surely at or under 0 (the result is
  exactly the same).
- **Near's sky behind** (`params.js WALK_SKY.near.brk.vary`, `tsl-material.js skyColor`): below the deck,
  bearings about 85 to 295 (none in the default view's cone), whether the break is open or closed: the light
  low on the horizon uneven along it; grey shafts of snow hanging from the deck, growing out of its colour and
  paler below, leaning and bending a little, of uneven width and depth, some to the ice; ragged scud under its
  base. Far and after are unchanged. The 400 m tower is lost by nine tenths of the top of its fade (its own
  top, at about 8.7 degrees in near, showed as a level edge), and the scud across it is the sky's own, by the
  view's bearing and elevation (read up its height every 13 m it drew fine horizontal stripes).

### Gates (walk 4)

- The look test's 12 stills byte-identical to `walk1/look-before/`, consoles empty (`logs/look-gate.log`); the
  Dust Sea's 16 held stills byte-identical to `walk1/ds-before.json` (`logs/ds-gate-summary.log`).
- Height agreement over the hummock: 5760 probe points (x -32..-4, z -13..13), max |dh| 2.5e-5 m on both
  backends (`logs/hummock-dh-*.json`). The walker goes up the lee tail from 9.8 m out on bearing -40 (a pool
  lies across it 10.5 to 12 m out) to 0.29 m from the summit point, on ground 3.14 m high, on both backends;
  along the way GPU against CPU 1.5e-6 m (`logs/ramp-*.json`).
- Frame time at 2880 x 1800 (`logs/perf-final.txt`; figures over walk 3's retried on a page of their own after
  90 s, then walk 3's code (fcbaa84) measured the same way, `logs/perf-retry.jsonl`). Under or equal to walk 3's
  everywhere except: the default heading, WebGPU near 6.14 / far 5.64 / after 6.15 (walk 3's table 6.06 / 5.56 /
  6.07; walk 3's code the same session 6.05 / 5.57 / 6.08), WebGL2 near 6.46 / far 5.97 / after 6.64 (6.37 /
  5.93 / 6.58; same session 6.37 / 5.93 / 6.58); near 45 right 6.55 WebGPU (6.54) and 6.93 WebGL2 (6.92), near
  315 6.07 WebGL2 (6.05). That is 0.02 to 0.09 ms of real cost on the default heading, from the fix for the
  lines (the far slope taken for every pixel, the quad-wide branch). Elsewhere it is lower than walk 3:
  near 90 to 270 by 0.04 to 0.4 ms (the hummock is cheaper). The edge start (new): WebGPU 5.07 to 6.03, WebGL2
  5.28 to 6.33. The 60 m walk (synced frames after the first second, `logs/walk-*.json`): WebGPU mean 6.72
  ms, worst 9.4; WebGL2 mean 9.62, worst 14.1; no frame over 16.7.
- (The frame times were taken one commit before the last, which moved the hummock's bare-ice threshold, a
  constant in the shading; the gates, sheets and clip are of the last commit.)
- The clip (`sheets/clip-near-turn.mp4`, 1280 x 800, 35 s, WebGPU, near): a 360-degree turn at the stand over
  12 s, then a walk round the pool and up the lee tail. No pop in it: frame-to-frame RMS difference has no
  step 2.5 times its neighbours' (`logs/clip-diff.txt`). The walker stops 1.2 m short of the summit point at a
  slab's face, 2.6 m up (the clip steers by waypoints; the straight ramp test reaches it).
- Keys 1, 2, 3 change the time at the stand on both backends; `&reduced=1` loads with reduced motion on; the
  canvas is byte-identical 3 s apart standing (with and without reduced motion) (`logs/keys.jsonl`). Console
  empty on every page this pass opened.

## The figure (fig1, 19 Nov 2026: playbook step 3)

Third person is now the default on Stormwall, as on the Dust Sea: the engine's Pilgrim (pilgrim.js) followed by
its camera (follow.js), unchanged in shape and motion. `?view=first` and V give first person, built exactly as
before (its six stills at the stand are byte-identical). Logs, scripts and sheets: `sw/work/fig1/`.

- **What the world gives the figure** (`world.js`, values in `params.js FIGURE` per time):
  - `surface` (ice or water, whichever is higher): what the follow camera stays above; over a lead the ice's own
    height lies under the water.
  - `follow` { boom 12, wide 16, close 9.5 }: further out than the Dust Sea's 8.2 / 12.2 / 6.8, so the Pilgrim is
    about a sixth of the frame's height standing, less once the camera pulls out.
  - `lamp` per time (pool on the ground, glass, glow sprite): far 0.35 / 0.8 / 0.10 (a candle lantern is little
    against daylight overcast; at the Dust Sea's 1.6 its light made the cloak a lit brown model), near 1.1 / 1.0 /
    0.35, after 0.6 / 0.9 / 0.18.
  - `wind(time)`: toward ICE.windDeg (the sastrugi's wind) in every time; strength far 0.6, near 1.05 (the
    strongest), after 0.3; the gusts scaled by 0.8 / 1.0 / 0.5. The strength is steady (a strength riding the
    gusts moved the cloak under reduced motion).
  - `hemPlane(x, z, heading)`: the hem lies on a plane fitted by least squares to the ice under its ring (16
    points and the centre), not the slope at the centre: on the hummock the hem floated up to 13 cm over the
    summit slab's raised edge and lay 15 cm in on the ramp's lumps; now at most 2.6 cm over and 10.6 cm in.
  - `hintFirst`, an inert `puffs` stand-in (no snow puffs yet), `SH` with no march steps (the figure is not shaded
    by the hummock), and `times.js` gives the engine's two "suns" (the key, and the wall's light).
- **The figure's light and tone** (`figure-light.js`): its own small set of uniforms, written from the time on
  screen when it changes (sun 1 the look's key, sun 2 the wall's light on the ice, the look's sky and ground
  ambient, no fill), and the world's tone map (the AgX-like curve and sRGB) instead of the engine's ACES, so it
  sits in the ice's exposure.
- **The ground** (`tsl-material.js`, built only when the engine asks for the figure's ground hook, i.e. a walk
  started in third person): the engine's contact shade; a soft occlusion of the sky's light by the body, pushed
  away from the bright side; a cast shadow over three of the engine's capsules (body, hood, staff; all ten cost
  0.35 ms on WebGL2), taking a share of one light: far the overcast key raised to 34 degrees (k 0.35, and 15 % of
  the sky light: a soft, short shade), near the wall's light (k 0.35: almost none; the front lights the sky,
  not the ice), after the 3 degree warm key itself (k 0.8 and 20 % of the sky light: a long raking shadow back
  toward the eye, faded out over 3.5 to 20 m by the engine's fade); the lantern's pool; and the lantern's
  highlight (normalised Blinn-Phong with Fresnel) on bare ice (soft) and in water (sharp, spread by the
  ripples: the warm streak in a lead or the sea). No derivative is taken inside any of these branches; all
  inputs are vars made at the top level. `?prof=figsh` shows the shadow alone, `nofig`, `nofigsh`, `nofigsky`,
  `nofigglint` switch parts off (timing scripts).
- **Engine changes** (all optional and inert for the Dust Sea: its 16 stills byte-identical): `world.surface`
  (follow.js reads it), `world.follow`, `world.lamp`, `world.wind`, `world.hintFirst`, `world.hemPlane`
  (pilgrim.js), `createMaterials` may return `figureFinish` (pilgrim.js `finish`); the hem's slip-face bury
  follows walker.js `WALK.sinkSlip` (0.045 on sand: the same 0.035; 0 on ice); the figure's ground hook also
  hands out the lantern's and the capsules' uniforms and the shadow fade.

### Gates (fig1)

- Look test 12 stills byte-identical, consoles empty; Dust Sea 16 stills byte-identical; Stormwall first person
  (`?view=first`, stand, heading 0, three times, both backends) 6 of 6 byte-identical to before
  (`logs/look-gate-g3.log`, `ds-gate-summary-g3.log`, `fp-gate-g3.log`).
- Hem against `height.js` along the scripted 60 m walk: never over the ice (highest -1.6 cm), at most 8.4 cm in
  (by design it lies 4 cm in: the walker's 2 cm sink and the engine's 1 + 1 cm). Up the hummock's lee tail, over
  its summit and 8 m down: at most 2.6 cm over (P95 0.5 cm), at most 10.6 cm in (P05 8.9 cm). At the lead's
  bank: 4 cm in throughout. The follow camera never lower than 2.6 m over the ice or water; the line from it to
  the figure's chest at least 0.41 m over the ground (`logs/contact-final-*.jsonl`).
- Frame time at 2880 x 1800 standing, third person (first person in the same session in brackets), WebGPU
  batched / WebGL2 GPU timer (`logs/perf-summary.txt`): WebGPU all under 7.5 (stand near 6.16 to 7.25 over the 8
  headings, far 6.79, after 7.22, ledge 7.16, edge 6.59). WebGL2: stand near 6.74 to 7.66 (**over 7.5 at
  headings 0, 45 and 315: 7.57, 7.58, 7.66**), far 7.26, **after 7.83**, **ledge 7.67**, edge 7.24. The
  figure costs 0.2 to 1.8 ms over first person; at the ledge the ground hook is 0.35 ms of it and the third
  person view and the Pilgrim's mesh the rest. The 60 m walk: no frame over 16.7 ms on either backend; WebGPU
  mean 7.93, worst 10.6 (first person 6.83 / 9.5); WebGL2 synced 10.29 / 13.5 (first person 10.40 / 14.4).
- Console empty on every page (stills, timing, keys, phone) on both backends; keys 1 to 3 and V work, also with
  `&reduced=1` (`logs/phone-keys.jsonl`). Reduced motion: `still.mjs` grabs the figure twice, 2 s apart in
  near's wind with a fixed camera: without reduced motion the lantern moves 13 mm and 18.6 thousand of the
  figure's pixels change (the check fails, as it must); with it nothing of the figure changes on either backend
  (on WebGL2 893 pixels of far ice change as the worker's ridge mesh lands) (`logs/still.jsonl`).
- Phone (390 x 844 at DPR 3, touch, headless): loads in third person on both backends, figure in frame, console
  empty (`logs/phone-*.png`).

### Wrong or not done (fig1)

- WebGL2 is over 7.5 ms at five of the twelve standing views (above).
- The camera orbited out over open water sees the floe's freeboard edge from the sea side as black saw teeth
  (the look never saw a bank from the water; the ground mesh and its shading assume the ice side). Seen at the
  edge start orbited 150 to 200 degrees. Not fixed: either keep the follow camera over ice or shade the bank's
  face from the water side; the lead's call.
- The cloak is the Dust Sea's warm dark brown: in after's warm light and wherever the lantern faces the
  camera (views from in front) it reads as a brown, lit figure, not a black shape.
- After's raking shadow starts about a metre from the hem (the lantern's pool fills the start of it) and is a
  straight even band; far's shade is faint.
- The lantern's highlight on bare ice is too small to see from the follow camera's distance; in water it shows
  (the warm streak in a lead or the sea when the water lies between the camera and the lantern).
- No terrain shadow on the figure (after's low sun does not leave it in the hummock's shade); no blowing snow over
  its hem; the figure takes no haze (8 to 16 m off it is under 1 %).
- Not yet: the walker's trace and prints (step 4), events and the strike's effects (step 5), sound (step 6).

## The figure, second pass (fig2, 20 Nov 2026)

Logs, scripts and sheets: `sw/work/fig2/` (`sheets/figure-times.jpg`, `figure-front.jpg`, `figure-shadows.jpg`,
`figure-bank.jpg`, `figure-hummock.jpg`, `figure-portrait.jpg`, `clip-figure-near.mp4`, `clip-figure-after.mp4`;
"before" is fig1, 0538a31, served from a worktree of its own). All of it through per-world hooks; the Dust Sea
keeps its cloak, its light and its camera (its 16 stills byte-identical).

- **The cloak** (`figure-light.js light`, the engine's new `createPilgrim({ light })` hook, `params.js FIGURE[time].cloth`):
  wet wool and oilskin, a cold near-black (the engine's warm albedos turned cold and darker per channel, so the
  hood's hollow and the hem's dust stay). The sky and ground light it as they light the ice; the sky's colour lies
  in the wet cloth only at grazing angles (its outline); a key gives a little diffuse and a thin rim on the side
  toward it only where the light is behind or beside the figure as seen (with the sun behind the eye the cloth's
  folds had caught it: the lit robe); the lantern gives a narrow warm edge on the side toward it that is gone
  within a few tens of centimetres (exp(-d / 0.32) / d^2), almost none on the hood; a little rime on what faces up
  and a crust at the hem, broken by the cloth's mottle; the haze between the eye and the figure per time (far
  0.007 per metre: a dark grey-blue shape; near 0.002: a silhouette; after 0.003). The eyes fade out between 2 and
  5 m from the eye: the follow camera never sees them.
- **The shadows** (`tsl-material.js`, the figure's ground hook; `FIGURE[time].shadow`, `.pool`): far and near cast
  none (an overcast and a front that lights the sky cast no directional shadow): there is only the contact shade
  and the soft sky occlusion under and beside the figure, and in near the lantern's pool. After's is a broad light's
  (taken 9 degrees up, the bright sky round a 3 degree sun): its penumbra widens 0.045 m per metre from the caster
  (the hood and staff are readable near the hem and dissolve beyond), and its strength falls off as the square of
  (1 - t / 13 m). It only takes light away (the key, and 40 % of the sky's), on the ice's own relief. The body now
  shades the lantern's pool on its far side from the lantern, so the pool no longer fills the root of the shadow;
  the pool also falls off faster (exp(-d / 1.2 to 1.5 m)). The contact shade is taken over the body's and the
  staff's capsules only (engine `groundHook({ aoCaps })`).
- **The framing** (`world.js follow`): boom 21 m (24 after a few seconds standing, 16 running), elevation 0.14 rad
  (the camera about 4 m up), the view framed 11 degrees above the figure (8.5 on the Dust Sea): the Pilgrim is about
  a twelfth of the frame's height standing at 1440 x 900 (75 px of 900), the front above it; on a phone held
  upright (390 x 844) about 60 px of 844.
- **The camera over water** (`world.js water`, engine `follow.js` `dry*`, inert where a world gives no `water`): the
  boom's end is kept over dry ground with 1.6 m to spare along the boom. Where its end would be over water it
  shortens (eased in over 0.18 s, out over 1.2 s) to as little as a quarter of its length; past that the player's
  orbit stops (a turn that would leave less dry ground behind the figure than now is not taken) and the boom swings
  to the nearest dry bearing (at most 1.4 rad/s). A last guard draws the camera in toward the figure while the
  spring has left it over water, at most 9 m/s, so it never jumps. At the edge start the player can orbit from -79
  to 158 degrees (the sea's side is closed).
- **The lantern on bare ice** (`FIGURE[time].glintIce`): a streak toward the eye (an anisotropic lobe of the half
  vector, 0.035 across and 0.16 along the eye's bearing, Fresnel-weighted, a point light's 1/d^2), none on snow;
  k near 30, after 15, far 6. In water it is as it was.
- **The water seam** (fig1 `figure-bank.jpg` after-bank-across): found, not fixed. A lead mirrors its bank
  (`tsl-material.js`, "a lead mirrors its banks"): water whose nearest floe edge is a lead but that lies outside the
  lead's own width (a melt pool or open water joined to it) has g.z (metres into the lead from its rim) = 0, so
  rays toward that rim (c > 0) met a bank at distance 0 and rays away from it one across the lead: the bank's share
  jumps where c = 0, a ray along the lead, which is a radial line from the eye: a hard vertical seam in the water.
  It is the same on both backends and in first person. The fix (`sw/work/fig2/seam-fix.patch`: no bank where the
  water is wholly outside the lead's width, walk only) removes the seam but changes the first-person stills at the
  stand by 270 to 510 pixels each (rows 521 to 583, far lead rims, up to 87 levels): not committed, the lead's call.
- **Engine changes** (all optional and inert for the Dust Sea; its 16 stills byte-identical): `createPilgrim({ light })`
  and `mats.figureLight` (main.js); `world.water` and `follow.js FOLLOW.dry*`; `groundHook({ aoCaps })` (figure.js);
  `pilgrim.meshes` and `__walk.figureMeshes(v)` (timing scripts only).

### Gates (fig2)

- Look test 12 stills byte-identical, consoles empty; Dust Sea 16 of 16 byte-identical; Stormwall first person
  (stand, heading 0, three times, both backends) 6 of 6 byte-identical (`logs/gates-g2.txt`).
- Frame time at 2880 x 1800, third person (first person in the same session), lowest of three runs, WebGPU
  batched / WebGL2 GPU timer (`logs/perf-summary.txt`): every standing view at or under 7.5 ms. WebGPU stand near
  6.67 6.16 6.05 5.12 5.31 5.15 5.57 6.23 over the eight headings, far 6.29, after 6.88, ledge 5.86,
  edge 5.49; WebGL2 stand near 6.91 6.41 6.36 5.33 5.54 5.36 5.74 6.28, far 6.54, after 7.21, ledge 6.30, edge
  6.06. The 60 m walk (synced frames after the first second): WebGPU mean 6.83, worst 9.6 (first person 7.00 /
  9.5); WebGL2 8.22 / 9.6 (first person 8.15 / 9.6); no frame over 16.7.
- Where third person's cost goes (stand near h0, one-at-a-time toggles in one session, `logs/split-*.json`): with
  fig1's framing (12 m boom) and the 21 m boom at 0.2 rad the view itself was 0.9 to 1.0 ms over first person on
  both backends (more ice on screen from higher), the ground hook 0.15 (WebGL2) to 0.45 (WebGPU), the Pilgrim's
  mesh 0.05 to 0.1. Taken: the camera lower (0.14 rad) and the view framed 11 degrees above the figure (more sky):
  the view now 0.3 to 0.4 over first person at h0; the contact shade over two capsules, not ten.
- Hem contact as fig1's: the 60 m walk at most 8.4 cm in, never over (highest -1.6 cm); up the hummock at most
  2.6 cm over, 10.6 cm in; at the bank 4 cm in (`logs/contact-final.jsonl`).
- The camera (`logs/camera-final.jsonl`, `camera.mjs`, both backends, near and after): never over water at the edge
  start through 450 degrees of the player's orbit, walking along the bank 15 s, walking to the sea and orbiting
  there, and at the lead's bank orbiting; never under the ice (lowest 3.3 m over the ice or water there). Largest
  move in a frame 0.49 m (the player's orbit at 1.5 degrees a frame on a 21 m boom; walking 0.03). On the scripted
  60 m path, whose turn sweeps the camera over a lead, it is over water for 16 frames (fig1: 33), largest move
  0.46 m.
- Console empty everywhere; keys 1 to 3 and V on both backends, with and without `&reduced=1`
  (`logs/keys.jsonl`); `still.mjs` fails without reduced motion (14.9 thousand figure pixels change) and passes
  with it on both backends (`logs/still.jsonl`); the phone loads in third person on both backends (`logs/phone.jsonl`).

### Wrong or not done (fig2)

- The water seam is found but not fixed (above).
- From a camera 4 m up near an ice edge the floe's bank face shows as black saw teeth along the water (the polar
  grid's resolution across a steep bank: the same "bead of steps" first person sees, larger); keeping the camera over
  the ice does not hide it (`clip-figure-near.mp4` at the end).
- Over the hummock the camera can come down to 1.1 m over the ice (the default stand view's boom ends on its
  flank); the line to the figure's chest keeps 0.26 m clear of the ground (fig1 0.41).
- After's raking shadow is soft and faint at the follow camera's distance; it reads as a shadow on the snow, not as
  a stripe, but its shape (hood, staff) is readable only from close.
- No terrain shadow on the figure; no blowing snow over its hem; walker's trace, events and sound not yet.

## The water's edge in third person (edge pass, 21 Nov 2026)

The scratchpad that held `sw/work/` (fig2's scripts, sheets, `seam-fix.patch`, walk 1's baselines) was wiped on
21 Nov. The harness was rebuilt and lives with the baselines, logs and sheets in the repo's git-ignored
`.claude/stormwall/work/` (`harness/README.md` says how to run each script). The baselines are fig2's code
(669ec0e) rendered twice in this session (`baseline-669ec0e/run1`, the gate; 45 of 46 stills byte-identical run to
run; see below). This pass: `work/edge1/` (`sheets/edge-before-after.jpg`, `edge-backends.jpg`, `edge-seam.jpg`,
`edge-portrait.jpg`, `clip-edge-near.mp4`, `clip-edge-after.mp4`; `logs/`).

- **The cause of the saw teeth** (found from `height.js`, then seen gone when changed): where a floe has gone to
  the open sea it went at a level line of the openness (`floeLevel`: `h2 > 1.04 - 1.1 o`), a hard threshold of a
  smooth field. That cut runs through the floe's interior with no width at all: the ice drops 0.9 m within one
  sample (at the edge start, 0.28 m at 4.75 m from the figure, -0.60 at 4.80 m, inside the same floe). No floe edge
  is there, so none of the edge shapes (the joint's 1.4 m slope, a lead's bank, whose vertices are snapped onto its
  line) applies. The grid's triangles that straddle the cut slope up from the water to the ice, and the shading,
  which takes ice or water per pixel from the formula, paints them water: dark teeth standing up from the waterline.
  The cut follows the openness's 260 m noise, so it runs ruler-straight over tens of metres. The bank face drew flat
  as well: inside a floe the slope is taken in closed form (tilt and hummocks), which had no term for the cut.
- **The sea bank** (`height.js SEA_BANK`, `floeLevel`'s bank, `seaJag`, `openGrad`; `tsl-material.js` `BANK`,
  `floeLevelB`; `params.js ICE.seaBank`): in a walk that starts in third person, the floe goes down to the sea
  over a bank 1.6 m wide (half width 0.8 m; on the GPU 0.012 m more per metre from the eye past 67 m, so it stays
  several of the grid's cells), at a distance from the level line in metres (the openness divided by its own slope,
  in closed form), the line moved by a jag (two crossed waves of about 10 and 12 m, 1.4 and 1.1 m, and a value noise
  of 4.3 m, 1.1 m). None of it is taken where the openness is 0 (the pack); it fades in over the openness's first
  0.02. The bank's slope is added in closed form to the shading where the slope was not taken from the pixel quad.
  `?view=first` and the look test keep the ground exactly as it was (their stills byte-identical). The placements
  (sparks, rows of lights, bergs) are laid on the ground without the bank: they draw from one random stream, and the
  bank moving a margin far off had moved every spark after it.
- **The camera at the water** (engine `follow.js`, new options `dryHold` and `drySlide`, both off by default:
  the Dust Sea's camera is unchanged, its 16 stills byte-identical; `world.js follow`): the boom shortens to no less
  than 0.88 of its length over water (fig2: a quarter), then swings to the nearest dry bearing. `dryHold`: the
  boom's end, and the camera trailing it, stay on the stretch of dry ground they are on along the bearing (fig2's
  boom could grow across a strip of sea to the floe beyond: asked for the sea side, its camera hung over the water
  between, pulled in by the guard and out by the spring); where the camera is over water, the way out is in.
  `drySlide`: the player's orbit turned toward the sea stops at the limit itself (found along the turn), not where
  the frame before left it.
- **The water seam**: not committed. The patch rebuilt from fig2's description (`work/edge1/seam-fix.patch`: no
  lead mirror where the water lies wholly outside the lead's width, walk only) changes the six first-person stills
  only at far lead rims (rows 520 to 585, up to 87 to 92 levels), but at 4.7 to 6.1 thousand pixels each, against
  fig2's note of 270 to 510; a version that drops only the rim-ward rays changes 3.7 to 5.0 thousand. Left for the
  lead (`sheets/edge-seam.jpg`).

### Gates (edge pass, 9f352b8)

- Look test 12 and Dust Sea 16 stills byte-identical to `baseline-669ec0e/run1`; Stormwall first person 6 of 6
  byte-identical (the seam fix is not in); consoles empty on all 46 (`logs/gates-stills-cmp.log`).
- Third person away from the water (stand and ledge, three times, both backends): changed, as the bank reaches them.
  WebGPU 1.4 to 2.7 thousand pixels, rows 495 to 537 (the open sea's margins on the horizon), up to 113 levels, and
  (ledge near, the one counted) 61 pixels of at most 4 levels below row 600. WebGL2 the same band, plus the band (rows 520 to 630) that is
  not repeatable on WebGL2 at fig2's own code either (the worker's ridge mesh landing).
- Frame time at 2880 x 1800, third person, fig2's code in the same session in brackets, lowest of three runs
  (`logs/perf-gpu.txt`, `perf-gl.txt`). WebGPU batched: stand near h0 to h315 6.80 (6.66), 6.36 (6.23), 5.86
  (6.03), 5.34 (5.24), 5.42 (5.31), 5.42 (5.31), 5.82 (5.72), 6.34 (6.21); far 6.39 (6.27); after 7.01 (6.87); ledge
  6.13 (6.02); edge orbit 0 / +120 / +180: 5.85 (5.54), 5.40 (5.11), 5.54 (5.19). WebGL2, synced frames (median;
  this measures CPU and GPU, and reads 0.3 to 0.6 ms over fig2's GPU-timer table for the same code): stand h0 7.8
  (7.5), h45 7.2 (7.1), h90 6.7 (6.8), h135 6.2 (6.0), h180 6.3 (6.1), h225 6.2 (6.0), h270 6.6 (6.4), h315 7.1
  (6.9); far 7.4 (7.1); after 8.1 (7.8); ledge 7.1 (6.9); edge 6.9 (6.5), 6.2 (5.8), 6.4 (5.9). The 60 m walk
  (bearing -120 from the stand, synced, first second dropped): WebGPU mean 5.87, worst 7.4 (5.74 / 7.9); WebGL2
  10.53 / 16.3 (10.31 / 14.9); no frame over 16.7.
- The camera at the edge start (`logs/camera.jsonl`, `camera-portrait.jsonl`; both backends, near and after, the
  same numbers on each: the camera is the CPU's): no frame over water through 450 degrees of the player's orbit and
  back, walking 15 s from the start and 15 s back, walking to the sea (it stops 5.1 m out, at the bank) and orbiting
  450 degrees there. Largest move in a frame 0.48 m (the orbit at 1.5 degrees a frame), walking 0.03 m. Lowest over
  ice or water 3.24 m (fig2 1.81). Shortest boom 19.7 m (fig2 5.8). The figure's largest height in frame
  (feet to the staff's crook, analytic; the figure's own pixels read 5 to 10 % taller): 0.150 of the frame in landscape (fig2
  0.432), 0.103 on a phone held upright (fig2 0.296); at the sea 0.139 (fig2 0.261).
- The hem (`logs/hem.jsonl`): the 60 m walk 1.7 cm over / 9.7 cm in (fig2's code the same on this path); walking
  to the sea 7.0 / 15.0 (fig2 67.9 / 47.9: its ring hung over the cut); along the bank 5.2 / 13.4 (fig2 49.7 / 47.8).
- Keys 1, 2, 3 and V on both backends, with and without `&reduced=1` (`logs/keys.jsonl`); `still.mjs` fails without
  reduced motion (11.3 to 11.8 thousand figure pixels change, the lantern moves 8.6 mm) and passes with it on both
  backends (`logs/still.jsonl`). Consoles empty.

### Wrong or not done (edge pass)

- WebGL2 by synced frames is over 7.5 ms at the stand h0 (7.8) and in after (8.1); fig2's code measures 7.5 and 7.8
  the same way. The GPU timer could not be used (it returned 10 to 42 ms a frame on ANGLE over Metal), so there is
  no like-for-like with fig2's table. The bank costs 0.1 to 0.2 ms standing at the stand and 0.3 to 0.5 ms at the
  edge, where the openness is over 0 across the whole view.
- In after's low warm light the bank's face reads as a bright white kerb along the water, too even along its length.
- Small rings of ice stand alone in the water a few metres off the margin (where the jag closes on itself): their
  rims read as drawn ellipses.
- The bank shows only where the sea cuts a floe at the openness's line; a sea edge that is a floe's own edge keeps
  that edge's shape (most are the joint's soft slope; rafted edges against the sea are still a step a few cm wide).
- At the sea the hem lies up to 7 cm over the bank's face (the plane fitted to the ring cannot follow the bank's
  curve). Not checked: the GPU's height against the CPU's on the bank (no probe in the walk build).
- The seam fix is not in (above). The clip's walk "along the bank" leaves the bank after a few metres (the walker
  goes straight on bearing -66; the shore bends away).
- The ledge-far, ledge-near, ledge-after and stand-near third-person stills on WebGL2 are not repeatable run to run
  at fig2's code either; they are gated on where they differ.

## The edge, second pass (edge2, 21 Nov 2026)

Logs, scripts and sheets: `.claude/stormwall/work/edge2/` (`sheets/bank-before-after.jpg`, `bank-far.jpg`,
`seam-third.jpg`, `clip-edge-after.mp4`); "before" is edge1 (93c79bf), served from a worktree of its own.

- **After's white kerb** was two things. The joint's drift where a floe edge meets a floe gone to the sea (1.4 m of
  smooth snow sloping into the water) took the snow and after's low sun; and the bank's own face did too. Now any
  slope going down to the open sea's water (by its height over the water and its steepness; not a lead's rim) is
  wet, waterline-stained ice, darker than the floe's top, its tone wandering over metres, its brink rough. It keeps
  under a third of its light except in stretches where it turns squarely to the key (after's sun catches it there,
  warm). Far off, where the face is a few pixels tall, it is only shaded toward that tone (no black line). The ice
  sags toward the bank in bands about 12 m across (`ICE.seaBank.slump`: the face tall in places, slumped to
  nothing in others), the shelf above it greyed with wet. (`tsl-material.js` BANK, `height.js` floeLevel's bank.)
- **The rings of ice in the water**: the margin's jag had a slope up to 2.3, so the line folded back on itself and
  closed in small islands. Its slope now stays under 0.8 (waves of 27 and 17 m, 1.6 and 0.6 m; noise 6 m, 0.4 m),
  so the level line of the bank can never close: none in any frame.
- **The dark line along the brink in near**: the far quad's slope (differences of the height across the pixel
  quad, taken wherever a pixel spans over 5 cm) ran across the waterline, where the height drops to the sea's floor
  under the water. On and about the bank the slope is now the closed form's with the bank's own, and the branch is
  chosen for the whole pixel quad as before. Edges between a floe and a floe gone to the sea now step down over the
  joint's width at least (a rafted plate's or a ridge's edge was a cut of a few centimetres: a dark stair-stepped
  line).
- **The water seam** (`edge1/seam-fix.patch`): no lead mirror where the water lies wholly outside the lead's width,
  walk only. First person at the stand changes at far lead rims only (rows 520 to 585; 4.7 to 6.1 thousand pixels,
  up to 92 levels); re-baselined to `work/baseline-fp6-seam/` (the old six stay in `work/baseline-669ec0e/run1`).
  In third person the seam showed as the lead's mirror greying part of a melt pool joined to the lead
  (`seam-third.jpg`, after, the lead ahead of the stand, orbit +225); with the fix the pool is one tone.

### Gates (edge2, dde0186)

- Look test 12 and Dust Sea 16 byte-identical to `baseline-669ec0e/run1`; first person 6 of 6 byte-identical to
  `baseline-fp6-seam/`; consoles empty on all 46.
- Third person stand and ledge: against edge1, the bank's changes are on the open sea's margins on the horizon (2.1
  to 4.0 thousand pixels; in the one counted, stand after on WebGPU, nothing over 1 % below row 600); the seam fix's on far lead rims (rows 495 to 602).
- Camera at the edge (both backends, near and after; landscape and phone upright): no frame over water in any
  scenario, now including 18 s walking along the shore (the water kept 2.3 to 4 m off); largest move 0.51 m; lowest
  3.29 m; shortest boom 20.1 m; figure at most 0.150 of the frame (phone 0.103), along the shore 0.124.
- Hem: the 60 m walk 1.7 cm over / 9.7 in (as before); walking to the sea 0.8 / 8.9 (edge1 7.0 / 15.0); along the
  bank -0.1 / 7.7 (edge1 5.2 / 13.4).
- Keys 1 to 3 and V on both backends, with and without reduced motion; `still.mjs` fails without reduced motion
  (11.3 to 11.8 thousand figure pixels) and passes with it on both backends. Consoles empty.
- Frame time, 2880 x 1800, lowest of three, fig2 (669ec0e) and edge1 in the same session in brackets.
  WebGPU batched: stand h0..h315 6.82 (6.59, 6.71), 6.38 (6.18, 6.27), 5.87 (5.98, 5.79), 5.34 (5.18, 5.28), 5.42
  (5.26, 5.35), 5.43 (5.25, 5.35), 5.81 (5.65, 5.73), 6.33 (6.15, 6.24); ledge 6.16 (5.95, 6.04); edge orbit 0 /
  +120 / +180 5.98 (5.50, 5.76), 5.47 (5.06, 5.31), 5.62 (5.15, 5.46); far 6.45 (6.19, 6.33); after 7.05 (6.78,
  6.92). WebGL2 synced: stand 7.8 (7.5, 7.8), 7.3 (7.0, 7.2), 6.8 (6.8, 6.7), 6.2 (6.0, 6.2), 6.4 (6.1, 6.3), 6.3
  (6.0, 6.2), 6.7 (6.4, 6.6), 7.2 (6.9, 7.2); ledge 7.2 (6.9, 7.1); edge 7.1 (6.5, 6.9), 6.3 (5.8, 6.2), 6.5 (5.9,
  6.4); far 7.5 (7.1, 7.3); after 8.1 (7.8, 8.0). The 60 m walk: WebGPU 5.97 / 8.4 (5.68 / 7.6), WebGL2 10.12 /
  14.8 (9.87 / 14.8); no frame over 16.7.
- **Not met**: on WebGL2, no worse than fig2 by more than 0.3 ms: the edge start is 0.5 to 0.6 over and far 0.4
  (edge1 was already 0.4 to 0.5 over at the edge); stand h0 and h45 sit at +0.3. This pass adds 0.1 to 0.2 ms to
  edge1 at the edge on both backends (the face's shading and the slump), 0.05 to 0.1 elsewhere.

### Wrong or not done (edge2)

- The cost above.
- After, orbit -120: a narrow tan band still runs along the near shore where it faces the sun (the face catching
  the key over a stretch longer than the noise breaks); it reads as a rim, if far less than edge1's.
- A thin pale dotted line lies along some of the waterline (the round-nine slush and fragments at a floe's rim,
  where the shore follows a floe edge).
- The lead's own banks near the stand, seen from across the water, still show small saw teeth (`seam-third.jpg`,
  lower right): those are the lead's snapped bank, not the sea's; not touched.
- Walking with the camera following, a walker that turns back on itself pulls the trailing camera across the
  boom's arc to within a few metres (fig2's camera, unchanged; 0.41 of the frame in a test walk that reversed). The
  clip's walk is steered not to reverse.
- Not checked: the GPU's heights against the CPU's on the bank.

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

- (walk 4) The default heading costs 0.02 to 0.09 ms more than walk 3 in every time on both backends (the fix
  for the lines); see "Gates (walk 4)".
- (walk 4) Near's sky behind: at headings 135 and 180 the shafts are faint and the band under the deck is still
  mostly a smooth gradient; at 225 the shafts are much of a width and evenly spaced, near to beams.
- (walk 4) The hummock: from the stand it reads as drift over a few slabs more than as rubble; little bare ice
  shows (one thin dark crack-like spall on the left slab's face and a short dark slit on the right flank); from
  the north its bare faces are smooth pale blue planes. From its top, the rafted floe edge below shows a
  saw-toothed lip and lilac glossy patches (the floe relief, not the hummock).

- (walk 3) The largest tower's top goes into the sky behind it: in near and far that reads as cloud, in after
  (clear toward it) as haze. (walk 4: its level top and the striped scud across it are gone.)
- WebGL2 at the stand start looking 45 degrees right is 7.51 (far) and 7.66 (near) ms: over the 7.5 limit.
- Far's front leaves faint vertical curtain streaks high in the sky as it fades.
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

## The walker's trace (trace1, 21 Nov 2026: playbook step 4)

Logs, scripts, frames and sheets: `.claude/stormwall/work/trace1/` (`sheets/trace-times.jpg`, `trace-surfaces.jpg`,
`trace-age.jpg`, `trace-backends.jpg`, `trace-first.jpg`, `clip-trace-after.mp4`, `clip-trace-near.mp4`; `logs/`); the
scripts are in `work/harness/` (its README). "Before" is edge2 (c4d56cc), served as `e2` from a worktree of its own.

### What it is

Where the Pilgrim walks, the snow remembers it for a while and the wind takes it back. At the follow camera's distance
(boom 21 m) a print is a dozen pixels, so it is drawn as soft, wide, low paired dents with the hem's faint drag between
them, seen by shading only (no vertex moves: `world.height` and the hem are untouched):

- **On snow** (the drift, the hummock's flanks, the lee tails; wherever the ground's `snowM` is): the trail's slope is
  added to the snow's normal; a dent's floor is darker by its depth (it takes less of the sky: the only way a print
  reads under far's and near's overcast); trodden snow is packed (its grain and sastrugi evened out, a little greyer).
  In after the dent's floor and near wall also lose the low key's share of the light, per channel, so what is left in
  them is the sky's cold colour, and the far rims catch the warm light through the slope. Far: a slightly greyer,
  flatter line of soft dots; near: barely there except in the lantern's pool and up close; after: dots with lit rims
  and a band where the bright sastrugi streaks are pressed flat.
- **On bare ice**: a faint dull, paler matte where feet and hem have scuffed it, and a faint pale tick where the staff
  strikes (both small in the albedo; at the follow distance I could not see either).
- **Never on water, within 2 to 3 cm of the water's level, on a steep face or on the sea bank's face** (masked in the
  ground's shader by the same terms the bank's shading uses).
- Per time (`params.js FIGURE[time].trace`): `relief`, `tone`, `ao`, `flat`, `shade` (after only; 0 builds nothing),
  `scuff`, `tick`.

### How it is stored and aged (`trace.js`)

- Two half-float RGBA render targets, ping-pong (the Dust Sea's pattern; the same on WebGPU and WebGL2), 1280 x 1280
  texels over 80 m (6.25 cm texels): R relief in metres, G trodden, B scuff, A staff tick. The window follows the
  walker (the engine centres it 10 m behind along the way of travel in third person) and moves in whole texels.
- Stamps (the walker's feet, the Pilgrim's hem drag and staff plants, a landing's skid) wait for a pass: at most 0.12 s
  or 8 of them. Prints are ellipses (0.36 x 0.17 m, 3 cm deep) with a soft wall and a low rim pushed out toward the toe.
- **The wind clock**: it runs at 1 / tau per second for the time on screen (tau: near 20 s, far 40 s, after 70 s).
  Each time it gains 0.02 a pass blurs every texel a little toward its four neighbours (a pair of prints softens into
  one groove) and decays it (relief e^-1 per tau, trodden e^-0.7, scuff e^-1.3, tick e^-2.2). A half float cannot hold
  a per-frame decay; a 2 % step it can. **Under reduced motion the clock runs by distance walked** (1.6 m counts as a
  second), so the trail forms as you walk and nothing changes while you stand. 9 e-foldings after the last stamp the
  map is cleared and the ground's branch is off again.
- **The cap**: the window is all the memory there is (2 x 1280^2 x 8 bytes = 26 MB of GPU memory, fixed). Trail more
  than about 50 m behind the walker leaves the window and is gone (faded over the window's last 6.4 m); in practice
  near's trail is a suggestion after a minute and gone after three. A device loss or a reload loses the trail.
- **The ground** (`tsl-material.js`, opts.trace, built only in a walk started in third person, with the figure's
  ground): one texture fetch per ground pixel in the window while anything is stamped; the slope's four more only where
  there is relief. Every term is in a branch on the trace's own uniform (on once something is stamped), so an unwalked
  ground is drawn exactly as before. Three things written the obvious way moved calm pixels by one level although they
  sat in a branch that never ran (the compiler sharing terms with the calm path): the dent's shade taken off the lit
  colour (3 pixels at the stand in after), and the scuff taken off the sheen (4 pixels on the hummock in after). Both
  are now folded into the albedo. `?view=first` builds none of it (and runs no pass); V from a third-person start shows
  the trail in first person.
- **Engine changes** (optional, inert for the Dust Sea; its 16 stills byte-identical): `trace.update` takes a sixth
  argument `{ time, reduced, walked }` (the Dust Sea's ignores it); `state().trace` includes a trace's `stats` if it has
  them; a test-only `__walk.project(x, y, z)`. `trace-none.js` is gone. Scripts-only switches: `?prof=notrace` (scene.js:
  no trace in the ground), `snowdbg`, `trdbg`, `trdbg2` (debug colours).

### Gates (trace1, final code fb7581d; README in the next commit)

- Byte-identical: look test 12 of 12 and Dust Sea 16 of 16 against `baseline-669ec0e/run1`; first person 6 of 6 against
  `baseline-fp6-seam`; consoles empty on all 46 (`trace1/stills-final`).
- Third person standing, no walking (stand, ledge, edge x far, near, after x both backends, `stills.mjs --set=tp18`):
  16 of 18 byte-identical to edge2 rendered in the same session; the two that differ are WebGL2's not-repeatable ridge
  band (rows 523 to 630; ledge-near-gl 6231 px, edge-far-gl 1027 px). edge2 itself differs from its own earlier render
  on two WebGL2 stills in the same band (`tp18-e2` against `tp18-e2b`).
- Frame time, 2880 x 1800, near, lowest of three, roots interleaved (`perftrace.mjs`; `logs/perf-final-*.txt`). Standing
  where the 60 m walk stopped, the trail in view (camera behind / in front / left / right): WebGPU batched 5.21 / 5.97 /
  5.65 / 4.91 (edge2 5.08 / 5.84 / 5.51 / 4.77: +0.13 to +0.14); WebGL2 synced median 6.0 / 6.8 / 6.6 / 5.7 (5.9 / 6.7 /
  6.5 / 5.6: +0.1). The 60 m walk, synced: WebGPU mean 6.12, worst 7.9 (edge2 5.98 / 7.9); WebGL2 9.96 / 14.6 (9.95 /
  14.1); no frame over 16.7 on either.
- The long walk (`longwalk.mjs --plan='[[2.5,9999]]' --m=430`, a circle about 74 m across, 430 m, the trail crossing
  itself): per 50 m the mean is flat, WebGPU 6.81 to 6.93 (edge2 the same path 6.65 to 6.77), worst 8.9 to 10.1;
  WebGL2 7.35 to 7.48, worst 9.4 to 9.9; the JS heap wanders 88 to 115 MB with no trend; 3674 passes, the GPU memory
  fixed. (The default plan meets water after 200 m and wanders: `logs/longwalk.txt`, also flat until then.)
- Hem (`hem.mjs`) and the camera at the edge (`camera.mjs`, near and after): the same numbers as edge2 (hem: the 60 m
  walk 1.7 cm over / 9.7 in, to the sea 0.8 / 8.9, along the bank -0.1 / 7.7; camera: never over water, lowest 3.29 m,
  largest move 0.47 m).
- Keys 1 to 3 and V on both backends, with and without reduced motion (`logs/gates-keys.jsonl`). Changing the time with
  a trail on the ground re-lights it in the new light (`relight.mjs`, both backends; `trace1/relight/`).
- `still.mjs`: fails without reduced motion and passes with it, with no trail and (`--walk=10`, the figure left 10 s to
  settle) with a trail behind: WebGPU 0 pixels change, no trace pass between the grabs; WebGL2 the figure 0, the trace
  0 passes, and 3969 pixels of far ice change (the worker's ridge mesh, as with no walk: 4079). Without reduced motion
  4 heal passes run between the grabs (the trail ages while you stand), as it should.
- Device loss (`loss.mjs`, both backends): the trail is lost, the map comes back empty, the next walk stamps it again;
  console empty. Consoles were empty on every page this pass opened.
- Trail on the right ground: by stills (`trace-surfaces.jpg`) and the debug view (`?prof=trdbg`): nothing on water or
  the bank's face where the walk to the sea stops; bare ice near-clean at the follow distance.

### Wrong or not done (trace1)

- At the follow camera's distance the trail is subtle: in far a line of soft paired dots, in after dots and a pressed
  band, in near nearly nothing outside the lantern's pool. In the 30 s clips at half size it is hard to see at all.
- Up close (first person, the hummock's ramp) the prints are round soft dark blobs in two even columns, not footprints;
  on the ramp in after they read a little like a dotted line. The hem's drag between them does not show.
- The look back from above shows the oldest part (25 s) only as a faint suggestion; past 50 m the window drops it.
- The scuff and the staff's tick on bare ice are too faint to see at the follow distance (by design, but unverified as
  "read" at all).
- The trace is the snow's: on the hummock it follows the drift, and where a slab face is snow-covered at a steep angle
  the steep mask cuts it off.
- Not checked: a phone; a running walk; a slide on the hummock (the groove stamp is untested visually); the figure
  look test (`?figure=`).

## The trace, second pass (trace2, 22 Nov 2026)

The lead accepted trace1's storage, ageing, masking and gates but not its look: two even columns of round dark dots
(first person, the hummock's ramp) read as paw prints, and at the follow distance nothing showed. The cause was the
design (discrete round stamps darkened by albedo), so the marks were redesigned; storage, ageing, the cap and masking are
as in trace1. Sheets, clips and logs: `.claude/stormwall/work/trace2/` (`sheets/trace-before-after.jpg`,
`trace-follow.jpg`, `trace-age.jpg`, `trace-backends.jpg`, `clip-trace-after.mp4`, `clip-trace-near.mp4`); "before" is
trace1 (fb7581d) served as `t1` from a worktree of its own.

- **The trough is the main mark** (`trace.js TRACE.trough`). The trace lays it itself along the walker's path (the engine
  now also passes the walker's x, z in the trace update's sixth argument), as overlapping capsules every 0.25 m, 0.3 m
  behind the walker (the hem's place): about 0.55 m wide and 3 cm deep, its width wandering by noise fixed on the ground
  (scales 1.6 and 0.4 m, up to about +-40 %) and its depth by +-35 %, so overlapping capsules agree and the edges are not
  ruled. Soft shoulders of pushed-aside snow lie beside it, only on untouched snow, the downhill one stronger by the
  ground's slope (`world.heightD` at each capsule). Its floor is pressed: the sastrugi and grain flattened about half
  (`flat`), a little greyer (`tone`). The Pilgrim's own hem-drag stamps are dropped.
- **Steps are secondary**: elongated soft dips (0.30 x 0.12 m, 1.6 to 2.8 cm) pressed into the trough's floor (added to
  it, so they deepen it rather than cut holes), pulled in to 5 cm either side of its line, jittered along, across and in
  turn by a hash of where they fell (the same walk lays the same steps). The staff's hole is barely there (5 mm).
- **Read by relief**: the per-dent darkening is now a mild uniform floor tone (`ao` 0.06 to 0.1); the relief holds out to
  a pixel of most of a metre (it was a decimetre). After's dent shade (the key's share off, per channel) now falls in the
  trough's near wall and floor.

### Gates (trace2, code ee5d5a2)

- Byte-identical: look test 12/12, Dust Sea 16/16 (`baseline-669ec0e/run1`), first person 6/6 (`baseline-fp6-seam`);
  consoles empty on all 46.
- Third person standing, no walking (tp18): every WebGPU still byte-identical to edge2 in the same session; five WebGL2
  stills differ only in the ridge band that WebGL2 does not repeat (rows 522 to 630, columns 761 on).
- Frame time, 2880 x 1800, near, lowest of three, interleaved with edge2 (`perftrace.mjs`): standing after the 60 m walk,
  camera behind / front / left / right, WebGPU 5.16 / 5.90 / 5.58 / 4.85 (edge2 5.02 / 5.76 / 5.45 / 4.72: +0.13 to
  +0.14); WebGL2 6.0 / 6.8 / 6.6 / 5.7 (5.9 / 6.7 / 6.5 / 5.6: +0.1). The walk: WebGPU mean 6.04, worst 8.0 (5.90 / 8.1);
  WebGL2 9.99 / 14.7 (9.91 / 14.7); no frame over 16.7.
- The long walk (430 m on a circle 74 m across): per 50 m WebGPU 6.82 to 6.94 (edge2 6.66 to 6.78), WebGL2 7.39 to 7.52,
  worst 9.0 / 9.9; JS heap 88 to 115 MB, no trend; GPU memory fixed.
- Hem and camera at the edge: identical to edge2. Keys 1 to 3 and V on both backends with and without reduced motion.
  Changing the time with a trail re-lights it (both backends). `still.mjs`: fails without reduced motion, passes with it
  with and without a trail (WebGL2 with a trail: the figure 0 pixels and no trace pass between the grabs; 3969 far-ice
  pixels change from the ridge mesh landing, as without a walk: 4079). Device loss: the trail is lost, nothing breaks.

### Wrong or not done (trace2)

- On a straight stretch the trough's edges still look fairly parallel at the follow distance; the wander shows more on a
  curve and up close.
- On the hummock's ramp the trough is faint (a thin line up the drift; in near barely there); the downhill shoulder's
  asymmetry is not visible at that distance.
- In near it is the faintest tonal band outside the lantern's pool; in the 30 s near clip at half size I can only just see
  it while on snow. Over bare ice it is (by design) nothing.
- Up close the steps hardly read; the trough's floor looks pressed and smooth rather than broken.
- The trough is laid along the walker's path, so it follows the walker's centre, not the hem's sway.
- Not checked: a phone; running; a slide on the hummock.
- (Not mine, seen in the clips: a melt pool at the bottom of the follow view early in the clip path reads at half size like
  a small dark hooded shape.)

## The trace, third pass (trace3, 22 Nov 2026)

`.claude/stormwall/work/trace3/` (`sheets/trace-follow.jpg`, `trace-first.jpg`, `clip-trace-after.mp4`; "before" is
trace2, ea6c69f, served as `t2`). trace2's trough read as a pale, even, ruled band (far) and a sled track (first person).

- **What made it pale**: the floor's albedo evened toward the drift's mean and greyed, and its sastrugi and grain pressed
  flat: with their shaded sides gone the floor averaged lighter than the snow around it. Now the trail has no tone of its
  own (`tone`, `ao` 0, the evening removed, the flattening a quarter); it is seen by its walls only.
- **It takes only where the snow is soft**: the trough's depth, shoulders, trodden mark and steps are scaled by
  ground-fixed patches of soft snow or crust (noise at 11 m and 3.7 m, 0.2 to 1), and its relief by the snow's thickness
  (`snowA`: more in drift, little on thin cover), so it comes and goes.
- **Not ruled**: its centre line wanders up to 8 cm about the walker's path over a few metres (ground-fixed), and each
  edge's width wanders on its own. **Narrower**: half width 0.2 m, softer shoulders. Relief up (far, near 3.0; after 1.3,
  where the lit wall had read as a line in the low sun).
- Gates (affd708; the last commit changes only after's relief constant, checked byte-identical on four calm stills):
  look 12/12, Dust Sea 16/16, first person 6/6 byte-identical, consoles empty; third person calm 16/18 identical to edge2
  (the two others WebGL2's ridge band). Standing after the 60 m walk: WebGPU +0.14 to +0.16 ms, WebGL2 +0.1 to +0.2; the
  walk WebGPU 6.05 (5.90), WebGL2 9.73 / worst 15.9 (9.59 / 14.6); `still.mjs` with a trail passes under reduced motion.
- Still wrong: where the walk starts in a crust patch the first metres behind the walker show nothing (first person
  looking back from 25 m on bearing 90); in after the sun-facing wall is a continuous pale line on curves, at about the
  sastrugi highlights' strength; in near it is nearly invisible at the follow distance.

## Sound (sound1, 22 Nov 2026: playbook step 6)

`sound.js`, generated in WebAudio: no samples, no music, no AudioWorklet, no ScriptProcessor. The Dust Sea's contract
and handling (`createSound()`, `start()` from the visitor's first gesture, the "Sound on/off" button, `?mute=1`, the
page hidden: faded and suspended, shown: resumed and faded in; a refused context is a silent no-op). Reduced motion
does not change it; nothing in it has a sudden onset (see the numbers). `world.js` loads it and hands it the world's own
queries: `ground` (height.js), `water` (the walker's wet test), `openness`, `vnoise`. The engine (`main.js`, additive)
now also gives a world's sound `x`, `z`, `timeName`, `timeTo`, `timeF` and `view`, and `step(strength, e)` the foot
event. A page drives every voice by hand: `/cur/surface/stormwall-sound/` (no picture, no GPU). Renders, spectrograms
and scripts: `.claude/stormwall/work/sound1/` (`renders/`, `spectra/`, `scripts/render.html` and `render.mjs`, the
offline renders; `analyze.mjs`, the numbers; `label.mjs`, the spectrograms).

### No loops

Every noise bed is a **scatter**: segments of 3 to 12 s taken at random offsets from a noise buffer, each at a slightly
random rate (0.94 to 1.06), cross-faded at equal power; every slow movement (gusts, breathing, the wall's swells, the
roar's band, the ice, the laps) is a seeded random process in JS. A layer at rest schedules nothing. Checked by the
autocorrelation of the render's envelope (RMS per 50 ms; full band and under 200 Hz, 200 Hz to 2 kHz, over 2 kHz), its
largest value past the envelope's own decay, out to a third of the render: in 240 s beds and 180 s holds of each event
voice, at most 0.22 (far), 0.19 (near), 0.18 (after), 0.15 (squall), 0.21 (under), 0.21 (dome), at scattered lags: no
repeat. The same measure finds the Dust Sea's 13.3 s noise loop at once (0.71 at 26.6 s under 200 Hz).

### The voices (what makes each, what drives it)

| voice | how it is made | driven by |
|---|---|---|
| wind, far | thin and high: white noise 4.2 to 9.5 kHz breathing (seconds-long random swells), a little low body and mid air | `timeName` and the time's `FIGURE.wind.strength` (params.js; the levels follow it, and a squall's wind on top, by powers); `windDirRel` (brighter in the face, panned to its side); `exposure` |
| wind, near | heavy and low: stereo pink under 360 Hz, two mid bands (380 and 900 Hz) with their own gusts and flutter; gusts (1.3 to 1.65 x for 1.5 to 7 s, faster up than down) lean on it | the same |
| wind, after | washed out, falling away: low and quiet, filters closed, few gusts | the same |
| the wall | far: a sub-bass pressure (brown noise under 40 to 55 Hz) swelling irregularly, a faint 110 Hz band a laptop can play; near: also a wide low roar (stereo pink about 160 Hz, its band wandering); after: receding | `timeName` (blended by `timeF`); panned to the look's wall bearing against `listenerYaw` |
| ice: groan | a buffer: 28 to 46 Hz with a slow pitch fall (to 0.62 to 0.84 of it) and partials 2.03, 3.07, 4.6 x; irregular stick-slip pulses of low noise (a creak); 4.5 to 9 s | its own seeded stream: far one every 15 to 50 s at 450 to 3200 m, near 8 to 28 s at 300 to 1800 m, after 30 to 95 s at 700 to 4200 m; groan / crack shares per time (no ping: taken out 23 Nov 2026); a random bearing, panned against `listenerYaw`; level and lowpass by distance; a generated 3.4 s reverb |
| ice: crack | a short burst and 2 to 6 sub-cracks (the fracture running), a low thump, a long low tail (0.6 to 1.6 s decay); the top taken off by distance | the same |
| water | laps: low noise swells (260 to 560 Hz) with a slap at their crest, every 0.9 to 3.8 s; sloshes under the edge: a falling resonant band (380 to 650 Hz down to half) and a gulp, every 2.5 to 11 s; the open sea's slow swell (under 260 Hz) | the nearest water within 13 m: the world's `water` probed in a ring of 8 bearings at 1.5, 3.5, 7, 13 m (one radius a frame), panned to it; the open sea where `openness` is not 0 at the water found (it is exactly 0 in the pack) |
| steps | snow: a grain crunch with stick-slip squeaks (0.9 to 2.4 kHz, a few ms each); bare ice: a dull tick (lowpassed at 0.9 to 1.6 kHz, a 140 to 230 Hz body) and a short slip (2.5 to 4.5 kHz) | `step(strength, e)`; snow or ice from the ground under the foot (below); quieter in a squall |
| the staff | every other step in third person, 20 to 60 ms after it: on ice a wooden knock (330 to 430, 880 to 1100, 1650 to 2150 Hz modes) with a faint ring (2.9 to 4.3 and 5.2 to 6.8 kHz, 0.1 to 0.35 s); in snow a soft stab; `strike()` the same, louder | `view`, the ground |
| cloak | pink noise 550 to 1200 Hz fluttering (a 9 Hz control signal through its own scatter), quiet | the wind's strength, `walkerSpeed`, gusts; nearly gone in the dome |
| lantern | the faintest metal creak on 12 % of staff plants (more running), at -50 dB under a step | steps |
| squall | a gusting roar (100 to 500 Hz), grit of blown ice (3 to 4.2 kHz, fluttering at up to 40 Hz), the calm world's top closed to 1.1 kHz, the ice voices down | `squall`, `squallWind` |
| flash | a faint electrical hiss (6.5 to 12 kHz, crackling) while the light is up; each rise past 0.15 is followed by a boom: 30 to 120 Hz noise and a 34 to 44 Hz glide, 0.9 to 1.6 s rise, 2 to 3 s fall, rolling irregularly; no thunderclap | `flash`; delay `flashDist / 343` s, or 4.5 to 10 s seeded; panned to `flashYaw` |
| the light under the ice | a low tone 36, 104, 219 Hz (apart, so nothing beats: 36 with 49.7 Hz beat at 13.7 Hz, a growl), wide low noise left and right, a glassy shimmer (narrow noise bands at 2.3, 3.2, 4.4, 5.8 kHz, each swelling at random); a little higher and brighter rising, lower and darker going; the calm bed ducks 4.4 dB | `under`; panned to `underYaw`, or moving left to right over its pass |
| the dome | the outer world down 20 dB and under 380 Hz (in 0.25 s, back in 0.6 s: a door), the cloak still, a faint ring from the staff (2967, 4411, 6229 Hz, each wandering a few hertz), a close low pressure; no ice voices | `dome` |

**Snow or bare ice under a step**: bare where `ground()[3]` says new, refrozen or thin ice, on a pressure ridge's
blocks in part, and in wind-cut patches on the floes (a JS value noise long along the wind, the shape of the shader's
bare patches). The shader's patches are a baked texture with no CPU twin, so a step can sound like snow on a patch
drawn bare, and the reverse; a JS port of the shader's large snow terms, or a readback, would fix it.

### For the events: the names `update()` reads

All optional, 0 at rest, merged from the director's `sound()` hook (engine `events.js`); each is eased in the module, so
a value may jump:

| name | range | meaning (transit.js today) |
|---|---|---|
| `squall` | 0..1 | the squall's density at the listener (`S.sigma` / presence) |
| `squallWind` | 0..1 | its wind on top of the time's (`S.windK`) |
| `flash` | 0..1 | the sheet light's envelope (`S.flash.e`); a boom follows each rise |
| `flashYaw`, `flashDist` | rad, m | optional: the flash's world bearing (`S.flash.dir`), its distance |
| `under` | 0..1 | the light under the ice at the listener (the flood) |
| `underYaw` | rad | optional: the bearing it is going toward |
| `dome` | 0..1 | the staff's hold (`hold.k`) |

### Measured (offline: OfflineAudioContext 48 kHz stereo, update() at 30 Hz, seed 7; ffmpeg ebur128)

| render | peak dBFS | integrated LUFS | LRA | largest onset (50 ms vs the second before) |
|---|---|---|---|---|
| bed-far (60 s, standing) | -14.6 | -32.4 | 3.9 | +6.8 dB |
| bed-near | -12.3 | -26.7 | 3.7 | +6.2 |
| bed-after | -19.8 | -36.3 | 1.9 | +5.9 |
| Dust Sea calm bed, same way | -11.4 | -25.9 | 5.8 | +3.8 |
| walk-snow-ice (20 s, far) | -13.0 | -32.2 | 1.3 | +6.8 |
| water-edge (20 s, near) | -9.4 | -24.4 | 2.2 | +5.5 |
| ice-voices (each twice, far) | -10.0 | -30.4 | 6.3 | +9.5 (a crack at 600 m) |
| squall (40 s) | -11.0 | -24.3 | 4.0 | +5.4 |
| flash (twice, half squall) | -9.0 | -24.2 | 4.7 | +7.5 (the boom) |
| under-ice (passing) | -9.6 | -25.1 | 5.5 | +5.4 |
| dome (in the squall) | -6.2 | -21.8 | 24.1 | +7.3 (the door opening, over 0.6 s) |
| tour (90 s) | -6.0 | -24.5 | 15.2 | +7.2 |
| worst case (every voice at once, 30 s) | -6.0 | | | |

Every render: peaks at or under -6 dBFS (the soft clip's knee starts at -6 and holds at -4.2), DC under 3e-5. The
three times sit 6 and 10 LU under near, near level with the Dust Sea's bed. Solo renders (`flash-solo`, `under-solo`,
the voice without the calm bed) for the spectrograms. The loudest step's 50 ms: bare ice -35 to -37 dBFS, snow -40
(no bed). Live (640 x 360, both backends, sound on and off): console empty; the output about -28 dB RMS in near with
sound on, silent muted; hidden: suspended, shown: running; suspended and resumed from outside: running again.

**Nodes**: 96 always (scatters, filters, panners, 6 oscillators, 2 convolvers, the clip), live peaks 135 to 159 in the
renders, 196 with every voice at once; every one-shot disconnects itself at its end. The offline tour ran 21x faster
than real time with the JS; buffer synthesis on a voice is a few milliseconds on the main thread (a groan or crack every
8 s or more; a step's buffer each footfall, as on the Dust Sea).

### Not heard, not done

- **Nobody has heard any of it.** The numbers and spectrograms say levels, structure and no loops; they do not say it is
  frightening, or not silly. Least sure: the light under the ice (a low tone of three sines could read as a synth), the
  ping (real sea-ice chirps vary; this is one formula), the squall's grit (flutter could read as static), the dome's
  ring (steady sines, if barely), and the water (laps by formula). Judge `tour.mp3` with the sound on.
- The events are not connected: transit.js has no `sound()` yet; the names above are for that.
- No real phone; the visibility and suspend paths were tried in headless Chrome only.
- Snow or ice under a step is an approximation of the drawn snow (above).
## The events (events1, 22 Nov 2026: playbook step 5)

Two events on the engine's director: the **transit** (the wall comes over you; it comes to you) and the **hold** (plant
the staff; the visitor calls it). Code: `transit.js` (the def, its phases and every number), `transit-shade.js` (the
squall and the light under the ice in the world's shaders). Logs, scripts, frames, sheets and clips:
`.claude/stormwall/work/events1/` (`sheets/transit-phases.jpg`, `transit-backends.jpg`, `transit-starts.jpg`,
`hold.jpg`, `transit-reduced.jpg`, `clip-transit.mp4`, `clip-transit-first.mp4`). "Before" is the trace pass's tip
(846100c), served as `base` from a worktree of its own.

### The transit: what each phase does (seconds at scale 1)

The three held looks are its stages; this is the passage between them.

| phase | s | what you see | how it is drawn |
|---|---|---|---|
| approach | 40 | the light comes (the time goes to near, at once if it is not near); a grey band of squall comes out from under the shelf and across the far plain, 3.4 km to 1.5 km; the wind rises; the light under the ice runs past in pulses toward you | a slab of blown snow: its leading face a plane across the wall's bearing (-4), opacity a closed-form integral of a clamped ramp along each ray; its top (300 to 380 m) dissolved by alpha, broken; the face billowed at three scales, paler and denser at its foot, darker high up in the shelf's shade, a faint lean of falling snow; it bends along its length by a slow noise. The runs: pulses of the light under the ice travelling from the wall, along the river |
| front | 12 | the leading face crosses the last 1.5 km, slowing over its last 200 m; the blown snow ahead of it greys the far ice first and thickens toward you; the towers are taken one by one; the light on the ice goes (the shelf over the plain); the view lifts toward it and the hood turns to it | the same slab; the blown snow ahead of the face an exponential in distance from it and in height, integrated in closed form; the near surfaces darkened by up to 45 % as it comes |
| inside | 45 | the squall: 50 m of visibility at first, 15 to 20 m at the core, gusting; curtains of blown snow drifting along the wind and leaning; darker overhead than at eye level; the lantern the main light (its pool brighter, its glow in the snow); every 3 to 7 s sheet light, one to three slow swells, the towers standing in it as dark shapes far larger than they are; from 12 s the light under the ice floods past beneath you; the walker is pushed and slowed by the wind, the cloak streams, the camera comes in (9.5 m) and shakes a little in the gusts; the trail fills in (12x); the time goes to after under the murk 4 s before the end | the slab's density 3 / visibility per metre, a clear pocket about the camera (7 m in third person, 1.1 m in first) so the figure reads; three slices along the ray at fixed depths (shares of the visibility), each a noise in the wind's frame drifting with it, add or take away snow with parallax (fewer overhead); the squall's light: eye level, overhead, from below (the light under the ice where you stand), the sheet light (a broad swell from a bearing, the five placed towers as soft tapered shades 6x their height and 5.5x their width, only those the face has taken), the lantern's glow (the single-scattering integral of a point light along the ray). Deep inside the sky, the ground's outer bands (from 300 m, and from 30 m at the core), the ridge mesh, the placed things and the streamed towers are not drawn at all; the veil takes their pixels. The flood: a soft band 96 m across moving at 9.5 m/s, its edge and strength wandering, through the fractures, the joints between floes and thin ice, a little through snow, never up a standing face; it breaks out at the water's rim |
| clearing | 20 | the trailing edge comes from bearing 34 (after's low sun): the murk thins from that side, the warm light leaks in low first, the squall goes away behind; the camera turns toward the light | the trailing face: a second plane and ramp (soft over 260 m), on its own bearing; the warm light a forward-scattering lobe about the low sun's direction, low in the sky |
| after | 60 | after's calm look; the squall recedes behind you and is gone by about 50 s | the trailing face moving away, the slab's presence eased out |
| return | 12 | the air settles back to far (a 6 s cross-fade) for the next wall | the engine's change of time; the scene's cross-fade lengthened once (`TSTATE.fadeNext`) |

**Schedule**: the first 60 to 90 s after ready (seeded by `?seed=`), then 180 to 420 s after the last one ended: a wall
every 6.2 to 10.2 minutes start to start. With `?test=1` nothing is scheduled unless the URL asks.

**To see it on purpose**: `?transit=now` (the approach 3 s after ready; face the default heading, the wall ahead);
`?transit=front`, `?transit=inside`, `?transit=clearing` straight to a phase; `?transit=fast` everything at 4x;
`?transit=off`. Scripts: `__walk.transit.start/skipTo/hold/raw/state` and `__walk.transit.pose({ flash, flashDeg,
gust, clock, flood })` (fixed values for stills).

**The changes of time** are the engine's own (keys 1 to 3 go the same way): Stormwall's times are three sets of
materials and a change is a cross-fade of the canvas (2.4 s), not a blend of numbers, so "toward near" is a cross-fade
at the approach's start (only if the time is not near; the default is near), "to after" happens under the murk, and the
return to far is a 6 s cross-fade.

**Keys 1 to 3 while it is live**: the transit ends cleanly and the time goes to the one asked for. Asked for another
time, the squall stays until the time's cross-fade has taken its first frame (so the squall is in the fading frame and
gone under it); asked for the time already on screen, the squall eases out over 1.2 s. Every uniform of the event is
written back to calm on release (`TU.on` 0: the shaders take no branch); the time's own uniforms are never touched.

### The hold (the staff: F or Space, a 500 ms long press on touch, only standing)

- **Inside the squall** (wherever the squall's density at the visitor is over 0.3): a dome of stillness 9 m across about
  the staff, formed over 0.8 s, held while you stand where the staff went in, let go over 1.2 s when you walk. It is a
  soft round hole in the snow (a Gaussian's integral along each ray, no edge to draw), the curtains streaming round it
  (their noise deflected by a flow about a cylinder, none inside it), the flood under the ice parted round it with a
  short wake behind, the camera's clear pocket shrunk so the dome's clear air reads; the wind on the figure drops (the
  cloak hangs) and the walker is not pushed; the Pilgrim braces on the staff. Done inside the transit's own `strike(e)`
  hook (the director's one-live-at-a-time rule would block a separate event); the def has `call: { cooldown: 0 }` only
  so that it hears the strike, and never "calls" anything.
- **Outside it** (calm, the approach, after): the answer. The light under the ice gathers under the staff's foot (0.8 s)
  and runs out once as a ring (7 m/s, to about 25 m, gone by 4.6 s), seen only through the fractures, the floes' joints
  and thin ice. Under reduced motion it is one glow under the staff, no ring.
- One line in the DOM controls hint: "F or Space (long press on touch): plant the staff and hold your ground." (`surface/stormwall/index.html`; nothing in the canvas).

### Reduced motion

Five held states (approach, front, inside, clearing, after), cut and cross-faded by the engine (0.4 s) at each phase's
start; the time's own cross-fades 0.4 s. Nothing streams (the curtains' clock, the runs and the flood stand still; the
flood a still glow about you), nothing shakes, no gusts reach the wind (the squall's wind is the whole wind, steady), the
camera's turns toward the front and the light are cuts. One sheet-light swell inside (3 s up, 4 s down, from 18 s). The
dome only clears the air.

### For the sound pass (`sound()`, every frame, no audio yet)

`transitWind` 0..1.2 (the squall's wind, gusting, 0.15 of it under the dome), `transitSquall` 0..1 (its density where the
visitor stands, by the core's), `transitFlash` 0..1 (the sheet light's envelope: thunder after it by distance),
`transitUnder` 0..1 (the light under the ice where the visitor stands: flood or runs), `transitDome` 0..1, `transitAnswer`
0/1. All 0 when nothing is live.

### Engine changes (optional, inert for the Dust Sea: its 16 stills byte-identical)

- `events.js`: an event's `update` may return `time` (a time of day: the engine changes to it by its own blend) and `end`
  (ends it now, released the same frame); an event may have `timeKey(name)`, called when the visitor asks for a time
  while it is live; `director.timeKey`.
- `main.js`: keys 1 to 3 and the time buttons go through `userTime` (the live event hears them first); an event's `time`
  is passed to `setTime`.

### How it is drawn, and what it costs

- **Two sets of materials per time.** Every time's materials are built twice: the calm set exactly as before, and a set
  with the transit's shading (`scene.js matsTOf`). The scene draws the transit's set only while the squall or the light
  under the ice is drawn (`TU.on` or `TU.glow`), compiled off the frame 2.5 s after the start (at once for scripts) and
  with every new time. Built into the calm shaders behind branches never taken, the same code cost 0.15 to 0.2 ms a frame
  on WebGPU and moved calm pixels (172 levels on the sky in first person, two figure pixels on WebGL2).
- **Over the ground** the squall is worked out at the mesh's vertices (it is linear in the colour under it: `col A + B`,
  one vec4 varying): per pixel inside the ground's own shader it cost about a millisecond on WebGL2. **Over the sky** it
  is a veil of its own, worked out at half resolution into a target and read at full resolution. The towers' shades
  in the sheet light take their bearing, size and whether the face has taken them from per-frame uniforms (per pixel with
  their own trigonometry they cost 1.2 ms). The face's look is worked out only where a ray meets it (a ray looking away
  met its plane millions of metres off, and its noises read there sampled the texture at random: 3.4 ms).
- Over the figure (the engine's event fog hook) the squall is worked out per pixel, without the curtains (built into the
  cloth's shader they moved two calm pixels on WebGL2) and at half its density, so the Pilgrim reads.

### World changes

- `scene.js`: `makeGraphics({ transit })` builds every time's materials with the transit's shading; a veil mesh over the
  sky while the squall is drawn (the sky itself hidden deep in it); `TSTATE.active` (the time on screen) and
  `TSTATE.fadeNext` (one longer cross-fade). Script switches: `?prof=notransit`, `?sw=keepsky`.
- `tsl-material.js`: the squall over the ground, the ridge mesh, the towers and growths, the sparks and lights
  (transmittance), the flood and the answer under the ice and at the water's rim, `skyVeil`. Built only with
  `opts.transit` (the walk); the look test's materials are unchanged (its 12 stills byte-identical).
- `world.js`: `events: [transit.def]`.

### Gates (events1)

Logs in `work/events1/logs/`; stills in `work/events1/stills/`.

- **Calm stills byte-identical**: look test 12 of 12 and Dust Sea 16 of 16 against `baseline-669ec0e/run1`; Stormwall first
  person 6 of 6 against `baseline-fp6-seam`; consoles empty (`stills/calm-final`). Third person standing (stand, ledge,
  edge x three times x both backends, `tp18`) against `base` (846100c) in the same session: all 9 WebGPU byte-identical;
  WebGL2 differs on 5 only in the ridge mesh's band (rows 522 to 630, and the edge's far band, rows 523 to 536, which
  `base` repeats exactly but this build's slower start lands differently); laid again and held at the same origin
  (`one3.mjs`) those 5 are byte-identical (`logs/tp-gl-ridgeheld.txt`).
- **After a full transit** (8x, standing, a strike in the approach and one inside, waited until the return's far has
  landed), a calm still equals a fresh far still: first person byte-identical on both backends; third person differs
  only in the figure's own outline and contact (58 and 64 pixels, its cloth's idle motion at another moment), nothing
  of the squall or the light under the ice left (`TU.on` 0, `TU.glow` 0; `logs/afterclean.txt`).
- **Seeded stills of every phase on both backends**: `sheets/transit-backends.jpg` (front, core, flash, clearing;
  WebGPU and WebGL2 look the same), `transit-phases.jpg` (eight phases, follow and first person), `transit-starts.jpg`.
- **Console sweep**: the transit at 8x while walking and turning, a strike in the approach and one inside, to its end:
  WebGPU and WebGL2 x third person, third person reduced, first person: all six empty, every phase visited, each ends
  in far with nothing drawn (`logs/sweep.jsonl`).
- **Cost** at 2880 x 1800, interleaved with `base`, lowest of three (`logs/perf-calm-*.txt`): calm standing within 0.01 ms
  on WebGPU (all 14 views) and within 0.1 ms on WebGL2 synced (equal at 11, +0.1 at h45, h315, ledge); the 60 m walk
  WebGPU 6.07 / 7.8 worst (base 6.08 / 8.0), WebGL2 10.16 / 14.5 (base 9.97 / 15.3). Inside the event
  (`perfev.mjs`, the stand, eight held poses x the camera at 0/90/180/270 from the wall's bearing, lowest of two;
  `logs/perf-event-*.txt`): **peak phase the approach**: WebGPU 7.74 (approach, toward the wall), WebGL2 9.0 (same);
  front 6.6 to 7.1 / 7.6 to 8.2; inside 4.9 to 6.8 / 5.9 to 7.7 (cheaper than calm: the far ground is not drawn);
  the hold 5.1 to 5.6 / 6.1 to 6.6; clearing 7.0 to 7.5 / 8.1 to 8.6. The 60 m walk through the core: WebGPU mean
  5.56, worst 7.5; WebGL2 9.72, worst 15.1; no frame over 16.7.
- **Reduced motion** as a designed state: `sheets/transit-reduced.jpg` (the seven held states). `still.mjs` in calm fails
  without reduced motion (11.3 to 11.8 thousand figure pixels) and passes with it on both backends (WebGL2's ridge mesh
  landing 4079 far-ice pixels, as before); inside the transit (`still2.mjs --qs=transit=inside --wait=900`): fails
  without (every pixel: the curtains stream), passes with it on both backends, 0 pixels of the whole frame (`logs/still-final.jsonl`).
- **Keys and verbs** (`keys.mjs`, both backends, and WebGL2 with reduced motion): 3 inside ends it and lands in after; 2
  in the approach (near on screen) eases it out and ends it in near; 1 in the clearing ends it in far; V twice inside
  (first, third); F inside holds the dome (1.0) and walking lets go (0); Space in calm starts the answer; a device loss
  inside: the page comes back, the transit still inside and drawn, no error. Consoles empty.
- **The camera at the edge and the hem in calm** unchanged (`camera.mjs`, `hem.mjs`, `cur` and `base`, identical numbers:
  never over water, lowest 3.29 m, largest move 0.51 m; hem 1.7 / 9.7 cm, 0.8 / 8.9, -0.1 / 7.7). Inside the transit at
  the edge start (`camera2.mjs --inside=1`, both backends): never over water in any scenario (boom 9.5 m; lowest 1.96 m
  over ice or water, largest move 0.21 m).

### Wrong or not done (events1)

Seen in my own stills at 100 % (WebGPU and WebGL2 alike):
- **The front's face up close is a flat grey.** From about 300 m in it fills the sky as an even grey with a fine lean
  of falling snow; it reads as weather but has little of the billowed mass that it has at 600 m and more. The dread comes
  from the light going and the horizon greying, less from the face itself.
- **The far ice goes first only in a thin band.** From the follow camera (4 m up) everything past 300 m lies within a
  degree of the horizon, so the face's foot crossing the plain is a few rows of pixels until its last 200 m. The towers
  are taken one by one (the 820 m one at about 4 s into the front), but the default view holds only one of them.
- **The towers' shades in the sheet light** are soft dark spindles; from the ledge their foot fades a few degrees above
  the horizon, so they seem to float (`transit-starts.jpg`).
- **The dome reads weakly from the follow camera** (a little clearer air and ground about the figure, `hold.jpg`); in
  first person it is plain. The curtains' streaming round it shows only in motion.
- **The curtains** read mostly as soft leaning bands in the upper frame; at eye level they are faint in stills.
- **The flood under the ice** from the follow camera reads mostly as a violet cast of the near ground and the low snow;
  its passing is seen in motion, not in a still.
- **The clearing** in the follow view is a warm sepia haze over everything for a few seconds before the ice comes back.
- **The answer** outside the squall is faint (as asked) and from the follow camera hard to see after its first second.
- The lantern's glow in the snow rises as a broad warm column above it.
- The changes of time are the scene's canvas cross-fades (2.4 s, the return 6 s): walking during one, the old frame
  ghosts over the new.
- Not checked: a phone; the transit at 1x in first person beyond the clip's 32 s; the first transit's compile on WebGL2
  in a live (not scripted) page (its set is compiled in the background 2.5 s after the start; if a transit started before
  that, its first frame would compile it); sound (none yet).

## The events, second pass (events2, 22 Nov 2026)

Rebased onto the sound pass (bf662ad). Sheets, clips and logs: `.claude/stormwall/work/events2/` (`sheets/transit-before-after.jpg`,
`flash-towers.jpg`, `transit-phases.jpg`, `transit-reduced.jpg`, `clip-transit.mp4` with sound, `clip-transit-first.mp4` with sound).
"Before" is bf662ad, served as `base`.

- **Sound**: `sound()` now gives the sound module's names: `squall` (the squall's density where the visitor stands), `squallWind`,
  `flash` with `flashYaw` (its bearing) and `flashDist` (1.8 to 6.8 km inside, 4 to 9 km in the front; the boom arrives
  `flashDist / 343` s later), `under` with `underYaw` (the way the flood goes), `dome`. A 4x transit with the sound on, 640 x 400,
  both backends: console empty, every input reaches its peak (`work/events2/logs/soundlive.jsonl`). The clips' sound is an
  offline render (sound1's renderer) fed the page's own sound inputs logged frame by frame while the clip was recorded
  (`?soundlog=1`), muxed in; not a recording of the page's audio.
- **The towers in the sheet light**: each placed tower's shade is a structure: a wide base, three stepped shoulders different
  on each side, jagged sides, a slight lean, a broken top, firm edges; 9x its height (at most 50 degrees) and 4.5x its width at
  the foot (at most 3.5 degrees), so the 820 m one is cut off by the top of the frame from the stand; nearer ones darker; its foot
  fades into a lit band of low snow along the horizon. Only the towers the face has taken. None over the figure.
- **The front's face**: a dark billowed body (two broad octaves, larger lobes near) over a pale boiling roll of blown snow at its
  foot, 26 m high +-24, uneven along the front; no streak texture. The ice dims from when the face leaves the shelf (3.6 km), so its
  lit foot stands against dark ice for the whole approach; the camera's turn toward it aims at bearing -30, where the 820 m and
  4.2 km towers are taken.
- **The light under the ice**: veins along the joints between floes and a net of fractures (a noise's zero lines, at least a few
  pixels or 0.3 m wide), a glow through thin ice, dark under snow, strongest within 45 m of the walker; the flood's front bright and
  sharp, its tail long. Worked out only where it is, the net only within 90 m.
- **The clearing**: the trailing edge narrower (90 m) and torn into rags along its length (+-70 m); the warm light a narrow low gap
  at the sun's bearing, overhead dark grey.
- **The dome**: the curtains stream thicker just outside its edge (wrapping round it); the lantern's pool brighter inside it.
- **The lantern's glow**: falls off fast away from the lantern (no column).
- **The changes of time not under the squall** (the approach from far or after, the return to far) wait until the visitor stands,
  at most 12 s into the approach or 20 s into the return, and fade over 4 s and 6 s. The return is now 28 s.

### Gates (events2, code 5749fb1; sheets and clips of 29c0bc8 with the light under the ice's two later cost commits)

- Byte-identical: look test 12/12, Dust Sea 16/16, first person 6/6; third person WebGPU 9/9 against bf662ad; WebGL2's 7 that differ
  (the ridge band) byte-identical with the ridge mesh laid again and held (`logs/tp-gl-ridgeheld.txt`).
- After a full transit: first person identical on both backends; third person 73 / 79 pixels of the figure's own outline.
- Console sweep, six configurations: empty. Keys 3/2/1, V, F, Space, device loss: as events1, both backends and reduced. `still.mjs`
  fails without reduced motion and passes with it, calm and inside, both backends. Camera at the edge and the hem: as `base`; inside,
  never over water.
- Cost, 2880 x 1800 (`logs/perf-*`): calm WebGPU within 0.02 ms on all 14 views; **calm WebGL2 +0.1 to +0.2 ms on 9 of 14 views and
  the walk +1.0 ms mean (10.9 against 9.9), reproduced on a second run: not met, cause not found** (events1 met it before the rebase).
  Inside the event: WebGPU peak 7.97 (clearing), walking worst 8.8; **WebGL2 peak 10.5 (clearing, toward the light), approach 10.1,
  front 9.8: over 9.0, not met**; walking worst 15.9.

### Wrong or not done (events2)

- WebGL2 cost above. The light under the ice, in the clip, flares to white shapes on bare-ice patches as the flood passes.
- The clearing still has a warm band across most of the frame's width, if no longer the whole frame.
- The towers' shades are firm shapes now; from the stand facing one squarely it rises from the lantern's height (the horizon) behind
  the figure.
- The dome is clearer than events1's from the follow camera, still not a strong pocket.
- Not checked: a phone; the sound by ear.

## The events, third pass (events3, 22 Nov 2026)

Sheets, clips and logs: `.claude/stormwall/work/events3/` (`sheets/underice-before-after.jpg`, `towers-clearing-before-after.jpg`,
`transit-phases.jpg`, `clip-transit.mp4` and `clip-transit-first.mp4` with sound by the offline method). "Before" is bf662ad (`base`).

- **The light under the ice, seen through it**: along each fracture (the joints between floes; a net of a noise's zero lines within
  90 m of the walker) a dim core and a soft glow a few times wider; lit in stretches at depths varying along it; strong through thin
  and clear ice, faint through thicker ice (the ice's own thickness noise) and a tenth through snow; the surface's grain over it;
  violet-white through a saturating curve (never clipping); the thin ice's own glow far below the fractures'. The flood a band 22 m
  half-deep, its front soft and its tail fading over about 2 s. The bare-ice patches no longer flare; in a still it is a faint net.
- **The WebGL2 calm cost** (events2: the walk +0.3 to +1.0 ms, standing +0.1 to +0.2): bisected on the 60 m walk, WebGL2, interleaved,
  three runs (`work/events3/logs/walkperf*.jsonl`): base 9.87 to 10.00; ours 10.28 to 10.35; ours with `?events=off` 10.40 (so not
  the event running); ours with `?prof=notransit` (no transit materials, no squall over the figure) 10.00; ours with
  `?prof=nofigfog` (only the figure's squall off) 10.00 to 10.06. **The cause: the squall built into the figure's materials** (the
  engine's event fog hook). Putting the squall's uniforms in the render group did not change it (10.34), nor a lean form of it
  (10.30): any of it in the cloth's shaders costs the same. It is gone: the figure takes no squall (it stands in the camera's clear
  pocket; it now reads as a black silhouette in the snow). `?prof=figfog` builds the lean form again (scripts only).
- **Towers**: nearest dark but never black (0.82), further paler and softer-edged; lit snow drifting across their lower third; the
  low layer at their feet uneven along the horizon (thicker in places, gaps), no ruled band.
- **Clearing**: the warm light is a wide, low gap on the horizon at the sun's bearing, its top torn, raking along the ice toward the
  eye; nothing warm higher than a few degrees; the murk overhead stays dark until late.
- The dome: not touched.

### Gates (events3, code 832a45c)

- Byte-identical: look test 12/12, Dust Sea 16/16, first person 6/6; third person 16/18 against bf662ad (all 9 WebGPU), the two WebGL2
  that differ in the ridge band (ledge near and after; laid again and held they were identical in events2 with the same calm code).
- After a full transit: first person identical on both backends; third person 73 / 80 pixels of the figure's own outline.
- Sweep at 8x, six configurations: empty. Sound on, `?transit=fast`, both backends: empty. Keys, V, F, Space, device loss: as before,
  both backends and reduced. `still.mjs`: fails without reduced motion, passes with it, calm and inside, both backends. Hem and the
  camera at the edge: as `base`; inside, never over water.
- Cost (2880 x 1800): calm WebGPU within 0.03 ms on all 14 views (walk 6.09 / 6.10); calm WebGL2 equal on 13 views, +0.1 on far
  (walk 10.05 / 9.95). Event WebGPU peak 8.05 (clearing); walking worst 8.0. **Event WebGL2 peak 9.9 (clearing, toward and right of
  the light), approach 9.6, front 9.3: still over 9.0**; walking worst 16.4 (none over 16.7). Of the WebGL2 approach's extra (about
  1.6 ms over calm at that view): the sky veil about 0.4, the curtains 0.2 to 0.4, the ground's per-vertex squall and its under-ice
  light the rest (events1's splits); 9.0 would need the veil or the ground's light cut back further.

### Wrong or not done (events3)

- WebGL2 event cost above 9.0 in the approach and the clearing.
- The light under the ice in the follow view is now very faint (in the dark core it is a few soft lines near the figure); in first
  person a lit fracture can still run as a long soft curve.
- The figure takes no squall: a pure black silhouette in the snow.
- The dome's pocket from the follow camera: not reworked.

## The events, fourth pass (events4, 22 Nov 2026, code 9abd7b1)

Sheets, clip and logs: `.claude/stormwall/work/events4/` (`sheets/events4-before-after.jpg`, `transit-phases.jpg`,
`clip-transit.mp4` with sound by the offline method). "Before" is events3 (832a45c).

- **The figure veiled, without touching its shader**: events3 left it a pure black silhouette in the snow (any squall in the
  cloth's shaders cost WebGL2 0.3 to 0.4 ms a walking frame in calm). Now the transit drives the figure's existing haze
  (`figure-light.js`: the colour toward a horizon colour by `1 - exp(-d haze)`; `TSTATE.fig.haze`, `.horizon`): per metre the
  squall's density about the camera and the figure, more in a flash, toward the squall's own light. Written back to the time's
  own values when the transit ends. No new shader code on the figure.
- **The clearing's gap**: the warm light a soft, wide boundary at the sun's bearing, its top torn at three scales, the murk
  hanging into it in ragged curtains, graded from the horizon; narrow at first, widening over the phase.
- **The light under the ice**: two to three times brighter within about 30 m of the walker, in shorter lit stretches, nearly
  gone in a flash (the sheet light outshines it).
- Gates: look 12/12, Dust Sea 16/16, first person 6/6 byte-identical; third person 16/18 against 832a45c (the two WebGL2 ridge-band
  stills); calm cost WebGPU within 0.02 ms on 14 views (walk 6.09 / 6.10), WebGL2 within 0.1 on 14 views (walk 10.03 / 9.94);
  sweep, `still.mjs` (calm and inside, reduced) and the clip's console empty (`work/events4/logs/`).

## Polish, first pass (polish1, 22 Nov 2026)

Sheets and logs: `.claude/stormwall/work/polish1/` (`sheets/trace-floor.jpg`, `sheets/hold-pocket.jpg`). "Before" is 9abd7b1,
served as `base` from the detached worktree `W/polishbase`.

- **The trail clearest just behind the walker** (`trace.js`, f2c9137): **reverted by the lead in 447dcf0.** It floored
  trace3's soft-snow factor within 12 m of the walker; from the follow view that brought back a pale, even, ruled stripe over
  the young trail. `trace.js` is as trace3 left it; `polish1/sheets/trace-floor.jpg` shows the reverted code.
- **Hold your ground from the follow camera** (`transit.js`, `transit-shade.js`, the transit's material set only): events1 shrank
  the camera's clear pocket to 2.5 m while holding, so from 9.5 m off the dome sat behind 7 m of snow and the hold made the
  view murkier. Now the camera's pocket stays as it was (7 m); the dome takes out 1.6 of the snow's mean at its middle (was 1.3);
  a standing wall of blown snow streams round it at eye level (`murk`: where a ray leaves a cylinder 1.3 radii about the staff,
  so never between the eye and the staff from outside; thin where the ray grazes the cylinder, fading by 5 m up and into the
  ground it meets, broken by two octaves of noise streaming round with the wind's sense: no edge, no ring); the boom eases back
  `dome.back` (2.5 m) while it holds (the director's `camera()` hook; none under reduced motion, none in first person); the
  lantern's pool brighter (`dome.lamp` 3.0 on the storm lamp multiplier, was 1.8). On the ground, where the squall is worked
  out at the mesh's vertices, the dome's clearing fades out from 16 to 30 m: grazing the dome's middle, the long far triangles
  drew bright rows at the horizon beside the lantern.

### Gates (polish1, code 573d637)

- Byte-identical: look test 12/12 and Dust Sea 16/16 against `baseline-669ec0e/run1`, first person 6/6 against
  `baseline-fp6-seam`; third person 10/12 against 9abd7b1, all 6 WebGPU, the two WebGL2 that differ in the ridge band (ledge
  far, stand after: rows 522 to 630, columns 761 on).
- Calm cost, 2880 x 1800, lowest of three (`work/polish1/logs/perf-*.log`): WebGPU within 0.03 ms on all 14 views, the 60 m walk
  6.06 / 6.07; WebGL2 equal on 12 views, +0.1 on one (ledge) and -0.1 on one, the walk 10.04 / 10.07.
- `?transit=fast` with a hold (F, inside): consoles empty, WebGPU and WebGL2 third person, WebGL2 first person (`fasthold.jsonl`).
- `still.mjs`: fails without reduced motion, passes with it, calm and inside (`still2.mjs`), both backends. `--walk=10
  --reduced=1`: passes on WebGPU; on WebGL2 3969 pixels change outside the figure with no trace pass between the grabs, the
  same 3969 on 9abd7b1 twice (the ridge band's worker landing), so not the trace.

### Wrong or not done (polish1)

- The young trail, from the follow view at 25 m, is a pale even stripe for its last 12 m, nearer a ruled band than the rest of
  the trail (its walls lit evenly); in after its sun-facing wall is the continuous pale line trace3 noted, now right up to the
  walker. At 40 m on bearing 90 the last metres are bare ice, so that view barely changes.
- The pocket reads from the follow camera now but not strongly: a paler band of blown snow behind and round the figure at eye
  level, the ground inside a little clearer. With the boom eased back the near foreground is flatter (more snow before it). In
  first person it is a paler band at eye level all round. Not seen in motion or with sound.
- The lead's banks near the stand (item 4 of the brief): not done. The sea bank's treatment is a different mechanism (a bank in
  `floeLevel`); a lead's bank is its own step (`iceGround`'s `inner`/`rimIn` over `rw`), in both the CPU height and the ground's
  shader, and widening it would change leads in the third-person calm stills that must stay byte-identical, plus the hem and
  the camera's water test: not cheap or safe in this pass.

## Last pass (last1, 22 Nov 2026, code ec1d48b)

Logs, frames, sheets and the clip: `.claude/stormwall/work/last1/` (`sheets/cost-before-after.jpg`, `phone-phases.jpg`,
`clip-hold.mp4`). "Before" is 447dcf0, served as `base` from the detached worktree `W/lastbase`.

- **Where the WebGL2 transit cost went** (2880 x 1800, synced frames, the median of 90, lowest of two, the parts switched off one
  at a time by temporary switches: `last1/scripts/split-switches.patch`, not committed). Approach and clearing, toward the wall
  and its left: the sky veil 0.3 to 0.5 ms, the ground's per-vertex squall 0.1 to 0.4, the light under the ice 0.3 to 0.4 in the
  approach (it is off in the clearing), the curtains, the tower shades, the gap, the face, the lantern and the top's rag 0.1 or
  under each (in the noise). All of them off together took about 1.0 ms; the rest of the event's extra over calm is the transit
  set's own drawing (the ramps, the veil's extra pass), not one term.
- **What changed** (transit materials only; nothing calm draws):
  - the ground's squall at its vertices was worked out twice (over black and over white, to pass it as `col A + B`); now once,
    over a vec4 whose fourth channel carries what white's red becomes (`murk(..., { wide: true })`: every colour mixed into it is
    widened with its own red). The same arithmetic.
  - the light under the ice: the flood's band (four noise taps and the dome's parting) is skipped while the flood's strength is
    zero (the approach and the front), the runs while theirs is. Exact.
- **Numbers** (WebGL2, worst of the four bearings, interleaved with `base` in one run; calm at the same view unchanged, 8.0 /
  8.0): approach 10.2 to 9.2, front (6 s) 9.6 to 8.6, front (11 s) 9.6 to 8.5, inside (5 s) 8.2 to 7.8, the core 6.7 to 6.6,
  clearing 10.1 to 9.0. A second run: approach 10.2 to 9.3, clearing 9.4 to 9.2. **The 9.0 target is not met in the approach
  (9.2 to 9.3) and only just in the clearing (9.0 to 9.2)**, both toward the wall. WebGPU (batched, worst of four, one run): approach 7.83 to 7.64, front (6 s) 7.31 to 7.07, clearing 7.85 to 7.46, calm
  6.90 / 6.87: not slower.
- **Tried and dropped**: the half-resolution veil not worked out below -0.12 rad while the sky is drawn (deep in the squall the
  veil takes the culled far ground's pixels, so it stays whole there): stills identical (at -0.03 rad, 11 to 15 pixels at the
  frame's sides lost the veil, up to 60 levels), but no gain beyond the noise on a re-run, so not kept. A lower-resolution veil
  was not tried (its curtains and torn top would soften: a visible change).
- **No visible change**: the phase stills under reduced motion (the clocks frozen, so a pair compares byte for byte;
  `last1/scripts/ph-list.json`, `phstills.sh`; without reduced motion two stills of one phase from one page differ anyway):
  approach (two bearings), front 6 and 11, inside 5, the core, a flash and the clearing (two bearings), both backends. WebGL2: 7
  identical, inside 5 one pixel at 1 level. WebGPU: 6 identical, 3 at 1 to 4 pixels of 1 level. The clearing toward the wall
  changes by the ground's varying rounding: WebGL2 102 104 pixels at 1 level, 101 at 4 or more, 13 at 8 or more; WebGPU about
  89 000 at 1 level, 151 at 4 or more, 41 at 8 or more, round the lantern and the figure's feet (rows 485 to 749). At 100% the
  crop is indistinguishable.
- **Phone portrait** (headless Chrome at 390 x 844, DPR 3, touch; nobody has a real phone here): `?transit=fast` to its end with a
  hold by a scripted long press (CDP touch events, 700 ms) inside, both backends: every phase reached, the hold taken (state
  `hold` 1), consoles empty, no blank frame in 100 / 107 canvas captures (the darkest mean 0.22). Seen: the towers fit (their tops
  inside the frame), the front reads as a band in the upper third, the figure is small (about a tenth of the height) and inside
  the squall the hold's pocket barely reads at that size. No framing change made.
- **The hold, clipped** (`clip-hold.mp4`, 30 s, WebGPU, 1280 x 800, follow camera, sound by events4's offline method,
  `last1/scripts/cliphold.mjs` then `events4/scripts/renderlog.mjs`; peak -4.9 dBFS, console empty): walking 8 s, standing, the
  staff planted at 9 s (`W.strike()`, as F or Space), a flash 13 to 15.5 s while holding, walking on at 22 s (the hold lets go at
  23.2 s).
- Gates (code ec1d48b): look test 12/12 and Dust Sea 16/16 byte-identical against `baseline-669ec0e/run1`, first person 6/6
  against `baseline-fp6-seam`; third person 10/12 against 447dcf0, all 6 WebGPU, the two WebGL2 that differ in the ridge band
  (stand near and after: rows 522 to 598, columns 761 on). Calm cost (`harness/perf.mjs`, one run, interleaved): WebGPU within
  0.02 ms on all 14 views, the walk 6.10 / 6.09; WebGL2 within 0.1 on all 14 (13 equal), the walk 10.13 / 10.03 (+0.10; the calm
  code is unchanged, so noise, but at the limit). The sweep at 8x, six configurations (both backends third and first person, both
  third person reduced): consoles empty. `still.mjs` fails without reduced motion and passes with it, calm and inside
  (`still2.mjs ?transit=inside`), both backends (WebGL2 calm: 4079 pixels outside the figure, the ridge band's worker landing as
  polish1 saw).
- Not done: the 9.0 target in the approach; the clip on WebGL2; first person on the phone.
- micro1 (ea27b06): the streak through the lantern was its glow worked out at the ground mesh's far vertices (now per pixel); the arch over the figure was a curtain slice's sheet on the sphere about the eye (curtains now gone by about 9 deg up); the hold's wall top and the flash's lit low snow are torn and lower, no straight bar.
  Gates: look 12, Dust Sea 16, first person 6 byte-identical; third-person calm on WebGPU identical to 447dcf0; consoles empty; every inside and hold phase no slower than 447dcf0 (`W/work/micro1/`).

## Calm ground polish (calm1, 22 Nov 2026, code 3e6c9ed)

Frames, sheets, logs and scripts: `.claude/stormwall/work/calm1/` (`sheets/white-line.jpg`, `pale-band.jpg`, `lead-bank.jpg`,
`diffs.jpg`; `scripts/frames.mjs`, `probe.mjs`, `camlead.mjs`, `qperf.mjs`, `sheets.sh`, `diffs.sh`). "Before" is 096ecf6, served as
`base` from the detached worktree `W/calmbase`.

- **What they were** (`calm1/scripts/probe.mjs`: the ground under given pixels, unprojected through a grid of ground points, then
  `height.js` there). The white wavy line in far (40 m on bearing 90 from the stand) and the pale road in after (25 m on bearing
  -120) are both **rafted edges** (kind 4): a plate ridden over its neighbour, its broken edge a step of 0.06 to 0.3 m. Far off the
  face's mesh and the formula's step part, so the face's snow band (read from the mesh's height) covered the whole face: pure
  white along tens of metres (far). In after a low step's riser, widened by the shading's step width to a gentle slope, faced the
  low sun the whole length of the edge, and the drift beside it ended at a level line of the distance to the edge: a ruled band.
  The saw teeth across the lead from the stand were a **melt pool beside the lead**: the pool began at a hard line 2.5 m from the
  lead's edge, its water standing over the lead's snapped bank, and the grid drew the jump in water level as teeth.
- **Rafted edges** (walk only, both views: `height.js RAFT_WALK`, set by `world.js`, off for the look test and for the
  placements; the same in the ground's shader under `WALK`; `params.js ICE.raftWalk`): the brink wanders 0.3 m over about 2 m and
  is frayed 0.1 m; the rise dies down to a third of itself in stretches and varies by a third along the edge (fading out over
  0.4 to 1.6 m onto the plate that rides over); in other stretches a drift ramp up to 1.1 m wide lies against the face, and the
  face slopes over up to 0.3 m more everywhere. The noises are 1D (two hashes, `noise1`), taken once a pixel by `groundAt`
  (with their slopes, so the differences about a pixel move them along the edge) and only where they can change the height. The
  face's snow cap is broken along it and never more than 0.82 of the snow's white; the face's ice takes 0.55 to 0.85 of its light
  (a lit brink over a shaded face); the drift along the edge is frayed by the bare patches' own noise.
- **The lead's bank** (third person only, with the sea bank: `SEA_BANK`, `BANK`; `params.js ICE.leadBank`): an open lead's floe
  goes down to its rim of new ice over a bank 0.9 m wide (as much wider far off as the sea bank), from the rim's middle outward,
  its brink wandering 0.3 m; no vertex is snapped to a lead's line. Its lower part is wet dark ice (`thin` as a refrozen lead's,
  below a brink that wanders with the bank). A melt pool by a lead begins past the bank and its level sinks 0.15 m toward its
  inner end, so its shore follows the ice. First person keeps the lead's step (its stills change only at rafted edges).
- **Changed stills, re-baselined** (`work/baseline-calm1/`: `fp6/`, `tp18/`, and `tp18-before-096ecf6/`; the old first person
  six stay in `work/baseline-fp6-seam/`, the gate stills in `work/baseline-669ec0e/run1`). First person 6: 7.5 to 10.6 thousand
  pixels each, rows 520 to 877 (the rafted edges on the floes ahead). Third person 18 against 096ecf6: stand 78 to 89 thousand,
  ledge 129 to 152 thousand, edge 38 to 41 thousand, all on leads and rafted edges (`diffs.jpg`); on the CPU over 200 x 200 m
  about the stand every changed height lies where the nearest edge is rafted (the raft change) or a lead (the bank), and on the
  hummock only where a rafted edge runs under its foot.

### Gates (calm1, code 3e6c9ed)

- Look test 12/12 and Dust Sea 16/16 byte-identical to `baseline-669ec0e/run1`. WebGPU third person 18 and first person 6
  byte-identical run to run (WebGL2: stand after and ledge after differ in the ridge band, rows 522 to 630, as before).
- Hem (`hem.mjs`): the same as 096ecf6 to 0.1 cm (60 m walk 1.7 over / 9.7 in; to the sea 0.8 / 8.9; along the bank -0.1 / 7.7).
- Camera at the edge (`camera.mjs`, both backends, near and after): no frame over water; largest move 0.51 m; lowest 3.34 m
  (096ecf6 3.29). At the lead ahead of the stand (`calm1/scripts/camlead.mjs`): walking to the bank, orbiting 450 degrees each way
  there and walking back in: none over water. Along the lead's shore 4 of 1080 frames over water (096ecf6 8); starting at the bank
  with the camera put behind over the lead and walking away, 24 of 240 (096ecf6 57; that start puts the camera over the water).
- Keys 1 to 3 and V, both backends, with and without reduced motion; `still.mjs` fails without reduced motion and passes with it
  on both (WebGL2: 4489 pixels outside the figure, the ridge band's worker landing); `?transit=fast` with a hold, WebGPU and
  WebGL2 third person and WebGL2 first person: every phase, consoles empty.
- **Not met: frame time.** 2880 x 1800, lowest of three, 096ecf6 in brackets (`logs/perf-gpu.log`, `perf-gl.log`). WebGPU:
  stand h0..h315 6.99 (7.02), 6.56 (6.57), 6.12 (6.04), 5.67 (5.52), 5.74 (5.59), 5.72 (5.59), 6.12 (5.98), 6.55 (6.52); ledge
  6.33 (6.33); edge 6.31 (6.16), 5.75 (5.66), 5.89 (5.79); far 6.53 (6.62); after 7.19 (7.29); the walk 6.34 (6.16). WebGL2:
  within 0.1 except stand h180 6.7 (6.5), edge o0 7.4 (7.2), edge o180 6.8 (6.6); the walk 9.18 (10.41). The cost is spread:
  switching off each part (`?prof=c1n,c1h,c1l,c1s`) takes 0.05 to 0.08 ms; gating the work to where it can change anything did
  not move it.

### Wrong or not done (calm1)

- The frame time above.
- The lead's teeth where its water meets the region of another edge (a Voronoi junction: the lead's water ends at the
  bisector to a ridge's edge in a cut), seen from the bank ahead of the stand at orbit +200: not touched; the same before.
- A dashed pale line along some floes' joints (first person, near the rafted edge) is another feature; not touched.
- Not checked: the hem at the lead's bank; the GPU's heights against the CPU's on the new shapes (no probe in the walk build).

## Lighting changes (light1, 22 Nov 2026)

Sheets, clips, logs and scripts: `.claude/stormwall/work/light1/` (`sheets/change-strips.jpg`, `change-first.jpg`,
`clip-light-keys.mp4`, `clip-transit.mp4`, `clip-ghost-walk.mp4`; `scripts/strip.mjs`, `walkchange.mjs`, `cfgperf.mjs`,
`translight.mjs`, `losschange.mjs`, `clipkeys.mjs`, `cliptransit.mjs`, `renderlog.mjs`, `sheets.sh`). "Before" is 5efa266,
served as `base` from the detached worktree `W/lightbase`.

A change of time is no longer a cross-fade of the canvas: it is the light changing, frame by frame (`light.js`).

### How it works

- **Everything a time's light is made of was already a uniform** in every set of materials (`params.js lookUniforms`: the
  sun, its glow and the sky's band, the sky's colours, the ambient, the fog, the wall's bearing, distance, lean, shelf,
  billows and colours, its light deep inside and on the ice, the river's light, the ice's sheen, the water's sky, the
  exposure). `light.js` blends the looks' own numbers between the times, per group on its own schedule within the change
  (`LIGHT_T.plan`: the sun's direction, its colour, the sky, the wall, the wall's own light, the ice, the exposure, the
  lantern), and the scene writes them into the set drawn. Angles blend as angles (the sun sweeps); the wall's distance,
  its shelf's reach and its billows' sizes by their logarithm; after's top cut as a share (`uFace4.y`).
- **What a set builds in as constants and carries light** is now a rest-exact uniform (a multiplier 1 or a difference 0
  at rest, so a held time draws byte for byte as before): the figure's shadow (strength, ambient share and its light's
  direction, so it lengthens from 38 to 9 degrees as after's sun comes down), its sky occlusion, the lantern's pool
  fall-off and its streak on bare ice, the trail's relief and shade, near's lit seam (and the veins in the other times),
  the cloud deck's colour, dark share and lit sides, the break's tint and strength (`uFigK`, `uFigK2`, `uShL`, `uSkyD1..3`).
- **What stays structural** (the deck's cells and its break, the wall's ends, near's shafts and scud): through a window in
  the middle of the change the incoming time's sky is drawn live over the outgoing one at a rising weight (`skyOver`, a
  second sky mesh under the veil, its material built per set). The ground's set swaps at the window's middle, where both
  sets draw the same ground under the same numbers (what only one set builds is faded to nothing at the swap: after's
  shadow, near's seam, the sparks through `uSparkCol`). The fog strip and the water's sky are baked again every third
  frame from the numbers on screen, the other set's bake laid over at its weight in the sky (no clear: `autoClear` off).
  Nothing is a snapshot of the canvas, so walking during a change ghosts nothing.
- **The figure** (`figure-light.js setLight`), **the lantern** (`light.js LAMPS`, the engine's `LAMP` read every frame;
  `pilgrim.js` now reads the glass's brightness live) and **the wind** (`world.js wind`) follow the same blend. **The sound**
  reads the light's own weights of the three times (`timeW`, `sound.js` prefers it), eased as before.
- **Keys 1 to 3**: an 11 s change. The wall lags the light: it goes a third of its way late in the change and drifts the
  rest over a minute after the light has settled (`keyCap`, `keyDrift`), so a key reads as the light changing first and
  the weather after. A key during a change goes on from wherever the light is; if the sky's window is open it closes
  toward the nearer set over a second first.
- **The transit drives its own** by its phase clock (`TSTATE.drive`): the approach far (or after) to near across its 40 s,
  the clearing near to after across its 20 s, the return after to far over its first 20 s; the wall moves with the light
  there. The old "wait until the visitor stands" and the long cross-fades are gone; inside no longer changes the time.
  Keys while it is live: the squall eases out over 1.2 s and the light goes to the time asked for.
- **Reduced motion**: a 4 s cross-blend of the uniform values themselves, every group together, no sweep (keys and the
  transit's phases alike).
- **Engine (inert for the Dust Sea, its 16 stills byte-identical)**: `times.continuous` makes the engine's change instant
  (no 3 s blend, no queue; a script's `setTime(name, true)` calls `times.jump`); `timeW` in the sound's inputs when the
  world gives `times.weights`; the lantern's glass reads `LAMP[time].body` live.
- Each time's set is built and drawn once ahead, 6 s after the start (scripts: `__stormwall.prebuild()`): its first sky
  window and swap compiled mid-walk cost a 26 ms frame. A device lost mid-change comes back at rest in the time asked for.

### Gates (code 57e378d)

- **Byte-identical at rest**: look test 12/12 and Dust Sea 16/16 against `baseline-669ec0e/run1`; first person 6/6 and third
  person 18 against `baseline-calm1` (all 9 WebGPU; WebGL2 3 differ only in the ridge band, rows 523 to 630, and those 3
  are byte-identical to 5efa266 with the ridge laid again and held, `one3.mjs`). (One cold-cache run after a shader edit
  moved WebGPU's ridge band too; a second run was identical: run the stills twice.)
- **Calm cost** (`harness/perf.mjs`, 2880 x 1800, lowest of three, interleaved): WebGPU +0.03 to +0.08 ms on all 14 views
  (far +0.08), the 60 m walk 6.34 / 6.32 (worst 12.4 / 8.1, one frame, none over 16.7); WebGL2 equal on 9 views, +0.1 on 4,
  -0.1 on 1, the walk 10.09 / 10.49.
- **During a change** (`walkchange.mjs`: walking from the stand on bearing -120, the key pressed after 1 s, 12 s of synced
  frames; measured before the wall's lag, which only lengthens the cheap tail): WebGPU mean +0.7 ms, worst 9.2 / 8.7 / 9.6
  (far to near / near to after / after to far); WebGL2 mean +0.7 to +0.8, worst 10.4 / 10.1 / 10.9; no frame over 16.7
  (base's cross-fade: a 284 ms frame on WebGPU and 292 on WebGL2 as it compiled the new set). Standing in the window
  (`cfgperf.mjs`, s 0.5): the second sky about +1.0 ms WebGPU / +1.3 WebGL2 at the wall's heading; the re-bakes every third
  frame +0.4 / +0.2 (median), every frame +1.3 / +1.7.
- **No ghosting**: `clip-ghost-walk.mp4`, key 2 while walking, cur beside base: base shows the old frame's staff and
  hummock over the new; cur none.
- **Consoles empty**: `?transit=fast` with a hold, WebGPU and WebGL2 in third and first person; keys 1 to 3 during a walk
  (`harness/keys.mjs`, both backends, with and without reduced motion) and during the transit (1 in the approach's window,
  3 inside, 2 in the clearing; both backends); the transit walking and under reduced motion; `still.mjs` fails without
  reduced motion and passes with it on both backends (WebGL2's 4489 pixels the ridge band's landing); a device lost in the
  middle of a change on both backends comes back and changes again.
- The clips' sound is the offline render of the logged inputs (`renderlog.mjs`): keys peak -11.3 dBFS, the transit -4.7.

### Wrong or not done (light1)

- Mid-change the frame passes through looks no time has: in far to near the key goes before the sky, so for a few seconds
  the ice is lit flat (no long shadows, the leads low in contrast) under a still-bright far sky; in near to after the
  near set's dark wall stands over a warming sky until the window.
- The deck's cells and the wall's ends still dissolve inside the window (structure, not light): looking back, a cloud
  pattern fades into another over about five seconds.
- With the camera turning toward the wall during a far to near key change, near's wider wall ends come in through the
  window as a flank that seems to sweep; the wall's own distance moves only a third of its way then.
- A change asked for in a script page before the set is built waits for it (a live page builds them at 6 s).
- Not checked: a phone; the sound by ear; the transit clip on WebGL2.

## Lighting changes, second pass (light2, 22 Nov 2026, code 8db745d)

Sheets, clip, logs and scripts: `.claude/stormwall/work/light2/` (`sheets/change-strips.jpg`, `sparks.jpg`, `trail-first.jpg`,
`clip-light-keys.mp4`; `scripts/strip.mjs`, `contrast.sh`, `one-frame.mjs`, `sparks.mjs`, `frames.mjs`, `walkchange.mjs`,
`clipkeys.mjs`, `renderlog.mjs`, `sheets.sh`). "Before" is light1 (b2ce264), served as `base` from the detached worktree
`W/light2base`.

- **The order of the light in a change** (`light.js LIGHT_T.plan`). The sky and the ambient now dim with the sun or before it
  (far to near: sky 0 to 0.72 of the change, the sun 0.04 to 0.8), so the ice is never lit flat under a still-bright far sky;
  the wall's own light (the violet band under the shelf, the river) comes up from about a third of the way (glow 0.22 to
  0.92). A new group, `wcol` (the wall's body colour, its underside and haze), follows the light; the wall's place, shape,
  sunlit face and fringe still lag a key (a sunlit face on a wall not yet drawn back read as a lit tan curtain over the
  whole sky). A change can set its own lag (`keyWall`, `keyCap`) and its ground swap (`swap`, else the window's middle):
  near to after draws the wall back from 0.2 of the change and 0.7 of its way (it is a grey-violet band, not black, when the
  sky warms under it); after to far takes the wall 0.8 of its way with the light (with a third its dark base in the leads'
  water left them flatter mid-change than at rest). The sky's window is most of each change (0.04 to 0.96: about 10 s of a
  key's 11 s, 36 s of the transit's approach), so the deck's cells change slowly rather than dissolving in 5 s.
  Contrast (std / mean of grey, hummock's crest and leads, follow camera at the stand; labels on `change-strips.jpg`): far to
  near the hummock goes 0.114, 0.117, 0.115, 0.116, 0.099, 0.071, 0.064, 0.063, settled 0.060 (light1 fell to 0.054 below its
  end); near to after rises throughout; after to far the leads 0.247 down to 0.19 at the end of the light, settled 0.193
  (light1 0.165 mid).
- **Near's sparks are glints** (`params.js GLINTS`, `placements.js`, `tsl-material.js makeStreaks(..., glint)`; the walk only,
  near only). Placed from a third random stream (the first two are drawn exactly as before, so every other light and berg
  stays): 4 to 50 cm long, most short; most dim, a few bright (strength x 0.08 to 1, the fifth power); 45 % blue-violet; on
  open water laid along the swell's crests (across the wind, bending over 6 to 10 m, each turned up to 20 degrees), on
  cracks along the crack. Drawn tapered at both ends and softer across, brightest looking toward the wall's light (a quarter
  of it looking away: the glitter's path). The river is still a thick band before the wall, of violet glitter rather than a
  blown white streak.
- **The trail from eye height** (`tsl-material.js`, `FIGURE[time].trace.eye`). Seen along its length at a grazing angle, the
  trough's long walls read as a ruled pale band (the wall facing the key, its relief gain 3 lit like a slope) beside a dark
  one. Where the camera is under about 2 m above the ground there (first person), the trail's relief is a share of itself
  (far, near 0.2; after 0.35), rising to all of it by 2.8 m; the follow camera (3.3 m and up) keeps it exactly (its stills
  byte-identical). No tone or floor added.

### Gates (code 8db745d)

- Byte-identical: look test 12/12, Dust Sea 16/16 (`baseline-669ec0e/run1`); first person far and after 4/4, third person
  far and after 12/12 WebGPU, edge near both backends (WebGL2's ridge band, rows 522 to 630, not repeatable run to run, as
  before). Changed and re-baselined into `work/baseline-light2/` (`fp6/`, `tp18/`, difference images in
  `diffs-vs-calm1/`; `baseline-calm1` kept): first person near (8.6 / 9.3 thousand pixels, rows 525 to 606) and third
  person stand near and ledge near (8.7 to 16.5 thousand, rows 507 to 869), both backends: only the sparks on water ahead.
- Calm cost (`harness/perf.mjs`, 2880 x 1800, lowest of three, interleaved with b2ce264): WebGPU -0.01 to -0.04 ms on all 14
  views, the 60 m walk 6.20 / 6.22 (worst 8.0 / 8.0); WebGL2 equal on 13, +0.1 on edge o180, the walk 10.19 / 10.14 (worst
  14.2 / 14.8).
- Through a change (`walkchange.mjs`, walking, 12 s after the key, two runs): the wider window costs +0.3 to +0.6 ms mean over
  the 12 s (WebGPU 7.50 / 7.61 / 7.89 against 7.10 / 7.01 / 7.56; WebGL2 8.12 / 8.20 / 8.46 against 7.68 / 7.60 / 8.13), the
  worst frame WebGPU 9.2 / 9.4 / 9.7, WebGL2 10.7 / 10.8 / 11.2; none over 16.7.
- Consoles empty: keys 1 to 3 and V while walking, both backends, with and without reduced motion; `?transit=fast` with a
  hold, WebGPU and WebGL2 in third and first person, every phase. `still.mjs` fails without reduced motion and passes with
  it with and without a trail on WebGPU (0 pixels); on WebGL2 the figure 0 pixels and no trace pass, 4492 / 3974 far-ice
  pixels the ridge band's landing (b2ce264 the same 3974).
- The clip's sound is the offline render of the logged inputs (`renderlog.mjs`): peak -9.4 dBFS.

### Wrong or not done (light2)

- Far to near the leads still dip a little mid-change (0.181 at 4.8 s against 0.193 at the start; light1 0.182); part of it is
  the camera's pitch moving from far's to near's.
- The glints at 100 % in first person at the lead are still a fairly even field of short horizontal marks; following the
  swell shows only in their slight turning. Looking away from the wall (orbit +225) they are faint by design.
- The trail's eye-height share is by the camera's height over the ground there, not by what makes it read; on the hummock's
  slope above a low follow camera it could fall into the share.
- Not checked: a phone; the clip by ear; the transit's own changes in strips (only its console).

## The streak, near's sky south; the hummock tried and reverted (humm1, 22 Nov 2026, code 3db1ecc)

Sheets, frames, logs and scripts: `.claude/stormwall/work/humm1/` (`sheets/lantern-streak-b.jpg`, `near-sky-south-b.jpg` are of this
code; `lantern-streak.jpg`, `near-sky-south.jpg`, `hummock.jpg` of 26f5281, with the hummock; `scripts/band.mjs`, `skyframes.mjs`,
`humframes.mjs`, `humhem.mjs`, `prof.mjs`, `parts.mjs`, `sheets.sh`, `sheets-b.sh`). "Before" is 1b005cc.

- **The band below the figure in the follow view** was not the lantern: with the glint switched off (`?prof=nofigglint`) under a
  pixel changed; with the trace off (`notrace`) it went. It is the trail's trough seen along its length from behind: its walls,
  at relief gain 3, one lit (+20 levels) beside one shaded (-25), ruled to the frame's edge. Far's relief is now 0.9 and after's
  0.7 (near stays 3), and the trough's soft-snow patches leave real gaps (`trace.js softAt`: the crust holds more often, a third
  noise at 1.3 m), so the trail is broken and faint. The lantern's highlight on bare ice (`FIGURE[time].glintIce`,
  `tsl-material.js`) is a glitter, not a streak: only within 4.5 m of the lantern (all of it inside 1.2 m), in 9 cm facets lit in
  patches, only on ice bare enough to be wet (`bareW` over 0.3); its lobe 0.09 across, 0.14 along; far's k 6 to 2. Near's warm
  column below the figure on bare ice is gone.
- **Near's sky south** (near's set only, `WALK_SKY.near.brk.vary.vary2` and `.base`): the shafts' lean (a share wandering along the
  horizon, some the other way), spacing (warped by a slower noise), width and strength vary; over bearings about 104 to 260 a heavy,
  low cloud base: dark masses hanging to uneven depths (3.2 to 7.5 degrees), ragged below, darkest low, with paler gaps where the
  horizon's light comes through; the masses thin where a shaft hangs.
- **The hummock, tried and reverted** (cc4045f, 26f5281; backed out in 5d45f94, so it is 1b005cc's exactly): a wind-cut crest, a
  scalloped cornice on the lee, fluted lee faces, sastrugi on the windward slope, and the slabs' broken edges bared near the top
  (how far a slab stood through carried out of the ground in the water slot). At the follow distance the change was small, it cost
  up to +0.24 ms on WebGPU and +0.7 on WebGL2 (the hummock is taken three times a pixel), and from the stand in near the bared edges
  along its skyline read as one dark blue-grey cap. The draped look is still there.

### Gates (code 3db1ecc)

- Look test 12/12 and Dust Sea 16/16 byte-identical to `baseline-669ec0e/run1`. Stormwall stills re-baselined into
  `work/baseline-humm1b/` (`fp6/`, `tp18/`, difference images in `diffs-vs-light2/`; `baseline-light2` kept;
  `baseline-humm1-SUPERSEDED/` holds the reverted hummock's). First person 5/6 identical, near WebGPU 33 pixels by one level on the
  horizon row (520: the haze strip baked from near's sky). Third person: the 6 edge stills identical but WebGL2 edge near (the
  ridge band); stand and ledge WebGPU 9 to 128 pixels about the figure's feet (the glitter; rows 694 to 807) and a few on the
  horizon in near; WebGL2 the same plus the ridge band (rows 522 to 630, not repeatable run to run, as before). Two runs: only
  WebGL2's ridge band differs between them.
- **Calm cost** (2880 x 1800, lowest of three, interleaved with 1b005cc; `logs/perf-b-gpu.log`, `perf-b-gl.log`): looking away
  from the south within noise on both backends (WebGPU h0 6.98 / 6.97, h45 6.53 / 6.53, far 6.49 / 6.58, after 7.16 / 7.13).
  Near's sky south costs: WebGPU h135 +0.06, h180 +0.07, h225 +0.07, h270 +0.11, edge o120 +0.13, o180 +0.10; WebGL2 h135 0, h180
  +0.2, h225 +0.1, h270 +0.2, edge o120 +0.1, o180 +0.1 (timer steps of 0.1). The 60 m walk (bearing 240, inside its window):
  WebGPU 6.53 / 6.32 (worst 8.5 / 8.1), WebGL2 9.69 / 9.92 (worst 15.1 / 15.2); no frame over 16.7. Accepted by the lead: every view
  it touches stays well under 7.5 ms on both backends.
- Through a change while walking (`light2/scripts/walkchange.mjs`, at 26f5281, whose sky is this one): WebGPU worst 9.8 / 10.2 / 10.1
  ms, WebGL2 11.2 / 11.1 / 11.6; none over 16.7.
- Consoles empty (`logs/gates-b.log`): keys 1 to 3 and V, both backends, with and without reduced motion; `?transit=fast` with a
  hold (`polish1/scripts/fasthold.mjs`), both backends, third and first person, every phase. `still.mjs` passes with reduced motion
  (WebGPU 0, WebGL2 4492 far-ice pixels, the ridge band) and fails without it.

### Wrong or not done (humm1)

- The hummock still reads draped (above).
- Near's sky south costs 0.1 to 0.2 ms where it shows (accepted).
- The glitter is seldom seen: the walker mostly stands on snow; not looked at on a long bare-ice walk.

## Hold your ground, the clearing's gap (dome1, 22 Nov 2026)

Sheets, clip, logs and scripts: `.claude/stormwall/work/dome1/` (`sheets/hold-before-after.jpg`, `clearing-before-after.jpg`,
`clip-hold.mp4` with sound by events4's offline method; `scripts/holdshots.mjs`, `shots.mjs`, `hold-list.json`, `clear-list.json`,
`perfph.mjs` (last1's, with `hold`, `holdflash`, `clearing3`, `clearing12`), `walkhold.mjs`, `still3.mjs`, `gates.sh`, `sheets.sh`,
`final2.sh`). "Before" is c5e5733, served as `base` from the detached worktree `W/domebase`. Everything is in the transit's own
material set or its live uniforms; the engine change is two optional camera fields, inert when absent.

- **The pocket from the follow camera and on a phone.** While the staff holds (none of this under reduced motion, where the dome only
  clears the air as before):
  - the floor inside the dome is seen clear: the squall worked out at the ground's vertices is let go over the ground inside it
    (`tsl-material.js`, in the vertex function that makes `vMurk`; a soft edge from 0.45 to 1.2 radii, broken by one noise), so the
    ground's texture, the trail and the hem are sharp inside and the lantern's pool lies on the snow. The snow round it is 30 %
    thicker and the hole deeper (2.2 of the snow's mean at its middle, 0.85 radii; the ground's share fades from 22 to 34 m, was
    16 to 30). Per pixel in the ground's shader the floor and the drift cost WebGL2 about 1 ms a frame inside the squall whether
    held or not; at the vertices the core is equal to c5e5733.
  - the curtains stream 2.4x faster along the dome's rim (their wind clock sped up by a Gaussian about 1.25 radii); the hold's wall
    streams faster (3.4, was 2.2) and is thinned to 0.45 when the camera is high above it (from the let-out boom its far side drew a
    pale arc over the pocket); the rim's pale additive in the curtains is 0.2 (was 0.55).
  - the lantern's pool wider: the transit set's `uFigK2.x` (the pool's fall-off) times `TSTATE.poolK`, 0.45 at full hold (`scene.js`
    writes it into the transit set only); the figure's squall veil thinned to a quarter.
  - a drift piled at the dome's foot (`TU.ring`: built over 7 s of holding, a broken ring of disturbed snow 1.15 radii out, heaped
    windward, its relief lit toward the staff, fine streaks along the wind; worked out at the vertices as a factor on the ground's
    colour under the murk). Let go, it stays where it was and is eaten through by its own noise over 26 s.
  - the camera: the boom let out to 13.5 m and tilted up 0.1 rad in landscape, 17 m and 0.3 rad in portrait (`camera()` returns
    `up` and `out`; `events.js` passes them as `evUp`/`evOut`, none under reduced motion; `follow.js` eases the tilt over 1.6 s and
    lets the boom out to `evOut`). A 0.2 rad tilt in landscape cost WebGL2 1.3 ms a frame (more near ground in view); 0.1 is within
    the noise. The camera's shake goes while it holds.
  - the sound: `sound().dome` is `hold.k` as before (the outer world ducked and low-passed under the dome); checked in the clip's log.
- **The clearing's warm gap** (`TU.gap`, `transit.js TRANSIT.gapHw`): its half width follows the phase's clock, 1.2 degrees at
  first, 1.6 at 4 s, 3.5 at 8 s, 7 at 12 s, 12 at 16 s, 16 at 20 s (after keeps its old 16), its height from a third of the old to
  all of it by 15 s, its strength from 2.5 to 7 s; the rake on the ice as narrow as the gap at first. Before it, from 0.5 s to about
  10 s, a thin warm line along the horizon a few degrees each side of the sun's bearing, broken into soft stretches.
- **The light under the ice** (item 3): not done.

### Gates (code 2f44de8; logs in `work/dome1/logs/`)

- Byte-identical: look test 12/12 and Dust Sea 16/16 against `baseline-669ec0e/run1`; first person 6/6 against `baseline-humm1b/fp6`;
  third person 14/18 against `baseline-humm1b/tp18`, all 9 WebGPU, the 4 WebGL2 that differ only in the ridge band (rows 522 to 630,
  columns 761 on; edge near rows 523 to 536), as every pass (`cmp-final2.log`).
- Calm cost (`harness/perf.mjs`, 2880 x 1800, lowest of two, interleaved): WebGPU within 0.011 ms on all 14 views, the 60 m walk
  6.38 / 6.36 (worst 7.9 / 7.9); WebGL2 equal on 13 views, -0.1 on one, the walk 10.56 / 10.48 (worst 15.0 / 14.8), none over 16.7.
- Event cost (`perfph.mjs`, four bearings, worst view, lowest of two): WebGPU hold 6.41 against 6.97, hold in a flash 7.11 / 7.41,
  clearing at 3 s 7.70 / 7.54, at 8 s 10.01 / 9.91, at 12 s 9.69 / 9.57 (`phf2-gpu.log`). WebGL2 clearing at 3 s 8.9 / 9.2, at 8 s
  12.1 / 12.1, at 12 s 12.1 / 11.8; **the hold 7.5 against 6.6 and in a flash 8.2 against 7.0: over the 0.3 ms budget** (`gl-recheck.log`).
  With the hold's camera switched off (`up`, `out` 0) the hold is 6.6 / 6.6 and 7.1 / 7.0 (`gl-recheck-nocam.log`): the shading is free,
  the cost is the let-out view (more near ground in frame).
- Walking (`walkhold.mjs`: the staff planted 6 s inside, then 50 m on; synced): WebGPU mean 6.59 / 6.43, worst 10.1 / 8.2, none over
  16.7; **WebGL2 mean 10.98 / 10.64, worst 18.9 / 16.5, 4 frames over 16.7 against base's 0** (an earlier run: 3 against 1).
- Consoles empty: `?transit=fast` with a hold by F, WebGPU and WebGL2, third and first person; by a scripted 700 ms long press (CDP
  touch) on a phone portrait page, both backends (`gates-final2.log`). `still3.mjs` inside the squall while holding (15 s after the
  staff: the Pilgrim's brace settles over several seconds, on c5e5733 too): 0 pixels with reduced motion on both backends, fails
  without; `still.mjs` in calm passes with reduced motion (WebGL2 4531 far-ice pixels, the ridge band).
- Phone portrait 390 x 844 DPR 3, headless, both backends: the pocket reads (the sheet's last two rows).
- The clip: 30 s WebGPU 1280 x 800, walk, the staff at 9 s, a flash 13 to 15.5 s, walking on at 22 s (let go by 23.2 s); sound peak
  -5.5 dBFS; console empty.

### Wrong or not done (dome1)

- The WebGL2 cost of the hold's view (above): the lead's call between the framing and the budget (with `up` 0.2 it was +1.3 ms).
- In the clip, deep in the gusty core and in a flash, the curtains crowding the dome's rim stand round the pocket as a ring of pale
  vertical streaks: nearer a cylinder than weather. The rim's streaming and thickening (`murk`: `rim`, `rimF`) want turning down.
- The drift at the dome's foot is faint: from the follow camera, just after letting go, it is hardly seen in a still.
- First person: as before (a paler band at eye level); not reworked.
- In a flash, from the follow camera, the cleared floor reads as a lit hollow in the snow; strong, perhaps too clean.
- The clearing's early warm line is broken into stretches; at 100 % it can read as a few dashes on the horizon.
- The light under the ice (item 3): not looked at.

## The hold's rim, the clearing's first warmth, the flash's floor (dome2, 22 Nov 2026, code 06de443)

Sheets, clip, logs and scripts: `.claude/stormwall/work/dome2/` (`sheets/hold-before-after.jpg`, `clearing-before-after.jpg`,
`clip-hold.mp4` with sound, `clip-hold-silent.mp4`, `clip-frames.jpg` every 3 s; `scripts/final.sh`, `final3.sh` (the gates in order),
`cliphold.mjs` (last1's, plus `--stills=DIR --from --until` for whole-second grabs, `--root`, `--dbg`), `walkhold.mjs` (dome1's,
plus the slow frames by index, `seg` frames 300 to 699 and `--js`), `segstat.py` (those frames in 20-frame bins)). "Before" is
76db22f, served as `base` from the detached worktree `W/domebase2`.

- **The pale vertical bars round the hold** were mostly aliasing. Two of dome1's streaming terms multiplied the curtains' clock
  (metres advected, hundreds of them by the core) by something that varies smoothly across the rim: the curtains' rim Gaussian
  (`rimF`, 2.4x) and the wall's which-way-round factor (`sp`). The noise coordinate then ran through many cells a pixel: fine,
  hard, vertical bars, worse the longer the squall had run. Both gone (`transit-shade.js`): the curtains stream at the wind's rate
  everywhere, the wall one way round at an even rate (0.6 of the clock). Also turned down: the rim's thickening 0.5 (was 2.6),
  its pale additive 0.05 (was 0.2), the curtains' contrast 0.7 of itself while it holds; while it holds they lean harder with
  the wind (slant + 0.6) and break up in height (1/16 + 0.2 per m); the snow thins toward the figure from 1.8 radii (was 1.3); the
  wall half as thick (0.22 + 0.15) and leaning.
- **The clearing's first warmth**: no longer a stroke but a low glow on the horizon, 7 to 17 mrad deep along it by a slow noise,
  its top ragged (two finer noises), falling into the ice over 11 mrad, dimmed in broad stretches, fading out by bearing
  (`pow(az, 45)`), at 0.45 (was 0.7), dimmer than the lantern. Worked out only where it can show (within about 26 degrees of the
  sun's bearing, 0.08 rad of the horizon, while it is on). 10 s on is as dome1.
- **The flash's floor** (`tsl-material.js`, the transit set's ground vertices): the floor's edge 1.3 to 0.25 radii (was 1.2 to
  0.45, and the vertex branch reaches 1.5 radii); the snow's light let go as f squared while the ground shows as f, so the edge
  passes from snow-covered to clear with no band darker than either; in a flash 0.75 of the murk let go (was 0.85 throughout) and
  the floor lit by the flash (up to 1.9x).
- **The drift at the foot**: its window faded at both ends (its cut at 0.7 radii drew a sharp ellipse round the floor), the ground
  under it brighter (relief 0.9, base 0.8; were 0.55, 0.35), and the snow's light over it raised by about 1.2 k: a quarter of that
  while the dome holds (held, it lay over the floor's near edge and hid the floor), all of it once let go.
- **The walk after a hold on WebGL2**: no hold-specific hitch was found. Over ten paired runs today 76db22f had as many frames over
  16.7 ms as dome2 (0 to 5 a run each; one 889 ms frame once in dome2's first run, not seen again). What there is: the first 1.5 s
  of walking after a hold cost 2 to 3 ms more than walking without one (frames 0.7 to 1.7 s into the walk at 13.5 to 14.5 ms mean,
  against 12 without a hold; `walkhold-strike.jsonl` / `walkhold-nostrike.jsonl`), the walk's own start plus the let-out view
  still out while the dome faded. The boom now comes in as soon as the staff is let go (`transit.js` camera(): `out` only while
  `hold.on`), not once the dome has faded.

### Gates (logs in `work/dome2/logs/`)

- Byte-identical (06de443's calm shaders are 76db22f's: every change is inside the transit set or under `dome.w`, `ring.z`,
  `gap.z`): look test 12/12 and Dust Sea 16/16 against `baseline-669ec0e/run1`; first person 6/6 against `baseline-humm1b/fp6`;
  third person 14/18 against `tp18`, all 9 WebGPU; the 4 WebGL2 that differ are the known ridge band (rows 522 to 630, columns 761
  on) and the edge's rows 523 to 536, as dome1 (`cmp-final.log`, run at af631e6 + the boom).
- Calm cost (`perf-*.log`): WebGPU within 0.018 ms on all 14 views, the 60 m walk 6.41 / 6.41 (worst 8.2 / 8.2); WebGL2 equal on
  13 views, +0.1 / -0.1 on two, the walk 10.76 / 10.67 (worst 16.3 / 15.3), none over 16.7.
- Event cost (`perfph.mjs`, four bearings, lowest of two; `phf5-*.log` at 06de443, `phf-*.log` at 9f71479): WebGL2 hold 7.5 / 7.5,
  in a flash 8.2 / 8.3, clearing 3 s 9.0 / 9.2, 8 s 12.2 / 12.3, 12 s 12.0 / 11.8 (worst view; per bearing the clearing is within
  0.3 but for bearing 90 at 8 and 12 s, +0.5 and +0.6 at a tenth's resolution). WebGPU clearing 3 s 7.66 / 7.80, 8 s 10.09 / 10.14,
  12 s 9.60 / 9.65; hold 8.13 / 8.20 and flash 8.71 / 8.79 (at 9f71479). In `phf3`, `phf4` and `phf5` one WebGPU page drew the core
  and the hold about 1.7 ms cheaper than the other, cur's in two runs, base's in the third, with the same code under it: a harness
  artefact (likely the transit set not yet drawn on that page); those rows are not used.
- Walking after a hold (`walkhold.log`, two runs, `walkhold3.log` at 6790977): WebGPU mean 6.44 to 6.63 / 6.33 to 6.53, worst 10.2
  / 10.7; WebGL2 mean 10.71 to 10.81 / 10.61 to 10.84, worst 16.6 / 17.9; dome2 none over 16.7 in three runs, 76db22f one (17.9).
- Consoles empty (`gates-final3.log`): `?transit=fast` with a hold, WebGPU and WebGL2, third and first person; the phone page by a
  long press, both backends. `still3.mjs` holding inside the squall: 0 pixels under reduced motion on both backends, fails without
  (575 k pixels); `still.mjs` calm under reduced motion passes (WebGL2 4492 far-ice pixels, the ridge band).
- Phone portrait 390 x 844 DPR 3, both backends: the hold sheet's last two rows.
- The clip (`clip3.log`): 30 s WebGPU 1280 x 800, the staff at 9 s, a flash 13 to 15.5 s, walking on at 22 s, sound peak -5.3 dBFS,
  console empty. Made at 6790977 (the last commit only gates the clearing's glow).

### Wrong or not done (dome2)

- With the bars gone, the hold's surround in the dark core is close to an even mist: the curtains near it are faint and the rim
  reads by the floor alone. If the lead wants more weather round it, the rim's thickening (0.5) is the number, now that the aliasing
  is gone.
- In a flash, from the follow camera, the floor is seen through more snow than before (it reads snow-dusted, not a pit); in a
  flash the pocket is weaker.
- In the flash stills and the clip, the fog strip at the figure's height stands as a level pale band across the frame (as before
  dome2; not touched).
- The clearing's glow: its lower edge is the horizon itself, so it is straight; at 6 s a thin pale streak on the ice right of the
  staff and a dotted dark line at the far horizon are there in 76db22f too.
- The drift once let go is visible as pale wind-streaked patches about the figure, not yet as a clearly heaped bank.
- The WebGL2 walk's frames over 16.7 ms are not cured, only matched to 76db22f: the walk's start after standing costs 2 to 3 ms for
  about 1.5 s on WebGL2, with or without the hold.
- First person, the light under the ice: not looked at.

## Lead meets ridge: the black saw teeth (teeth1, 23 Nov 2026, code 7f991de)

Scripts, frames, logs and the sheet: `.claude/stormwall/work/teeth1/` (`scripts/scan.mjs` the CPU ground's jumps and the edges either
side, `joins.mjs` the lead-ridge corners within 160 m, `joinshots.mjs` the views, `probe.mjs` the GPU ground against height.js (scene.js's
own probe no longer runs: its `ground` is shadowed), `gates.sh`, `sheets.sh`, `cliplead.mjs`; `sheets/teeth-before-after.jpg`: the +200 view and four more corners, both backends, full frame
and 100% crops). "Before" is 36c4591 (`W/teethbase`).

- **The cause.** Only the nearest edge is shaped. At a corner of three floes, inside floe A the nearest edge switches from A|B to A|C
  along a line through the floe; where A|C was an open lead and A|B a pressure ridge, the water stopped at that line and the ridge's
  sail stood up out of it, 0.9 to 1.3 m in one sample (at the lead ahead of the stand, (25.5..27.3, 7.7..9.9)). The grid drew the step
  as black teeth (third person, the lead's bank ahead of the stand, the player's orbit +200). Lead-lead corners stepped the same way
  (two leads' widths, up to 0.87 m) and so did lead-refrozen and lead-raft corners.
- **The change** (`height.js` voro23, isLeadEdge, leadShape, cornerLeads, iceGround; `tsl-material.js` the same; `params.js
  ICE.leadJoin`). With the sea bank on (third person only: first person and the look test keep the old path, byte for byte), each
  point also takes the floe across its next bisector (C) and the corner's two other edges, A|C and B|C. Each that is an open lead
  cuts into the ground with its own shape and bank (the lowest cut wins, its water's distance, wet bank and pool rules with it).
  Past the corner a lead ends over a cap (the distance past the corner counts 3 times; 1, a round end as wide as the lead, flooded
  the next floe beside a wide lead). A ridge's sail (its height, so its width too), a rafted plate and a refrozen lead come down to
  the floe over 4 m outside such a lead's bank. Every point about a corner sees the same three edges, so the ground is continuous
  across the switch lines and across the edges there. CPU scan 60 x 60 m about the lead: jumps of over 0.25 m at a change of edge
  711 to 7 (the 7 are the lead's own water wall); about the j5 corner (81.5, 54.5) lead-ridge 11 to 0, lead-refrozen 55 to 1,
  lead-raft 28 to 1. GPU against height.js at 49 x 64 points about the lead: largest difference 2e-4 m.

### Gates (logs in `work/teeth1/logs/`)

- Look test 12/12 and Dust Sea 16/16 byte-identical to `baseline-669ec0e/run1`; first person 6/6 byte-identical to
  `baseline-humm1b/fp6` (`cmp-look-ds.log`, `cmp-fp6.log`).
- Third person 18/18 changed against `baseline-humm1b/tp18` (`cmp-tp18.log`, `diffs-tp18/`): stand and ledge 26 to 32 thousand
  pixels, rows 489 to 755, up to 169 levels; edge 0.8 to 1.8 thousand, rows 496 to 536. Every change seen is at the far lead
  corners in the middle distance (a lead corner now a pond where two leads join, not two widths meeting at a line); the WebGL2
  ridge band is inside those rows.
- **Cost: not met.** WebGPU batched, lowest of three, interleaved with 36c4591 (`perf-gpu.log`): +0.7 to +1.0 ms on every view
  (stand h0 7.98 / 7.02, h180 6.71 / 5.82, after 8.18 / 7.20, edge o120 6.53 / 5.82); the 60 m walk 7.17 / 6.37, worst 9.4 / 8.1,
  none over 16.7. WebGL2 not measured: its page did not come ready within 180 s on the first run (the same timeout hit 36c4591's
  page later in the session, so it is not only this code).
- Consoles empty: `?transit=fast` with a hold WebGPU third and first, WebGL2 first; WebGL2 third timed out loading (as above); the
  phone page by a long press, both backends; keys 1 to 3 and V both backends. `still.mjs` with reduced motion passes (WebGPU 0,
  WebGL2 3623 far pixels, the ridge band) and fails without it (`gates-console.log`).

### Wrong or not done (teeth1)

- The cost above: every ground evaluation in third person now takes a second Voronoi neighbour and two lead tests (two value
  noises), and pixels near a corner lead take their slope by differences. It needs culling (the lead tests only where the next
  bisector is within reach; the noise for a lead line read once per corner) before it can stand.
- Where a lead meets a ridge the ridge's drift now runs down to the water as a smooth white bank (o200): the teeth are gone, but
  the bank reads soft, not as broken ice.
- Corners where the next bisector's floe changes (four edges in play: a short edge between two corners, or a wide lead) still step;
  at the j5 corner a ridge-raft join beside the lead keeps a row of small dark teeth (smaller than before).
- The walk clip past the join (`cliplead.mjs`, written) was not made, nor the WebGL2 timing: the pass stopped at its time limit.

## Lead meets ridge, the cost (teeth2, 23 Nov 2026, code 5e90501)

Scripts and logs: `.claude/stormwall/work/teeth2/` (`scripts/ttff.mjs` time to first frame, a cold Chrome per load;
`perfcfg.mjs` standing frame time for several roots or `?prof=` builds interleaved; `frac.mjs`, `frac2.mjs` how much
of the ground lies near a corner; teeth1's scripts copied). Bases: 36c4591 (`W/teethbase`), teeth1 250e7f0 (`W/teeth1base`).

- **What changed.** A corner's two lead tests read two texels of a lead-mask texture (`height.js leadMasks`: per floe,
  25 bits, the edges to the floes within two that are open leads, by `isLeadEdge`; 128 x 128 floes about the start,
  built once in 8 ms; outside it the tests run as teeth1's). The second floe comes out of the bisector search with
  its feature. A corner lead's width, rim and jag are taken once a pixel; the slope's differences move its distance
  along its own slope (4 numbers kept, not three floes and the corner). A lead's reach is its widest at its own hq
  (CPU and GPU), which changes no height.
- **Where the cost is** (`?prof=` builds, since removed; WebGPU stand h0 against 36c4591, noise about 0.1 ms): the
  second floe's search +0.1; the two lead tests +0.15 to +0.35 (+0.4 before the masks); the lead's own edge
  numbers at a lead corner (16 to 22% of pixels) +0.2; the lead's shape inside the ground's three evaluations a
  pixel +0.2; +0.1 for the ground function's extra inputs even when dead. No one part; the forced differences near a
  corner lead cost nothing measurable. A distance cull does not help: 99% of the ground lies within a corner lead's
  widest reach (17 m) of its second bisector.

### Gates (logs in `work/teeth2/logs/`)

- **Cost: not met.** WebGPU batched, lowest of two, interleaved (`iter3-gpu.jsonl`, `bisect5b-gpu.jsonl`): stand h0
  6.98 / 7.88 / 7.82 (36c4591 / teeth1 / teeth2), h180 5.78 / 6.63 / 6.56, edge o120 5.76 / 6.46 / 6.39 (`iter2`),
  after 7.10 / 8.08 / 7.99 (`iter2`). WebGL2 synced (`perf-gl.jsonl`): stand h0 8.2 / 9.2 / 9.1, h180 6.8 / 7.7 / 7.5,
  edge o120 6.7 / 7.4 / 7.3. The walk was not timed.
- **The load stall is not the page.** Cold loads (`ttff.jsonl`, median of three, ms to the first frame drawn): WebGPU
  1724 / 1783 / 1875 (+8.8% on 36c4591), WebGL2 3044 (2125 to 3045) / 2180 / 2296. The harness's WebGL2 timing ran
  without a stall this pass (`perf-gl`); teeth1's 180 s timeouts came with other servers and timing runs on the
  machine. A first try with a 256-floe mask (0.1 s to build) was +11% on WebGPU.
- GPU against height.js (`probe.mjs`, 85 origins x 64 points about the +200 lead and j2 to j5): largest 1.1e-3 m
  at (31.96, 20.12), under water, the same as teeth1's; the rest 6e-4 or less. The mask matches `isLeadEdge` at
  480 000 pairs.
- Look test 12 and Dust Sea 16 byte-identical to `baseline-669ec0e/run1`; first person 6/6 byte-identical to
  `baseline-humm1b/fp6`.
- Third person 18/18 differ from teeth1's stills (`cmp-tp18.log`, `diffs-tp18/`): WebGPU 50 to 2771 pixels in rows
  496 to 611 (far lead corners, a pixel row along a ridge's foot); WebGL2 1.5 to 8 thousand, mostly the known ridge
  band. The heights are teeth1's, so the teeth cannot come back, but +200, j3 and j4 were not shot again.

### Not done (teeth2)

- Both cost targets. What it would take: the corner's lead numbers looked up per floe pair, not worked out per pixel
  (the lead's hq and its line in the mask texture), and its shape out of the ground's two difference evaluations (its
  slope in closed form from u's slope, which is now at hand). Expect each about 0.2 ms; together likely still over +0.2.
- The consoles, `still.mjs`, the walk, the sheets (`teeth-before-after.jpg`), the clip and the bank's look.

## The owner's call on the lead corners (23 Nov 2026)

Three tries at the black teeth where an open lead meets a ridge at a floe corner:
- teeth1/teeth2, on this branch: the corner's other edges are worked out per pixel.
- teeth3, on `build/stormwall-teeth3` and not merged: a corner table built when the world is made.

Only teeth2 looked right. teeth3 drew a large corner pond and a ruled-looking rim, and loaded 32% slower.

The owner chose to keep teeth2 and its cost: +0.6 to +0.9 ms a frame on both backends, with standing at about 7.8 ms
on WebGPU and 9.1 ms on WebGL2. The standing target of 7.5 ms no longer holds for third person. Treat about 7.9 ms as
the new calm ceiling there, and keep every other gate as before.

## The corner fix's gates; the leads through a change (lead1, 23 Nov 2026, code afc37c6)

Scripts, frames, logs and sheets: `.claude/stormwall/work/lead1/` (`sheets/teeth-before-after.jpg`, `clip-lead.mp4` and
`clip-lead-silent.mp4`, `contrast-chart.png`, `change-strip.jpg`, `change-strip-crops.jpg`; `scripts/strip.mjs` frames through a
key change with each group's weights, `measure.py` the leads' contrast, `probe.mjs` a change held at s with one group at a time
held at its start or end, `chart.py`, `changestrip.sh`, `strips.sh`, `gates.sh`, `sheets-teeth.sh`, `still.mjs` (harness's,
writing under `lead1/tmp`)). Bases: 36c4591 (`W/teethbase`) and 98f3698 (`W/lead1base`). New calm baselines: `work/baseline-teeth2/`
(`fp6/`, `tp18/`, rendered at 98f3698).

### Part A: the lead-corner fix's gates (98f3698)

- The 60 m walk, third person (`harness/perf.mjs --only=walk`): WebGPU mean 7.06 ms, worst 8.9 (36c4591 6.46 / 8.1); WebGL2 10.83,
  worst 14.2 (10.72 / 14.7); no frame over 16.7 on either.
- Consoles empty (`logs/gates-a.log`): `?transit=fast` with a hold, both backends, third and first person; the phone page 390 x 844
  with a long press, both backends; keys 1 to 3 and V, both backends. `still.mjs` with reduced motion: WebGPU 0 pixels, WebGL2 3624,
  all in a band just under the horizon (the ridge band's landing, as teeth1's 3623); without reduced motion it fails, as it should.
- `teeth-before-after.jpg` (36c4591 | 98f3698, +200, j2, j3, j4, after, both backends, full frame and 100% crops). At 100% the black
  saw teeth are gone at +200 (a soft white bank runs down to the water), at j3 (the row beside the figure) and at j4 (the lead's end);
  j2 had none to lose. Both backends alike. Still there, in both: a row of small regular dark notches along the far ridge's foot
  right of the figure at j3 and j4 (a ridge on ice, no lead).
- `clip-lead.mp4`: 20 s WebGPU, walking 11 m to the lead's bank ahead of the stand, then the player's orbit round to the +200 join;
  sound by `events4/scripts/renderlog.mjs` (peak -14.9 dBFS), the silent copy kept. Console empty. The join at the end has no teeth.
- `baseline-teeth2/`: tp18 and fp6 rendered at 98f3698; fp6 byte-identical to `baseline-humm1b/fp6` (6/6); tp18 twice more, 18/18
  identical run to run.

### Part B: the leads going grey mid-change

- **Measured** (`strip.mjs`, the stand, the follow camera settled 10 s first, 12 frames through a key's 11.2 s and the settled rest;
  `measure.py`: linear luminance, the leads in the middle distance as the darkest 4% of a band (rows 520 to 600) against its median,
  and the lead at lower left against the snow below it). Before, far to near the leads went 7.5, 7.0, 6.5, 6.2, 5.7, 5.0 at s 0.74,
  5.5 at s 1, then 6.5 only as the wall drifted in over the next minute. After to near: 8.0 down to 4.4 (s 0.56), the lower-left
  lead 11.3 down to 1.9 (its rest 4.3). Near to far: 6.7, 6.1, 7.5. Near to after 6.7, 5.9, 9.1, 7.95; after to far 8.0, 6.9, 7.5;
  far to after no dip.
- **Why** (`probe.mjs`, the change held at its worst point, one group at a time at its start or end). Far to near at 0.74: the
  wall's place at its end lifts the leads 5.0 to 6.9; the rest a few tenths each. The keys' wall goes only 0.35 of its way while the
  light changes, so under near's dimmed ice the leads mirrored a far wall with most of far's pale lit face. After to near: the sun's
  direction mid-sweep put its glint across the lower-left lead (the sun's direction held at after's: 1.9 back to 9.6), and the warm
  lit face of a wall not yet come. Near to far: the wall's body went pale (wcol) while the wall still stood near.
- **The change** (`light.js`, plan numbers only, no shader work). A group `wlit` (the wall's sunlit face and fringe) moves with the
  wall unless a key change's plan gives it a window. Far to near (keys): the wall 0.85 of its way inside the glow's window
  (0.22 to 0.92), its lit face out ahead (0.12 to 0.8); the rest drifts in as before. `'after>near key'`: the sun's colour goes
  (0 to 0.55) before its direction swings (0.35 to 0.95), the wall 0.85 of its way with the light, its face 0.15 to 0.8.
  `'near>far key'`: the wall's body colour 0.3 to 0.95. A plan named `'<from>><to> key'` serves keys only; the transit's own
  changes and reduced motion use what they had.
- **After** (`contrast-chart.png`, `change-strip.jpg`): far to near the leads 7.5, 7.5, 7.4, 7.1, 7.3, 7.3, 7.5, 7.2, 7.1, 6.8, 6.6,
  6.7, settled 6.5: inside its two ends throughout, no dip; wiggles of up to 0.35 on the way. At 100% (`change-strip-crops.jpg`) the
  leads stay dark lines through the change where before they went grey from 0.65 to 0.93. After to near 8.0 down to 7.1 at worst,
  6.5 settled; near to far 6.7 up to 7.3, a 0.3 wiggle, 7.7, settled 7.5.

### Gates (code afc37c6; logs in `work/lead1/logs/`)

- Look test 12/12 and Dust Sea 16/16 byte-identical to `baseline-669ec0e/run1` (a first look-test run had 8 pixels in
  look-after-ledge-gpu, rows 648 to 658; a second run 12/12, as the cold-cache note in light1).
- Stormwall rest stills against `baseline-teeth2/`: fp6 6/6 identical; tp18 16/18, the two others WebGL2 ridge-band only (rows 522
  to 630, cols 761 on: ledge far, and stand near or stand after by run); those three with the ridge laid again and held
  (`events1/scripts/one3.mjs`) are byte-identical to 98f3698.
- Calm cost (`harness/perf.mjs`, 2880 x 1800, lowest of three, interleaved with 98f3698): WebGPU every view +0.00 to +0.03 ms (stand h0
  7.906 / 7.900, after 8.055 / 8.058, far 7.413 / 7.440); WebGL2 synced, every view equal or 0.1 either way (the timer's step).
- Consoles empty (`logs/gates-b.log`): `?transit=fast` with a hold, both backends, third and first; the phone page; keys 1 to 3 and V,
  both backends; the three changed key changes on WebGL2 (`frames/gl/strip.jsonl`) and on WebGPU. `still.mjs` with reduced motion
  WebGPU 0, WebGL2 3624 (the ridge band), as at 98f3698.
- Reduced motion: far to near, after to near and near to far byte-identical to 98f3698 (18/18 frames). The other three key changes
  draw byte for byte as before (spot-checked 4 frames each).

### Wrong or not done (lead1)

- Not strictly monotone. Far to near the leads wiggle by up to 0.35 on the way down; the lower-left lead now overshoots instead
  (8.0 up to 9.5 at s 0.56, darker than either end), then falls to 4.1 at s 1 and drifts up to its rest 4.3. After to near the
  lower-left lead goes 11.3 up to 13.0 then down to 4.9, back to 7.0, rest 4.3; in first person the leads overshoot (4.8 up to 7.0
  mid-change, rest 4.1), which before stayed near 4.5 to 5.2. These are the leads darker than at rest, not grey.
- The keys' wall now comes 0.85 of its way into near with the light (far to near, after to near), not a third: the weather lags the
  light less on key 2. That is a call for the owner; the transit is unchanged.
- Near to after (6.7 down to 5.9, up to 9.1 at s 1, settled 7.95) and after to far (8.0 down to 6.9, settled 7.5) still dip; both
  plans are shared with the transit's clearing and return, so they were measured and left.
- The metric reads the leads by the darkest 4% of a band; a fixed mask failed because a page's camera framing shifts by a pixel or
  two between loads. Not looked at: WebGL2 strips by eye (consoles only), a phone during a change, the transit's own changes.

## glint1, set aside (23 Nov 2026)
A pass added sparse, clustered sun glints to the ice in after (the only time of day with a sun): a baked 1 m facet tile read at two scales, no clock, still on a still camera. It is kept on `build/stormwall-glint1` (fb43c22, e1be6e4; its README section has the full gates) and not merged here, because at 100% the glints are barely visible (a handful of points on sunlit patches in third person, almost none close up) while the after ground shader, which is register-bound, costs +0.29 ms WebGPU and +0.4 ms WebGL2, over the 0.1 ms budget. The pass also found that before it there was no sun glint on the ice at all: the even grain seen close up is the snow tile's relief under the low sun plus a 3% speck in the frost tile, both diffuse. If glints come back, draw them in a separate cheap pass near the eye rather than in the ground shader.

## The ice close to the eye (near1, 23 Nov 2026, code 94da876, bde20b5)

Scripts, frames, logs and sheets: `.claude/stormwall/work/near1/` (`sheets/near-before-after.jpg` 100% crops, ddd95e0 | near1,
both backends, far, near and after: first person looking down and ahead, third person at the stand, the lead bank where lead1's
clip ended, and that clip at 2 s; `sheets/clip-near.mp4` 16 s WebGPU with sound, `clip-near-silent.mp4`, `clip-frames.jpg`;
`sheets/gate-stills-diffs.jpg`; `scripts/views.sh` the sheet's frames, `sheet.sh`, `cliplead.mjs` (lead1's, with `--qs`,
`--only`, `--secs`, `--walk`), `gshots.mjs` (glint1's), `tileview.mjs` the snow tiles baked in node and lit by a low sun,
`shimmer.sh`, `gates.sh`, `still.mjs` (with the changed pixels' box), `perfcfg.mjs` (teeth2's)). "Before" is ddd95e0
(`W/near1base`).

- **What made the streaks.** Switching terms off at lead1's clip (temporary `?prof=` switches, removed): the long stretched
  streaks by the figure and the blocks at the lead bank are the **snow tile's sastrugi** (`ice-bake.js bakeSnow`), not texture
  stretching, mip choice or anisotropy. Every crest had a straight windward ramp and a straight lee (flat facets with straight
  edges), was sheared straight, and stood at the same density over every patch of snow, all along the wind; seen along the
  wind they fan out in perspective as spikes, seen across it at a grazing angle under after's sun they are polygons. The snow's
  cover read the same heights (`hS`, plus 0.3 where a crest stood over 3 cm), so on thin snow the islands were crest-shaped
  polygons too. Two smaller causes: the finest octave of the bare patches (3 x 0.3 m, its along-wind coordinate sheared 3 m
  every 0.4 m across) drew long thin parallel smears like brush strokes in the thin snow by the bank; and the even grain is
  the tile's 2.8 and 5.8 cm noises and a per-texel hash at one strength everywhere.
- **The walk's own snow tile** (`ice-bake.js snowWalkRows`, `SNOWW_T`: 1024 px over 12.8 m, the same texel as before, baked
  in four workers beside the ice; the look test still reads `bakeSnow`'s tile, byte for byte). Kinds of surface in patches
  a few metres across: mostly wind slab (smooth, a broad swell), rough drift (ripples across the wind, a coarser grain) and
  sastrugi fields (crests are whole or absent by the field at the crest's own place, so they cluster). Each crest's windward
  face rises ever steeper to a crisp crest and its lee eases out at the foot (curved, so the low sun shades by degrees); it
  bends a little along its length and its brink is frayed; each its own length, width, lee and height, on three scales,
  searched two cells each way so none is cut at a cell's edge. The tone carries a ragged snow-catch field (0.5 to 2 m). The
  mean height is the old tile's (0.0104 m) and the cover's terms are rebalanced so the snow lies where it did on average.
- **In the shader** (`tsl-material.js`, all under `WALK`): the tile is read up to 1.6 mip levels coarser where the warp's
  slow noise (`wq0.x`, 31 m) is low, so the grain and the softer crests come and go over tens of metres (a factor on the
  slope instead cost after's register-bound shader 0.08 ms; the bias costs nothing measurable). The cover takes the
  crests' height at 0.12 (was 0.3) and the fine relief at 2.2 (was 1), its edge 0.035 wide at least (was 0.06): crisp and
  ragged at the grain, not pillow- or polygon-shaped islands and not a soft cotton fringe. The snow-catch tone counts 0.45
  in the cover (was 0.16) and 0.12 in the snow's albedo (was 0.25). The bare patches' finest octave is 1.9 x 0.6 m, sheared a
  third as much; their broad layout is untouched.
- **The hummock retry, tried and not kept**: broad low swells over 20 to 50 m (three waves at bearings about the wind, slopes of
  0.01 to 0.016) added to the snow's slope, then to the floe's micro slope, then per vertex. Side by side with and without, the
  difference was barely seen (the floe's own micro hummocks already undulate it at 9 m), and it cost after 0.045 to 0.09 ms.
- Load: a cold first frame 2.08 s against 1.89 (WebGPU, +10%), 2.46 against 2.33 (WebGL2) (`logs/ttff.jsonl`): the bigger bake.

### Gates (code bde20b5; logs in `work/near1/logs/`)

- Look test 12/12 and Dust Sea 16/16 byte-identical to `baseline-669ec0e/run1` (first run).
- Rest stills against `baseline-teeth2/` (`diffstats.log`, `cmp-fp6.log`, `cmp-tp18.log`, difference images x8 in
  `stills/diffs-*`): every one changes in the ground only, rows 495 to 899; above row 490 (the sky and the wall) no pixel
  changes; the figure and the water are unchanged (checked in the difference images). Mean / max grey levels: first person
  far 1.87 / 83, near 1.09 / 59, after 1.95 / 87 (both backends alike); third person stand far 1.93 / 74, near 1.21 / 55
  (WebGL2 1.24 / 163, its ridge band), after 3.13 / 85 (WebGL2 3.21 / 129); ledge far 1.65 / 76 (WebGL2 1.72 / 109), near
  1.07 / 55 (WebGL2 1.11 / 159), after 2.49 / 73; edge far 1.84 / 68, near 0.89 / 62, after 3.42 / 114. Outside the ridge
  band (rows 515 to 635, columns 760 on) WebGL2's largest are WebGPU's. The mean grey of the ground moves under 0.6 of a level
  in every band. The middle and far ground change too (it is one tile), not only the near. Run to run: fp6 6/6 and tp18 18/18
  byte-identical.
- Calm cost, WebGPU batched, lowest of three, interleaved with ddd95e0 (`perf-gpu-final.log`): every view -0.05 to +0.05 ms
  (stand h0 7.877 / 7.903, after 8.102 / 8.050, far 7.430 / 7.417); the 60 m walk 7.04 / 7.08, worst 9.1 / 9.1. WebGL2 synced
  (`perf-gl-final.log`): every view equal or 0.1 either way; the walk 11.22 / 10.95, worst 15.1 / 14.8. No frame over 16.7.
- Consoles empty (`gates-a.log`): `?transit=fast` with a hold, both backends, third and first person; the phone 390 x 844 DPR 3
  with a long press, both; keys 1 to 3 and V, both; every frame of the sheets and the clip.
- `still.mjs` with reduced motion: WebGPU 0 pixels; WebGL2 3501 (ddd95e0 3624), both in the same box just under the horizon,
  the ridge band's landing (`still-gl-bbox.jsonl`). Without reduced motion it fails, as it should.
- Held still (`shimmer.sh`, two frames 30 apart, near and after, both backends): first person 0 pixels; third person what
  moves is the figure and the lantern's pool, as at ddd95e0 (5475 against 5503 pixels near, 1750 against 1744 after, the same
  places; `shimmer.log`). No new sparkle: nothing in the bake or the shader has a clock or a view-dependent glint.

### Wrong or not done (near1)

- Close in, first person on wind slab, the snow is now quite plain: smooth, faint grain, a few crests. Truer to packed snow
  than the even grain, but at 100% looking down it can read a little clean; the rough and sastrugi patches show more from the
  follow camera than at the stand.
- At the snow's edge by the feet, at 100%, the fine relief breaks the edge into a small regular stipple (the grain's value
  noise lattice at the threshold); ddd95e0 had a similar one.
- From the follow camera the thin snow over bare ice still blends into soft bluish washes in places (the bare patches' own
  noises), which can read painted; and a field of short lit crests in the middle distance is still fairly even.
- In first person in after (heading 120) a straight edge across the ground, flatter below it, is there at ddd95e0 too (it
  looks like the figure's shadow region); not touched.
- The hummock keeps its draped look and its snow is plainer than before.
- Load is 0.13 to 0.18 s slower (the bake); the bake could be made cheaper.
- Not looked at: the clip by ear (its sound is the offline render, peak -18.7 dBFS); motion at full speed by eye (frames only);
  a real phone; the transit's phases over the new snow by eye (consoles only).

## Thin snow's edges, the crests' fields (snow2, 23 Nov 2026, code 569b9ae)

Scripts, frames, logs and sheets: `.claude/stormwall/work/snow2/` (`sheets/snow-before-after.jpg` 100% crops, 330f7a2 | snow2,
both backends, far, near and after: third person at the stand, two spots on the walk where the washes showed ((9, 1) heading 0
and (0, -20) heading 200), the middle distance from (21, -14) heading 88, the feet at the stand at 2x; `sheets/clip-snow.mp4`
16 s WebGPU with sound, near1's walk (from (9, 1) on bearing 0, then the player's orbit), and `clip-snow-silent.mp4`;
`scripts/views2.sh`, `sheet2.sh`, `iter.sh` (quick looks), `stills.sh`, `diffstats.sh`, `stats.mjs` (the baked channels' means),
and near1's scripts). "Before" is 330f7a2 (`W/snow2base`).

- **What made the washes.** Switched off one at a time (temporary `?prof=` switches, removed), with the cover drawn as a mask:
  the cover itself was crisp. The soft bluish washes were the **bare ice**: its cloudiness (`tB.z`, the ice tile's milky
  patches, soft blobs about 1.7 m across, mean 0.33, spread 0.32) ran from milky, nearly as pale as thin snow, to clear blue
  over a metre or more, so a crisp snow edge seemed to fade out into a wash. With the cloudiness held constant the washes went
  and the edges read crisp; the sky's sheen on the ice adds contrast but was not the cause.
- **The cover** (`tsl-material.js`, walk only; the look test is byte-identical): the milky ice catches the drift (0.13 of
  `tB.z - 0.333` added to the cover, its mean taken out), the snow-catch tone counts 0.9 (was 0.45, its offset 0.069 for
  0.075 to keep the mean), and the flat ice's cloudiness for its colour is narrowed to 0.6 of its spread about its mean. The
  walk tile's snow-catch field (`ice-bake.js snowWalkRows`) is no longer round blobs of 0.7 to 0.9 m but tongues and streamers
  along the wind (cells 2.6 x 0.56 m, 1 x 0.27 m and 0.3 x 0.13 m, their across-wind coordinate wandering 0.23 m), its mean
  and spread kept (0.5134 / 0.063). Thin snow now ends at a crisp, ragged edge with bare glaze between.
- **The crests** (same file): the walk tile's mip bias by the warp's 31 m noise is more decided (fully plain below -0.15,
  fully dense above 0.25) and deeper past 10 m (1.6 levels near, 4 by 35 m), plus up to 2 more levels everywhere by 60 m. So
  stretches tens of metres long lie plain while others keep their crests, and the crests fade into the slab's tone with
  distance. No new texture reads; the bias is computed before the existing fetch.
- **The stipple by the feet**: not targeted. With the catch field counting more, the edge by the feet at the stand reads
  cleaner than at 330f7a2 in far and after (sheet, last rows); it is not gone everywhere.

### Gates (code 569b9ae; logs in `work/snow2/logs/`)

- Look test 12/12 and Dust Sea 16/16 byte-identical to `baseline-669ec0e/run1`.
- Rest stills against 330f7a2 rendered from `W/snow2base` (`diffstats-a.log`, x8 difference images in `stills/diffs-*`;
  against `baseline-teeth2/` in `diffstats-vs-teeth2.log`): every one changes in the ground only, rows 495 to 899, none
  above row 490; figure and water unchanged (difference images). Mean / max grey levels against 330f7a2, WebGPU (WebGL2):
  first person far 0.36 / 51 (0.37 / 39), near 0.29 / 40 (0.29 / 40), after 0.55 / 85 (0.55 / 79); third person stand
  far 0.93 / 82 (0.93 / 55), near 0.67 / 43 (0.67 / 40), after 1.12 / 70 (1.13 / 71); ledge far 0.84 / 81 (0.84 / 72), near
  0.57 / 55 (0.61 / 162, 24 pixels in the ridge band at 785..1019 x 546..609), after 1.11 / 86 (1.11 / 72); edge far
  0.36 / 56 (0.36 / 55), near 0.19 / 38 (0.20 / 55), after 0.51 / 64 (0.51 / 64).
- Calm cost, WebGPU batched, lowest of three, interleaved with 330f7a2 (`perf-gpu-final.log`): every view +0.00 to +0.04 ms
  (stand h0 7.889 / 7.853, after 8.099 / 8.094, far 7.431 / 7.430); the 60 m walk 7.04 / 7.05, worst 8.7 / 9.0, none over
  16.7. WebGL2 synced, lowest of two (the third run timed out loading a page; `perf-gl-final-summary.log`): every view
  equal but stand h45 +0.1 and far -0.1. The WebGL2 walk (`perf-gl-walk3.log`): 10.88 / 10.88, worst 14.6 / 14.8, none over
  16.7. Two earlier walk runs each had one frame of about 352 ms, on 330f7a2 as well as on snow2 in the second
  (`perf-gl-walk.log`, `perf-gl-walk2.log`): a stall of the machine, not the shader.
- Consoles empty (`gates-a.log`, `fasthold-a.jsonl`, `phone-a.jsonl`, `keys-a.jsonl`): `?transit=fast` with a hold, both
  backends, third and first person; the phone 390 x 844 with a long press, both; keys 1 to 3 and V, both; every sheet frame
  and the clip. Two of these runs timed out launching or loading and were rerun.
- `still.mjs` with reduced motion: WebGPU 0 pixels; WebGL2 3426 (330f7a2 3501), in the box just under the horizon (the ridge
  band's landing). Without reduced motion it fails, as it should.
- Held still (`shimmer.log`, two frames 30 apart, near and after, both backends): first person 0 pixels; third person
  5653 / 5475 (near), 1804 / 1750 (after) changed pixels against 330f7a2. Every change over 3 levels is the figure and
  lantern (352 pixels, the same box in both); the rest are 1 to 3 level changes of the lantern's pool on the ground beside
  the figure, landing on different pixels over the changed ground. Nothing in the change has a clock.

### Wrong or not done (snow2)

- The bare patches between drifts can read a little cut out: the islands of snow left on the glaze are rounded lobes in
  places (the ice tile's cloud blobs show through the cover), and from the bank at (21, -14) in near a scatter of small pale
  islands on dark glaze edges toward a pattern.
- The bare glaze is now plainer; its variety at a distance is mostly the sky's sheen, which still grades softly with the
  view (most visible in after, where it is warm).
- At the stand, one bare patch beside the feet keeps a soft upper edge.
- The crest fields' change is subtle: at 100% in after the plain stretches are clear, in near and far the crests were faint
  before too.
- In after, a straight vertical change of tone across the middle ground right of the figure (the figure's shadow region) is
  there at 330f7a2 too; not touched.
- Not measured: the bake's cost (two more noise reads per texel in the catch field; the first frame not timed). Not looked
  at: first person by eye (the gate stills only), motion at full speed by eye, the clip by ear (its sound is the offline
  render, peak -18.7 dBFS), a real phone, the transit's phases over the new snow by eye.

## noping, the ice's high ping taken out (23 Nov 2026)
The owner heard the ice's ping (a dispersive chirp falling from 3.5 to 7.5 kHz, the real sound of flexural waves
in sea ice) as short high-pitched sounds that do not fit the world: in a near-horror mood it reads as a sci-fi
laser, not as ice. It is gone from `sound.js` (its buffer, its level in `MIX.ice` and its share in each time's
`iceMix`). The ice's voices are now groans and dull cracks only, at the same rate as before; each time keeps the
groan to crack ratio it had (far 0.56 / 0.44, near 0.57 / 0.43, after 0.52 / 0.48), so far and after, where the
ping was 43 and 58 % of voices, now groan and crack more often. `test('ping')` returns null.


## The bare patches torn along the wind (bare1, 24 Nov 2026, code d799b8f)

Scripts, frames, logs and sheets: `.claude/stormwall/work/bare1/` (`sheets/bare-before-after.jpg` 100% crops, ef6b16d | bare1,
both backends, far, near and after, at snow2's spots: the stand, (9, 1) heading 0, (0, -20) heading 200, (21, -14) heading 88,
the feet at 2x; `sheets/clip-bare.mp4` 16 s WebGPU with sound, snow2's walk (from (9, 1) on bearing 0, 7 s walking, then the
player's orbit), and `clip-bare-silent.mp4`; `scripts/iter.sh` + `strip.sh` (quick looks and labelled strips), `stats.mjs`
(the baked CL / HO means), `bake.mjs` (the walk's bake alone, both roots), `coldttff.sh` (cold first frame, see below), and
snow2's scripts pointed at bare1). "Before" is ef6b16d (`W/bare1base`).

- **What made the lobes and the scatter.** Switched off one at a time (temporary `?prof=` switches, removed): the cover's
  shape at a snow edge is the sum of five fine terms, the ice tile's cloudiness (`tB.z`, round blobs of 1.7 m) and hollows
  (`tB.w`, the round undulation of 3 m and 1.1 m), the walk tile's catch field (`tS.w`), the bare patches' finest octave and
  the snow's height. The round ones drew the rounded lobes; no one term alone made the bank's islands: they are where the
  broad field lies just under the threshold over a wide stretch and the fine terms poke through, at one strength
  everywhere, with the 12.8 m snow tile read nearly in step (a 0.7 m warp) so its catch field came back at its period.
- **The bake** (`ice-bake.js iceRows(y0, y1, walk)`, the walk only; the look test bakes as before): the cloudiness is in
  streaks along the wind (cells 4 x 1 m and 1.5 x 0.4 m), bent across the wind by the undulation (about 0.27 m) and frayed
  by the fractures' fine warp; the hollows that catch snow are the scour's long troughs (6 x 1.3 m, 2.4 x 0.5 m) instead of
  the round undulation. Means and spreads kept (CL 0.332 / 0.324 against 0.333 / 0.322; HO 0.165 / 0.201 against 0.174 /
  0.205). Same noise reads for CL, two more for HO; the bake's time is unchanged (below).
- **The shader** (`tsl-material.js`, walk only, no new texture reads): the snow tile is read through the warp's slow noise at
  2.4 m (was 0.7), so its repeat drifts by metres over tens of metres; the catch field's and the cloudiness's share in the
  cover runs from 0.55 to 1.35 of itself by `wq0.y` (31 m): ragged, scattered edges in some stretches, clean tongues in
  others; and the flat glaze's cloudiness wanders by `wq0.x * 0.15`, a tone over tens of metres, no texture.

### Gates (code d799b8f; logs in `work/bare1/logs/`)

- Look test 12/12 and Dust Sea 16/16 byte-identical to `baseline-669ec0e/run1` (`cmp-look-ds.log`).
- Rest stills against ef6b16d rendered from `W/bare1base` (`diffstats-a.log`, x8 images in `stills/diffs-*`): every one
  changes in the ground only, rows 495 to 899, none above row 490; the figure and the water unchanged (difference images).
  Mean / max grey levels, WebGPU (WebGL2): first person far 1.79 / 57 (1.80 / 67), near 1.07 / 59 (1.07 / 59), after 1.49 /
  80 (1.50 / 81); third person stand far 1.96 / 80 (1.96 / 80), near 1.41 / 86 (1.44 / 163, the ridge band), after 2.15 /
  76 (2.15 / 76); ledge far 1.25 / 78, near 0.99 / 87, after 1.23 / 70 (WebGL2 alike); edge far 1.23 / 62, near 0.59 / 56,
  after 2.20 / 106 (alike).
- Calm cost, WebGPU batched, lowest of three, interleaved with ef6b16d (`perf-gpu.log`): every view -0.02 to +0.02 ms (stand
  h0 7.762 / 7.764, after 8.018 / 7.997, far 7.359 / 7.360); the 60 m walk 6.92 / 6.88, worst 8.9 / 8.7, none over 16.7.
  WebGL2 synced (`perf-gl.log`): every view equal or -0.1; the walk 10.66 / 10.65, worst 14.7 / 14.8, none over 16.7.
- First load. The bake alone (`bake.log`, `iceTextures(THREE, { walk: true })` with its eight workers, eight runs each,
  interleaved): median 434 / 434 ms, lowest 426 / 422. The first frame from a cold browser (`ttff.log`, `ttff2.log`) first
  showed WebGPU +0.83 s and WebGL2 -0.7 s in both orders: that was the GPU's shader cache, which persists across Chrome
  launches (bare1's new shader compiled cold, ef6b16d's was cached; with both warm, 2.74 against 2.75 to 2.78 s). With a
  never-compiled shader in both roots per trial (`coldttff.sh`, a unique no-op constant in both, reverted;
  `ttff-cold.jsonl`): WebGPU 4.18 / 4.19, 4.20 / 4.19, 3.56 / 3.61 s, WebGL2 5.05 / 5.05, 5.05 / 5.07, 4.42 / 4.40 s (bare1 /
  ef6b16d): equal within 1%.
- Consoles empty (`gates-a.log`, `views.log`, the clip): `?transit=fast` with a hold, both backends, third and first person;
  the phone 390 x 844 with a long press, both; keys 1 to 3 and V, both; every sheet frame and the clip.
- `still.mjs` with reduced motion: WebGPU 0 pixels; WebGL2 3427 (snow2 3426), in the box just under the horizon (the ridge
  band's landing). Without reduced motion it fails, as it should.
- Held still (`shimmer.log`, two frames 30 apart, near and after, both backends): first person 0 pixels; third person 5363 /
  5653 (near) and 1731 / 1804 (after) changed pixels against ef6b16d, the figure, the lantern and its pool, as before.
  Nothing in the change has a clock.

### Wrong or not done (bare1)

- At (9, 1) heading 0 a few rounded lobes and some small round dark holes (a few tenths of a metre) remain in the snow: the
  broad bare patches' own value-noise octaves and the scallops' share in the hollows, not touched.
- From the bank (21, -14) the islands are fewer and stretched along the wind, but a scatter of pale islands is still there
  where the broad field lies just under the threshold.
- The streaks are on the anisotropic lattices of periodic value noise: in places a patch's end is squarish, and from some
  bearings the tongues run fairly parallel. Watch for a combed look.
- The glaze's tone over 30 to 150 m is subtle; side by side it is hard to see.
- At the stand one bare patch beside the feet keeps a soft upper edge in near (as snow2).
- Not looked at: the clip by ear (its sound is the offline render, peak -18.7 dBFS); motion at full speed by eye; a real
  phone; the transit's phases over the new snow by eye (consoles only).

## Lobes, holes, islands and the flicker in motion (lobes1, 25 Nov 2026, code a90e545)

Scripts, logs, stills and sheets: `.claude/stormwall/work/lobes1/` (`sheets/lobes-before-after.jpg` 100% crops, 2ac88d7 |
lobes1, both backends, far, near and after, at (9, 1) heading 0, (21, -14) heading 88, (0, -20) heading 200 and the feet at
the stand at 2x; `sheets/clip-lobes.mp4` 16 s WebGPU at 60 fps with sound (bare1's walk: from (9, 1) on bearing 0, 7 s
walking, then the player's orbit), `clip-lobes-30fps.mp4` the same walk at 30 fps, `clip-before-60fps.mp4` the same walk on
2ac88d7, `clip-before-after-60fps.mp4` the two side by side; `scripts/clip60.mjs` (cliplead at 30 or 60 fps, every world
step 1/60 s, frames kept with `--keep`, the sound log at 30 a second either way, the camera per frame in `-cams.json`),
`flicker.py` (the flicker metric, below), `flk.sh` / `flk16.sh` (it by band), `shift.py` (frame-to-frame image shift by
phase correlation), `iterq.sh`, `stats.mjs`, and bare1's scripts pointed at lobes1). "Before" is 2ac88d7 (`W/lobes1base`).

- **What made each thing.** Switched off one at a time (temporary `?prof=` switches, removed). The small round dark holes at
  (9, 1) went only with the walk snow tile's catch field (`tS.w`) off, not with the hollows' scallops, the bare patches'
  finest octave or the tile's mip bias: they were minima of its octaves, all on one wind-aligned lattice, plus a round
  8.5 cm grain. The rounded lobes are the bare patches' own middle octave (13 x 1.3 m, on the same lattice) at the
  threshold. The pale islands from the bank are where the broad field lies just under the threshold and the fine terms'
  every rise stands up as snow.
- **The soft pale band at (9, 1)** running toward the camera on the left is the bare glaze's cloudiness (`tB.z`): with it
  held constant (and nothing else) the band went. bare1 baked the walk's milky ice in 4 m streaks along the wind; seen
  end-on, one reads as a soft pale band (not the sky's sheen: with the reflection replaced by the fog colour it stayed).
- **The bake** (`ice-bake.js`, walk only): the milky-ice streaks are 2.4 x 1 m and 1.6 x 0.4 m (were 4 x 1 and 1.5 x 0.4),
  each octave on its own sheared lattice (+11 and -7 degrees off the wind, whole cells per tile so it still tiles); CL mean
  / spread 0.2425 / 0.2963 against 0.2418 / 0.2882. The walk snow tile's catch field: each octave sheared (+11, -9, +4
  degrees), the finest longer for its width (0.43 x 0.12 m), the round 8.5 cm grain stretched along the wind; T 0.5135 /
  0.0631 against 0.5134 / 0.0633. Its finest relief grain (460 cells on 1024 texels, 2.2 texels a cell, at the tile's own
  Nyquist) is gone, its share moved into the 220-cell grain.
- **The shader** (`tsl-material.js`, walk only, no new texture reads): the bare patches' middle and finest octaves are on
  lattices sheared +10 and -14 degrees off the wind; the fine terms (catch field and cloudiness) add snow onto bare glaze at
  0.6 of what they take away, their mean put back (+0.011); and the level-0 noises of the bare patches (the 0.4 m tail
  shear, the 1.3 m and 0.6 m octaves) fade out with the pixel's footprint between a quarter and a half of their cell, before
  they alias.
- **Flicker, the metric.** Frames from `clip60.mjs` at 60 fps (PNG, 1280 x 800); per frame `d2 = |f(t-1) + f(t+1) - 2f(t)|`
  and `d1 = |f(t+1) - f(t-1)|` in grey levels, means over a band, their ratio, and the share of pixels with d2 > 6
  (`logs/flicker-16s.log`; walk frames 30-410, orbit 430-950). Before / after: walk, all ground d2 1.387 / 1.332, ratio
  0.741 / 0.723, pops 3.98 / 3.74%; near band d2 1.814 / 1.707, ratio 0.721 / 0.679; far band 1.450 / 1.406. Orbit: all
  d2 2.656 / 2.599, ratio 0.929 / 0.928; far 5.542 / 5.347. A 4 to 6% cut, not a cure.
- **Where the flicker is** (switches on a 4 s walk + 4 s orbit, `flk.sh`): the snow's crest and grain shading (`gS`) carries
  most of the near band's d2 (1.82 to 0.50 with it off), but its ratio there is lower than the plain ground's: it moves as
  texture, it does not pop. The far band (30 m and on) is what pops: d2 nearly equals d1 there in the orbit (0.99), from thin
  dark lines and the leads' edges seen at a grazing angle, stair-stepped a pixel at a time (`tmp/tz.png`); MSAA is on, so
  they are edges the shader draws, not the mesh's. The snow2 mip bias is not a cause: without it every band flickers
  more (near d2 1.82 to 2.90). The crust edge's slope (`slopeOf`), the bare ice's and frost's normals: no measurable share.
- **Capture or world.** Every frame is one fixed 1/60 s world step. The far band moves 3.93 px a frame at 60 fps with a
  spread of 0.08 px (frames 600-740, `shift.py`); bare1's 30 fps H.264 clip, the same stretch, 7.32 px with a spread of
  0.62 px. The world steps evenly; at 30 fps each frame jumps 7 to 8 px (10 to 14 at full width), and fine high-contrast
  detail judders and crawls at that step.
- **The 2 px vertical hitch** (bare1's clip frames 330-345, the orbit). In the logged camera every frame (`-cams.json`) the
  camera's height, pitch, boom elevation and bearing and the figure's projected ground point are smooth (second
  differences under 0.001 m, 0.001 degrees, 0.01 px); the far band's vertical shift frame to frame is under 0.05 px at 60
  fps and under 0.4 px in bare1's clip. Only the near ground (rows 600-800) shows 0.4 to 1.1 px vertical shifts there: the
  orbit's parallax, the ground at different depths moving different ways. Not the camera, not the figure, not ground
  contact. The camera's height above the ground jumps (frame 674, 0.03 m) but the camera does not follow the ground there.

### Gates (code a90e545; logs in `work/lobes1/logs/`)

- Look test 12/12 and Dust Sea 16/16 byte-identical to `baseline-669ec0e/run1` (`stills-a.log`).
- Rest stills against 2ac88d7 (`diffstats-a.log`, x8 images in `stills/diffs-*`): every one changes in the ground only, rows
  495 to 899, none above row 490; figure and water unchanged. Mean / max grey levels, WebGPU (WebGL2): first person far
  0.71 / 63 (0.72 / 68), near 0.47 / 51 (0.47 / 62), after 0.78 / 79 (0.79 / 83); third person stand far 1.07 / 69 (alike),
  near 0.87 / 126 (0.85 / 86), after 1.22 / 76 (1.23 / 76); ledge far 0.85 / 51, near 0.70 / 87 (0.73 / 163, the ridge
  band), after 1.03 / 73; edge far 0.70 / 55, near 0.33 / 43, after 0.83 / 95 (WebGL2 alike).
- Calm cost, WebGPU batched, lowest of four (`perf-gpu2.log`): every view -0.03 to +0.05 ms (stand h0 7.879 / 7.892, after
  8.157 / 8.110, far 7.483 / 7.450). A first run of three (`perf-gpu.log`) was noisy (ledge +0.35, h135 -0.20, both roots
  0.1 to 0.2 ms above bare1's numbers); its 60 m walk 7.22 / 7.36, worst 8.9 / 9.4, none over 16.7. WebGL2 synced, lowest of
  two (`perf-gl.log`): every view equal or +-0.1; the walk 10.72 / 10.87, worst 14.7 / 16.0, none over 16.7.
- First load. The bake alone (`bake.log`, eight runs each): median 441 / 446 ms (one noise read fewer per snow texel).
  Cold first frame (`coldttff.sh`, a never-compiled shader in both roots per trial; `ttff-cold.log`, `ttff-cold2.log`, nine
  trials each): WebGPU total 35.75 / 35.23 s (+1.5%), WebGL2 45.29 / 44.09 s (+2.7%). Single trials land on steps about
  0.5 s apart (3.6-3.7, 4.2 s; 4.0, 4.4-4.7, 5.1-5.4 s) in both roots; paired trials mostly equal within 1%.
- Consoles empty (`gates-a.log`, `views.log`, the clips): `?transit=fast` with a hold, both backends, third and first person;
  the phone 390 x 844 with a long press, both; keys 1 to 3 and V, both.
- `still.mjs` with reduced motion: WebGPU 0 pixels (twice; one run in `gates-a.log` had 8 pixels in the figure, and 2ac88d7
  had the same 8 once in `still-b.jsonl`: a flake on both); WebGL2 3432 (2ac88d7 3427), in the ridge band's box under the
  horizon. Without reduced motion it fails, as it should.
- Held still (`shimmer.log`, two frames 30 apart): first person 0 pixels (one WebGPU near run had 40 pixels at rows
  298-354, above the ground; rerun twice for each root, 0); third person 5289 / 5363 (near) and 1735 / 1731 (after) against
  2ac88d7, the figure, lantern and pool as before.

### Wrong or not done (lobes1)

- The flicker the owner saw is cut by 4 to 6% only. What pops is the far band: the leads' edges and thin dark lines,
  stair-stepped a pixel at a time at a grazing angle, and its fine detail in the orbit. Their edges come from the lead and
  bank code (the edge pass), not touched here. The 30 fps clips judder by their step; the 60 fps clip is the fairer view.
- From the bank (21, -14) the pale islands are fewer and smaller but a scatter remains. At (0, -20) heading 200 the torn
  edges now shed some small flakes on the right of the frame; watch for a scatter there.
- Near the walker the crests and grain slide past as texture; with the camera turning they move more than their own width
  a frame, which no shading change cures.
- The milky ice's spread is up 3% (0.296 against 0.288).
- Not looked at: the clips by ear (the sound is the offline render, peak -18.7 dBFS), a real phone, the transit's phases over
  the new snow by eye (consoles only), first person in motion.
