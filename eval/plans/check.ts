import { analyze } from "../../packages/plan/engine.ts";
import { DOOR_HEAD_MM, furnitureBounds, furnitureHeights, furnitureKind, liesFlat } from "../../packages/plan/furniture.ts";
import type { Box, FurnitureKind, Item, Opening, Plan, Point, Wall } from "../../packages/plan/model.ts";
import { BODY_MM } from "../../packages/plan/walk.ts";
import type { Brief, RoomKey, Side } from "../../packages/layout/brief.ts";

/**
 * A second opinion on the rules in packages/layout/README.md, written from that page alone. It measures rooms, openings
 * and ways by itself, and asks `analyze` only as one more check.
 */

/** Rounding must never reject a plan, so a length may miss its rule by 1 mm and an area by 0.01 m². */
export const SLACK = { length: 1, area: 10_000 } as const;
/** The squares in which walking is checked. A gap of 450 mm always counts as open and one below 435 mm never does. */
const STEP = 10;
/** Half a body, less the most that the middle of a square can lie beside the true way. */
const RADIUS = BODY_MM.width / 2 - STEP * Math.SQRT1_2;
/** The middle of a body that stands in front of something is at most this far from it. */
const IN_FRONT = 600;
/** A chair belongs to a table up to this distance. */
const AT_TABLE = 500;

const M2 = 1_000_000;
const HALL = 1000;
const SIZES: Readonly<Record<Exclude<RoomKey, "hall">, readonly [area: number, square: number]>> = {
  living: [20 * M2, 3600], kitchen: [8 * M2, 2400], bath: [4.5 * M2, 1800],
  "bedroom-1": [10 * M2, 2800], "bedroom-2": [10 * M2, 2800], "bedroom-3": [10 * M2, 2800],
};
const OPEN_LIVING = 28 * M2;

/** The smallest floor area that a brief asks for, or that the rules do. */
export function smallest(brief: Brief, room: Exclude<RoomKey, "hall">) {
  const own = room === "living" && brief.kitchen === "open" ? OPEN_LIVING : SIZES[room][0];
  return Math.max(own, brief.areas?.[room]?.min ?? 0);
}
/** The rooms a home must have. */
export const needed = (brief: Brief): Exclude<RoomKey, "hall">[] => [
  "living", ...(brief.kitchen === "separate" ? ["kitchen"] as const : []), "bath", "bedroom-1", "bedroom-2",
  ...(brief.bedrooms === 3 ? ["bedroom-3"] as const : []),
];

interface Run { readonly flat: boolean; readonly at: number; readonly min: number; readonly max: number; readonly half: number; readonly sign: number; readonly start: number }
function runOf({ start, end, thickness }: Wall): Run {
  const flat = start.y === end.y, a = flat ? start.x : start.y, b = flat ? end.x : end.y;
  return { flat, at: flat ? start.y : start.x, min: Math.min(a, b), max: Math.max(a, b), half: thickness / 2, sign: b < a ? -1 : 1, start: a };
}
const boxOf = ({ flat, at, half }: Run, lo: number, hi: number): Box => flat ? [lo, at - half, hi - lo, 2 * half] : [at - half, lo, 2 * half, hi - lo];
/** A wall reaches to the far face of a wall that it ends at, so that corners are filled. */
function reach(run: Run, runs: readonly Run[]): readonly [number, number] {
  const beyond = (end: number) => Math.max(0, ...runs.filter(other => other.flat !== run.flat && other.at === end && other.min <= run.at && run.at <= other.max).map(other => other.half));
  return [run.min - beyond(run.min), run.max + beyond(run.max)];
}
/** How far two boxes reach into each other. */
const depth = (a: Box, b: Box) => Math.min(a[0] + a[2] - b[0], b[0] + b[2] - a[0], a[1] + a[3] - b[1], b[1] + b[3] - a[1]);
const meet = (a: Box, b: Box) => depth(a, b) > SLACK.length;
const gap = (a: Box, b: Box) => Math.hypot(Math.max(0, a[0] - b[0] - b[2], b[0] - a[0] - a[2]), Math.max(0, a[1] - b[1] - b[3], b[1] - a[1] - a[3]));

export interface Space {
  readonly areas: ReadonlyMap<string, number>;
  /** The room at a point: its ID, `""` outside, and nothing in a wall or an enclosure without a room. */
  at(p: Point): string | undefined;
  /** The middle of a room's floor. */
  readonly middles: ReadonlyMap<string, Point>;
}
/** The enclosures between the walls, measured on the lines of all wall faces. */
function enclosures(solids: readonly Box[], plan: Plan, width: number, depthMm: number) {
  const lines = (k: 0 | 1, far: number) => [...new Set([-1000, 0, far, far + 1000, ...solids.flatMap(box => [box[k], box[k] + box[k + 2 as 2 | 3]])])].sort((a, b) => a - b);
  const xs = lines(0, width), ys = lines(1, depthMm), wide = xs.length - 1, high = ys.length - 1;
  /** -1 is wall, 0 outside, and every enclosure has a number. */
  const cells = new Int32Array(wide * high).fill(-2);
  const x = (i: number) => xs[i] as number, y = (j: number) => ys[j] as number;
  const find = (values: readonly number[], value: number) => { let i = 0; while (i < values.length - 2 && (values[i + 1] as number) <= value) i++; return i; };
  for (const [left, top, w, h] of solids)
    for (let j = ys.indexOf(top); y(j) < top + h; j++) for (let i = xs.indexOf(left); x(i) < left + w; i++) cells[j * wide + i] = -1;
  let count = 0;
  for (let first = 0; first < cells.length; first++) {
    if (cells[first] !== -2) continue;
    const id = count++, queue = [first];
    cells[first] = id;
    for (const cell of queue) {
      const i = cell % wide;
      for (const next of [i ? cell - 1 : -1, i < wide - 1 ? cell + 1 : -1, cell - wide, cell + wide]) if (cells[next] === -2) { cells[next] = id; queue.push(next); }
    }
  }
  const at = (p: Point) => cells[find(ys, p.y) * wide + find(xs, p.x)] as number;
  const each = (use: (id: number, box: Box) => void) => cells.forEach((id, cell) => { const i = cell % wide, j = (cell - i) / wide; use(id, [x(i), y(j), x(i + 1) - x(i), y(j + 1) - y(j)]); });
  const covers = (id: number, [left, top, w, h]: Box) => {
    if (left < x(0) || top < y(0)) return false;
    for (let j = find(ys, top); j < high && y(j) < top + h; j++) for (let i = find(xs, left); i < wide && x(i) < left + w; i++) if (cells[j * wide + i] !== id) return false;
    return true;
  };
  /** The number at the middle of each square of a raster, plus one, so that the wall has 0. */
  const numbers = (columns: number, rows: number, step: number) => {
    const raster = new Uint8Array(columns * rows), first = (value: number, most: number) => Math.min(most, Math.max(0, Math.ceil(value / step - 0.5)));
    each((id, [left, top, w, h]) => {
      const from = first(left, columns), to = first(left + w, columns);
      for (let j = first(top, rows), end = first(top + h, rows); j < end; j++) raster.fill(id + 1, j * columns + from, j * columns + to);
    });
    return raster;
  };
  return { xs, ys, count, at, each, covers, numbers, rooms: new Map(plan.rooms.map(room => [room.id, at(room.anchor)])) };
}
type Enclosures = ReturnType<typeof enclosures>;

/** Whether a square fits somewhere. If one does, one also fits with its top left on two of the lines. */
const fits = ({ xs, ys, covers }: Enclosures, id: number, side: number) => ys.some(top => xs.some(left => covers(id, [left, top, side, side])));

/**
 * Whether a square can be pushed through the whole enclosure and touches every part of it. Its possible places are
 * points and stretches between the lines where something changes, and neighbours among them are joined.
 */
function neverNarrower({ xs, ys, each, covers }: Enclosures, id: number, side: number) {
  const stops = (values: readonly number[]) => {
    const all = [...new Set(values.flatMap(value => [value, value - side]))].sort((a, b) => a - b);
    return all.flatMap((value, i): (readonly [number, number])[] => i + 1 < all.length ? [[value, value], [value, all[i + 1] as number]] : [[value, value]]);
  };
  const across = stops(xs), down = stops(ys), wide = across.length;
  const open = down.flatMap(([a, b]) => across.map(([c, d]) => covers(id, [(c + d) / 2, (a + b) / 2, side, side])));
  const first = open.indexOf(true);
  if (first < 0) return false;
  const queue = [first], touched: Box[] = [];
  open[first] = false;
  for (const cell of queue) {
    const i = cell % wide, [left, right] = across[i] as readonly [number, number], [top, bottom] = down[(cell - i) / wide] as readonly [number, number];
    touched.push([left, top, right - left + side, bottom - top + side]);
    for (const next of [i ? cell - 1 : -1, i < wide - 1 ? cell + 1 : -1, cell - wide, cell + wide]) if (open[next]) { open[next] = false; queue.push(next); }
  }
  if (open.includes(true)) return false;
  // Every part of the floor is touched if no piece of it is left, up to the rounding.
  let left = 0;
  each((cell, box) => {
    if (cell !== id) return;
    let rest: Box[] = [box];
    for (const by of touched) rest = rest.flatMap(piece => without(piece, by));
    left += rest.reduce((sum, [, , w, h]) => sum + (w > SLACK.length && h > SLACK.length ? w * h : 0), 0);
  });
  return left === 0;
}
/** What is left of a box without another. */
function without([x, y, w, h]: Box, [u, v, s, t]: Box): Box[] {
  const left = Math.max(x, u), right = Math.min(x + w, u + s), top = Math.max(y, v), bottom = Math.min(y + h, v + t);
  if (left >= right || top >= bottom) return [[x, y, w, h]];
  return ([[x, y, w, top - y], [x, bottom, w, y + h - bottom], [x, top, left - x, bottom - top], [right, top, x + w - right, bottom - top]] as Box[]).filter(([, , a, b]) => a > 0 && b > 0);
}

interface Hole { readonly opening: Opening; readonly run: Run; readonly lo: number; readonly hi: number; readonly box: Box; readonly sides: readonly [string | undefined, string | undefined]; readonly side?: Side }

/** The quarter circle of a door and its open leaf. Without a hinge or swing it is drawn as older plans were. */
function swingOf({ opening, run, lo, hi }: Hole) {
  const low = (opening.hinge ?? "min") === "min", positive = (opening.swing ?? (run.flat ? "negative" : "positive")) === "positive";
  const along = low ? lo : hi, face = run.at + (positive ? run.half : -run.half), size = hi - lo;
  const pivot: Point = run.flat ? { x: along, y: face } : { x: face, y: along };
  const box = (from: number, length: number): Box => run.flat ? [from, positive ? face : face - size, length, size] : [positive ? face : face - size, from, size, length];
  return { pivot, size, quarter: box(low ? lo : hi - size, size), leaf: box(along - 17, 34) };
}
/** Whether a box reaches into a quarter circle. */
function sweeps({ pivot, size, quarter }: ReturnType<typeof swingOf>, box: Box) {
  if (!meet(quarter, box)) return false;
  const left = Math.max(quarter[0], box[0]), right = Math.min(quarter[0] + quarter[2], box[0] + box[2]), top = Math.max(quarter[1], box[1]), bottom = Math.min(quarter[1] + quarter[3], box[1] + box[3]);
  return Math.hypot(Math.max(left - pivot.x, pivot.x - right, 0), Math.max(top - pivot.y, pivot.y - bottom, 0)) < size - SLACK.length;
}

const TOPS: ReadonlySet<FurnitureKind | undefined> = new Set(["dining-table", "island", "desk"]);
const SEATS: ReadonlySet<FurnitureKind | undefined> = new Set(["dining-chair", "bar-stool", "office-chair"]);
/** The same allowances as in packages/plan/furniture.ts: rugs, seats under a top, and what hangs above something low. */
function clash(a: Item, b: Item) {
  const [low, high] = furnitureHeights(a), [from, to] = furnitureHeights(b), first = furnitureKind(a), second = furnitureKind(b);
  return !liesFlat(a) && !liesFlat(b) && low < to && from < high && !(TOPS.has(first) && SEATS.has(second) || SEATS.has(first) && TOPS.has(second)) &&
    meet(furnitureBounds(a), furnitureBounds(b));
}

/** Everywhere that a person gets to from the front door. A private room ends the way. */
function walk(brief: Brief, solid: readonly Box[], start: Box, spaces: Enclosures) {
  const wide = Math.ceil(brief.width / STEP), high = Math.ceil(brief.depth / STEP), reached = new Uint8Array(wide * high), closed = new Uint8Array(wide * high);
  for (const [x, y, w, h] of solid) {
    const from = Math.max(0, Math.floor((y - RADIUS) / STEP)), to = Math.min(high - 1, Math.ceil((y + h + RADIUS) / STEP));
    for (let j = from; j <= to; j++) {
      const at = (j + 0.5) * STEP, off = Math.max(y - at, at - y - h, 0);
      if (off >= RADIUS) continue;
      const reach = Math.sqrt(RADIUS * RADIUS - off * off);
      const first = Math.max(0, Math.floor((x - reach) / STEP - 0.5) + 1), last = Math.min(wide, Math.ceil((x + w + reach) / STEP - 0.5));
      if (last > first) closed.fill(1, j * wide + first, j * wide + last);
    }
  }
  const number = spaces.numbers(wide, high, STEP), shared = new Uint8Array(spaces.count + 1), stood = new Uint8Array(spaces.count + 1);
  // Everything is counted from -1, the wall, where only the doorways are free.
  for (const id of [-1, spaces.rooms.get("hall"), spaces.rooms.get("living")]) if (id !== undefined && id !== 0) shared[id + 1] = 1;
  /** Private rooms are entered last, each on its own, so that no way leads through one. */
  const waiting = new Map<number, number[]>(), queue = new Int32Array(wide * high);
  let length = 0;
  const spread = (from: number, inside: number | undefined) => {
    const step = (next: number) => {
      if (closed[next] || reached[next]) return;
      const here = number[next] as number;
      if (inside === undefined ? shared[here] : here === inside) { reached[next] = 1; queue[length++] = next; }
      else if (inside === undefined && here > 1) { const list = waiting.get(here); if (list) list.push(next); else waiting.set(here, [next]); }
    };
    // The queue grows while it is read.
    for (let k = from; k < length; k++) {
      const cell = queue[k] as number, i = cell % wide;
      stood[number[cell] as number] = 1;
      if (i > 0) step(cell - 1);
      if (i < wide - 1) step(cell + 1);
      if (cell >= wide) step(cell - wide);
      if (cell < closed.length - wide) step(cell + wide);
    }
  };
  for (let j = Math.floor(start[1] / STEP); j < Math.min(high, (start[1] + start[3]) / STEP); j++)
    for (let i = Math.floor(start[0] / STEP); i < Math.min(wide, (start[0] + start[2]) / STEP); i++) if (!closed[j * wide + i]) { reached[j * wide + i] = 1; queue[length++] = j * wide + i; }
  const begun = length > 0;
  spread(0, undefined);
  for (const [name, cells] of waiting) {
    const from = length;
    for (const cell of cells) if (!reached[cell]) { reached[cell] = 1; queue[length++] = cell; }
    spread(from, name);
  }
  return { begun, stood: (room: string) => stood[(spaces.rooms.get(room) ?? 0) + 1] === 1, at: ({ x, y }: Point) => reached[Math.floor(y / STEP) * wide + Math.floor(x / STEP)] === 1 };
}

/** The directions in which someone may stand at a piece: south, west, north and east of it. */
const WAYS = [{ x: 0, y: 1 }, { x: -1, y: 0 }, { x: 0, y: -1 }, { x: 1, y: 0 }] as const;
/** Pieces that are used from the front alone. A bed, sofa, table, chair, shower or bathtub is fine from any side. */
const FACING: ReadonlySet<FurnitureKind | undefined> = new Set(["wardrobe", "sink-counter", "hob-counter", "fridge", "toilet", "vanity"]);
/** The number of the way in front of a piece. Unturned, a washbasin has its back in the east and the others have theirs in the north. */
const frontOf = (item: Item) => ((item.rotation ?? 0) / 90 + (furnitureKind(item) === "vanity" ? 1 : 0)) % 4;

/** Whether a box stands between a point and the piece that lies `off` behind it. */
const between = (p: Point, way: Point, off: number, [x, y, w, h]: Box) => way.x ? p.y > y && p.y < y + h && Math.min(p.x, p.x - way.x * off) < x + w && Math.max(p.x, p.x - way.x * off) > x :
  p.x > x && p.x < x + w && Math.min(p.y, p.y - way.y * off) < y + h && Math.max(p.y, p.y - way.y * off) > y;

const square = (mm2: number) => `${(mm2 / M2).toFixed(2)} m²`;
const NAMES: readonly string[] = ["living", "kitchen", "bath", "bedroom-1", "bedroom-2", "bedroom-3", "hall"];

/** Walls, rooms and openings of a plan as this file measures them. */
function survey(brief: Pick<Brief, "width" | "depth">, plan: Plan) {
  const { width, depth: deep } = brief, runs = plan.walls.map(runOf), solids = runs.map(run => boxOf(run, ...reach(run, runs)));
  const spaces = enclosures(solids, plan, width, deep), names = new Map<number, string>();
  for (const [id, number] of spaces.rooms) if (number > 0 && !names.has(number)) names.set(number, id);
  const at = (p: Point) => { const id = spaces.at(p); return id === 0 ? "" : names.get(id); };
  const areas = new Map<string, number>(), sums = new Map<string, Point>();
  spaces.each((id, [x, y, w, h]) => {
    const name = names.get(id);
    if (!name) return;
    const sum = sums.get(name) ?? { x: 0, y: 0 };
    areas.set(name, (areas.get(name) ?? 0) + w * h);
    sums.set(name, { x: sum.x + (x + w / 2) * w * h, y: sum.y + (y + h / 2) * w * h });
  });
  const middles = new Map([...sums].map(([name, { x, y }]) => [name, { x: x / (areas.get(name) as number), y: y / (areas.get(name) as number) }]));
  const holes = plan.openings.flatMap((opening): Hole[] => {
    const run = runs[plan.walls.findIndex(wall => wall.id === opening.host)];
    if (!run) return [];
    const a = run.start + run.sign * opening.offset, b = a + run.sign * opening.width, lo = Math.min(a, b), hi = Math.max(a, b), mid = (lo + hi) / 2;
    const beside = (by: number) => at(run.flat ? { x: mid, y: run.at + by } : { x: run.at + by, y: mid });
    const sides = [beside(-run.half - 1), beside(run.half + 1)] as const;
    const side: Side | undefined = sides[0] === "" ? run.flat ? "north" : "west" : sides[1] === "" ? run.flat ? "south" : "east" : undefined;
    return [{ opening, run, lo, hi, box: boxOf(run, lo, hi), sides, ...(side ? { side } : {}) }];
  });
  return { runs, solids, spaces, at, areas, middles, holes };
}

/** Which rooms a door or passage joins, and where the rooms lie. For telling two options apart. */
export function outline(brief: Pick<Brief, "width" | "depth">, plan: Plan) {
  const { areas, middles, holes } = survey(brief, plan);
  return { areas, middles, joins: holes.flatMap(({ opening, sides: [a, b] }) => opening.kind !== "window" && a !== undefined && b !== undefined ? [[a, b] as const] : []) };
}

/** Every rule that a plan breaks, each as `rule: what is wrong`. An empty list means a valid option. */
export function verify(brief: Brief, plan: Plan): string[] {
  const wrong: string[] = [], say = (rule: string, text: string) => { wrong.push(`${rule}: ${text}`); };
  try { analyze(plan); } catch (error) { say("analyze", error instanceof Error ? error.message : String(error)); }
  if (plan.walls.some(({ start, end }) => (start.x === end.x) === (start.y === end.y))) { say("walls", "a wall is not straight along one axis"); return wrong; }
  const { width, depth: deep } = brief, { runs, solids, spaces, at, areas, holes } = survey(brief, plan);

  // Walls
  runs.forEach((run, i) => {
    const far = run.flat ? deep : width, outside = run.at <= 100 || run.at >= far - 100, wanted = outside ? 100 : 50;
    if (run.half !== wanted) say("walls", `${plan.walls[i]?.id} is ${2 * run.half} mm thick instead of ${2 * wanted}`);
  });
  if (solids.some(([x, y, w, h]) => x < 0 || y < 0 || x + w > width || y + h > deep)) say("walls", `the home is larger than ${width} by ${deep} mm`);
  let leaks = false;
  spaces.each((id, [x, y]) => { if (id === 0 && x >= 0 && y >= 0 && x < width && y < deep) leaks = true; });
  if (leaks) say("walls", `the outside walls do not close a rectangle of ${width} by ${deep} mm`);

  // Rooms
  const wanted = needed(brief), allowed = new Set<string>([...wanted, "hall"]);
  for (const { id } of plan.rooms) if (!allowed.has(id)) say("rooms", NAMES.includes(id) ? `the brief has no ${id}` : `${id} is no room of a suggested home`);
  for (const id of wanted) if (!plan.rooms.some(room => room.id === id)) say("rooms", `there is no ${id}`);
  const taken = new Set<number>();
  for (const [id, number] of spaces.rooms) {
    if (number <= 0) say("rooms", `${id} lies in no enclosure`);
    else if (taken.has(number)) say("rooms", `${id} shares its enclosure with another room`);
    taken.add(number);
  }
  for (let number = 1; number < spaces.count; number++) if (!taken.has(number)) say("rooms", "an enclosed space has no name");
  for (const id of wanted) {
    const area = areas.get(id), number = spaces.rooms.get(id), least = smallest(brief, id), side = SIZES[id][1];
    if (area === undefined || number === undefined) continue;
    if (area < least - SLACK.area) say("area", `${id} has ${square(area)} and needs ${square(least)}`);
    if (!fits(spaces, number, side - SLACK.length)) say("clear", `${id} has no clear ${side} by ${side} mm`);
  }
  const main = areas.get("bedroom-1");
  for (const id of ["bedroom-2", "bedroom-3"]) if (main !== undefined && (areas.get(id) ?? 0) > main + SLACK.area) say("main bedroom", `${id} is larger than bedroom-1`);
  const hall = spaces.rooms.get("hall");
  if (hall !== undefined && hall > 0 && !neverNarrower(spaces, hall, HALL - SLACK.length)) say("hall", `the hall is narrower than ${HALL} mm somewhere`);

  // Openings
  for (const { opening, run, lo, hi, sides, side } of holes) {
    const { id, kind } = opening, size = hi - lo, front = kind !== "window" && side !== undefined;
    if (kind !== "window" && size < (front ? 900 : 800) - SLACK.length) say("door width", `${id} is ${size} mm wide and needs ${front ? 900 : 800}`);
    if (kind === "window" && side && brief.neighbours?.includes(side)) say("neighbour", `${id} looks at the neighbour in the ${side}`);
    if (sides[0] === "" && sides[1] === "") say("openings", `${id} joins nothing`);
    for (const other of runs) {
      if (other.flat === run.flat || other.at < run.min - run.half || other.at > run.max + run.half || other.max < run.at - run.half || other.min > run.at + run.half) continue;
      if (Math.max(other.at - other.half - hi, lo - other.at - other.half) < 100 - SLACK.length) say("corner", `${id} is less than 100 mm from a corner or a wall that meets its own`);
    }
    if (holes.some(other => other.opening.id < id && other.run.flat === run.flat && other.run.at === run.at && Math.min(hi, other.hi) - Math.max(lo, other.lo) > SLACK.length)) say("openings", `${id} overlaps another opening`);
  }
  for (const id of ["living", "bedroom-1", "bedroom-2", "bedroom-3"] as const) {
    if (!areas.has(id)) continue;
    const glass = holes.filter(({ opening, sides, side }) => opening.kind === "window" && side && !brief.neighbours?.includes(side) && sides.includes(id)).reduce((sum, { lo, hi }) => sum + hi - lo, 0);
    if (glass < 1200 - SLACK.length) say("window", `${id} has ${glass} mm of window and needs 1200`);
  }

  // Ways
  const ways = holes.filter(({ opening }) => opening.kind !== "window"), outer = ways.filter(({ side }) => side !== undefined), front = outer[0];
  const inner = (hole: Hole) => hole.sides.find(name => name !== "");
  if (outer.length !== 1 || !front) say("front door", `there are ${outer.length} doors to the outside instead of one`);
  else {
    if (front.opening.kind !== "door") say("front door", "the way in is a passage and no door");
    if (front.side !== brief.entry) say("front door", `it is in the ${front.side} and not in the ${brief.entry}`);
    if (!["hall", "living"].includes(inner(front) ?? "")) say("front door", `it leads into ${inner(front) ?? "nothing"}`);
  }
  const shared = (name: string | undefined) => name === "hall" || name === "living";
  for (const id of wanted) {
    if (id === "living" || !areas.has(id)) continue;
    if (!ways.some(({ sides: [a, b] }) => a === id && shared(b) || b === id && shared(a))) say("ways", `${id} does not open from the hall or the living room`);
  }
  if (front) {
    const known = new Set([inner(front)]);
    for (const name of known) if (shared(name)) for (const { sides: [a, b] } of ways) for (const [from, to] of [[a, b], [b, a]]) if (from === name && to) known.add(to);
    for (const name of areas.keys()) if (!known.has(name)) say("ways", `${name} is only reached through a private room, or not at all`);
  }

  // Furniture
  const boxes = new Map(plan.items.map(item => [item, furnitureBounds(item)])), box = (item: Item) => boxes.get(item) as Box;
  const swings = holes.filter(({ opening }) => opening.kind === "door").map(hole => ({ id: hole.opening.id, ...swingOf(hole) }));
  // A window is still wall for what stands on the floor. Doors and passages are gaps.
  const masonry = runs.flatMap((run, i) => {
    let parts = [solids[i] as Box];
    for (const hole of ways) if (hole.run === run) parts = parts.flatMap(part => without(part, hole.box));
    return parts;
  });
  plan.items.forEach((item, i) => {
    if (liesFlat(item)) return;
    if (masonry.some(wall => meet(wall, box(item)))) say("overlap", `${item.id} (${item.kind}) stands in a wall`);
    for (const other of plan.items.slice(i + 1)) if (clash(item, other)) say("overlap", `${item.id} (${item.kind}) and ${other.id} (${other.kind}) overlap`);
    if (furnitureHeights(item)[0] < DOOR_HEAD_MM) for (const swing of swings) if (sweeps(swing, box(item))) say("swing", `${item.id} (${item.kind}) is in the way of ${swing.id}`);
  });
  const roomOf = (item: Item) => { const [x, y, w, h] = box(item); return at({ x: x + w / 2, y: y + h / 2 }); };
  const inRoom = (room: string, ...kinds: FurnitureKind[]) => plan.items.filter(item => kinds.includes(furnitureKind(item) as FurnitureKind) && roomOf(item) === room);
  const need = (room: string, text: string, found: readonly Item[], count = 1) => {
    if (found.length < count) say("furniture", `${room} has no ${text}`);
    // More than one may do, such as two sofas. Then the rule holds if any of them can be used.
    if (found.length >= count) choices.push({ room, text, found, count });
  };
  const choices: { room: string; text: string; found: readonly Item[]; count: number }[] = [];
  const cooking = brief.kitchen === "open" ? "living" : "kitchen";
  if (areas.has("living")) {
    need("living", "sofa", inRoom("living", "sofa"));
    const chairs = inRoom("living", "dining-chair"), tables = inRoom("living", "dining-table");
    const seats = (table: Item) => chairs.filter(chair => gap(box(chair), box(table)) <= AT_TABLE);
    const table = [...tables].sort((a, b) => seats(b).length - seats(a).length)[0];
    if (!table) say("furniture", "living has no dining table");
    else need("living", "dining table with four chairs", seats(table), 4);
  }
  if (areas.has(cooking)) {
    need(cooking, "sink", inRoom(cooking, "sink-counter"));
    need(cooking, "hob", inRoom(cooking, "hob-counter"));
    need(cooking, "fridge", inRoom(cooking, "fridge"));
  }
  if (areas.has("bath")) {
    need("bath", "toilet", inRoom("bath", "toilet"));
    need("bath", "washbasin", inRoom("bath", "vanity"));
    need("bath", "shower or bathtub", inRoom("bath", "shower", "bathtub"));
  }
  for (const id of ["bedroom-1", "bedroom-2", "bedroom-3"] as const) {
    if (!areas.has(id)) continue;
    const least = id === "bedroom-1" ? 1400 : 900;
    need(id, `bed of ${least} by 2000 mm`, inRoom(id, "bed").filter(({ footprint: [, , w, h] }) => Math.min(w, h) >= least - SLACK.length && Math.max(w, h) >= 2000 - SLACK.length));
    need(id, "wardrobe", inRoom(id, "wardrobe"));
  }

  // On foot
  if (!front) return wrong;
  const standing = plan.items.filter(item => !liesFlat(item) && furnitureHeights(item)[0] < BODY_MM.head);
  const person = walk(brief, [...masonry, ...swings.map(({ leaf }) => leaf), ...standing.map(box)], front.box, spaces);
  if (!person.begun) { say("walk", "the front door is blocked"); return wrong; }
  for (const id of areas.keys()) if (!person.stood(id)) say("walk", `nobody gets into ${id}`);
  /** Whether someone can stand at a side of a piece, with nothing between the two. */
  const standsAt = (item: Item) => {
    const own = box(item), [x, y, w, h] = own, room = roomOf(item), front = frontOf(item);
    const others = standing.filter(other => other !== item).map(box);
    return WAYS.some((way, k) => {
      if (FACING.has(furnitureKind(item)) && k !== front) return false;
      const length = way.x ? h : w;
      for (let along = STEP / 2; along < length; along += STEP) for (let off = BODY_MM.width / 2 - STEP; off <= IN_FRONT; off += STEP) {
        const p = way.x ? { x: way.x > 0 ? x + w + off : x - off, y: y + along } : { x: x + along, y: way.y > 0 ? y + h + off : y - off };
        if (person.at(p) && at(p) === room && !others.some(other => between(p, way, off, other))) return true;
      }
      return false;
    });
  };
  for (const { room, text, found, count } of choices) if (person.stood(room) && found.filter(standsAt).length < count) say("walk", `nobody gets to the ${text} in ${room}`);
  return wrong;
}
