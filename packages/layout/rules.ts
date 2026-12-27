import { doorGeometry, intersectsSwing } from "../plan/door.ts";
import { analyze } from "../plan/engine.ts";
import { blocksDoors, furnitureBounds, furnitureCollides, furnitureKind, furnitureObstacleBoxes } from "../plan/furniture.ts";
import { axis, contains } from "../plan/geometry.ts";
import type { Box, FurnitureKind, Item, Plan, Point } from "../plan/model.ts";
import { walkable } from "../plan/walk.ts";
import type { Brief, RoomKey, Side } from "./brief.ts";
import { ALL, backOf, meets, middle, right, bottom, spotBeside, type SideIndex } from "./place.ts";

/** Thickness of the walls. */
export const OUTER = 200, INNER = 100;
export const FRONT_DOOR = 900, DOOR = 800, WINDOW = 1200;
/** What stays free between an opening and a corner or a wall that meets its own. */
export const JAMB = 100;
export const M2 = 1_000_000;

/** The smallest clear rectangle in each room, which is a square, and its smallest area. */
export const SQUARE: Readonly<Record<RoomKey, number>> = { living: 3600, kitchen: 2400, bath: 1800, "bedroom-1": 2800, "bedroom-2": 2800, "bedroom-3": 2800, hall: 1000 };
const AREA: Readonly<Record<RoomKey, number>> = { living: 20 * M2, kitchen: 8 * M2, bath: 4.5 * M2, "bedroom-1": 10 * M2, "bedroom-2": 10 * M2, "bedroom-3": 10 * M2, hall: 0 };
const OPEN_LIVING = 28 * M2;

/** The rooms that a home has in any case. A hall is up to the search. */
export const roomsOf = ({ bedrooms, kitchen }: Pick<Brief, "bedrooms" | "kitchen">): RoomKey[] =>
  ["living", ...(kitchen === "separate" ? ["kitchen"] as const : []), "bath", "bedroom-1", "bedroom-2", ...(bedrooms === 3 ? ["bedroom-3"] as const : [])];
export const isBedroom = (room: string) => room.startsWith("bedroom");
/** Rooms that people may pass through. */
export const isPublic = (room: string | undefined) => room === "living" || room === "hall";

/** The smallest area of a room in this brief, before the main bedroom is compared with the others. */
export const ownLeast = (brief: Brief, room: RoomKey) => Math.max(room === "living" && brief.kitchen === "open" ? OPEN_LIVING : AREA[room], brief.areas?.[room]?.min ?? 0);
/** The smallest area of a room. The main bedroom is never smaller than another one, so their minimum is its minimum too. */
export const leastArea = (brief: Brief, room: RoomKey) =>
  room === "bedroom-1" ? Math.max(...roomsOf(brief).filter(isBedroom).map(each => ownLeast(brief, each))) : ownLeast(brief, room);

const NAMES: Readonly<Record<RoomKey, string>> = { living: "Living room", kitchen: "Kitchen", bath: "Bathroom", "bedroom-1": "Main bedroom", "bedroom-2": "Bedroom 2", "bedroom-3": "Bedroom 3", hall: "Hall" };
export const roomName = (room: RoomKey) => NAMES[room];
/** A room in the middle of a sentence. */
export const theRoom = (room: RoomKey) => /\d/.test(NAMES[room]) ? NAMES[room].toLowerCase() : `the ${NAMES[room].toLowerCase()}`;
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
/** An area for people to read, rounded to a tenth of a square metre. */
export const inM2 = (mm2: number) => `${(Math.round(mm2 / M2 * 10) / 10).toLocaleString("en-US")} m²`;
export const inMm = (mm: number) => `${Math.round(mm).toLocaleString("en-US")} mm`;

/** The cells of a room between the lines through its corners, and which of them belong to it. */
function cellsOf(outline: readonly Point[]) {
  const sorted = (values: number[]) => [...new Set(values)].sort((a, b) => a - b);
  const xs = sorted(outline.map(p => p.x)), ys = sorted(outline.map(p => p.y));
  const own = ys.slice(1).map((low, j) => xs.slice(1).map((end, i) => contains(outline, { x: ((xs[i] as number) + end) / 2, y: ((ys[j] as number) + low) / 2 })));
  return { xs, ys, own };
}
/** Whether a square fits into a room. */
export function holdsSquare(outline: readonly Point[], size: number) {
  const { xs, ys, own } = cellsOf(outline);
  return ys.some((top, j) => ys.some((low, l) => low - top >= size && xs.some((left, i) => xs.some((end, k) => end - left >= size &&
    own.slice(j, l).every(row => row.slice(i, k).every(Boolean))))));
}
/** The narrowest place of a room, measured straight across. */
export function narrowest(outline: readonly Point[]) {
  const { xs, ys, own } = cellsOf(outline);
  let least = Infinity;
  const runs = (lines: readonly number[], filled: (i: number) => boolean) => {
    for (let i = 0; i < lines.length - 1; i++) if (filled(i) && !(i > 0 && filled(i - 1))) {
      let end = i + 1;
      while (end < lines.length - 1 && filled(end)) end++;
      least = Math.min(least, (lines[end] as number) - (lines[i] as number));
    }
  };
  own.forEach(row => { runs(xs, i => row[i] === true); });
  xs.slice(1).forEach((_, i) => { runs(ys, j => own[j]?.[i] === true); });
  return least;
}

/** What has to stand in each room: one of the kinds, how many, and the smallest size. */
const NEEDS: Readonly<Record<RoomKey, readonly { readonly name: string; readonly kinds: readonly FurnitureKind[]; readonly count?: number; readonly size?: readonly [number, number] }[]>> = (() => {
  const wardrobe = { name: "a wardrobe", kinds: ["wardrobe"] as const }, single = { name: "a bed of at least 900 × 2,000 mm", kinds: ["bed"] as const, size: [900, 2000] as const };
  return {
    living: [{ name: "a sofa", kinds: ["sofa"] }, { name: "a dining table", kinds: ["dining-table"] }, { name: "four chairs", kinds: ["dining-chair"], count: 4 }],
    kitchen: [{ name: "a sink", kinds: ["sink-counter"] }, { name: "a hob", kinds: ["hob-counter"] }, { name: "a fridge", kinds: ["fridge"] }],
    bath: [{ name: "a toilet", kinds: ["toilet"] }, { name: "a washbasin", kinds: ["vanity"] }, { name: "a shower or a bathtub", kinds: ["shower", "bathtub"] }],
    "bedroom-1": [{ name: "a bed of at least 1,400 × 2,000 mm", kinds: ["bed"], size: [1400, 2000] }, wardrobe],
    "bedroom-2": [single, wardrobe], "bedroom-3": [single, wardrobe], hall: [],
  };
})();

const SIDE_NAMES: readonly Side[] = ["north", "east", "south", "west"];

/** Every rule of README.md that a plan breaks, as a sentence. An empty list means that it is valid. */
export function check(brief: Brief, plan: Plan): readonly string[] {
  let view: ReturnType<typeof analyze>;
  try { view = analyze(plan); } catch (error) { return [`The plan is not sound: ${(error as Error).message}`]; }
  const broken: string[] = [], { width, depth } = brief, solids = [...view.solids.values()].flat();
  const say = (text: string) => { broken.push(text); };

  // Walls
  const lines = [OUTER / 2, width - OUTER / 2, depth - OUTER / 2, OUTER / 2] as const;
  const sideOfWall = new Map(plan.walls.map(wall => {
    const run = axis(wall);
    return [wall.id, ALL.find(side => run.horizontal === (side % 2 === 0) && run.at === lines[side])];
  }));
  if (plan.level.elevation !== 0) say("The home does not lie on the ground.");
  if (Math.min(...solids.map(b => b[0])) !== 0 || Math.min(...solids.map(b => b[1])) !== 0 || Math.max(...solids.map(right)) !== width || Math.max(...solids.map(bottom)) !== depth)
    say(`The outside faces are not exactly ${inMm(width)} by ${inMm(depth)} from (0, 0).`);
  for (const wall of plan.walls) {
    const thick = sideOfWall.get(wall.id) === undefined ? INNER : OUTER;
    if (wall.thickness !== thick) say(`Wall ${wall.id} is ${wall.thickness} mm thick instead of ${thick} mm.`);
  }

  // Rooms
  const wanted = roomsOf(brief), faces = new Map(view.faces.map(face => [face.room?.id, face]));
  if (view.faces.some(face => !face.room)) say("An enclosed space has no name.");
  for (const { room } of view.faces) if (room && room.id !== "hall" && !wanted.includes(room.id as RoomKey)) say(`The room ${room.id} does not belong to this home.`);
  for (const room of [...wanted, ...(faces.has("hall") ? ["hall"] as const : [])]) {
    const face = faces.get(room), least = leastArea(brief, room);
    if (!face) { say(`${capital(theRoom(room))} is missing.`); continue; }
    if (face.areaMm2 < least) say(`${capital(theRoom(room))} has ${inM2(face.areaMm2)} and needs ${inM2(least)}.`);
    if (!holdsSquare(face.outline, SQUARE[room])) say(`${capital(theRoom(room))} has no clear square of ${inMm(SQUARE[room])}.`);
    if (room === "hall" && narrowest(face.outline) < SQUARE.hall) say(`The hall is narrower than ${inMm(SQUARE.hall)}.`);
    const main = faces.get("bedroom-1");
    if (isBedroom(room) && main && face.areaMm2 > main.areaMm2) say(`${capital(theRoom(room))} is larger than the main bedroom.`);
  }

  // Ways and openings
  const walls = new Map(plan.walls.map(wall => [wall.id, wall])), at = (p: Point) => view.faces.find(face => contains(face.outline, p))?.room?.id;
  const links: [string, string][] = [], fronts: { readonly width: number; readonly side: SideIndex | undefined; readonly room: string; readonly inside: Point }[] = [];
  const glass = new Map<string, number>(), spans: { readonly id: string; readonly line: string; readonly from: number; readonly to: number }[] = [];
  for (const opening of plan.openings) {
    const cut = view.cuts.get(opening.id), wall = walls.get(opening.host);
    if (!cut || !wall) { say(`The opening ${opening.id} has no wall.`); continue; }
    const run = axis(wall), side = sideOfWall.get(wall.id), centre = middle(cut), off = wall.thickness / 2 + 10;
    const sides = [-off, off].map(by => run.horizontal ? { x: centre.x, y: centre.y + by } : { x: centre.x + by, y: centre.y }), [a, b] = sides.map(at);
    const from = run.horizontal ? cut[0] : cut[1], to = from + opening.width;
    // Walls can meet this one from both sides, and the corners of the home are such walls too.
    for (const other of plan.walls) {
      const cross = axis(other), half = other.thickness / 2;
      if (cross.horizontal === run.horizontal || cross.min > run.at || cross.max < run.at) continue;
      if (from < cross.at + half + JAMB && to > cross.at - half - JAMB) say(`The opening ${opening.id} is less than ${JAMB} mm from a corner or another wall.`);
    }
    spans.push({ id: opening.id, line: `${run.horizontal}/${run.at}`, from, to });
    if (opening.kind === "window") {
      if (side === undefined || (a === undefined) === (b === undefined)) say(`The window ${opening.id} is not in an outside wall.`);
      else if (brief.neighbours?.includes(SIDE_NAMES[side] as Side)) say(`The window ${opening.id} is against the neighbour in the ${SIDE_NAMES[side]}.`);
      else glass.set(a ?? b as string, (glass.get(a ?? b as string) ?? 0) + opening.width);
    } else if (a === undefined || b === undefined) {
      if (opening.kind !== "door" || (a ?? b) === undefined) say(`The opening ${opening.id} is no front door and leads outside.`);
      else fronts.push({ width: opening.width, side, room: a ?? b as string, inside: sides[a === undefined ? 1 : 0] as Point });
    } else {
      links.push([a, b]);
      if (opening.width < DOOR) say(`The opening ${opening.id} is only ${opening.width} mm wide.`);
      if (a === b) say(`The opening ${opening.id} does not lead to another room.`);
      if (!isPublic(a) && !isPublic(b)) say(`${capital(theRoom(a as RoomKey))} opens from ${theRoom(b as RoomKey)}.`);
    }
  }
  spans.forEach((one, i) => { for (const two of spans.slice(i + 1)) if (one.line === two.line && one.from < two.to && one.to > two.from) say(`The openings ${one.id} and ${two.id} overlap.`); });
  const front = fronts[0];
  if (fronts.length !== 1 || !front) say(`The home has ${fronts.length} front doors instead of one.`);
  else {
    if (front.side === undefined || SIDE_NAMES[front.side] !== brief.entry) say(`The front door is not on the ${brief.entry} side.`);
    if (front.width < FRONT_DOOR) say(`The front door is only ${front.width} mm wide.`);
    if (!isPublic(front.room)) say("The front door leads neither into the hall nor into the living room.");
    // Only the hall and the living room may be passed, so the others are ends of the way.
    const reached = new Set([front.room]);
    for (const room of reached) if (isPublic(room)) for (const [a, b] of links) if (a === room || b === room) reached.add(a === room ? b : a);
    for (const room of faces.keys()) if (room && !reached.has(room)) say(`Nobody gets to ${theRoom(room as RoomKey)} without passing through a room that is not for that.`);
  }
  for (const room of wanted) if ((room === "living" || isBedroom(room)) && (glass.get(room) ?? 0) < WINDOW) say(`${capital(theRoom(room))} has less than ${inMm(WINDOW)} of window.`);

  // Furniture
  if (plan.furnished !== true) say("The plan is not marked as furnished.");
  const obstacles = furnitureObstacleBoxes(plan, solids, view.cuts), roomOfItem = new Map(plan.items.map(item => [item, at(middle(furnitureBounds(item)))]));
  const ways = plan.openings.flatMap(({ id, kind }) => { const cut = view.cuts.get(id); return cut && kind !== "window" ? [cut] : []; });
  for (const item of plan.items) {
    if (!roomOfItem.get(item)) say(`The ${item.kind} ${item.id} stands in no room.`);
    if (furnitureCollides(plan, item, obstacles)) say(`The ${item.kind} ${item.id} overlaps a wall or another object.`);
    if (blocksDoors(item) && ways.some(cut => meets(furnitureBounds(item), cut))) say(`The ${item.kind} ${item.id} stands in a doorway.`);
  }
  for (const opening of plan.openings) {
    const cut = view.cuts.get(opening.id), wall = walls.get(opening.host);
    if (opening.kind !== "door" || !cut || !wall) continue;
    const door = doorGeometry(opening, cut, axis(wall).horizontal);
    if (obstacles.some(box => intersectsSwing(door, box))) say(`The door ${opening.id} opens against a wall.`);
    for (const item of plan.items) if (blocksDoors(item) && intersectsSwing(door, furnitureBounds(item))) say(`The ${item.kind} ${item.id} is in the swing of the door ${opening.id}.`);
  }
  const use: { readonly item: Item; readonly room: RoomKey }[] = [];
  for (const room of wanted) for (const { name, kinds, count = 1, size } of [...NEEDS[room], ...(room === "living" && brief.kitchen === "open" ? NEEDS.kitchen : [])]) {
    const found = plan.items.filter(item => roomOfItem.get(item) === room && kinds.includes(furnitureKind(item) as FurnitureKind) &&
      (!size || (Math.min(item.footprint[2], item.footprint[3]) >= size[0] && Math.max(item.footprint[2], item.footprint[3]) >= size[1])));
    if (found.length < count) say(`${capital(theRoom(room))} lacks ${name}.`);
    use.push(...found.map(item => ({ item, room })));
  }

  // On foot, with everything in place
  if (front) {
    const walk = walkable(plan, view), to = (p: Point, room: string) => at(p) === room && walk.free(p) && walk.route(front.inside, p)?.end === "there";
    // A way that ends beside the anchor ends at the nearest free place, which has to be in the same room.
    for (const { id, anchor } of plan.rooms) {
      const way = walk.route(front.inside, anchor), end = way?.path.at(-1);
      if (!way || way.end === "cut off" || !end || at(end) !== id) say(`Nobody can walk from the front door into ${theRoom(id as RoomKey)}.`);
    }
    for (const { item, room } of use) if (!standing(item).some(p => to(p, room))) say(`Nobody can walk to the front of the ${item.kind} ${item.id}.`);
  }
  return broken;
}

/** The spots from where someone uses a piece. Most have one front. A bed has three free sides and a table four. */
export function standing(item: Item): Point[] {
  const box: Box = furnitureBounds(item), back = backOf(item), front = (back + 2) % 4 as SideIndex, sides = (): SideIndex[] => ALL.filter(side => side !== back);
  switch (item.kind) {
    case "bed": return sides().map(side => spotBeside(box, side));
    // A chair at a table is used from behind or from a side.
    case "dining-chair": return ALL.filter(side => side !== front).map(side => spotBeside(box, side));
    case "dining-table": {
      const [x, y, w, h] = box, seats = 500;
      return [...ALL.map(side => spotBeside(box, side)), ...ALL.map(side => spotBeside([x - seats, y - seats, w + 2 * seats, h + 2 * seats], side))];
    }
    case "bathtub": return ALL.map(side => spotBeside(box, side));
    // The door of a shower is at its front or at a side.
    case "shower": return sides().map(side => spotBeside(box, side));
    default: return [spotBeside(box, front)];
  }
}
