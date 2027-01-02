import type { analyze } from "./engine.ts";
import { axis, contains } from "./geometry.ts";
import type { Box, Plan, Point } from "./model.ts";

/** The points just beside the four sides of a box. For an opening, two of them lie in its wall. */
export const sidesOf = ([x, y, w, h]: Box): Point[] => [{ x: x + w / 2, y: y - 10 }, { x: x + w / 2, y: y + h + 10 }, { x: x - 10, y: y + h / 2 }, { x: x + w + 10, y: y + h / 2 }];

/** The doors to the outside, then the passages. The first one counts as the front door. `into` leads into the home, to the room `face`. */
export function waysOut({ walls, openings }: Plan, { cuts, faces }: ReturnType<typeof analyze>) {
  const level = new Map(walls.map(wall => [wall.id, axis(wall).horizontal])), at = (p: Point) => faces.findIndex(({ outline }) => contains(outline, p));
  return (["door", "passage"] as const).flatMap(kind => openings.flatMap(opening => {
    const cut = cuts.get(opening.id);
    if (opening.kind !== kind || !cut) return [];
    const [north, south, west, east] = sidesOf(cut).map(at) as [number, number, number, number], along = level.get(opening.host) === true, [before, behind] = along ? [north, south] : [west, east];
    if (before < 0 === behind < 0) return [];
    const by = behind < 0 ? -1 : 1;
    return [{ cut, into: along ? { x: 0, y: by } : { x: by, y: 0 }, thick: along ? cut[3] : cut[2], face: Math.max(before, behind) }];
  }));
}
