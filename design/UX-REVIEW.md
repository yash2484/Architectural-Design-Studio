# UX review, 2026-12-26

Yash liked the walk but did not notice its button at first, and asked for a better place and a review of the whole app. An independent reviewer went through the app as a first-time user at 1440 × 900, 1280 × 800, 820 × 1180 and 390 × 844, with touch simulated at the two smaller sizes. A second reviewer measured it. Nobody outside the project has tested it yet.

**Verdict.** The drawing, the live area changes and the walk are strong and specific to homes. The frame around them is a general editor. It opens on a selected wall and does not say what to do first. Nielsen's heuristics came to 22 of 40.

**Keep:** the dashed old outline with the change of area beside the room name, one home in all views, named finishes, the room list in the walk, and furniture search with real sizes.

## Where the walk starts

Today it is a word beside Fit, 43 × 34 px or 0.14% of a 1280 × 800 window. It exists only in 3D, and nothing in Plan mentions it. With the keyboard it is 17 stops away. These places were compared in the running app:

| Place | For | Against |
| --- | --- | --- |
| **A. Third view in the header: Plan, 3D, Walk** | One click from both views, the same on a phone, and a clear way back | About 60 px of the header |
| **B. "Walk from this room" in a selected room** | Starts where the person is working | Shows only after a selection |
| C. Large button on the picture | Hard to miss | Always covers the home, and competes with Apply |
| D. A figure to drop on a room | Playful and exact | Needs an explanation and a second way for the keyboard |

Recommended: A, with B as a second entrance. A small plan in the corner of the walk shows where the visitor stands and looks.

## Findings by step

P1 stops or misleads an ordinary person, P2 slows them down, P3 is small. The marked findings (✓) were repeated by the author in the running app.

### 1. The walk and the plan's name

**Built on `feat/ux-pass`:** all five, with a small plan in the corner of the walk that also takes the visitor to any place. "Saved locally" and "Not saved" stand in the header, because "Saved in this browser" is too long for a phone.

| | Finding | Change |
| --- | --- | --- |
| P1 ✓ | Walk is hard to find and missing in Plan | Third view in the header, and B |
| P1 ✓ | An alternative cannot be renamed or deleted | A menu under the plan's name: Rename, Copy, New, Delete with undo |
| P2 ✓ | During a walk "3D view" stays marked and does nothing | Walk is marked, and Plan or 3D leaves the walk |
| P2 | With an open preview, Walk answers only in the status line, which phones hide | Offer "Apply and walk" and "Discard and walk" |
| P3 | "Local project" does not say that the work is safe | "Saved in this browser" |

### 2. The first minutes

**Built:** the app starts with nothing selected, a first screen offers both homes and a blank plan, and New plan shows pictures. **Built on `feat/suggested-layouts`:** a first room by its size, walls that continue and are kept in one step, and help with the keys.

| | Finding | Change |
| --- | --- | --- |
| P1 ✓ | The app opens on a selected wall with its measurements | Nothing selected, and a short card: example home, start your own, walk through |
| P1 ✓ | A blank plan shows the measurements of a home that does not exist, and no first step | "Draw a rectangular room" with width and depth, or draw walls |
| P1 ✓ | Each wall needs the tool, two clicks and Apply, and then the tool switches off | Walls continue from the last corner until the outline closes, and are applied once |
| P2 | There is no help in the app | A Help button with the guide and the keys |
| P2 ✓ | New plan lists the homes as text and starts with the blank one | Cards with a picture of each home |

### 3. Clear answers while editing

**Built:** clear words for a preview, an open change, deleting, a blocked wall, overlaps, a counter that loses its wall, the tools in 3D, turned furniture and drafting terms, and the icon. **Still open:** the grouped list, placing without a pointer, the footprint before placing, an offer to move a counter along, the tint of a selected floor, darker edges of fields, and the snap and line boxes.

| | Finding | Change |
| --- | --- | --- |
| P2 ✓ | During a preview the status line still says "Select a wall" | "Living +3.36 m². Apply or cancel." |
| P2 | With a preview open, other objects light up but do not respond | Point to Apply and Cancel |
| P2 ✓ | Deleting asks "Remove this element?" and the button says "Apply change" | "Delete sofa" |
| P2 ✓ | Dragging a wall against a door gives advice for another tool | "The front door is in the way", and mark the door |
| P2 | One sofa can give four sentences about overlaps, which stay after it is deselected | One line per object, and a click selects it |
| P2 ✓ | A counter stays behind when its wall moves, without a message | Name what no longer touches the wall, and offer to move it |
| P2 ✓ | The list of elements is long and not grouped, 177 entries in Banyan | Group by room, with a search |
| P2 ✓ | Wall, Door and Window in 3D switch to Plan without an explanation | Say so in the status line |
| P2 | Walls, doors and windows can only be placed with a pointer | A form with wall, position and size |
| P3 | Words from drafting: "Partition", "axes", "Release name", "Linework" | Plain words |
| P3 | Turned furniture keeps its old size in the heading, and a selected floor turns plain blue | Update the heading, keep the boards under the tint |
| P3 | No outline follows the pointer before furniture is placed | Show the footprint in its real size |
| P2 | Weak edges: fields 1.6:1 and Cancel 1.3:1 against the panel, and a chosen view or tool differs by 1.1:1 in its fill. The guideline is 3:1 | Darker edges, and a clearer mark for the chosen view and tool |
| P3 | The snap and linework boxes are 13 px, and lie below the fold at 1280 × 800 | Larger rows, and a place beside the zoom |
| P3 | The page asks for an icon that does not exist (404) | Add the icon |

### 4. Phones and tablets

**Built on `feat/ux-pass`:** 44 px for the header, the zoom box and the plan menu on touch screens. **Built on `feat/suggested-layouts`:** the rest, and the joystick for the walk that Yash asked for. There is no Edit button. A swipe always moves the plan, and only what a tap has selected can be dragged, so looking stays safe without a mode to switch.

| | Finding | Change |
| --- | --- | --- |
| P1 ✓ | A swipe of 12 px on a wall moves it by 450 mm, and Apply lies below the screen | Phones open for looking, with an Edit button |
| P1 ✓ | Pinching in Plan does nothing | Pinch to zoom and two fingers to move |
| P2 ✓ | Names and measurements on the plan shrink with it: about 8 px for Banyan on a laptop, 6 px for Willow on a tablet and 5 px on a phone | A smallest size, and areas go first |
| P2 ✓ | On a phone the fields of a wall take more than half of the first screen | Properties in a sheet from the bottom |
| P2 | On a tablet the view buttons are 29 px high, the header 34 px, and on all touch screens the fields 36 px and Delete or Lock 30 px | 44 px on every touch screen |

### 5. Small points in the walk

**Built on `feat/suggested-layouts`:** the first three. A visitor goes around the corner of furniture, a ring marks the floor under the mouse with the name of the next room, and a link leads the keyboard past the tools to the picture. Of the last walk review, a hidden view behind tall furniture is fixed. The others stay as recorded.

- Holding forward at the start in Willow stops at the hall table. Slide along furniture, or start with a clear way ahead.
- Show a marker on the floor under the pointer and the name of the next room at a door.
- Fewer stops on the keyboard's way to the picture.
- The four open points of the last walk review in [PROGRESS.md](../PROGRESS.md).

## What the measurements found in order

Text of the page passes 4.5:1, nothing on a laptop is smaller than 12 px with Willow, every control has a name, the focus was never lost in the actions tried, and no page scrolls sideways. The design detector of Impeccable reported nothing. Not checked: real phones, Safari, Firefox, screen readers, 200% zoom, and contrast inside the drawing.

## Patterns worth borrowing

Yash named three component libraries. All three are for React, and this app has no framework, so it borrows the behaviour and keeps its own look.

| Pattern | Seen in | Use here |
| --- | --- | --- |
| Segmented control | Astryx Segmented Control, Kokonut UI Swipe Tabs | Plan, 3D, Walk, with a mark that slides |
| Dropdown menu | shadcn/ui Dropdown Menu | The plan's name |
| Selectable card | Astryx Selectable Card | Homes to start from |
| Empty state | shadcn/ui Empty | Blank plan |
| Bottom sheet | Astryx Bottom Sheet | Properties on a phone |
| One question at a time | shadcn/ui Questionnaire | Suggested layouts |
| Accept or reject each change | Kokonut UI AI Diff Review | Changes asked for in words |

Animated backgrounds, glow and decorative cards from these libraries stay out, because the home is the picture.
