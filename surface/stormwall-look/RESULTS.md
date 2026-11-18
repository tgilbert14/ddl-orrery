# Stormwall look test: round five results

Measured 18 Nov 2026 in headless Chrome (Playwright, `channel: 'chrome'`, `--enable-unsafe-webgpu
--use-angle=metal`) on the owner's Mac. Round five follows the owner's direction of 18 Nov ("think of
it as an icy, ocean like planet", in the brief): the plain is now sea ice over a black ocean. Stills,
sheets and 1:1 crops are in the work folder `sw/work/sheets5/` (sources in `sw/work/final5/`, bench
logs in `sw/work/bench5/`).

## What changed

- **The ground is pack ice** (`worlds/stormwall/height.js`, the same maths in `tsl-material.js`).
  Floes are the cells of a warped Voronoi (`ICE.floe`, 30 m cells), each with its own freeboard and a
  slight tilt. Only the edge nearest a point is shaped, as a function of the signed distance across it
  and the distance along it, so it is the same from either side: a plain joint (a soft drift of snow
  with a fine crack in stretches), an open lead, a refrozen lead, a pressure ridge or a rafted edge.
  Leads, refrozen leads and ridges run in long chains along the level lines of slow noises taken at
  each edge's middle; just outside a lead's line, where it has closed again, the plates are rafted;
  a few strays of each. Hummocks and drifts lie on the floes; melt pools in their low places on some.
  The sea is level 0. The old terraces, their broken-edge shifts and the slow base surface are gone,
  and with them the scooped pockets and the 20 to 50 m arcs. The ledge is now a hummock of old ice;
  the far mesas stay as tabular bergs frozen into the pack.
- **Rafted floes**: the overriding plate rises toward its edge and reaches 0.6 to 3.2 m over the other,
  standing a hand to half a metre above it (`ICE.raft`, `raftRise`); its edge wanders and is notched.
  Its face reads layered: a band of snow on top, grey-blue ice below, changing along it.
- **Pressure ridges**: a sail 0.7 to 2.1 m high and about twice as wide, of tilted blocks from two
  lattices of different sizes and headings (the higher block wins), so they pile as a jumble; clean
  bluer ice on the faces, snow on the tops and between. Long low-sun shadows are cast from the nearest
  ridge or plate edge (closed form, toward the key light).
- **The mesh follows the steps.** A vertex within about a cell and a half of a lead's bank or a raft's
  edge is moved onto that line, just on its own side (with one correction for the warp), so the
  triangles stand up as the step's face and run along it: no rounded banks, no saw teeth there. Not
  under the hummock or a berg. Elsewhere steps are widened in the mesh as before.
- **Ice material**, baked like the stone was (`worlds/stormwall/ice-bake.js`, four RGBA8 tiles with
  mips, the ice tile in four module workers, `ice-bake-worker.js`): bare ice (12 m tile: scour lines
  and scallops along the wind, hairline fractures on some edges of a fine cracking, refrozen seams,
  cloudy and clear patches, hollows where snow gathers), sastrugi (6.4 m tile: scattered lens-shaped
  crests a metre or two long, gentle windward face, steep lee, with centimetre grain and crust), frost
  (0.8 m tile: grain, small bubbles, glints). Snow lies in hollows, in the lee of slopes and edges and
  on block tops, scoured from windward slopes and steep faces; matte, paler. Bare ice is glossier and
  bluer, showing a soft blurred sky at glancing angles. Body colour is a closed form for light that
  enters, scatters and returns by thickness and view angle (milky thick ice blue-white, clear ice
  blue-green, thin ice letting the black ocean through), with fractures and seams bluer. New ice at a
  lead's rim is grey nilas with slush; refrozen leads are dark and glassy with a few frost points.
- **Water**: leads 0.5 to 11 m half width, pools, and toward heading +26 degrees, from about 30 m out
  in a narrow sector, the open sea (`ICE.open`; the pack's floes thin out and go). A still mirror over
  near-black ocean; a lead mirrors its own banks (the bank's snow and ice below the angle at which the
  reflected ray meets it); slush along the rim; loose fragments of ice float near the rims, in clumps;
  the open sea is ruffled by the wind (a duller, darker stretch).
- **The light under the ice**: violet-white, from the same river of the current, glowing up along
  floe edges (soft scattered edges), fractures, seams and a vein network, brightest through refrozen
  and new ice, weak through thick snow-covered floes; a trace of it in the water at the leads' edges.
  The sparks now break out only over open water or within 0.12 to 0.37 m of a crack that reaches the
  surface
  (plain joints, refrozen leads, rafted edges), running along it. Far 260, near 5200, after 55 asked
  (after places none: its narrow river crosses no water near enough).
- **Growths**: rimed mineral spires about 0.8 to 7 m tall, most 1 to 3 m (clusters of 2 to 7, 13 to
  15 clusters a look, none nearer than 25 m): rough leaning knobbled columns with broken ledges, a white feathered crust of
  rime on the windward side, hoar on the rest, snow at the foot, a faint violet seam on some (points of
  light only beyond 150 m). Built in world space and merged into one static mesh. The wind now blows
  from behind the visitor's right (`ICE.windDeg -40`), so the rimed faces look back at the eye.
- **The wall as a polar front**: under the shelf, snow squall instead of rain: wider, softer curtains
  that slant further and bend as they fall, paler and more diffuse. The near scud (the flat
  "camouflage" patch) is stretched into horizontal tatters, broken by its finest scale, darker the
  deeper it hangs, its depth varying along the shelf, and at half strength in near.
- **Blowing snow**: a thin streaming veil along the wind, low over the ice (near 0.38, far 0.12).
- **Colour**: far's sky, wall, haze and fill moved from neutral grey to cold blue-grey, its inner
  light stronger (violet); near's plain is lit by a cooler fill and less of the wall's violet glow
  (violet left to emitted and transmitted light); after's fill is bluer so its ridge shadows read
  blue against the warm raking light.
- **Cost work**: inside a floe, beyond the reach of its nearest edge's shape (bounded per edge by its
  own width, height or overlap), the slope is in closed form (tilt plus the hummocks' derivative);
  near an edge two differenced evaluations, which reuse the hummocks, the openness and the edge's
  kind. The haze colour toward the horizon, which ran the wall's function at every ground pixel, is
  baked once at start into a 1024-texel strip round the horizon on the GPU (same function) and read
  with one fetch. One ground evaluation per vertex unless it is snapped.

## Measured

Frame time at 2880x1800 (1440x900 CSS at DPR 2), standing pose. Each page now reports three figures:
batched (200 frames back to back, GPU drained once, three runs: rounds two to four's method), synced
(the GPU drained after every frame, 100 frames, three runs; includes a round trip a frame) and, on
WebGL2, the GPU's own time per synced frame from `EXT_disjoint_timer_query_webgl2` (median of 100,
three runs). Runs in ms per frame:

| look  | WebGPU batched, session 1 / 2 | WebGPU synced, 1 / 2 | WebGL2 GPU timer, sessions 1 / 2 / 3 | WebGL2 synced, 1 / 2 / 3 |
|-------|------------------|-----------------|---------------------------|---------------------------|
| far   | 5.97 5.97 5.97 / 5.97 5.97 5.97 | 6.43 6.58 6.41 / 6.49 6.43 6.41 | 6.01 6.00 6.01 / 6.01 6.01 6.01 / 6.01 6.00 6.00 | 6.60 6.51 6.51 / 6.52 6.47 6.51 / 6.50 6.48 6.51 |
| near  | 5.76 5.75 5.75 / 5.75 5.76 5.76 | 6.21 6.22 6.21 / 6.21 6.23 6.22 | 5.58 5.58 5.58 / 5.57 5.58 5.58 / 5.58 5.58 5.58 | 6.05 6.08 6.06 / 6.07 6.07 6.07 / 6.07 6.05 6.08 |
| after | 6.58 6.57 6.58 / 6.58 6.58 6.58 | 7.09 7.03 7.04 / 7.01 7.04 6.99 | 6.57 6.57 6.57 / 6.57 6.57 6.57 / 6.58 6.57 6.58 | 7.07 7.05 7.01 / 7.07 7.03 7.04 / 7.07 7.04 7.03 |

WebGL2 batched, for the record (not a frame cost, see below): far 5.47 9.35 9.02 / 5.44 9.39 8.52 /
5.51 9.16 9.28; near 5.14 to 5.34; after 5.25 to 5.32 (below its own GPU time of 6.57).

### The WebGL2 instability (round four's open question)

Found: it is the measurement, not the code. On WebGL2, frames queued back to back to the canvas and
drained once are not executed faithfully: a sky-only frame (ground hidden, far) measured 0.15 ms
batched against 1.62 ms synced and 1.28 ms on the GPU timer (WebGPU batched, same frame: 1.27); a
ground-only frame measured 5.19, 8.45, 7.98 batched against 5.55, 5.51, 5.51 synced; the after look
measures 5.27 batched against 6.57 on the GPU timer. So batched WebGL2 runs are sometimes faster than
the work (frames elided) and sometimes slower (some stall), and which happens varies by run. Synced,
and on the GPU timer, both round four's code and round five's are steady (round four, far, WebGL2,
synced each frame: 5.66 5.64 5.62 and 5.68 5.64 5.64 in two sessions, against batched 4.5 to 7.5).
On the GPU timer WebGL2 and WebGPU now agree to within 0.2 ms on every look.

Ruled out before this was found (each by its own switch, WebGL2, far; on round four's code unless
noted): per-frame
texture uploads (call counts per frame: no texImage2D or texSubImage2D during the bench), the mip
chains (uploaded mips, GPU-generated mips and no mips all show the two modes; no mips is slower),
anisotropy, the wedge grid (the full ring shows them too), MSAA (`antialias: false` too), the mist
(round five's code, both looks that have it), the sky pass (ground alone shows them; a flat ground shader removes them, because it is the bulk of
the frame), thermal drift (sustained 50-frame chunks with a sync between hold steady within a mode;
WebGPU in the same session holds within 5%), and the CPU (0.04 ms a frame of submission). Found and fixed
on the way, though not the cause: the round-four buds were three small InstancedMeshes, whose
matrices three r186 keeps in a uniform buffer re-uploaded with `bufferData` every frame on WebGL2
(three calls a frame); the growths are now one merged static mesh and no buffer is re-uploaded per
frame.

### What the additions cost

WebGPU, after look, batched, each measured by switching it off on the build of the day (not
strictly additive): round four 5.58; first ice build, slope by differences everywhere, 6.71; the
slope in closed form inside floes, 5.73 (-0.98). The full build with leads in chains, vertex
snapping, denser far rings (ringK 2e-4), growths, bank reflections, fragments, squall and colour came
to 9.29: of which the vertex work 0.50, rings at 2e-4 against 4.1e-4 0.76, the growths 0.07. Zones
bounded per edge, the hummocks reused, one vertex evaluation unless snapped and rings at 3e-4: 7.56;
the edge's kind passed in: 7.47. On that build at ringK 4.1e-4 (7.13): the differenced slope near
edges 0.59, the water branch (leads, pools, sea, banks, fragments) 0.39, the haze colour per ground
pixel 0.63, the growths 0.04. Baking the haze strip and rings back at 4.1e-4: 6.61; final 6.58. Far,
after the haze strip (before the last ridge and raft changes): sky alone 1.27, ground alone 5.28
(WebGPU batched).

- Console: empty on all 24 pages of the final set (12 desktop, 6 phone, 6 at 2880x1800) and on the 15
  bench pages (`sw/work/bench5/*.log`).
- Height check, GPU formula against height.js at 64 points: max |dh| 2.4e-5 m standing, 3.8e-6 m
  from the ledge, the same on both backends; max |dW| 6.0e-8 m.
- The ice bake took 257 to 299 ms (four workers plus the main thread). First frame 507 to 1025 ms after
  navigation on the desktop stills.
- Both backends drawn and compared by eye on the sheets and the 1:1 crops (`5-*-full-res-crops.jpg`
  hold both): they agree.

## What still reads as drawn

- The pressure ridges' blocks are clean planes with even snow on them; some block edges show small
  serrations (the mesh following a block turn narrower than its cells), visible in the 1:1 ridge
  crops of far and after.
- The near foreground at 1:1 is soft and nearly featureless; the sastrugi and grain show only in after
  (low raking light) and a little in far.
- The rafted edges nearest the standing point are about 90 m out, so they show at a few pixels high;
  the plain joints near the eye are drifted over and mostly invisible.
- The open sea is in the ground (from about 30 m in its sector) but from standing height it barely
  reads: nearer floes hide it and a grazing mirror of an overcast sky is about as bright as snow.
- The under-ice light shows as glow along edges and veins near the leads in near; across thick
  snow-covered floes it is faint, so the "strong current toward the viewer" is carried mostly by the
  sparks over the near lead and the lit squall behind.
- The after look has no sparks (none of its 55 asked land on water or a crack).
- The growths read as rimed rock columns; their silhouettes are smooth lathe shapes at a distance.

## A walking build (note, not solved)

The ground grid is still built only over the camera's wedge of azimuths, around the standing point,
with rings spaced for standing height. A walking build needs the grid to follow the eye: a camera-
centred grid rebuilt or re-centred as the walker moves (uniform `uGridOrigin` already shifts it), the
wedge turned with the heading (or a full ring, at a third of the frame's vertex cost in round four),
ring spacing for the eye's height (the hummock and the bergs change it), and the vertex snapping
re-run per frame (it is per vertex in the shader, so it follows for free once the grid moves). The
growths, sparks and their reflections are placed once around the standing point and would need
streaming by cell.

## Not measured

- No real phone; the phone stills are a 390x844 DPR 2 headless viewport; no phone frame time.
- The bench covers the standing pose only.
- Seed 1 only; the ledge pose only on the desktop sheets.
- Nothing moves: no wind on the water, no drifting snow, no flicker in the light; whether the mip-
  mapped detail or the snapped mesh shimmers in motion is unchecked.
- The GPU timer is WebGL2 only; WebGPU's own GPU time was not read (its batched figure is steady and
  matched the WebGL2 timer to 0.2 ms).

# Round four results

Measured 17 Nov 2026 in headless Chrome (Playwright, `channel: 'chrome'`, `--enable-unsafe-webgpu
--use-angle=metal`) on the owner's Mac. Round four answers the owner's "looks a little too cartoony":
the target is a photograph. Stills, sheets and crops are in the work folder `sw/work/sheets4/`.

## What changed

- **Stone.** Detail is baked once into three tiling RGBA8 textures with their own mip chains and
  read with anisotropic filtering (`worlds/stormwall/stone-bake.js`; the rock tile is baked in four
  module workers, `stone-bake-worker.js`): fracture blocks on an anisotropic Voronoi along the
  bedding, each with its own height, tilt and tone, joints open on only some edges and opening and
  closing along them, part fractures, bedding lines, pits, mottling (rock, 10 m tile, 1 cm texels);
  crystal grain and vesicle pits (2.4 mm texels); pebbles in three sizes and sand (grit). The rock
  tile is slowly warped so it never repeats in step. Grit collects in low places, joints and at the
  risers' feet; fallen fragments (the grit tile at six times the scale) lie at the feet. Wetness comes
  in patches, is strongest near the water and in low places, and the high blocks dry; dry rock is
  matte, wet rock is darker and takes the sky only at glancing angles (a water film, Fresnel) on a
  smoother normal; a darker, bluer band at the waterline. Cavities darken. Detail fades with the
  pixel's footprint through the mips. The old soft banding is gone. Albedo is now neutral basalt grey.
- **Cracks.** Signed distance and direction: a groove with walls and a rounded lip, its width
  pinching out along its length, its edges broken by the rock's grain, standing water in some
  stretches of the major cracks and grit in others. Minor cracks are drawn only where they are wider
  than a fraction of a pixel.
- **Terrace edges.** `height.js` and the shader share new edge shifts (`G.edge`): a wander and
  blocks on a warped lattice (steep but continuous steps) near the eye only (faded out by 20 m, `ed`),
  and a creased wander at every distance to about 100 m. They move only the edges, and the shader
  computes them only where a point is within reach of an edge (exact elsewhere). Riser faces read the
  rock standing up (strata and blocks), wet in streaks, their tone changing along them. The mesh's
  risers are 2.4 times wider than the shading's, so a riser running toward the eye is not cut into a
  saw by the triangles.
- **Water.** Still mirror; short wavelets only inside drifting wind patches, which far off roughen
  the mirror into a duller stretch instead; the shore is the rock's own fine relief, so it is ragged
  and the rock shows through at the margins; rain rings (one per cell at most, each at its own stage)
  in near and, sparser, far. The reflection is the same sky and wall function as before.
- **Buds.** None nearer than about 25 m, most beyond 60 m, about half as many. Rebuilt as squat
  fluted, ringed, pitted columns of stone, leaning and uneven, tops often broken, a skirt of grit at
  the foot; matte, paler than wet rock, no sheen and no rim; the light only a faint seam up one side
  of an open bud. Points of light only beyond 120 m.
- **Colour and tone.** Ground, cloud and sky pulled to neutral greys and blue-greys; violet stays in
  the inner light, the sparks and the after sky. A filmic curve (AgX's log encoding and contrast
  curve per channel, highlights desaturated as they roll off, a little mid-tone contrast) replaces the
  ACES fit. Distance haze now also takes colour out.
- **Cloud.** Dome slopes blurred in the bake, so lobes meet softly (the far look's crease lines);
  three octaves of turbulence below the smallest billow on lit edges and in the shelf's top outline,
  each faded once its cells are under about ten pixels; deeper self-shadow; rain shafts with a
  wandering slant and density that comes and goes; the after sky's strands are off; where the shelf
  dissolves into the face its dark base goes too (the thin dark line in near).
- **Air.** Thin low mist in drifting patches over the plain in far and after (`mist`); a little more
  haze in near.
- **Sparks.** Far 420 to 260 and after 90 to 55 asked (3 placed in after), and dimmer there (`dim`).
- **Cost.** The ground grid is built only over the wedge of azimuths the camera sees, and past about
  15 m its rings are spaced about a pixel apart on screen instead of square (many rings a pixel
  overshaded the ground several times). The sky is drawn after the ground with a depth test. A
  walking build must turn the wedge with the camera.

## Measured

Throughput at 2880x1800 (1440x900 CSS at DPR 2), standing pose, ground A, 200 frames back to back,
three runs (ms per frame, the three runs then the median):

| look  | WebGPU, session 1 | WebGPU, session 2 | WebGL2 (four sessions, median of each) |
|-------|-------------------|-------------------|----------------------------------------|
| far   | 4.78 4.78 4.78 -> 4.78 | 4.78 4.78 4.78 -> 4.78 | 7.27, 7.35, 6.75, 7.35 |
| near  | 4.54 4.54 4.54 -> 4.54 | 4.54 4.54 4.53 -> 4.54 | 4.98, 6.62, 5.85, 6.09 |
| after | 5.59 5.58 5.58 -> 5.58 | 5.57 5.57 5.58 -> 5.57 | 7.74, 5.58, 6.33, 6.44 |

- WebGL2 is not stable this round: in every session its first run is 4.45 to 5.8 ms and the next two
  are 6 to 8 ms (all runs are in `sw/work/bench4/`). Round three's code, benched in the same session,
  gave WebGL2 after 4.94 4.94 4.94 and far 4.70 4.68 4.70. Anisotropic filtering off and round three's
  sky order were both tried and do not change it. Cause not found.
- What the additions cost (WebGPU, after look, measured by switching each off on the build of the
  day, so not strictly additive): the broken-edge shifts in `ground()`, run everywhere, 1.15 ms
  (0.74 once gated to near the edges, less after the further gating); the second crack family 0.42
  (now drawn only near); the stone textures 0.3; the extra noise lookups 0.2 (since merged); the mist
  0.11; the cloud turbulence and AgX each within the run-to-run noise (0.04, 0.15). Sequence on the
  after look: round three 6.18; first round-four build 8.24; gated edges 7.85; gated far edges and
  minor cracks 7.54; merged lookups 7.26; wedge grid 6.88; pixel-spaced rings 5.54; final 5.58.
- Console: empty on all 24 pages of the final set (12 desktop, 6 phone, 6 at 2880x1800) and on the 18 logged bench pages
  of the final code (`sw/work/bench4/*.log`).
- Height check, GPU formula against height.js at 64 points: max |dh| 7.1e-6 m on WebGPU and 1.9e-4 m
  on WebGL2 (round three: 1.4e-7 and 3.9e-5); max |dW| 9.5e-10 m. The new edge steps are steep, so a
  float rounding difference near one moves the height more.
- The stone bake took 253 to 265 ms (four workers plus the main thread). First frame now 477 to
  1056 ms after navigation on the desktop stills (round three 240 to 281).
- Both backends drawn and compared by eye, including the 1:1 crops: they agree.

## Not measured

- No real phone; the phone stills are a 390x844 DPR 2 headless viewport; no phone frame time.
- The bench is throughput on this Mac's GPU, standing pose only.
- Seeds were not re-checked this round (seed 1 only); the ledge pose only on the desktop sheets.
- Nothing moves: rain rings, wind patches and mist are frozen; whether the mipmapped detail shimmers
  in motion is unchecked (it is filtered by footprint, but not seen moving).
- The wedge grid has not been tried with a turning camera.

# Round three results

Measured 17 Nov 2026 in headless Chrome (Playwright, `channel: 'chrome'`, `--enable-unsafe-webgpu
--use-angle=metal`) on the owner's Mac. Round three follows the lead's judgement of round two. Round
two's results follow below.

## What changed

- **The shelf is cloud, not a pipe.** Its leading edge comes nearer and goes further in slow
  scallops; its underside rises and sags along its length; the roll swells and thins. Its top is
  big rounded scallops (dome cells cut along a line) with smaller rounded heads and a soft, torn
  edge; the top is a function of the length alone, so it never leaves islands of roll on the face.
  The roll now reads the face's own billows and its upper part takes the face's shading, so the top
  is cloud meeting cloud, not a silhouette; in places it dissolves into the face. Its base hangs
  lower in long stretches and sags in lopsided, lumpy pouches, one per cell at most, each with its
  own place, width, depth and presence, so they never come in even rows. The line between the dark
  underside and the rain carries the same soft pouches. The laminar bands and the cylinder shading
  (the highlight running along the roll) are gone.
- **The fringe is soft scud.** Wisps at three scales, each torn by the one above, thinning with
  depth below the base and absent along whole stretches. The noise it reads is a second bake at
  eight texels a lattice cell (2048 x 2048, one half-float channel, linear filtering); the broad
  noises keep a 512 bake at two texels a cell, which keeps them in cache. The stair-steps came from
  a hard threshold over the linear facets of the two-texel bake.
- **After:** the wall is twice as far (22 km) and leans away, with a billowed top that gives way
  to open sky, so it sits low and the washed sky has room. Larger billows, small octaves at a fifth,
  no towers or striations; violet shadow and warm light on the sunward billows; the face billows are
  squeezed in height to undo the oblique view. The high streaks are now a few soft, bent cirrus
  strands in two families at different headings, thinning along their length, and dimmer.
- **Far:** billows two to three times larger, stacked (squeezed in height), lit from above
  (`face3.lightUp`) so their tops catch the light and they read as tiers, the small octaves fading
  with height into the haze; towers off (they were the vertical lines); the light through the thin
  places scaled down (`face3.rim`), so the glints are few and broad. The far shelf's scallops are
  kept low there.
- **Near, the water:** a broad low patch of the inner light behind the rain (`sheets[3]`) and a
  brighter lit rain (`rainLit`); the haze over the ground and the wet stone's blur take only a third
  of the inner light, so the plain stays dark while the pools mirror the lit rain under the dark
  shelf.
- **Buds:** the sky's sheen on the shells cut to about a fifth, and the open buds' seam light fades
  where a plate turns edge-on, so a silhouette has no pale outline.
- **Cost:** the shelf's fine work (pouches, torn top, wisps, dissolving, scud) is drawn in the sky
  only and only for rays near the shelf, in three narrow bands; a billow octave whose cells are
  under a few pixels wide is faded to its mean and not fetched (this also antialiases the far wall).
- New knobs in `params.js`, per look: `wall.shelf3` (scallop, pouch, hang, torn, scud, dissolve),
  `wall.face3` (small, striate, topCut, fadeY, rim, stretchY, lightUp), `wall.rainLit`.

## Measured

Throughput at 2880x1800 (1440x900 CSS at DPR 2), standing pose, ground A, 200 frames back to back,
median of three runs (ms per frame); two sessions, back to back:

| look  | WebGPU      | WebGL2      |
|-------|-------------|-------------|
| far   | 5.40, 5.38  | 4.77, 4.68  |
| near  | 5.25, 5.36  | 4.86, 4.22  |
| after | 6.12, 6.18  | 4.98, 4.88  |

- After on WebGPU is about 0.2 ms over 6 ms. Round two's code, benched the same day, gave after
  5.90 and near 4.96 on WebGPU. Most of the remaining after cost measured is the wall standing
  further off (round two's geometry with round three's code gave 6.03).
- Console: empty on all 28 pages of the final set (12 desktop stills, 6 phone stills, 6 seed
  stills, 4 full-resolution stills) and on all 12 bench pages.
- Height check, GPU formula against height.js at 64 points: max |dh| 1.4e-7 m standing, 3.9e-5 m
  from the ledge; max |dW| 9.5e-10 m; both backends, every look.
- Both backends drawn and compared by eye on the sheets, including the 1:1 crops of the shelf and
  the scud: they agree.

## Not measured

- No real phone: the phone stills are a 390x844 DPR 2 headless viewport; no phone frame time.
- The bench is throughput on this Mac's GPU, not a frame time in a live loop, and covers the
  standing pose only.
- Seeds move only the sparks and the buds; the wall and the shelf do not change with the seed, so
  the three-seed sheet says nothing new about the shelf. Far was checked at seed 1 only.
- Nothing moves yet (no loop, no flashes), so strobe safety is not tested, and nothing shows how the
  scallops and pouches look when the camera turns.
- The first frame (including the noise bakes and shader compile) came 240 to 281 ms after
  navigation on the 12 desktop stills, both backends; the bake's own time was not timed apart.

# Round two results

Measured 17 Nov 2026 in headless Chrome (Playwright, `channel: 'chrome'`, `--enable-unsafe-webgpu
--use-angle=metal`) on the owner's Mac. Round two follows the lead's judgement of round one.

## What changed

- Ground A (wet terraces) is the world's ground and the default; `ground=b` stays as a switch. A
  now carries B's deep dark cracks on its dry stone, with the sparks' light pooled in them.
- The wall is rebuilt as three closed-form parts (face, shelf with arcus roll and torn fringe, rain
  under the shelf to a straight foot), with no top and no ends in view in near. Light inside is a
  few broad warped patches lighting the billows' edges, not a round glow.
- Far: the same wall, its upper face lost in high haze. After: the same parts seen going away, lit
  warm along one side, and a few thin high remnant streaks in the open sky.
- Scale cues: rare far mesas on the plain (height.js `mesa`, in the GPU formula too) and rows of
  bud lights running out toward the wall (in near, out beyond an uneven front).
- Sparks are thin streaks a few centimetres over the stone, running along cracks, the water's edge
  or away from the wall, dimmed with distance, each with a mirrored streak in the water.
- Buds are tall narrow four-plate shells in tight clusters; shut ones sealed, open ones show only a
  thin dim seam; far ones are points.
- Long cracks bend (a second, slow warp, in height.js and the shader alike).
- Cost: the sky's small noises read a baked noise texture; the wet stone's blur reuses the haze
  colour; a pixel's two normal neighbours reuse its mesa height.

## Measured

Throughput at 2880x1800 (1440x900 CSS at DPR 2), standing pose, ground A, 200 frames back to back,
median of three runs (ms per frame):

| look  | WebGPU | WebGL2 |
|-------|--------|--------|
| far   | 5.34   | 4.57   |
| near  | 4.87   | 4.58   |
| after | 5.88   | 4.81   |

- Console: empty on every page opened this round (12 desktop stills, 6 phone stills, 3 seeds, 6
  benches, one `ground=b` still).
- Height check, GPU formula against height.js at 64 points: max |dh| 1.4e-7 m, max |dW| 9.5e-10 m,
  both backends, every look.
- Both backends drawn and compared by eye on the sheets: they agree.

## Not measured

- No real phone: the phone stills are a 390x844 DPR 2 headless viewport; no phone frame time.
- The bench is throughput on this Mac's GPU, not a frame time in a live loop, and covers the
  standing pose only.
- Only the near look was checked at three seeds; far and after at seed 1.
- Nothing moves yet (no loop, no flashes), so strobe safety is not tested.
