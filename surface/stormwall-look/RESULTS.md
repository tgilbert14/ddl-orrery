# Stormwall look test: round nine results

Measured 18 Nov 2026, same machine and method as round eight. A corrective pass: the lead judged round eight's
foreground "more drawn, not less" (a road-like stripe from the eye to the lead, a thin dark line on the left,
a dark striped band for the plate edge). Stills, sheets and 1:1 crops are in the work folder: `sw/work/sheets9/`
(sources in `sw/work/final9/`, bench logs in `sw/work/bench9/`). Sheet 3 sets round eight against round nine
standing; sheet 3b sets round seven against round nine (the net change). Sheet 6 adds a 1:1 crop of near's
lit seam.

## What changed

1. **Far and after: no seam, no second crack.** The seam strip is built only for near (`GLOWLOOK`); the
   second refrozen crack (`FORE.crack2`) is gone from every look, code and parameters alike. Nothing in far or
   after runs from the eye to the lead.
2. **Near: the light in the ice, not a road** (`FORE.seam`, the strip and light in `tsl-material.js`).
   - It now lies on a real floe joint: the drifted joint a faded ridge leaves, traced from `height.js edgeAt`
     (`work/trace9.mjs`). It enters the view from the right edge about 5 m out and runs to the lead's lit
     shore, with one branch (`FORE.seam.branch`, about 5 m) leaving it near 14 m.
   - The bare strip is 0 to 0.5 m wide (`half` [0, 0.25]) and open for about half its length, in three
     stretches, drifted over between (where it pinches to nothing it leaves no line). Its edges are cut by the
     ice tile's scour and the snow's own relief, the cut now centred (round eight's offset widened it).
   - The glow is read 0.3 m down along the ray **refracted** into the ice (n 1.31). Round eight's unrefracted
     ray put the light metres to one side of the strip at a glancing view, so a broad even glow had to fill a
     wide strip. The glow is now strongest in a few pockets and patchy through cracks and cloudy veils in the
     ice (the baked fracture and cloud channels); the hairline is bright only in short stretches; under drift
     a faint bleed through thin snow at the edges.
   - The clear ice is darker than the snow and deep blue-green, with pale internal cracks and white air.
   - **The brownish arcs** were two things: the strip mirrored the horizon itself (`Rs.y` cut by 60 percent),
     so the horizon's bands lay in it as arcs; and the broad river light (`under`, strongest on the joint the
     strip lies on) tinted the whole strip mauve-brown. The strip now takes the soft, higher sky sheen
     (fresnel at half) and the river light is kept out of it.
   - The width and pocket noises are the procedural `vnoise`, with rows chosen in JS so the open stretches and
     pockets fall where they are seen (the first rows tried happened to be shut along the whole seam).
3. **The plate edge (lip): kept, much quieter** (`FORE.lip`, `fore()` in both formulas). 14 m long, 5 to 15
   cm high, off to the left and receding (about 40 degrees off the view, not parallel to the horizon), and over
   about half its length a ramp of drift up to 1.1 m wide buries its face (`bury`). Its face is pale
   blue-white with no layers and no tile read standing up (the vertical stripes), and its normal keeps a
   fifth of its tilt, so it takes the sky as drifted snow does. In far it is at the frame's edge and does not
   read as a band.
4. **Fragments:** fewer (p 0.13 -> 0.09), lower (3 to 9 cm), from 6 m, collar 0.75 of the height and twice
   as wide (mostly buried), faces pale like the lip's. At fit-to-screen I cannot find them; at 1:1 they are
   small pale lumps in drift.
5. **Bare-ice patches:** a little more snow (round seven's share), the snow edge feathered by the drift's own
   grain (no longer crisp to the pixel), the crust step halved (2.2 -> 1.2 cm). Glaze and fine cracks kept.
6. **The far sea and bergs.**
   - Beyond about 130 to 220 m, in the open sector, the mesh lies flat at the water's level: its rings drew
     each small floe's edge as stair steps and horizontal bands. The shading blends water and ice there by
     coverage: where a pixel spans many floes along the ray, the water's share is the share of floes gone
     (from `floeLevel`'s rule) and the ice part is a drifted floe. The floating fragments and slush, finer
     than a pixel there, fade out (they drew pale dashes).
   - The nearer berg (760 m) is gone: in near it read as a barge. The far one (2.1 km) has eleven uneven
     rings, a top broken by low notches and a lower shelf, smooth normals (the bumps drew horizontal bands),
     pale albedo (`aBud.z` 2 marks a berg) and a soft waterline. The water sky is kept.
   - Far ring spacing is back to `ringK` 4.6e-4 (from 5.3e-4).
7. **Ridge end at 27 to 34 m:** the plates lean half as much where the ridge fades (round eight leaned them
   1.6 times) and the drift is up to 1.25 times fuller there, in both formulas: a drifted line with a few
   edges.

Cost work: `iceGround` took openness through a `select`, which ran it either way; it now runs only when the
caller has not passed it, and the vertex and pixel pass the one they have (about -0.1 ms).

## Measured

Frame time at 2880x1800 standing, ms per frame, two sessions (`bench9/session1.log`, `session2.log`):

| look  | WebGPU batched | WebGPU synced | WebGL2 GPU timer | WebGL2 synced | limit |
|-------|----------------|---------------|------------------|---------------|-------|
| far   | 6.06 / 6.05    | 6.48 / 6.50   | 6.24 / 6.24      | 6.69 / 6.70   | 6.5   |
| near  | 6.34 / 6.34    | 6.77 / 6.79   | 6.25 / 6.25      | 6.71 / 6.70   | 6.5   |
| after | 6.85 / 6.85    | 7.30 / 7.30   | 6.97 / 6.97      | 7.43 / 7.43   | 7.0   |

Every limit figure (WebGPU batched, WebGL2 GPU timer) is within its limit; after on WebGL2 has 0.03 ms to
spare. With `ringK` at 5.3e-4 the same build measured far 5.95 / 6.14, near 6.19 / 6.16, after 6.73 / 6.86
(`bench9/bench9_try2.log`): the tighter rings cost about 0.1 ms. If 0.03 ms is too thin, 5.3e-4 can go back;
the far sea no longer depends on it (its mesh is flat there).

- Console: empty on all 24 pages of the final set and on the 12 bench pages.
- Height check, GPU against height.js, 256 points: max |dh| 1.3e-4 m (the ridge probe, as in rounds seven
  and eight); the lip 1.1e-7 m (probe placed from `FORE.lip`, h 0.33 to 0.46 m); a fragment 3.2e-7 m. Max
  |dW| 6.0e-8 m. The same on both backends, every look, standing and from the ledge.
- Ridge mesh 10.4 to 13.5k vertices, laid in 14 to 16 ms. First frame 620 to 1900 ms after navigation.
- Both backends agree by eye on the sheets and the 1:1 crops.

## What still reads as drawn (my sheets at fit-to-screen, then 1:1)

- **Near, standing:** the seam's nearest stretch, lower right, is a single dark slit with violet light in
  it. It reads as a crack, not a road, but it is still a clean stroke; the two short stretches further out
  (main and branch) read as dashes at fit-to-screen. At 1:1 the glow is pocketed, but the nearest stretch
  is still a fairly even tube of light, and the hairline barely shows.
- **Near, from the ledge:** the seam, seen end-on, is a row of short glowing pieces running to the lead;
  they can read as footprints.
- **Bergs:** the far berg is pale with a broken top, but at 1:1 in after it still shows faint vertical
  banding and reads as a flat slab; it is a few pixels tall.
- **Ridges in the middle distance:** their faceted dark faces still have stair-stepped edges at 1:1 (the
  ridge mesh's triangle edges, no antialiasing); not fixed this round.
- Far and after, standing: I find no line drawn from the eye to the lead and no plate band.

## Not measured

- No real phone; seed 1 only; standing pose benched only; nothing moves (whether the seam's pockets, the
  coverage blend at the far sea's edge or the flattened far mesh shimmer in motion is unchecked; where the
  flat mesh begins, 130 to 220 m, a floe's freeboard is under a pixel, but the join was not seen moving).
- No 1:1 crops of the ledge pose.
- Reversed-edge `smoothstep` calls in older code still not audited.

# Stormwall look test: round eight results

Measured 18 Nov 2026, same machine and method as round seven. Stills, sheets and 1:1 crops are in the work
folder: `sw/work/sheets8/` (sources in `sw/work/final8/`, bench logs in `sw/work/bench8/`). The owner asked
for more refinement toward a photograph; the lead named six items, in order. A new sheet,
`6-open-sea-and-near-foreground-crops.jpg`, holds 1:1 crops of the open sea (far, after) and of near's left
foreground.

## What changed

1. **The light under the ice: one seam, seen through clear ice** (`FORE.seam` in `params.js`; the strip and
   the light in `tsl-material.js`).
   - The seam is its own closed form now, not a floe joint: a polyline from beside the visitor's feet
     (2.2, -0.2) to the lead's lit shore (26.9, 8.7), with a wander and short straight kinks. From standing it
     runs up from the bottom of the frame to the brightest sparks on the lead.
   - It is a strip of bare, glazed, dark blue-green ice, 0.4 to 1.1 m wide in near, its edges cut by the
     wind (from the baked ice tile and the sastrugi, not a noise, which drew paper-cut facets). Snow does not
     lie on it except dusted patches; its glazed surface mirrors the horizon.
   - The light (near only, and now built only for near): a deep bluish-violet glow read 0.32 m under the
     surface along the view ray (so it shifts against the surface like a thing inside the ice), patchy
     through cloudy ice; the fracture as broken bright hairlines with a second strand in places and a soft
     scatter beside them; short internal crack planes off it, lit on one side; sparse bubbles lit by the glow.
     The snow at the strip's edge is rim-lit faintly from below.
   - Round seven's lit joint and its bare stretches are gone, and the broad glow through snow is cut to a
     sixth (`trans` 0.45 -> 0.85, spill 0.02 -> 0.008), so nothing lies on the snow as a smudge.
   - In far and after the seam is a narrow refrozen crack (a sixth of the width): wide or drifted in
     stretches it read as a road, or as painted dashes.
2. **The foreground** (`FORE` and `fore()` in `height.js`, mirrored in the shader; it is added to the ground,
   so the height check covers it).
   - A rafted plate's edge crosses the view at 11 to 15 m, from the left edge to near the seam: the far
     plate ridden up 10 to 30 cm at a broken, wandering edge, its blue face toward the visitor, settling over
     3 m, a drift tail in its lee, its ends tapering. The mesh is snapped onto its edge as on the rafted floe
     edges, so the face is crisp.
   - A second refrozen crack on the left (4 to 7 cm half width, no light).
   - A few small ice fragments half drifted in (one chance in eight per 2.3 m cell from 5 to 30 m; none near
     the seam): a tilted block with a drift collar and a tail in its lee.
   - Bare patches: the ice is less saturated and glossier; the tile's fractures read as pale lines (air in
     the cracks) with a little blue at their sides. The snow's edge is as sharp as the pixel allows, and it
     lies on the ice as a crust about 2 cm thick: its edge is a small step, lit on one side, shaded on the
     other (from the pixel quad's differences). This replaces the soft blue paint and cotton tufts.
3. **The towers are one fractured mass** (`spireInto` in `main.js`). No tiers or ledges: a continuous column
   whose section (two or three lobes turning slowly with height) swells and narrows in long bulges and bends
   as it rises; five to eight spalled faces (planes clipping the section over long stretches of height);
   three to five deep vertical cracks that wander; a broken, tilted top. The same in every look. Near's veil
   now reaches 2.6 km (`buds.veil` 0.4), so its forms and the bergs sit in the squall.
4. **The ocean** (`ICE.open`).
   - The sector is wider and nearer: loose pack from about 90 m and open sea beyond about 240 m, centred 20
     degrees right of the heading (it was 26 degrees, 30 to 150 m, narrower).
   - The open sea was drawn half as ice far off: the water mask there blended by the pixel's footprint. Where
     the pack has gone it is now sea at any distance, and it is near black and ruffled (its mirror held under
     a third of the haze).
   - Two tabular bergs on it (`ICE.open.bergs`: 34 m by 9 m at 760 m, 120 m by 19 m at 2.1 km), uneven
     outlines, undercut at the waterline, tops dipping toward one end with a lower shelf; pale ice.
   - A water sky (`waterSky` per look: far 0.7, near 0.35, after 0.25): over the sea's sector, from the
     horizon to about 7 degrees up, the sky and cloud base are darker, as over open water.
   - Sparks no longer land on the open sea (no ice for the light to run under), which kept near's lead lit.
5. **Ridges.**
   - The sail grows out in the middle distance (`ridgeGrow`: 1 near, 1.7 beyond about 110 m), so the 80 to
     95 m ridge is about 1.5 times taller. The ridge mesh's reach follows.
   - Far ridges on the grid (beyond 150 m) are no longer smooth humps: the drifted crest is broken in leaning
     blocks about 2.3 m long, a jagged skyline.
   - At the end by the lead (27 to 34 m) the plates lean more (tilt x1.6 where the ridge fades) and the drift
     is lower (to 55 percent), so it reads as plates on edge rather than lumps.
6. **Smaller.**
   - Far's shelf pouches (0.35 -> 0.1), which hung as drips, are mostly gone; the scud is stronger (0.85) and
     reads as horizontal tatters.
   - Near's lilac triangle (a lead mirroring the lit squall, right of centre) is gone with the new sea and
     sector; that part of the horizon is now the dark sea with a berg.
   - Far's foreground sastrugi are calmer (`sast` 1.2 -> 1.0).

Bugs found and fixed on the way (both would bite again):
- *A TSL `If` body is built after the JS around it has run on:* a loop's running sum read inside an `If`
  callback took its final value, so the polyline's distance along was wrong for every segment but the last.
  Constants for an `If` body are copied per iteration now.
- *A derivative first used inside an `If` is taken there:* `dFdx(xz).toVar()` declared at the top but first
  read in a branch was computed in the branch (non-uniform control flow) and drew the strip in stretches.
  Derivatives are assigned at the top level now (one Jacobian, `slopeOf`, shared by the ridge mesh, the
  near ground's relief and the snow crust).

## Measured

Frame time at 2880x1800 standing, ms per frame, two sessions (`bench8/session1.log`, `session2.log`):

| look  | WebGPU batched | WebGPU synced | WebGL2 GPU timer | WebGL2 synced | limit |
|-------|----------------|---------------|------------------|---------------|-------|
| far   | 6.04 / 6.06    | 6.50 / 6.49   | 6.23 / 6.23      | 6.61 / 6.63   | 6.5   |
| near  | 6.13 / 6.12    | 6.59 / 6.57   | 6.13 / 6.14      | 6.53 / 6.54   | 6.5   |
| after | 6.89 / 6.82    | 7.30 / 7.29   | 6.96 / 6.96      | 7.36 / 7.36   | 7.0   |

Round seven (WebGPU / WebGL2 GPU timer): far 6.22 / 6.30, near 6.24 / 6.09, after 6.94 / 6.96. Every figure is
within its limit; after on WebGL2 has 0.04 ms to spare.

- *What it cost first:* as first written the round cost 1.2 to 1.4 ms in every look (near 7.6, after 8.2 on
  WebGPU). The lip and fragments in the ground cost 0.3, their slope by two more evaluations 0.6, the seam 0.6.
- *Savings:* the near ground's slope from the pixel quad instead of two more evaluations (-0.6); the lip
  evaluated only within its own bounds and the seam only within a band about its chord (-0.5 in near); the
  lit fracture built only for near (-0.1 in after: the code alone, unrun, cost that); round seven's faint
  under-ice trace taken only where the current runs (-0.15 in after; elsewhere it was a few thousandths);
  far ring spacing `ringK` 4.6e-4 -> 5.3e-4 (-0.1 in after; about 2.2 px a ring at the horizon).
- *What the round costs now* (after, WebGPU, each switched off on the day's build, not additive): the near
  ground's relief 0.12, the seam 0.2 (before the last savings), the snow crust 0.08, the water sky nothing
  measurable. The open sea saves a little: fewer floe edges far off.
- Console: empty on all 24 pages of the final set and on the 12 bench pages.
- *Height check, GPU against height.js*, now 256 points: the wide pattern, the ridge probe, and two new ones,
  64 points over the rafted lip's edge (h 0.34 to 0.49 m) and 64 over a fragment (h 0.43 to 0.51 m). Max |dh|
  1.3e-4 m (the ridge probe, as in round seven); the lip 1.8e-6, the fragment 2.3e-6. Max |dW| 6.0e-8 m. The
  same on both backends and from the ledge.
- Ridge mesh 10.4 to 13.5k vertices (was 9.2 to 11.8k), laid in 13 to 17 ms. First frame 620 to 2100 ms
  after navigation (the slow ones are the first page of a session).
- Both backends agree by eye on the sheets and the 1:1 crops.

## Judged against "would this pass as a photograph" (my own sheets and 1:1 crops)

1. **Seam light: much closer, not yet a photograph.** From standing at fit-to-screen it reads as light inside
   a crack in the ice and leads the eye from the bottom of the frame to the lit lead, second to the wall and
   the lead. At 1:1 the hairline and the patchy deep glow read as inside the ice; the strip's dark glazed
   ice is still a little uniform (a purple band more than clear ice with depth), its edge steps slightly in
   places, and the crack planes are faint. Blowing-snow streamers cross it as faint brownish arcs.
2. **Foreground: no longer empty.** The lip reads as a rafted plate edge with a blue face, though its face
   still shows vertical streaks from the ice tile read standing up, and in far it is a bright band. The
   snow crust on bare ice reads as crusted snow, not cotton. Fragments are small and few; at 1:1 the nearer
   ones read as little rocks more than ice. The second crack is a dark line, a little too even.
3. **Towers: the stacking is gone.** They read as single fractured, rimed masses. Near's nearest is a lumpy
   mass at 1:1, believable as a sea stack in haze, still a little soft-modelled.
4. **Ocean: visible, not unmistakable.** In far and after a near-black band lies along the right horizon
   beyond loose floes, with bergs on it and a darker sky above it. At eye height 1.7 m the sea beyond 240 m
   is about 14 px tall at 2880x1800 (7 at fit-to-screen); the water sky does most of the telling. The bergs
   are hazy flat boxes at 1:1; in near they are dark slabs in the squall that could read as barges.
5. **Ridges:** the 80 to 95 m ridge reads larger and broken; the far skyline is jagged in places. The 27 to
   34 m end is sharper but its crests are tent-like spikes more than plates.
6. **Smaller:** far's shelf base reads as tatters, not drips; near's lilac triangle is gone; far's mottle is
   calmer but still present.

## Not measured

- No real phone; seed 1 only; standing pose benched only; nothing moves (whether the seam's hairlines,
  bubbles or the snow crust's edge shimmer in motion is unchecked).
- No 1:1 crops of the ledge pose.
- Reversed-edge `smoothstep` calls remain in older code (spec-undefined in GLSL); they agree across backends
  on this machine, but were not audited this round.

# Stormwall look test: round seven results

Measured 18 Nov 2026, same machine and method as round six. Stills, sheets and 1:1 crops are in the work
folder: `sw/work/sheets7/` (sources in `sw/work/final7/`, bench logs in `sw/work/bench7/`). Round seven is
a narrow pass the owner approved: the pressure ridge and the lit crack in near. Nothing else was meant
to change (wall, palette, spires, water, foreground detail, after's light).

## What changed

1. **The ridge left the foreground** (`ridgeClear` in `height.js` and the shader).
   - There is no ridge within 24 m of the line between the two poses. It reaches full height from 34 m.
     A ridge that fades out there ends in a drifted joint (the joint's 0.7 m drift), with its drift on
     both sides of the seam.
   - In every standing view the near-right ground is now floe surface and drift. The ridges that remain
     cross the middle distance. In near and far that is the line at about 80 to 95 m right of centre and
     the short end at about 27 to 34 m by the lead.
2. **Ridge shape: slabs and plates, drifted** (`ICE.block`, `blockTilt`, `ridgeFill`, `ridgeRamp`).
   - The plates are 1.25 by 0.5 m on the larger lattice. Each top is a plane tilted up to 0.7 along and
     2.6 across (m over m), so a plate on edge or leaning shows as a ramp up to a broken crest and a drop.
     There is no rounding (round six's pillows are gone). Tilt scales down where the pile is low, so its
     foot and its ends do not spike.
   - The drift is 0.6 of the ridge's height. It reaches 1.9 times further up the windward side, so only
     crests and a few faces show.
   - The sail is 0.55 to 1.3 m (was 0.7 to 2.1). Single plates rise to about 1.2 times that.
   - Far off, where plates would turn over more than about half their size, the ridge is drawn as its
     drift (this removed the needles).
   - The facet mosaic in the shading is gone, so no per-facet tone steps remain. Faces keep round six's
     colour (blue-green clean faces, dusted patches, blue gaps).
3. **A mesh of its own for the middle-distance ridge** (`RIDGE_MESH`, `buildRidgeMesh` in `main.js`).
   - The ground grid's rings are 1.7 m apart at 60 m and 3.7 m at 90 m, too coarse to carry a 1 m ridge.
     So the ridges from 20 to 150 m get a fine polar lattice about the eye. Its cells are 0.0035 r across
     and 2.5 times that along the ray, so seen from standing height they are not slivers.
   - The lattice is laid only in 8 x 8-cell tiles that a ridge's plates reach. That is 8.8 to 11.8k
     vertices in 111 to 146 tiles, laid in 9 to 16 ms on the CPU.
   - Neighbouring tiles share their vertices exactly. The grid there carries only the drift, under the
     plates, and the ridge mesh draws first.
   - On the ridge mesh the slope is taken from the height formula's own differences across the pixel quad,
     not from the mesh. That costs two fewer ground evaluations per ridge pixel and shows no triangles.
4. **The lit crack follows the floe's own fractures** (near only; far and after unchanged).
   - The three freehand lines are gone. The light now comes up through the joints between floes and
     through the seam the faded ridge leaves. That seam runs from the right edge at about 8 m to the lead
     at 27 m, inside the light's band. It also comes up faintly through the baked fine cracks in the band.
   - The seam is lit in stretches (about a third of its length), where it is scoured bare as clear
     refrozen ice a metre or two wide, and is dark under snow.
   - Most of the light is a broad, low-contrast, bluish-violet glow about 0.4 to 1.1 m wide whose width
     wanders. A hairline core shows only in short stretches within the lit ones. Its strength is about 0.4
     of round six's and the glow's about 0.5.
5. **Smaller items.**
   - *The wisp over near's ridge:* it was the under-ice light's "veins" (a noise's zero lines). One ran
     toward the eye and stood up on screen. Veins are now kept only where the light is a trace (far, after).
   - *Near's nearest tower (380 m):* `buds.veil` 0.2 adds haze to forms nearer than about 700 m, in near
     only. It costs nothing measurable.

## Measured

Frame time at 2880x1800 standing, ms per frame, two sessions (`bench7/session1.log`, `session2.log`):

| look  | WebGPU batched | WebGPU synced | WebGL2 GPU timer | WebGL2 synced | limit |
|-------|----------------|---------------|------------------|---------------|-------|
| far   | 6.22 / 6.23    | 6.62 / 6.65   | 6.30 / 6.30      | 6.77 / 6.77   | 6.3   |
| near  | 6.24 / 6.24    | 6.68 / 6.66   | 6.09 / 6.09      | 6.55 / 6.54   | 6.3   |
| after | 6.94 / 6.94    | 7.37 / 7.37   | 6.96 / 6.96      | 7.42 / 7.43   | 7.0   |

Round six (WebGPU / WebGL2 GPU timer): far 6.26 / 6.31, near 6.25 / 6.10, after 6.98 / 6.96. Every figure is
within its limit. Far on WebGL2 has no margin (6.30).

- *Where the time went:* with the ridge out of the foreground and the facets gone, near costs 6.11 on WebGPU
  and far 6.23 on WebGL2 without the ridge mesh, a saving of 0.14 and 0.08 ms. The ridge mesh spends that
  back: about 0.13 in near on WebGPU and 0.07 in far on WebGL2, about 0.04 of it for the extra draw alone.
- *Ridge-mesh trials:* the first, denser one (0.0022 r cells, 16-cell tiles, out to 420 m, 196k vertices)
  cost 0.6 ms. Its slivers, seen edge-on, were shaded many times over.
- Console: empty on all 24 pages of the final set and on the 12 bench pages.
- *Height check, GPU against height.js:* max |dh| 1.3e-4 m, on the ridge probe (64 points 4 cm apart at
  (26.8, 9.8), heights -0.6 to 0.75 m, by the lead). Round six had 2.2e-5. The steeper plates (tilt 2.6)
  magnify float32 error in the turn between plates. The wide pattern is unchanged. Max |dW| 6.0e-8 m. The
  figures are the same on both backends and from the ledge.
- First frame 573 to 701 ms after navigation.
- Both backends agree by eye on the sheets and on the 1:1 crops.

## Judged against "would this pass as a photograph" (my own 1:1 crops)

1. **Ridge: better, not yet a photograph.**
   - The foreground is clean in every standing view. The draped boulders and the serration are gone.
   - At 80 to 95 m (far, after) the ridge is a low line of small angular pieces with blue faces in drift.
     At 1:1 it reads as broken ice more than as rocks, but it is small and easy to miss. In near it is
     barely visible behind the lead.
   - The short end at 27 to 34 m reads as a small broken pile on a drift. Its few pieces are still a
     little blobby at 1:1.
   - Beyond 150 m, ridges on the grid are smooth humps (no needles).
2. **Crack: no longer a neon line; from standing it is now perhaps too weak.**
   - From standing it is a soft violet glow in two or three stretches along the seam at the right, with a
     short hairline. You notice it after the wall and the lead.
   - At 1:1 the glow reads partly as a lit smudge in the snow rather than light inside ice, because the
     sastrugi streaks run through it.
   - From the ledge the seam is seen nearer and shows as a broken line with short bright hairlines. That
     is closer to the target, but its hairline stretches are still a little crisp.
3. **The nearest tower** is a touch softer. It still reads as a modelled form at 1:1.

## Not measured

- No real phone; seed 1 only; standing pose benched only; nothing moves. Whether the ridge mesh's small
  plates or the seam's glow shimmer in motion is unchecked.
- The ridge mesh is laid once for a fixed eye. A walking build would have to re-lay its tiles as the eye
  moves (about 10 to 16 ms on the CPU for one view's wedge).
- No 1:1 crops of the ledge pose.

# Stormwall look test: round six results

Measured 18 Nov 2026, same machine and method as round five (headless Chrome through Playwright,
`channel: 'chrome'`, `--enable-unsafe-webgpu --use-angle=metal`). Stills, sheets and 1:1 crops are in
the work folder: `sw/work/sheets6/` (sources in `sw/work/final6/`, bench logs in `sw/work/bench6/`).
Round six answers the review of round five: seven faults that still read as drawn, in order.

## What changed

1. **The pressure ridge is rubble** (`height.js` and `tsl-material.js`, line for line).
   - *Where the teeth came from:* the snapped mesh is innocent (ridges are never snapped), and so is
     the two-lattice max. The blocks turned one into the next over `tw = 0.003 r` (4.5 cm at 15 m),
     while the grid's cells there are 9 cm across and 9 to 16 cm along the ray (6 cm at 10 m, 12 to
     16 cm at 20 m, 25 to 37 cm at 30 m). The triangles straddled each turn and drew a saw. The face
     colour made it worse: its snow band was read from the mesh's height (`positionWorld.y`), so it
     followed the triangles.
   - *Fixes:* the turn is now at least two and a half mesh cells wide (`twOf` in the shader: the larger
     of `0.003 r` and 2.5 times the cell, in the mesh and the shading alike). Where the step between two
     blocks is tall, the turn widens further so it is never steeper than 3 in 1, up to a fifth of the
     block (`ICE.blockSlope`). Where blocks meet each other or the snow, a smooth maximum rounds the
     crease. The face colour no longer reads the mesh on ridges; the band stays only on rafted edges,
     whose mesh is snapped.
   - *The pile itself:* two lattices of blocks in staggered courses whose blocks have their own
     length, so sizes run from about 0.4 m to nearly 2 m. Each block is tilted its own way, with rounded
     edges. Drifted snow fills the lower gaps as a smooth surface (`ICE.ridgeFill`), so the blocks stand
     half buried.
   - *Shading:* the broken faces carry a mosaic of facets at about 0.2 m. Some faces are dusted with
     snow and a few are clean blue-green ice. The lower parts of the exposed blocks go blue and dark.
   - *A height check on the ridge itself:* 64 extra probe points, 4 cm apart, over the nearest ridge.
2. **Growths are a few very large far forms**, not groves.
   - Far has three (about 34, 52 and 70 m tall at 520, 900 and 1700 m), near two (26 m at 380 m, 60 m
     at 1100 m), after three (44 m at 640 m, 22 m at 420 m, 64 m at 1400 m). Each has one to three broken
     stumps about its foot, and nothing stands nearer than 60 m (`buds.forms`, `buds.near`).
   - Each form is a column of fractured tiers with a flat ledge between them. Every tier has its own
     slab-like section (two or three lobes at its own heading). The tiers are offset sideways, so the
     column leans and kinks, and some are wider than the one below (overhangs). Vertical cracks bite
     into it. The top is broken along a tilted, jagged plane. Nothing is a lathe shape or tapers to a
     point.
   - The forms are sheathed in pale rime and blue-grey ice. The dark mineral shows on the lee, under
     the overhangs and in noise patches. Haze thickens them with distance and low blowing snow hides
     their feet.
3. **Foreground relief without a sun.**
   - The small relief (sastrugi, scour, facets) takes more light where it faces the brighter side of
     the overcast (the look's band of light) and less where it faces away (`skySide`). The floes' and
     ridges' own slopes are left out, because a whole slope darkened that way read as a stain.
   - The sastrugi are stronger in far and near (`sast` 1.2) and their troughs are a little occluded.
   - A ridge's cast shadow is as strong as the look's key is a sun (`shadow`: 0.3 and soft under far's
     and near's overcast, 1 in after).
4. **Bare patches are wind-cut.**
   - They are long along the wind and narrow across it. Their outline is sheared along the wind by a
     fine noise across it, which combs it into fingers and tails, and the sastrugi fray it.
   - The snow mask no longer leans on the 12 m ice tile's hollows channel. The tile's second texture
     (fractures, seams, cloudiness, hollows) is read twice, turned and scaled, and blended by a slow
     noise, so its repeat does not show.
5. **Water reads black.**
   - Whatever the water mirrors that is no brighter than the haze is taken down to 40 percent; what is
     brighter (the wall's lit squall, the light) is kept. A lead is a dark body with the wall's light
     lying in it as a band.
   - Near's leads are stiller (ripple 0.15), so the band is sharp.
   - The rim of new ice is thinner (0.4 m, was 0.9) and pale, grey ice furred with frost flowers, and
     the slush at the water's edge is a tight 12 cm. The bank line is crisp, with a pale line at it.
   - The rough open sea reflects higher, darker sky (`sea * 0.2`), so far shows a dark band at the
     horizon in its sector, right of centre.
6. **Light under the ice.**
   - In near, three long fractures run through the floes toward the wall, each a line at its own offset
     from the river's centre line. They wander at three scales, are lit in long stretches and broken in
     short ones, and change in strength along their length.
   - Each is a violet-white core a few centimetres wide (at least a pixel) with a halo of some
     decimetres, darker crack ice beside it, and strongest through thin ice.
   - They are computed only where the river's glow is strong (near). In far and after the light under
     the ice stays the round-five trace.
   - The under-ice glow and the blowing snow are now taken off standing faces, where a light read from
     the ground's xz was drawn up the face's whole height (a pale ghost on the ridge).
   - Reflections of sparks hidden from the eye by a ridge or bank are dropped (a line-of-sight test on
     the CPU at setup).
   - After asks for 14 sparks with a wider, longer search (`seek`). All 14 land, on the lead and its
     cracks at 21 to 38 m (one at 87 m), with 5 reflections.
7. **Smaller.**
   - Far's shelf base is a thicker, paler roll (R 820 m, was 520; underside colour 0.075 to 0.112, was
     0.02 to 0.042), with deeper scud and more dissolving, so it is no longer a hard dark stripe.
   - The radial streaks in near were the blowing snow: streamers 1.1 m across and 16 m long, seen in
     perspective, fanned out from the foot of the view. They are now fine streamers, 0.3 m across by
     2.6 m long and broken, over a faint veil.

Cost work that paid for it:
- The block numbers come from one hash a block (`fract(h * k)`) and the fill's wander from two sines.
- The fractures' noise was cut and the dusting is computed only on ridge faces.
- The third, smallest lattice of blocks was dropped (0.24 ms in after).
- The far ring spacing is `ringK` 4.6e-4 (was 4.1e-4, -0.14 ms in after; about 1.8 px a ring at the
  horizon instead of 1.6).

## Measured

Frame time at 2880x1800 (1440x900 CSS at DPR 2), standing pose, round five's three measures, in ms per
frame (runs within a session; sessions separated by /):

| look  | WebGPU batched, session 1 / 2 | WebGPU synced, 1 / 2 | WebGL2 GPU timer, sessions 1 / 2 / 3 | WebGL2 synced, 1 / 2 / 3 |
|-------|------------------|-----------------|---------------------------|---------------------------|
| far   | 6.26 6.25 6.25 / 6.27 6.27 6.27 | 6.69 6.66 6.75 / 6.72 6.71 6.72 | 6.31 6.31 6.31 / 6.31 6.31 6.31 / 6.32 6.37 6.40 | 6.76 6.76 6.78 / 6.76 6.74 6.75 / 6.77 6.81 6.83 |
| near  | 6.25 6.25 6.25 / 6.25 6.25 6.24 | 6.67 6.67 6.68 / 6.81 6.72 6.70 | 6.10 6.10 6.10 / 6.10 6.14 6.15 / 6.22 6.23 6.24 | 6.54 6.53 6.54 / 6.97 7.02 7.00 / 6.72 6.68 6.65 |
| after | 6.98 6.98 6.98 / 6.98 6.98 6.97 | 7.68 7.56 7.58 / 7.46 7.46 7.44 | 6.96 6.96 6.96 / 7.05 6.96 6.97 / 6.96 6.96 6.97 | 7.41 7.41 7.42 / 7.49 7.42 7.42 / 7.51 7.41 7.42 |

Round five for comparison (WebGPU batched / WebGL2 GPU timer): far 5.97 / 6.01, near 5.75 / 5.58,
after 6.58 / 6.57. Round six costs about 0.3 ms more in far, 0.5 in near and 0.4 in after on WebGPU (0.3, 0.5, 0.4 on the
WebGL2 GPU timer).
After sits at the 7.0 ms ceiling.

What the additions cost, WebGPU, after, each switched off on the day's build (not additive):
- the rubble ridge in all, against no ridge: 0.33
- its third lattice, since dropped: 0.24
- the second read of the ice tile: 0.06
- the wind-cut patch noise: 0.04
- the sky-side light: 0.02
- the facets: 0.07 for two octaves; one is kept

- Console: empty on all 24 pages of the final set (12 desktop, 6 phone, 6 at 2880x1800) and on the 15
  bench pages (`sw/work/bench6/*.log`).
- Height check, GPU against height.js: max |dh| 2.4e-5 m over the wide pattern (64 points). Over a
  ridge's blocks (64 points 4 cm apart at (3.3, 2.26), heights 0.44 to 1.49 m) it is 2.2e-5 m. Max |dW|
  is 6.0e-8 m. The figures are the same on both backends; from the ledge, 1.6e-5 m.
- Ice bake 263 to 290 ms; first frame 525 to 704 ms after navigation (one WebGL2 page 1151).
- Both backends drawn and compared by eye on the sheets and the 1:1 crops (both rows in each
  `5-*-full-res-crops.jpg`): they agree.

## Judged against "would this pass as a photograph" (my own 1:1 crops)

1. **Ridge: much better, not yet a photograph.**
   - The saw teeth are gone from far and after and from almost all of near.
   - One near block about 5 m from the eye still shows a short serration along its top edge. The mesh
     there (5 cm cells) cannot carry a metre-tall block face any sharper without a denser grid near the
     eye, which this round did not buy.
   - The pile reads as snow-buried rubble from far and after. Up close the blocks read as rounded,
     snow-draped boulders more than as broken slabs with sharp fresh edges: the rounding that kills the
     teeth also takes the crispness.
   - A few distant blocks in far's ridge make small needle peaks.
2. **Growths: no longer a grove or chess pieces, still a little too legible.**
   - They read as pale rimed sea stacks in the haze. The nearest (near, 380 m) is crisp enough to read
     as a modelled rock tower.
   - The haze could take more of it, and its tiers still show as stacked segments at 1:1.
3. **Foreground: passes better.** There is grain, sastrugi and wind streaks at boot level in far and
   near. Far's is a little busy (a fine mottle) next to a photograph's smooth wind-packed snow.
4. **Bare patches: outlines are wind-shaped and the tile repeat is gone.**
   - Near's lower-left bare ice still reads a little blue and soft-edged.
   - Its small snow islands look like cotton tufts at 1:1.
5. **Water: the leads are now dark bodies with a crisp edge.**
   - Near's lead carries the wall's light, but as glitter from the sparks more than as a smooth mirrored
     band.
   - The pale rim line is thin and only partly visible from standing height.
   - Far's open-sea band is visible but thin (a few pixels at the horizon, right of centre).
6. **Under-ice glow: a lit fracture now runs toward the lead in near standing, and two or three from
   the ledge.**
   - From standing it reads as one line, a little bright and even, closer to a drawn line than to light
     seen through ice; it should go fainter and more broken.
   - After's 14 sparks are there but tiny at 1:1.
7. **Shelf and streaks.**
   - Far's shelf base now hangs as a thicker band with scud. In places the scud reads as drips.
   - The near streaks are gone.
   - A faint vertical wisp remains over the near ridge's left end; I did not find its source.

## Not measured

- No real phone; the phone stills are a 390x844 DPR 2 headless viewport; no phone frame time.
- Seed 1 only; the bench covers the standing pose only.
- Nothing moves. Whether the facets, the fine streamers or the coarser far rings shimmer in motion is
  unchecked.
- The ledge pose was looked at on the sheets only; no 1:1 crops of it.

# Round five results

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
