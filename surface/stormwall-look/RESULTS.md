# Stormwall look test: round four results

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
