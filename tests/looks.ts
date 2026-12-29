// What a visitor of a home sees from a place, worked out here on its own and not as the code under test does it.
import { doorGeometry } from "../packages/plan/door.ts";
import { analyze } from "../packages/plan/engine.ts";
import { furnitureBounds, furnitureHeights, liesFlat } from "../packages/plan/furniture.ts";
import type { Box, Plan, Point } from "../packages/plan/model.ts";
import { BODY_MM, type Stand, type Walkable } from "../packages/plan/walk.ts";

/** The doors of a home, standing open. */
export const doorsOf = (plan: Plan, { cuts } = analyze(plan)) => plan.openings.filter(({ kind }) => kind === "door").map(opening => {
  const host = plan.walls.find(({ id }) => id === opening.host);
  return doorGeometry(opening, cuts.get(opening.id) as Box, host?.start.y === host?.end.y);
});
/** Everything in the way of a body, collected here on its own and not as the code under test does it. */
export function solidBoxes(plan: Plan): Box[] {
  const view = analyze(plan), boxes = [...view.solids.values()].flat();
  for (const opening of plan.openings) {
    const cut = view.cuts.get(opening.id) as Box, host = plan.walls.find(({ id }) => id === opening.host);
    if (opening.kind === "window") boxes.push(cut);
    if (opening.kind === "door") boxes.push(doorGeometry(opening, cut, host?.start.y === host?.end.y).leaf);
  }
  return [...boxes, ...plan.items.filter(item => !liesFlat(item) && furnitureHeights(item)[0] < BODY_MM.head).map(furnitureBounds)];
}
/** How far it is from a point to a box in a direction, and `Infinity` past it. */
export function far({ x: px, y: py }: Point, angle: number, [x, y, w, h]: Box, beside = 0) {
  let enter = 0, leave = Infinity;
  for (const [from, by, low, high] of [[px, Math.cos(angle), x - beside, x + w + beside], [py, Math.sin(angle), y - beside, y + h + beside]] as const) {
    const one = (low - from) / by, other = (high - from) / by;
    enter = Math.max(enter, Math.min(one, other));
    leave = Math.min(leave, Math.max(one, other));
  }
  return enter < leave ? enter : Infinity;
}
export const wayOf = ({ at, towards }: Stand) => Math.atan2(towards.y - at.y, towards.x - at.x);

/** What is wrong with the place and the first look of a stand: it has to be in its room and look into it, with nothing right ahead, and more than half of the picture has to show the home and not something near. `boxes` can leave out what one looks over, such as a bed. */
export function fault(plan: Plan, floor: Walkable, { at, towards }: Stand, id: string, boxes = solidBoxes(plan)) {
  const angle = Math.atan2(towards.y - at.y, towards.x - at.x), room = floor.room(at);
  if (!room || (id && room !== id)) return "is somewhere else";
  /** How far it is in a direction to a wall, a door leaf or what stands there, or to the space beside it. */
  const free = (way: number, beside = 0) => Math.min(...boxes.map(box => far(at, way, box, beside)));
  // The middle does not look exactly along an axis, where a line could slip between two parts of a wall.
  const ahead = free(angle + 1e-5, 40), picture = Array.from({ length: 41 }, (_, i) => free(angle + (i / 40 - 0.5) * 1.24 + 1e-5));
  if (ahead < 1000) return `looks at something ${Math.round(ahead)} mm away`;
  if (floor.room({ x: at.x + Math.cos(angle) * 1000, y: at.y + Math.sin(angle) * 1000 }) !== room) return "looks out of the room";
  if (picture.filter(far => far < 600).length > 20) return "has something near in most of the picture";
  return picture.filter(far => far === Infinity).length > 20 ? "shows mostly what is outside" : "";
}
