# Stormwall: the brief for the second walkable world

Written 16 Nov 2026 by the lead, at the owner's word ("Start Stormwall"). The method is
`surface/PLAYBOOK.md`; this file says what Stormwall is. It is step 1 of the playbook's order: a look
test on stills, no walking, until the owner likes it. Nothing here is settled until the owner has
seen the stills.

## What the hub already promises

- "Sector 10 · Tempest plain. Stormwall. The weather here is a wall. The light knows before you do."
- "The light runs ahead of the storm."
- Accent violet, rgb(178, 158, 255). From orbit the planet is banded indigo with one pale front.
- The old 2D scene: a wall crossing a plain, light inside the wall, spark streams ahead of it, and
  shelled plants ("rockbuds") that close before it and open after. Its verb: hold your ground.

## What it is, as a place you walk

One sentence: a wet black stone plain under a wall of weather so tall it has no top, where the light
arrives before the wall does.

- **The ground.** Not dunes. A near-flat plain of dark layered stone: broad terraces a hand to a
  metre high, long cracks, and a thin sheet of standing rain in every low place. The water is the
  point: it mirrors the sky, so the wall and its light are in the ground as well as above it. Relief
  is low (a few metres over hundreds), with a rare taller ledge to stand on. Closed form, like the
  dunes: a formula for height, a formula for where water lies (below a level per basin).
- **The wall.** Always there. A cliff of cloud across a whole quarter of the horizon, standing
  kilometres off in the calm, taller than the frame however far you look up. Dark indigo to near
  black at the base, a paler torn fringe leading it. It is lit from inside: slow sheet light, deep
  in, never a drawn bolt. This is the Dust Sea storm's analytic slab with a new job; reuse its
  method (closed form, a baked billow texture, half resolution over the sky).
- **The light that runs ahead.** Low over the plain, moving from the wall toward you and past:
  thin streams of violet-white sparks hugging the ground, following the cracks and the water's
  edge. Sparse in the calm, thick before the wall. They are the world's signature and its warning.
- **The plants.** Shelled stone buds in clusters, knee high, no faces, no movement like an animal.
  Open they show a small violet light; they close in a wave as the sparks thicken. Distant ones are
  only points of light that go out row by row. Plants are allowed; creatures are not.
- **The sky and light.** No sun disc needed. Three looks to judge (they become the world's "times"):
  1. **Far** (the calm): the wall low on the horizon, an hour off. Cold clear violet-grey light,
     a pale band of open sky opposite the wall, long reflections, a few sparks.
  2. **Near** (the light has come): the wall fills half the sky and leans over. The plain is dark,
     the sparks are a river, the buds nearby are shut, sheet light inside the wall lights the water.
  3. **After** (the trailing edge): the wall behind you going away, the air washed, warm low light
     the colour of after-rain under a violet sky, every bud open, the water still.
  A fourth, **inside**, is the event's business and waits for step 5.
- **The figure.** The Pilgrim, as on the Dust Sea, lantern and all. Its warm lantern against the
  cold violet is the colour contrast of the world.

## Owner taste that binds this world

- Massive, distant, mostly hidden. Mystery, near-horror (Alien, Dead Space, BioShock), never cute.
- No faces, no creatures, no text in the canvas, no people. Nothing that reads as a model.
- Lightning is sheet light inside cloud, slow, strobe-safe (no more than three flashes a second,
  and under reduced motion a slow glow that never flashes).
- Judge with sound on (later steps).

## What comes later (not this step)

- The walker's trace: rings and wakes in the water, wet prints on the dry stone that fade.
- The event that comes to you: the wall's transit, with the engulfment. The one you can call: plant
  the staff and hold your ground (a dome of stillness; the sparks part round it).
- Sound: far thunder under a held fourth; thunder delay equals distance.
- Carried from the Dust Sea round, to fold in when the engine is next touched: the colossus's near
  slope goes dark too fast; the column is pale from the default standing point; the walk README and
  the playbook do not yet describe the colossus's sixth pass.

## Step 1: the look test (what to build now)

A page `surface/stormwall-look/` in the pattern of `surface/look-test/`, with the world's first
files in `surface/worlds/stormwall/` (`params.js`, `height.js`, `tsl-material.js`). WebGPURenderer
with TSL, and the same with `forceWebGL` (`?r=webgl2`). One fixed standing pose per look, no loop,
`window.__lookTest.ready` for scripts, `look=far|near|after`, `seed=`.

Deliver a contact sheet: the three looks on both backends, each from standing height and from a
low ledge, plus one sheet with two ground variants for the owner to choose between:
- **A, wet terraces:** as above, a third of the near ground under water.
- **B, dry cracked plain:** the same stone with almost no water, deep cracks that carry the sparks.

Numbers to hold: a still at 2880x1800 in about 6 ms or under on both backends; console empty.

## The owner's direction, 18 Nov 2026: an icy, ocean-like planet

After four look rounds (too cartoony at round three; "yes refine it" at round four) the owner said:
"think of it as an icy, ocean like planet". This replaces the wet black stone plain. Ground A's wet
terraces were the owner's choice and their structure carries over as ice; the rock does not.

- **The place:** a frozen ocean. You walk on sea ice under the wall. One sentence: a plain of sea
  ice over a black ocean, under a wall of weather so tall it has no top, where the light arrives
  before the wall does, and it arrives under the ice.
- **The ground:** pack ice. Wide flat floes, grey-white to blue-white, wind-scoured, with thin
  drifted snow in the lee of things. The old terraces become rafted floes (one plate ridden a hand
  to a metre over the next) and low pressure ridges of broken, tilted blocks. Fractures show blue
  depth. Refrozen leads are smooth dark glassy ice.
- **The water:** open leads and melt pools of near-black ocean, a still mirror of the sky and the
  wall, edged with thin grey new ice and slush. Far off, in places, open sea to the horizon.
- **The light that runs ahead:** it travels under the ice. Violet-white light moving along the
  fractures and beneath thin ice, glowing up through it, breaking out as sparks only where there
  is open water or a crack reaches the surface.
- **The plants become growths:** sparse clusters of ice-crusted mineral spires, rimed, far from the
  eye, a faint light in a seam. Still no creatures, no faces.
- **The wall:** a polar storm front. The same shelf and face; what falls under it is snow and ice
  squall (curtains that drift and slant), not warm rain. Sheet light deep inside, slow.
- **Colour:** cold. Ice blues, steel greys and near-black water; violet belongs to the light; the
  after look keeps a low warm light on the ice as its one warm note.
- **Reference to hold it to:** photographs of Arctic and Antarctic pack ice, leads and pressure
  ridges under storm light; Europa and Enceladus for the planet. A photograph, not a painting.
