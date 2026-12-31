import type { analyze } from "./engine.ts";
import { CEILING_MM, DOOR_HEAD_MM, furnitureBounds, furnitureForm, furnitureHeights, furnitureKind } from "./furniture.ts";
import { axis, contains } from "./geometry.ts";
import type { Box, FurnitureKind, Item, Module, ModuleKind, Opening, Plan, Plate, Point, Wall } from "./model.ts";

type View = ReturnType<typeof analyze>;

/** Windows of every home reach from here up to the head of the doors, in millimetres above the floor. */
export const WINDOW_SILL_MM = 900;

// The plate itself -------------------------------------------------------------------------------

/** How many places of a plate each use takes. A socket takes two, and its own switch the third. */
export const PLACES: Readonly<Record<ModuleKind, number>> = { switch: 1, fan: 2, socket: 3, power: 3, usb: 1, tv: 1, network: 1 };
export const MODULE_KINDS = Object.keys(PLACES) as readonly ModuleKind[];
/** The most places that a plate has, in two rows. */
export const MOST_PLACES = 16;
/** One place in millimetres, and the frame around all of them. */
const PLACE_W = 24, PLACE_H = 48, FRAME = 14, ONE_ROW = 8;

const placesOf = (modules: readonly Module[]) => modules.reduce((sum, { kind }) => sum + PLACES[kind], 0);
/** Whether one more use still fits on a plate. */
export const hasRoomFor = ({ modules }: Pick<Plate, "modules">, kind: ModuleKind) => !!rowsOf([...modules, { kind }]);

/** The uses in one row, or in two with more than eight places. Nothing is split, so a plate can be too full for its places. */
function rowsOf(modules: readonly Module[]): number[][] | undefined {
  const all = placesOf(modules);
  if (all <= ONE_ROW) return [modules.map((_, i) => i)];
  if (all > MOST_PLACES) return undefined;
  for (let wide = Math.ceil(all / 2); wide <= ONE_ROW; wide++) {
    const rows: number[][] = [[], []], left = [wide, wide];
    // One after another, so the order on the plate is that of the list.
    let row = 0;
    modules.forEach(({ kind }, i) => {
      if ((left[row] as number) < PLACES[kind]) row++;
      rows[row]?.push(i);
      if (row < 2) left[row] = (left[row] as number) - PLACES[kind];
    });
    if (row < 2 && (left[1] as number) >= 0) return rows;
  }
  return undefined;
}

export interface Cell { readonly index: number; readonly module: Module; /** From the middle of the plate, to the right and up. */ readonly x: number; readonly y: number; readonly width: number; readonly height: number }
/** Where everything is on a plate as someone sees it who stands in front of it, in millimetres. */
export function plateFace({ modules }: Pick<Plate, "modules">): { readonly width: number; readonly height: number; readonly cells: readonly Cell[] } {
  const rows = rowsOf(modules) ?? [], wide = Math.max(2, ...rows.map(row => row.reduce((sum, i) => sum + PLACES[(modules[i] as Module).kind], 0)));
  const width = wide * PLACE_W + 2 * FRAME, height = Math.max(1, rows.length) * PLACE_H + 2 * FRAME;
  const cells = rows.flatMap((row, r) => {
    const own = row.reduce((sum, i) => sum + PLACES[(modules[i] as Module).kind], 0);
    let left = -own * PLACE_W / 2;
    return row.map((index): Cell => {
      const module = modules[index] as Module, w = PLACES[module.kind] * PLACE_W;
      left += w;
      return { index, module, x: left - w / 2, y: height / 2 - FRAME - (r + 0.5) * PLACE_H, width: w, height: PLACE_H };
    });
  });
  return { width, height, cells };
}

// Its place on the wall ----------------------------------------------------------------------------

/** A point on the face of a wall. `nx` and `ny` point from the wall into the room. */
export interface Spot extends Point { readonly nx: number; readonly ny: number; readonly horizontal: boolean; /** The position along the wall in plan coordinates. */ readonly along: number }
type Seat = Pick<Plate, "side" | "offset">;

function spotOn(wall: Wall, { side, offset }: Seat): Spot {
  const run = axis(wall), way = side === "positive" ? 1 : -1, along = run.start + run.sign * offset, at = run.at + way * wall.thickness / 2;
  return run.horizontal ? { x: along, y: at, nx: 0, ny: way, horizontal: true, along } : { x: at, y: along, nx: way, ny: 0, horizontal: false, along };
}
const hostOf = (plan: Pick<Plan, "walls">, { host }: Pick<Plate, "host">) => plan.walls.find(({ id }) => id === host);
/** Where a plate is in plan. The engine makes sure that its wall exists. */
export function plateSpot(plan: Pick<Plan, "walls">, plate: Pick<Plate, "host" | "side" | "offset">): Spot {
  const wall = hostOf(plan, plate);
  if (!wall) throw new Error(`Missing wall ${plate.host}`);
  return spotOn(wall, plate);
}
/** The room that a spot on a wall belongs to. Outside there is none. */
export const roomAt = ({ faces }: View, { x, y, nx, ny }: Pick<Spot, "x" | "y" | "nx" | "ny">) => faces.find(({ outline }) => contains(outline, { x: x + nx, y: y + ny }));

/** Something that leaves no room on a face of a wall, from one position to another and between two heights. */
export interface Block { readonly from: number; readonly to: number; readonly low: number; readonly high: number; readonly kind: "door" | "window" | "passage" | "wall" }
/** What a trim around an opening takes on each side. */
const TRIM_MM = 60;
const NEAR_MM = 5;

const BLOCKS = new WeakMap<View, Map<string, readonly Block[]>>();
/** The openings in a face of a wall and the walls that meet it there. A plan never changes in place, so each is worked out once. */
export function blocksOn(plan: Plan, view: View, wall: Wall, side: Plate["side"]): readonly Block[] {
  const known = BLOCKS.get(view) ?? new Map<string, readonly Block[]>(), key = `${side} ${wall.id}`, found = known.get(key);
  if (found) return found;
  const run = axis(wall), way = side === "positive" ? 1 : -1, face = run.at + way * wall.thickness / 2;
  const [near, far] = way > 0 ? [face, face + NEAR_MM] : [face - NEAR_MM, face];
  const [behind, before] = way > 0 ? [face - NEAR_MM, face] : [face, face + NEAR_MM];
  const split = ([x, y, w, h]: Box) => run.horizontal ? [x, x + w, y, y + h] as const : [y, y + h, x, x + w] as const;
  const blocks: Block[] = [];
  for (const other of plan.walls) {
    if (other === wall) continue;
    for (const box of view.solids.get(other.id) ?? []) {
      const [from, to, low, high] = split(box);
      if (low < far && high > near && to > run.min && from < run.max) blocks.push({ from, to, low: 0, high: CEILING_MM, kind: "wall" });
    }
  }
  for (const { id, kind } of plan.openings) {
    const cut = view.cuts.get(id);
    if (!cut) continue;
    const [from, to, low, high] = split(cut);
    // In this wall or in another one in line with it.
    if (low < before && high > behind && to > run.min && from < run.max) blocks.push({ from: from - TRIM_MM, to: to + TRIM_MM, low: kind === "window" ? WINDOW_SILL_MM - TRIM_MM : 0, high: DOOR_HEAD_MM + TRIM_MM, kind });
  }
  BLOCKS.set(view, known.set(key, blocks));
  return blocks;
}

/** The positions along a wall where something of this size can be at this height. */
export function stretchesOn(plan: Plan, view: View, wall: Wall, side: Plate["side"], { width, height, tall }: { readonly width: number; /** Its middle. */ readonly height: number; readonly tall: number }): { readonly from: number; readonly to: number }[] {
  const { min, max } = axis(wall), half = width / 2;
  let free = [{ from: min + half, to: max - half }];
  for (const { from, to, low, high } of blocksOn(plan, view, wall, side)) {
    if (height + tall / 2 <= low || height - tall / 2 >= high) continue;
    free = free.flatMap(part => from - half >= part.to || to + half <= part.from ? [part] : [{ from: part.from, to: from - half }, { from: to + half, to: part.to }]);
  }
  return free.filter(({ from, to }) => to >= from);
}

/** The height that a plate can have as a whole between floor and ceiling. */
export const keptHeight = (plate: Pick<Plate, "modules">, height: number) => { const half = Math.ceil(plateFace(plate).height / 2); return Math.max(half, Math.min(CEILING_MM - half, Math.round(height))); };

/** The same plate as near as possible to a position along its wall, clear of doors, windows and corners. Where the wall has no room for it at this height there is none. */
export function slidePlate(plan: Plan, view: View, plate: Plate, along: number, step = 1): Plate | undefined {
  const wall = hostOf(plan, plate);
  if (!wall) return undefined;
  const run = axis(wall), { width, height: tall } = plateFace(plate);
  let best: number | undefined;
  for (const { from, to } of stretchesOn(plan, view, wall, plate.side, { width, height: plate.height, tall })) {
    const wanted = Math.round(Math.max(from, Math.min(to, along))), stepped = Math.round(wanted / step) * step, at = stepped >= from && stepped <= to ? stepped : wanted >= from && wanted <= to ? wanted : undefined;
    if (at !== undefined && (best === undefined || Math.abs(at - along) < Math.abs(best - along)) && roomAt(view, spotOn(wall, { side: plate.side, offset: (at - run.start) * run.sign }))) best = at;
  }
  return best === undefined ? undefined : { ...plate, offset: (best - run.start) * run.sign };
}

/** Whether a plate is on wall that can hold it, inside a room. A wall that moves or a new door can take that away. */
export function plateFits(plan: Plan, view: View, plate: Plate): boolean {
  const wall = hostOf(plan, plate);
  if (!wall) return false;
  const spot = spotOn(wall, plate), { width, height: tall } = plateFace(plate);
  return !!roomAt(view, spot) && stretchesOn(plan, view, wall, plate.side, { width, height: plate.height, tall }).some(({ from, to }) => spot.along >= from && spot.along <= to);
}

/** How far behind the face of a wall a point still means that face. */
const BEHIND_MM = 300;
/** The plate on the wall nearest to a point, in the room of that point. */
export function plateNear(plan: Plan, view: View, plate: Plate, point: Point, step = 1): Plate | undefined {
  const at = { x: Math.round(point.x), y: Math.round(point.y) }, room = view.faces.find(({ outline }) => contains(outline, at));
  let best: { readonly plate: Plate; readonly far: number } | undefined;
  for (const wall of plan.walls) for (const side of ["negative", "positive"] as const) {
    const run = axis(wall), way = side === "positive" ? 1 : -1, front = (at[run.across] - run.at) * way - wall.thickness / 2;
    if (front < -BEHIND_MM || !room && front > 0) continue;
    const placed = slidePlate(plan, view, { ...plate, host: wall.id, side }, at[run.along], step);
    if (!placed) continue;
    const spot = spotOn(wall, placed), far = Math.hypot(spot.x - at.x, spot.y - at.y);
    if (best && best.far <= far || room && roomAt(view, spot) !== room) continue;
    best = { plate: placed, far };
  }
  return best?.plate;
}

// What stands in front of it -----------------------------------------------------------------------

/** How high the part of a kind reaches that covers the wall behind it. What is not here leaves its wall free, or is easy to move. */
const COVERS: Readonly<Partial<Record<FurnitureKind, number>>> = {
  bed: 1000, nightstand: 520, wardrobe: 2120, "chest-of-drawers": 818, sofa: 700, bookshelf: 1900, "tv-unit": 460,
  counter: 895, "sink-counter": 895, "hob-counter": 895, fridge: 1850, "wall-cabinet": 2100, "tall-cabinet": 2100,
  bathtub: 600, shower: 2060, toilet: 810, vanity: 850, "washing-machine": 850, mirror: 1930,
  "air-conditioner": 2500, tv: 1600, "water-heater": 2550,
};
/** Machines with a plug. Their own socket is behind or beside them, and hidden on purpose. */
export const PLUGGED: ReadonlySet<FurnitureKind | undefined> = new Set<FurnitureKind>(["fridge", "washing-machine", "hob-counter", "tv", "tv-unit", "air-conditioner", "water-heater"]);
/** From this distance on someone can reach behind a piece. */
const REACHED_MM = 150;
const hasSocket = ({ modules }: Pick<Plate, "modules">) => modules.some(({ kind }) => kind === "socket" || kind === "power");

/** How far an item stands from the face of a wall, and the part of the wall it covers. */
function against(spot: Spot, item: Item) {
  const [x, y, w, h] = furnitureBounds(item);
  const [from, to, near, far] = spot.horizontal ? [x, x + w, y, y + h] : [y, y + h, x, x + w], at = spot.horizontal ? spot.y : spot.x, way = spot.horizontal ? spot.ny : spot.nx;
  return { from, to, gap: way > 0 ? near - at : at - far };
}
/** Whether an item is in front of a spot on a wall. An item may stand a little in the wall. */
const inFront = (spot: Spot, half: number, item: Item) => { const { from, to, gap } = against(spot, item); return gap > -REACHED_MM && gap < REACHED_MM && spot.along + half > from && spot.along - half < to; };

interface Cover { readonly item: Item; readonly low: number; readonly high: number; readonly plugged: boolean }
const COVERING = new WeakMap<readonly Item[], readonly Cover[]>();
/** The items that can hide something. A plan never changes in place, so they are worked out once. */
function covering(items: readonly Item[]): readonly Cover[] {
  const known = COVERING.get(items);
  if (known) return known;
  const found = items.flatMap((item): Cover[] => {
    const kind = furnitureKind(item), high = kind && COVERS[kind];
    return high === undefined ? [] : [{ item, low: furnitureHeights(item)[0], high, plugged: PLUGGED.has(kind) }];
  });
  COVERING.set(items, found);
  return found;
}
/** The furniture that nobody can reach a plate behind. */
export function hiddenBy(plan: Plan, plate: Plate): Item | undefined {
  const spot = plateSpot(plan, plate), { width, height } = plateFace(plate), socket = hasSocket(plate);
  return covering(plan.items).find(({ item, low, high, plugged }) => plate.height - height / 2 < high && plate.height + height / 2 > low && !(plugged && socket) && inFront(spot, width / 2 - 1, item))?.item;
}

/** Another plate in the same place. */
export function crowdedBy(plan: Plan, plate: Plate): Plate | undefined {
  const spot = plateSpot(plan, plate), { width, height } = plateFace(plate);
  return plan.plates?.find(other => {
    if (other.id === plate.id) return false;
    const its = plateSpot(plan, other), size = plateFace(other), wide = (width + size.width) / 2 + 20;
    return its.nx === spot.nx && its.ny === spot.ny && Math.abs(its.x - spot.x) < (spot.horizontal ? wide : 1) && Math.abs(its.y - spot.y) < (spot.horizontal ? 1 : wide) && Math.abs(other.height - plate.height) < (height + size.height) / 2 + 20;
  });
}

/** The nearest place for a plate on free wall that nothing stands in front of: on its own wall first, then on the others of its room. */
export function clearSpot(plan: Plan, view: View, plate: Plate): Plate | undefined {
  const own = hostOf(plan, plate);
  if (!own) return undefined;
  const from = spotOn(own, plate), room = roomAt(view, from), { width, height: tall } = plateFace(plate);
  const places = plan.walls.flatMap(wall => (["negative", "positive"] as const).flatMap(side => {
    const run = axis(wall), same = wall === own && side === plate.side;
    return stretchesOn(plan, view, wall, side, { width, height: plate.height, tall }).flatMap(({ from: low, to: high }) => {
      const spots = [low, high];
      for (let along = Math.ceil(low / 50) * 50; along < high; along += 50) spots.push(along);
      return spots.map(along => {
        const offset = (Math.round(along) - run.start) * run.sign, spot = spotOn(wall, { side, offset });
        return { next: { ...plate, host: wall.id, side, offset }, spot, far: Math.hypot(spot.x - from.x, spot.y - from.y) + (same ? 0 : 100_000) };
      });
    });
  })).sort((a, b) => a.far - b.far);
  return places.find(({ next, spot }) => {
    const there = roomAt(view, spot);
    return there && (!room || there === room) && plateFits(plan, view, next) && !hiddenBy(plan, next) && !crowdedBy(plan, next);
  })?.next;
}

/** How far a cable reaches from the side of a machine. */
const CABLE_MM = 700;
/** The cooktop and oven in a counter, along its width from its middle. The rest of the counter has other uses. */
function cooks(item: Item): Box {
  const { rotation, footprint: [x, y, w, d] } = furnitureForm(item), wide = Math.min(760, w), off = w < 700 ? 0 : -w * 0.103, turn = rotation / 90;
  const [cx, cy] = [x + w / 2, y + d / 2], [ax, ay] = ([[1, 0], [0, 1], [-1, 0], [0, -1]] as const)[turn as 0 | 1 | 2 | 3], mx = cx + ax * off, my = cy + ay * off;
  return turn % 2 ? [mx - d / 2, my - wide / 2, d, wide] : [mx - wide / 2, my - d / 2, wide, d];
}
/** The part of an item that has the plug. */
export const pluggedPart = (item: Item): Box => furnitureKind(item) === "hob-counter" ? cooks(item) : furnitureBounds(item);

/** Whether a plate can feed a machine: a socket in its room, near enough for its cable. */
export function feeds(plan: Plan, view: View, plate: Plate, item: Item): boolean {
  if (!hasSocket(plate)) return false;
  const kind = furnitureKind(item), spot = plateSpot(plan, plate), [x, y, w, h] = pluggedPart(item), [low, high] = furnitureHeights(item);
  const aside = Math.max(0, x - spot.x, spot.x - x - w) + Math.max(0, y - spot.y, spot.y - y - h), above = Math.max(0, low - plate.height, plate.height - high);
  // What is above a counter is for the kettle, not for the oven in it.
  if (kind === "hob-counter" ? plate.height >= 860 || aside > 100 : aside > CABLE_MM || above > CABLE_MM) return false;
  const outline = roomAt(view, spot)?.outline;
  return !!outline && contains(outline, middleOf(item));
}
const middleOf = (item: Item): Point => { const [x, y, w, h] = furnitureBounds(item); return { x: Math.round(x + w / 2), y: Math.round(y + h / 2) }; };

/** Something about the switches and sockets of a home that needs a look. */
export type PlateProblem =
  /** It is no longer on free wall, because a wall, door or window has changed. */
  | { readonly kind: "off"; readonly plate: Plate }
  | { readonly kind: "hidden"; readonly plate: Plate; readonly item: Item }
  /** A machine without a socket. */
  | { readonly kind: "unfed"; readonly item: Item };
export function plateProblems(plan: Plan, view: View): PlateProblem[] {
  const { plates = [] } = plan;
  // Whoever has placed no switch or socket yet is not told that all of them are missing.
  if (!plates.length) return [];
  const own = plates.flatMap((plate): PlateProblem[] => {
    if (!plateFits(plan, view, plate)) return [{ kind: "off", plate }];
    const item = hiddenBy(plan, plate);
    return item ? [{ kind: "hidden", plate, item }] : [];
  });
  return [...own, ...plan.items.filter(item => PLUGGED.has(furnitureKind(item)) && !plates.some(plate => feeds(plan, view, plate, item))).map((item): PlateProblem => ({ kind: "unfed", item }))];
}

// What the engine asks -----------------------------------------------------------------------------

/** Throws when a plan has a plate that makes no sense. Where it is on its wall can still be wrong, which `plateProblems` tells. */
export function checkPlates(plan: Plan) {
  const { plates, walls, items } = plan;
  if (plates === undefined) return;
  if (!Array.isArray(plates)) throw new Error("Invalid list of plates");
  if (!plates.length) return;
  const hosts = new Map(walls.map(wall => [wall.id, wall])), known = new Set(items.map(({ id }) => id));
  for (const { id, host, side, offset, height, modules, suggested } of plates as readonly Plate[]) {
    const wall = hosts.get(host), wrong = (what: string) => { throw new Error(`Invalid ${what} on plate ${id}`); };
    if (!wall) throw new Error(`Missing wall for plate ${id}`);
    const { min, max } = axis(wall);
    if (side !== "negative" && side !== "positive") wrong("side");
    if (!Number.isSafeInteger(offset) || offset < 0 || offset > max - min) wrong("position");
    if (!Number.isSafeInteger(height) || height < 0 || height > CEILING_MM) wrong("height");
    if (suggested !== undefined && suggested !== true) wrong("mark");
    if (!Array.isArray(modules) || !modules.length || !modules.every(module => module && Object.hasOwn(PLACES, module.kind)) || !rowsOf(modules)) wrong("modules");
    for (const { kind, runs } of modules) {
      if (runs === undefined) continue;
      if (kind !== "switch" && kind !== "fan" || !Array.isArray(runs) || !runs.length || new Set(runs).size !== runs.length || !runs.every(item => known.has(item))) wrong("switch");
    }
  }
}

/** Switches this near to the side of a door are the ones for whoever comes in by it. */
const BESIDE_MM = 700, REACHABLE_MM = 1000;
/** The sides of a door or passage along its wall, in plan coordinates. */
const jambs = (wall: Wall, { offset, width }: Opening) => { const { start, sign } = axis(wall); return [start + sign * offset, start + sign * (offset + width)] as const; };
/** Which side of which door a switchboard is at. */
function doorOf(plan: Plan, wall: Wall, plate: Plate, along: number) {
  if (plate.height < REACHABLE_MM || !plate.modules.some(({ kind }) => kind === "switch" || kind === "fan")) return undefined;
  return plan.openings.filter(({ host, kind }) => host === wall.id && kind !== "window").flatMap(opening => jambs(wall, opening).map((at, jamb) => ({ id: opening.id, jamb: jamb as 0 | 1, at, far: Math.abs(at - along) }))).filter(({ far }) => far <= BESIDE_MM).sort((a, b) => a.far - b.far)[0];
}

/**
 * What an edit of walls, doors and furniture does to the plates. Switches beside a door go where the door goes. All others
 * stay where they are in the home while their wall grows or shrinks at its start. Plates go with a deleted wall, and a
 * switch forgets a deleted lamp.
 */
export function keepPlates(before: Plan, after: Plan): Plan {
  const { plates } = after;
  if (!plates || before.walls === after.walls && before.openings === after.openings && before.items === after.items && plates.length) return after;
  const hosts = new Map(after.walls.map(wall => [wall.id, wall])), hosted = new Map(before.walls.map(wall => [wall.id, wall])), old = new Set(before.plates), items = new Set(after.items.map(({ id }) => id)), had = new Set(before.items.map(({ id }) => id));
  const kept = plates.flatMap((plate): Plate[] => {
    const wall = hosts.get(plate.host), earlier = hosted.get(plate.host);
    // An edit that names a wall or lamp that never was there is a mistake, which the check afterwards tells.
    if (!wall) return earlier ? [] : [plate];
    let next = plate;
    if (earlier && (earlier !== wall || before.openings !== after.openings) && old.has(plate)) {
      const from = axis(earlier), to = axis(wall), was = from.start + from.sign * plate.offset, door = doorOf(before, earlier, plate, was), moved = door && after.openings.find(({ id, host }) => id === door.id && host === wall.id);
      const along = moved && door ? was + jambs(wall, moved)[door.jamb] - door.at : was, offset = Math.max(0, Math.min(to.max - to.min, (along - to.start) * to.sign));
      if (from.horizontal === to.horizontal && offset !== plate.offset) next = { ...next, offset };
    }
    if (plate.modules.some(({ runs }) => runs?.some(id => !items.has(id) && had.has(id)))) next = {
      ...next, modules: plate.modules.map(module => {
        const { runs, ...rest } = module, left = runs?.filter(id => items.has(id) || !had.has(id));
        return left?.length === runs?.length ? module : left?.length ? { ...rest, runs: left } : rest;
      }),
    };
    return [next];
  });
  if (kept.length === plates.length && kept.every((plate, i) => plate === plates[i]) && kept.length) return after;
  if (kept.length) return { ...after, plates: kept };
  const { plates: _, ...rest } = after;
  return rest;
}
