# Stormwall look test: round two results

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
