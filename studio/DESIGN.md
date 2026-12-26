# Plan studio | Phase 2.1 visual study

The first view shows a furnished plan at a scale that leaves room for measurements. The narrow left rail holds tools. The right inspector keeps the selected wall, offset, consequences and recovery controls together. A person should be able to follow a change without moving their gaze back and forth to read each number.

## Drawing conventions

- Use graphite `#282d30` for cut walls, fine outlines for fittings and a pale dotted field outside the plan. Draw wall widths to scale. The exterior wall is twice the interior thickness in Willow.
- Reserve cobalt `#2056d9` for the selected wall, control focus and active controls. A broken graphite line marks the last applied position, or the original position before the first Apply. Positive and negative changes carry explicit signs alongside green and clay. A measured overlap gets an outline, a label over the bed and a warning in Properties.
- Furnished and Plain lines share one coordinate system. The original vector symbols in `furnishings.ts` layer paper, finishes and outlines. Keep hatches and textiles quieter than wall and opening details. Use fixture dimensions for the measured beds and desks. Other decorative pieces are illustration only.
- Use Segoe UI with system fallbacks and tabular figures. Interface labels stay at screen size. In the drawing, perimeter measurements sit outside the wall cut and area changes sit below the affected room names.
- A notice about saving, opening or 3D sits above Properties in clay on `#fff1e9`, with its recovery buttons. It never covers or resizes the drawing. It stays until its own problem is settled, while an error about the current selection clears with the selection.
- A message about an open change stands directly above the buttons that answer it, because a narrow window has no status line. It rests on a quiet ground and takes a light blue one with a cobalt edge when someone clicks elsewhere first. It never uses the clay of an error.
- An opening that blocks a change gets a clay frame and the label "In the way" in the drawing, so that colour is not the only sign. The message in Properties calls it by its place, such as the front door, because the plan shows no numbers.
- Each object has one line of overlaps. The line of the selected object is a warning in clay. Lines of other objects are quiet and select their object.
- Texts use everyday words: wall centre, middle of a wall, inside size. Codes and IDs of the plan engine never reach the page. The status line may follow every step, but a screen reader hears it only once the steps stop.
- The furniture panel takes the place of Properties. Its list scrolls while the selected element stays docked below with its fields and warnings. Pictures are the plan symbols, scaled so that a stool looks smaller than a sofa and still reads. The size in millimetres stands under every name.
- Finishes sit below Apply, because a click on a swatch saves at once and Apply belongs to the fields. A swatch always has its name beside it. A tick, a blue ring and heavier type mark the chosen one. Floors and symbols take a paler tone of the material in 3D, so that labels and lines stay readable. A selected room keeps the pattern of a floor someone chose, under a light blue tint and an outline.
- During a walk the picture takes all the space below the header, because nothing can be edited until the walk ends. The drawing tools and Properties come back afterwards with the same view of the home. A white bar at the top of the picture holds the list of rooms, the way to leave and one line about the controls. Choosing a room stands the visitor in it at once, and clicking a floor walks there. The status line names the room. In a narrow window, which has no status line, the bar also says when no way leads somewhere, and there, as on a phone held sideways, the line about the controls goes after the first look around.
- The ring around the 3D picture shows while the keyboard is in use, not after a click or a tap.
- The header's switch holds the three views of one home: Plan, 3D and Walk. A white mark slides to the open one, whose name turns blue and heavier. Walk works from both other views, and leaving it leads back to where it began. A selected room has a second entrance in Properties.
- The menu beside the plan's name holds what concerns the plan as a whole. Deleting needs no question, because a notice brings the plan back with its undo steps until the page closes.
- The first screen fills the window and comes once, for someone without a saved plan. It has a plain ground, because the pictures of the homes are what to look at. The furnished homes come before the blank plan. The title takes the focus, so that no home looks chosen.
- In a window up to 740 px wide the header has two rows: the plans, then the view, the saving state and the history. On touch screens each control there is at least 44 px in both directions.

## Review boundary

The desktop targets are 1440 × 900 and 1280 × 800. Compare the [review states](../design/EDITOR-REVIEW.md) before extending this prototype. This visual direction is pending owner approval. SVG is the study medium; production rendering still needs the agreed performance comparison.
