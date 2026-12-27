# The outside: second vision

Waiting for Yash's yes. Nothing of this is in the studio.

On 2026-12-27 Yash found the first pictures too basic: an apartment building without detail, neighbours that looked random and fences without gates. He liked the view from inside onto the lawn. The building has the size of the apartment for now, with no other plans in it. Furniture that stands on the floor stays free to place, so it does not snap to walls.

The pictures come from a separate Three.js scene that loads the real Willow and Banyan plans with their furniture. They hold no photos and no bought models.

| House by day | House in the evening |
| --- | --- |
| ![House by day](pictures/outside-house-day.jpg) | ![House in the evening](pictures/outside-house-eve.jpg) |

| Apartment by day | Apartment in the evening |
| --- | --- |
| ![Apartment building by day](pictures/outside-tower-day.jpg) | ![Apartment building in the evening](pictures/outside-tower-eve.jpg) |

![The building opened at the home](pictures/outside-open-eve.jpg)

## What it is made of

| Technique | House | Apartment |
| --- | --- | --- |
| Procedural PBR textures: color, roughness and relief from one formula | stone, plaster, timber, paving | brick, timber, concrete, asphalt |
| Real geometry where the outline shows | clay tiles, rafters, gutters, gates | slab edges, window boxes, fins, gates |
| Alpha-cut foliage | trees, hedge, shrubs | trees, window boxes |
| Interior mapping: a room behind each pane without a model | neighbours | neighbouring blocks, stairs, lobby |
| Emissive bloom | porch, gate and path lamps | windows, lobby, street lamps |
| Volumetric light | haze in the sun and around lamps | the same |
| Color grading | cool shadows, warm lights | the same |

## Limits

- The final frames add up 64 passes. On Yash's laptop (Intel Iris Xe) one pass took about 50 to 115 ms while other pictures rendered beside it. The studio must stay under 33.4 ms at p95, so the live version needs fixed shadows, simpler distant buildings and fewer passes while the camera moves.
- Preparing the scene took 12 to 35 seconds, mostly for compiling shaders. That is too long for the studio.
- Cars, the lawn and the far towers are still simple.
- Willow has no door to its garden, so the terrace is reached around the house.

## Order

1. The house from outside, by day and in the evening, with a roof that lifts off.
2. The apartment building, with the home on a chosen floor and the opening move.
3. The same surroundings through the windows in the walk.
