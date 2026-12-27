# Suggested layouts

`suggest(request, { seed })` in `index.ts` turns a household's request into one to three furnished plans, or says why it has none. It is a plain function without DOM or clock, so it runs in a worker, in a test and in the evaluation. The same request and seed give the same answer. The types are in `brief.ts`.

The rules below decide what counts as a valid option. `eval/plans` has a checker of its own that was written from this page and not from the code.

## Supported requests

One level and a rectangular outline, with 2 or 3 bedrooms, 1 bathroom, a living room with a dining place, and a kitchen that is separate or open to the living room. Outside measures are whole millimetres from 4,000 to 30,000. Anything else is `unsupported`, with every problem listed. So are these:

- a missing or unknown field, or a value of the wrong type
- neighbours on all four sides, or an `outlook` to a neighbour's side
- a `want` below the `min` of the same room
- an area or a `near` for a room that the home does not have: `bedroom-3` with two bedrooms, or `kitchen` when it is open
- an area for the hall, or `near` with twice the same room

## Rules for every option

**Walls.** Outside walls are 200 mm thick and inside walls 100 mm. The outside faces are exactly `width` by `depth`, with the north-west outer corner at (0, 0). `analyze` accepts the plan.

**Rooms.** Every enclosed space is a named room from the list in `brief.ts`. Sizes are clear floor between the wall faces.

| Room | Smallest area | Smallest clear rectangle in it |
| --- | --- | --- |
| Living room with dining place | 20 m² | 3,600 × 3,600 mm |
| Living room with open kitchen | 28 m² | 3,600 × 3,600 mm |
| Separate kitchen | 8 m² | 2,400 × 2,400 mm |
| Bathroom | 4.5 m² | 1,800 × 1,800 mm |
| Each bedroom | 10 m² | 2,800 × 2,800 mm |
| Hall, if there is one | none | 1,000 × 1,000 mm, and never narrower than 1,000 mm |

A larger `min` in the brief replaces the area. The main bedroom is at least as large as the others. These are planning values and no building rule.

**Ways.** Exactly one front door, on the `entry` side, leads into the hall or the living room. Bedrooms and the bathroom open from the hall or the living room. A separate kitchen opens from either of the two. Nobody has to pass through a bedroom, the bathroom or a separate kitchen to reach another room. A person of `BODY_MM` can walk from the front door into every room and to the front of every required piece of furniture, with the furniture in place.

**Openings.** The front door is at least 900 mm wide, and the other doors and passages at least 800 mm. Openings keep 100 mm from corners and from walls that meet theirs, and do not overlap. The living room and each bedroom have at least 1,200 mm of window in an outside wall that is not against a neighbour. No window is on a neighbour's side.

**Furniture.** The living room has a sofa, and a dining table with four chairs. The main bedroom has a bed of at least 1,400 × 2,000 mm and the others one of at least 900 × 2,000 mm, each with a wardrobe. The kitchen has a sink, a hob and a fridge. The bathroom has a toilet, a washbasin, and a shower or a bathtub. Nothing overlaps a wall, another object (apart from what `furnitureClashes` allows) or the swing of a door.

## Answers

- `impossible` needs a proof from the numbers above, and the text states the numbers.
- `none` only says that the tried arrangements had nothing.
- `page` asks for further options after the first three. None of them repeats an earlier one, and `none` then means that the arrangements tried for this page brought nothing new. That is no proof that there are no others.
- Two options differ in which rooms connect or in where the zones lie. A mirror image is no new option.

## How open points are read

The search and the checker were written apart. Where this page left room, they read it like this.

- The 1,200 mm of window can be split over several windows. The search always places one that is wide enough.
- Doors stand open when somebody walks, so a leaf can be in the way.
- `near` with `walk` means at most 8 m between the middles of the two rooms.
- A `want` counts as met from 97 to 120 % of it.
- A door between a bedroom and the bathroom is against the rules for ways, so that wish is always missed.
- The front of a washbasin is opposite its back, which is in the east before any turn. A bed, sofa, table, shower or bathtub can be used from any free side.
