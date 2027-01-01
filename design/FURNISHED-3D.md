# Furnished 3D home

This phase finishes unit 08 of the [delivery plan](DECISION-BRIEF.md#10-pstack-delivery-plan-and-evidence). Furniture editing in the plan is done. In 3D, furniture is still green boxes, windows are empty holes and every surface is one flat colour.

**Goal:** someone who opens 3D recognises each room and each object without reading labels, and can walk from the entry to a bedroom at eye level.

## Direction

The 3D view keeps the plan's palette: pale oak, linen, sage and clay, with graphite only on cut wall tops. It should look like a carefully made architect's model in daylight, not a game or a photograph. Models are original, simple shapes with soft edges. Their outlines match the plan symbols, so the two views always agree on size and direction.

Realistic still images stay in a later phase. The [order of the next features](../PROJECT.md#order-of-the-next-features) says when.

## Steps

| Step | Result | Accepted when |
| --- | --- | --- |
| 1. Rooms and first furniture | Floor finishes by room, window glass and frames, door leaves with frames and handles, softer light, and models for the nine existing kinds | Yash approves screenshots of the Willow home before step 2 |
| 2. Full catalog | 34 objects for sleeping, living, dining, kitchen, bath, laundry and work, grouped and searchable. Nightstands, chairs, stools and plants become real objects in new Willow projects | Every object places in one click, rotates, collides and matches its plan outline |
| 3. Finishes | Floor and wall finishes chosen per room and colours per object, saved in the plan with undo. The choices are listed below | Old projects open unchanged. A finish survives reload, backup and undo |
| 4. Ground, light and speed | The home stands on a pale gridded ground that fades out with distance and catches its shadow. Wood shows its grain and light softens in corners. Furniture meshes that share a material are drawn together | Yash approves screenshots. A 3D preview takes 50 ms p95 or less, and orbiting 33.4 ms p95 or less from low angles too |
| 5. Select and edit in 3D | A click selects the same object, wall, door, window or room as in the plan. Selected furniture can be dragged across the floor, turned and removed, with the plan's snapping, overlap warning, locks and single-step undo. Duplicating furniture is new and comes to both views | Each action gives the same saved plan as the same action in Plan. Dragging the background still orbits, and Escape cancels a drag. Every action also works from the keyboard |
| 6. Eye level | Stand in a room, walk with keys or by clicking the floor, press Escape to return to orbit | Every Willow door and passage can be walked through. Walls, closed gaps and furniture cannot |
| 7. Independent verification | A reviewer who wrote none of it checks each step on the real page | PASS recorded in PROGRESS.md |
| 8. Surfaces and plants | Fabric, wood, plaster, tile, stone and metal have a relief and a shine of their own, drawn in code. Polished things reflect the windows of their room. Plants have leaves cut out of a texture | Yash compares pictures from before and after. The limits below still hold |
| 9. Daylight in the walk | Color grading, and soft sunbeams only where sun comes in | An effect that does not fit the limits is simplified or left out. Built, and waits for Yash |
| 10. Evening in the walk | An Evening switch in the walk. All lamps are on, light their rooms and glow, and a soft light helps where there is none. Seven new lights: ceiling light, mirror light, bar pendants, pendant lamp, chandelier, wall light and table lamp. Both example homes get lights | Approved by Yash on 2026-12-27. Steps 8 to 10 share one independent check and one merge |

## Finishes planned for step 3

| Use | Available after step 1 | To add |
| --- | --- | --- |
| Floors | Pale oak boards, light tile | Walnut boards, stone, carpet, dark tile |
| Walls | White | Warm white, sage, clay, soft grey, bathroom tile |
| Fabrics | Linen, sage | Clay, charcoal, soft blue |
| Wood | Oak, walnut | Painted white, black |
| Worktops | Pale stone | Oak, dark stone |

## Lights as objects

Yash approved seven new lights on 2026-12-27. With the floor lamp they are the group Lighting, so the catalog had 41 objects. The mirror made it 42. An air conditioner, a ceiling fan, a TV on the wall and a water heater made it 46.

| Question | Decision |
| --- | --- |
| Heights | A ceiling light fills 2590 to 2700 mm, a chandelier 2120 to 2700, bar pendants 1750 to 2700, a pendant 1600 to 2700, a mirror light 1950 to 2010 and a wall light 1500 to 1720. Lights overlap each other like any furniture |
| Who can pass | People pass under everything from 1750 mm up. A door is higher than a person, so only ceiling lights and chandeliers are clear of its swing. A pendant hangs lower because it belongs over a table. With nothing below, people walk around it, and no warning appears |
| Table lamp | It stands on a desk, dining table, coffee table, console, chest of drawers, counter, island or TV unit if its whole foot has room there. The foot is half as wide as the shade. Otherwise it stands on the floor and overlaps what is there. It keeps clear of a television, a sink and a hob. Nightstands and side tables have a lamp already, so a second one overlaps |
| What lay there | In 3D, a console or a chest of drawers clears its vases and books while a lamp stands on it. The plan symbol only covers them |
| 3D from above | Lights at the ceiling are hidden, also for clicks, unless they are selected, being placed or in an overlap. In Walk they always show. Wall and mirror lights come and go with their wall |
| Plan | What hangs is dashed and see-through. A chandelier is caught by the pointer only in its middle, so the table under it can be clicked beside that |
| First view in Walk | Lights above a head do not count. A walk that starts at a selected light above a head looks up at it |

## How the walk works in step 6

| Question | Decision |
| --- | --- |
| How it starts | A **Walk** button in the 3D view. It starts in the selected room, or beside the selected furniture or opening. Otherwise, and when a wall is selected, it starts just inside a door that leads outside, or else in the largest room |
| First view | In each room, the place and direction that show the most furniture, windows and distance, a little downwards, with no wall, open door or tall object right in front |
| How it ends | Escape or the same button. The orbit view comes back exactly as it was |
| Moving | W A S D or the arrow keys walk, a drag looks around, and a click or tap on the floor walks there through the doors. A list of rooms stands you in any room at once, so a big home is quick to look through and a room without a door can be seen too |
| Screen | The picture fills the window under the header. Drawing tools and Properties come back when the walk ends |
| Body | Eyes 1.6 m above the floor and a body 450 mm wide, walking at about 1.4 m per second. Walls, windows, door leaves and furniture stop it, and it slides along them. Rugs do not |
| Editing | None while walking. The keys that rotate, delete or duplicate do nothing until the walk ends. Undo and redo still work and keep the place |
| Seen from inside | Walls at full height and a plain ceiling. Daylight comes through the windows, and a room without a window stays readable |
| Touch | Works on a phone too: a drag looks around and a tap walks. Yash tries versions on an iPhone |
| Reduced motion | A click on the floor moves at once too, without gliding |

The walk only changes the view. It saves nothing in the plan.

## Limits that apply to every step

- Orbit frame interval p95 of 33.4 ms or less on this machine's integrated graphics, and plan feedback p95 of 50 ms or less. The current scene measured 16.9 ms.
- No sustained growth in memory or GPU objects after 20 switches between Plan and 3D.
- The scene renders only when something changes.
- The plan stays the only source of size and position. Model bounds stay inside the footprint. Selecting an object in 3D still leads to the same plan entity.
- An overlapping object still shows the red warning.
- Reduced motion is respected. No forced camera flights.

## Decisions

- **Near walls are lowered while orbiting.** Yash chose this on 2026-12-24 over full-height walls with a steeper view. It changes only the drawing.
- **Washing machine and cabinets.** Yash asked for these on 2026-12-24. Cabinets are a wall cabinet and a tall cabinet.
- **Models are generated in code.** The approved brief asks for simple original objects whose outlines match their meshes. Generating them from the footprint keeps resized furniture in proportion, needs no downloads or licences, and lets tests check every size. Files such as GLB can be added later for detailed pieces.
- **Relief is drawn in code, not from photos.** `studio/scene/relief.ts` holds one small texture with seven patterns, which start flat and are drawn after the first picture. Yash accepted generated textures for now and may ask for photographed ones later.
- **Polished surfaces reflect only windows.** The walk mirrors the three largest outside windows of a room. Reflecting the whole room would need extra drawing for every picture.
- **A mirror draws the room again, only in its own pixels.** `studio/scene/mirrors.ts` marks what is visible of the glass and draws the room there from behind the wall. It is as sharp as the room and needs no shaders of its own. Mirrors on one wall share one drawing. It works for the three nearest walls with mirrors within 7 m, with only the furniture they can show. A home pays nothing while no mirror is in view.
- **What hangs belongs to a wall.** `studio/plan/hang.ts` finds the nearest free stretch of wall in the room of the pointer, for mirrors, mirror lights, wall lights and wall cabinets. It stops at every opening, also at one that begins right at a corner. With a new size it stays on its own stretch of wall, or overlaps with a note. The plan itself stores only the place and the turn, so a wall that moves later leaves them behind with the usual note.
- **A mirror hangs from 1080 to 1930 mm.** It may share its place with a console, whose vases stand in front of the glass. A walk that starts at something on a wall stands in front of it and looks at it.
- **Each surface works out the sunbeams in front of it.** `studio/scene/beams.ts` knows the sunny air under every window as a slanted box. A pixel adds up its way through the two longest boxes, with eight looks at the sun's shadow. This needs no extra drawing pass, and rooms without sun pay almost nothing.
- **Color grading happens in the same shaders.** It adds some contrast, warm light and cool shade. Greys and whites hardly change, so finishes still match their swatches.
- **The sun in the walk stands lower than before,** at 37 instead of 44 degrees, so it reaches about half a metre further into a room.
- **The evening has shaders of its own.** Neither time of day pays for the other. Both are made in quiet moments, the walk's while someone looks at 3D and the other time of day during the walk.
- **Every pixel asks the lamps of its room.** `studio/scene/glow.ts` draws up to eight lamps for each room, including those that shine in through an opening. Furniture throws soft shadows, which come from the same coarse volume that darkens corners. Light that goes from wall to wall is worked out once per change in `roomlight.ts`.
- **The eye gets used to a dim room, but only partly.** One bedside lamp gives a readable room that is still darker than a kitchen.
- **The glow needs no extra pass.** A formula gives the lit air between the eye and a surface for the six nearest lamps.
- **Lamps have no switches yet.** They are all on in the evening. Yash wants switches later, together with switchboards and sockets. The evening is a way to look and is not saved in the plan.
- **The 3D view gets no glow or sunbeams.** From above they would look like fog over the plan.
- **Leaves are cut out of a texture.** `studio/scene/leaves.ts` draws a split, a young and a pointed leaf in code, once a home has a plant. `studio/scene/models/foliage.ts` bends flat cards of them into plants. All leaves are one draw call, and their shadow has the same gaps.
- **Materials are shared by name.** `studio/scene/finishes.ts` lists every material once. Rooms, openings and furniture refer to names, so a colour changes in one place.
- **Moving objects in 3D.** Yash asked for this on 2026-12-25, together with selecting. Walls, doors and windows can be selected in 3D and are still moved in the plan or by typing a size, because dragging a wall in perspective is hard to aim.
- **Only selected furniture is dragged.** A first click selects and a drag then moves it. A drag on anything else turns the view, so looking around never moves an object by accident.
- **A gridded ground.** Yash chose this on 2026-12-25 over the empty background. It says nothing about the building around the home, so it suits an apartment as well as a house.
- **Light inside is worked out from the plan.** Each room gets a small grid of daylight from its windows, doors and wall colours, made again only when the plan changes. Frames just look it up, so no light source per window is needed and walking stays fast. A room without a window gets a soft light from above, because a correct picture would show it nearly black. Outside the windows are only a pale sky and level ground.
