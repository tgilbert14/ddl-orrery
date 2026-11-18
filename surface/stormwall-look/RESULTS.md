# Stormwall look test: round three results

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
