import type { analyze } from "./engine.ts";
import type { Plan, Plate, Point } from "./model.ts";
import { plateSpot, roomAt, type Spot } from "./plates.ts";

type View = ReturnType<typeof analyze>;
type Face = View["faces"][number];

/** A plate with its number on paper and in the drawing for CAD programs. `face` is its room, and is missing where a plate is outside of all rooms. */
export interface Numbered { readonly plate: Plate; readonly number: number; readonly spot: Spot; readonly face: Face | undefined }

/** How far around a room a spot is, clockwise from the corner at the upper left. */
function around(outline: readonly Point[], { x, y }: Point): number {
  const area = outline.reduce((sum, p, i) => { const q = outline.at(i - 1) as Point; return sum + q.x * p.y - p.x * q.y; }, 0);
  const way = area < 0 ? outline.toReversed() : outline;
  const first = way.reduce((best, p, i) => { const q = way[best] as Point; return p.y < q.y || p.y === q.y && p.x < q.x ? i : best; }, 0);
  let walked = 0, found = 0, least = Infinity;
  for (let i = 0; i < way.length; i++) {
    const a = way[(first + i) % way.length] as Point, b = way[(first + i + 1) % way.length] as Point, long = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
    const near = { x: Math.max(Math.min(a.x, b.x), Math.min(Math.max(a.x, b.x), x)), y: Math.max(Math.min(a.y, b.y), Math.min(Math.max(a.y, b.y), y)) };
    const far = Math.hypot(near.x - x, near.y - y);
    if (far < least) { least = far; found = walked + Math.abs(near.x - a.x) + Math.abs(near.y - a.y); }
    walked += long;
  }
  return found;
}

/**
 * All plates in the order in which someone goes through the home: room by room, and in a room clockwise along the walls,
 * the higher one first where two are above each other. Paper and CAD drawing both number them by this list.
 */
export function numberedPlates(plan: Plan, view: View): Numbered[] {
  const placed = (plan.plates ?? []).map(plate => {
    const spot = plateSpot(plan, plate), face = roomAt(view, spot);
    return { plate, spot, face, room: face ? view.faces.indexOf(face) : view.faces.length, along: face ? around(face.outline, spot) : 0 };
  });
  return placed.sort((a, b) => a.room - b.room || a.along - b.along || b.plate.height - a.plate.height)
    .map(({ plate, spot, face }, i) => ({ plate, spot, face, number: i + 1 }));
}
