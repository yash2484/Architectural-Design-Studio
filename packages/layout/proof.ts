import type { Brief } from "./brief.ts";
import { FRONT_DOOR, INNER, inM2, inMm, isBedroom, JAMB, leastArea, OUTER, roomsOf, WINDOW } from "./rules.ts";

/**
 * Why no home at all can meet a brief, or nothing. Every step only counts what any home needs at least, so that
 * the search can fail where this finds nothing, but never the other way round.
 */
export function proveImpossible(brief: Brief): string | undefined {
  const { width, depth, neighbours = [], entry } = brief, rooms = roomsOf(brief), wide = width - 2 * OUTER, deep = depth - 2 * OUTER, floor = wide * deep;
  const areas = rooms.map(room => leastArea(brief, room)), needed = areas.reduce((sum, area) => sum + area, 0);
  const has = `inside the outside walls there are ${inMm(wide)} × ${inMm(deep)}, which is ${inM2(floor)}`;
  const list = rooms.map((room, i) => `${inM2(areas[i] as number)} for ${room === "living" ? "the living room" : room === "bath" ? "the bathroom" : room === "kitchen" ? "the kitchen" : room === "bedroom-1" ? "the main bedroom" : room.replace("-", " ")}`).join(", ");
  if (needed > floor) return `The rooms need at least ${inM2(needed)} (${list}), but ${has}. That is ${needed - floor < 1e5 ? "less than 0.1 m²" : inM2(needed - floor)} too little.`;

  // Give every room half of the thickness of the walls around it. These larger rooms still do not overlap, and they stay
  // within half an inner wall around the floor. A room of area A grows at least as much as a square of the same area.
  const around = areas.reduce((sum, area) => sum + (Math.sqrt(area) + INNER) ** 2, 0), limit = (wide + INNER) * (deep + INNER), walls = around - needed - (limit - floor);
  if (around > limit) return `The rooms need at least ${inM2(needed)} (${list}), and the walls between them at least another ${inM2(walls)}. That makes ${inM2(needed + walls)}, but ${has}.`;

  // Along the free sides, each room with a window takes the window, its distance from two corners, and a wall up to the next one.
  const free = (["north", "east", "south", "west"] as const).filter(side => !neighbours.includes(side)), lit = rooms.filter(room => room === "living" || isBedroom(room)).length;
  const length = free.reduce((sum, side) => sum + (side === "north" || side === "south" ? wide : deep), 0), door = free.includes(entry) ? FRONT_DOOR : 0;
  const each = WINDOW + 2 * JAMB, taken = lit * each + (lit - free.length) * INNER + door;
  if (taken > length) return `The living room and the ${lit - 1} bedrooms each need ${inMm(WINDOW)} of window and ${JAMB} mm beside it on both sides, with ${INNER} mm of wall between the rooms. ` +
    `${door ? `The front door takes another ${inMm(door)}. ` : ""}That makes ${inMm(taken)}, but the ${free.length === 1 ? `${free[0]} side is the only one` : `${free.join(" and ")} sides are the only ones`} without a neighbour, with ${inMm(length)} between the outside walls.`;
  return undefined;
}
