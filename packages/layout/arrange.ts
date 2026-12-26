import type { Box } from "../plan/model.ts";
import { type Brief, type RoomKey, SIDES } from "./brief.ts";
import { isBedroom, isPublic, leastArea, M2, OUTER, INNER, ownLeast, roomsOf, SQUARE } from "./rules.ts";

/**
 * The first half of the search: how the rooms lie, without doors or furniture. A home is a tree of rows and columns. Each
 * family below is one way to build such a tree, and the sizes follow from the smallest and the wished areas.
 *
 * A cell is a room with half an inner wall around it. That way cells fill their frame without gaps, and every clear size
 * is 100 mm less than its cell.
 */
export interface Cell { readonly room: RoomKey; readonly box: Box; readonly arm: boolean }
export interface Sketch { readonly family: string; /** The family with the way into each room, for telling ideas apart early. */ readonly kind: string; readonly cells: readonly Cell[]; readonly score: number }

/** A room with its smallest area and clear side, the area to aim for, and its part of what is left. */
interface Leaf { readonly room: RoomKey; readonly arm: boolean; readonly least: number; readonly side: number; readonly target: number; readonly share: number; readonly kids?: undefined }
interface Split { readonly row: boolean; readonly kids: readonly Node[]; /** Whether all kids are rooms. */ readonly flat: boolean }
type Node = Leaf | Split;

const split = (row: boolean, kids: readonly Node[]): Node => kids.length === 1 ? kids[0] as Node : { row, kids, flat: kids.every(kid => !kid.kids) };
const row = (...kids: Node[]) => split(true, kids), col = (...kids: Node[]) => split(false, kids);

/** Half an inner wall inside the clear floor, seen from the outside faces. */
export const FRAME = OUTER - INNER / 2;
/** A door of 800 mm, its distance from two corners, and the walls. */
const DOORWAY = 1100, ENTRANCE = 1200;
const HALL_WIDTH = 1300;

/** What a household feels at home with, in m², and how the rooms share what is left. */
const COMFORT: Readonly<Record<RoomKey, readonly [area: number, most: number, share: number]>> = {
  living: [30, 1000, 3], kitchen: [11, 26, 0.6], bath: [6, 9, 0.12], "bedroom-1": [15, 36, 1.2], "bedroom-2": [12, 27, 0.8], "bedroom-3": [11.5, 25, 0.8], hall: [0, 0, 0],
};

/** The areas to aim for in this home. Wishes stay as they are, and the other rooms grow and shrink together. */
export function targetsOf(brief: Brief): ReadonlyMap<RoomKey, number> {
  const rooms = roomsOf(brief), floor = (brief.width - 2 * OUTER) * (brief.depth - 2 * OUTER) / M2 * 0.9;
  const least = new Map(rooms.map(room => [room, leastArea(brief, room) / M2])), wish = (room: RoomKey) => brief.areas?.[room]?.want;
  const comfort = (room: RoomKey) => COMFORT[room][0] + (room === "living" && brief.kitchen === "open" ? 8 : 0);
  const at = (room: RoomKey, by: number) => {
    const wanted = wish(room);
    return Math.max(least.get(room) as number, wanted === undefined ? Math.min(COMFORT[room][1], comfort(room) * by) : wanted / M2);
  };
  let by = 0.5;
  for (let step = 0.5; step > 0.001; step /= 2) while (by < 40 && rooms.reduce((sum, room) => sum + at(room, by + step), 0) <= floor) by += step;
  return new Map(rooms.map(room => [room, at(room, by) * M2]));
}

/** The least length of a node, across or down, when its other length is given. */
function leastLength(node: Node, across: boolean, other: number, longest: number): number {
  if (!node.kids) {
    const clear = other - INNER;
    return clear < node.side ? Infinity : Math.max(node.side, node.least / clear) + INNER;
  }
  const { kids } = node;
  if (node.row === across) {
    let sum = 0;
    for (const kid of kids) { sum += leastLength(kid, across, other, longest); if (sum > longest) return Infinity; }
    return sum;
  }
  if (node.flat) {
    // Rooms on top of each other share one length. Each takes its smallest side or the depth that its area needs.
    let side = 0, area = 0, left = other - kids.length * INNER;
    for (const kid of kids as readonly Leaf[]) { side = Math.max(side, kid.side); area += kid.least; }
    let clear = Math.max(side, area / left), fixed = 0;
    if (left <= 0) return Infinity;
    for (let i = 0; i <= kids.length; i++) {
      area = 0; fixed = 0;
      for (const kid of kids as readonly Leaf[]) if (kid.least / clear <= kid.side) fixed += kid.side; else area += kid.least;
      left = other - kids.length * INNER - fixed;
      if (left < 0 || (area > 0 && left === 0)) return Infinity;
      const next = area ? Math.max(side, area / left) : side;
      if (next <= clear + 0.01) break;
      clear = next;
    }
    return clear + INNER;
  }
  const fits = (length: number) => {
    let sum = 0;
    for (const kid of kids) { sum += leastLength(kid, !across, length, longest); if (sum > other) return false; }
    return true;
  };
  let low = 1000, high = longest;
  if (!fits(high)) return Infinity;
  for (let i = 0; i < 11; i++) { const at = (low + high) / 2; if (fits(at)) high = at; else low = at; }
  return high;
}
/** The length at which a node gets the area it aims for. */
function wishedLength(node: Node, across: boolean, other: number): number {
  if (!node.kids) return node.room === "hall" ? HALL_WIDTH : node.target / Math.max(500, other - INNER) + INNER;
  if (node.row === across) return node.kids.reduce((sum, kid) => sum + wishedLength(kid, across, other), 0);
  // Rooms above each other share the width, so their areas add up over the height that the halls leave.
  let area = 0, height = other;
  const add = (kid: Node) => { if (kid.kids) kid.kids.forEach(add); else if (kid.room === "hall") height -= HALL_WIDTH; else area += kid.target * 1.06; };
  node.kids.forEach(add);
  return area / Math.max(1000, height) + INNER;
}
const shareOf = (node: Node): number => node.kids ? node.kids.reduce((sum, kid) => sum + shareOf(kid), 0) : node.share;

/** Finds the box of every room, or nothing when they do not fit. */
function fit(node: Node, x: number, y: number, w: number, h: number, cells: Cell[]): boolean {
  if (!node.kids) { cells.push({ room: node.room, box: [x, y, w, h], arm: node.arm }); return true; }
  const across = node.row, length = across ? w : h, other = across ? h : w, sizes: number[] = [];
  let spare = length;
  for (const kid of node.kids) { const size = leastLength(kid, across, other, Math.max(w, h)); sizes.push(size); spare -= size; if (spare < -1) return false; }
  const more = node.kids.map((kid, i) => Math.max(0, wishedLength(kid, across, other) - (sizes[i] as number))), wished = more.reduce((sum, each) => sum + each, 0);
  const part = wished > 0 ? Math.min(1, Math.max(0, spare) / wished) : 0;
  spare -= wished * part;
  const shares = node.kids.map(shareOf), all = shares.reduce((sum, each) => sum + each, 0) || 1;
  let at = 0;
  return node.kids.every((kid, i) => {
    const from = Math.round(at / 10) * 10;
    at += (sizes[i] as number) + (more[i] as number) * part + spare * (shares[i] as number) / all;
    const end = i === shares.length - 1 ? length : Math.round(at / 10) * 10;
    return across ? fit(kid, x + from, y, end - from, h, cells) : fit(kid, x, y + from, w, end - from, cells);
  });
}

/** All orders of some rooms. Bedrooms 2 and 3 are the same to the search when nobody asked for a difference. */
function orders(rooms: readonly RoomKey[], alike: boolean): RoomKey[][] {
  if (rooms.length < 2) return [[...rooms]];
  return rooms.flatMap((room, i) => orders(rooms.filter((_, k) => k !== i), false).map(rest => [room, ...rest]))
    .filter(order => !alike || !order.includes("bedroom-3") || order.indexOf("bedroom-2") < order.indexOf("bedroom-3"));
}

interface Plot {
  /** All rooms but the living room, which most families place themselves. */
  readonly rooms: readonly RoomKey[];
  readonly leaf: (room: RoomKey) => Leaf;
  /** The two parts of an L-shaped living room. */
  readonly main: Leaf; readonly arm: Leaf;
  readonly alike: boolean; readonly legs: boolean;
}
/** Every row can also be read from the other end, so a family only lists what a mirror image does not bring. */
type Family = readonly [name: string, trees: (plot: Plot) => Iterable<Node>];

/** All ways to deal some rooms out to a number of ordered groups. */
function* dealt({ rooms, alike }: Plot, groups: number, fits: (sizes: readonly number[]) => boolean, extra: readonly RoomKey[] = []): Generator<RoomKey[][]> {
  const all = [...rooms, ...extra], cuts: number[][] = [];
  const cut = (sizes: number[], left: number) => {
    if (sizes.length === groups - 1) { if (fits([...sizes, left])) cuts.push([...sizes, left]); return; }
    for (let n = 0; n <= left; n++) cut([...sizes, n], left - n);
  };
  cut([], all.length);
  for (const order of orders(all, alike)) for (const sizes of cuts) {
    let at = 0;
    yield sizes.map(size => { const from = at; at += size; return order.slice(from, at); });
  }
}
/** The living room alone, or with the kitchen or the bathroom above or below it. */
function* homes(plot: Plot): Generator<readonly [Node, Plot]> {
  const { leaf } = plot, living = leaf("living");
  yield [living, plot];
  for (const room of ["kitchen", "bath"] as const) if (plot.rooms.includes(room)) {
    const rest = { ...plot, rooms: plot.rooms.filter(each => each !== room) };
    yield [col(leaf(room), living), rest];
    yield [col(living, leaf(room)), rest];
  }
}
/** A row beside a hall, and the same row with a way from the hall to the front door between its rooms. */
function* withLeg(rooms: readonly Leaf[], hall: Leaf | undefined): Generator<Node> {
  yield row(...rooms);
  if (hall) for (let at = 0; at <= rooms.length; at++) yield row(...rooms.slice(0, at), hall, ...rooms.slice(at));
}

const FAMILIES: readonly Family[] = [
  ["central hall", function* (plot) {
    const { leaf, legs } = plot, hall = leaf("hall");
    for (const [top = [], low = []] of dealt(plot, 2, ([a = 0, b = 0]) => a > 0 && b > 0, ["living"])) {
      const above = row(...top.map(leaf));
      for (const under of withLeg(low.map(leaf), legs ? hall : undefined)) yield col(above, hall, under);
    }
  }],
  ["hall along one side", function* (plot) {
    for (const [all = []] of dealt(plot, 1, () => true, ["living"])) yield col(row(...all.map(plot.leaf)), plot.leaf("hall"));
  }],
  ["short hall", function* (plot) {
    const { leaf, legs } = plot, hall = leaf("hall");
    for (const [home, rest] of homes(plot)) for (const [top = [], low = []] of dealt(rest, 2, ([a = 0, b = 0]) => a > 0 && b > 0)) {
      const above = row(...top.map(leaf)), wing = col(hall, row(...low.map(leaf)));
      yield col(above, row(home, wing));
      yield col(above, row(wing, home));
      if (legs && low.length < 3) for (const under of withLeg(low.map(leaf), hall)) if (under.kids?.includes(hall)) yield col(above, row(home, col(hall, under)));
    }
  }],
  ["bedroom wing", function* (plot) {
    const { leaf, legs } = plot, hall = leaf("hall");
    for (const [home, rest] of homes(plot)) for (const [top = [], low = [], end = []] of dealt(rest, 3, ([a = 0, b = 0, c = 0]) => a > 0 && a + b > 1 && c < 3)) {
      if (end.length === 2 && !low.length) continue;
      const last = end.length ? [col(...end.map(leaf))] : [], above = row(...top.map(leaf));
      for (const under of low.length ? withLeg(low.map(leaf), legs && low.length < 3 ? hall : undefined) : [undefined]) {
        const wing = col(above, hall, ...(under ? [under] : []));
        yield row(home, wing, ...last);
        yield row(...last, wing, home);
      }
    }
  }],
  ["hall with a room at its end", function* (plot) {
    const { leaf } = plot;
    for (const [top = [], low = [], end = []] of dealt(plot, 3, ([a = 0, b = 0, c = 0]) => a > 0 && b > 0 && c === 1, ["living"])) {
      if (end[0] === "living") continue;
      const wing = col(row(...top.map(leaf)), leaf("hall"), row(...low.map(leaf)));
      yield row(wing, ...end.map(leaf));
      yield row(...end.map(leaf), wing);
    }
  }],
  // A lobby just large enough for its doors, with the bathroom behind it. It gets the most out of a small plot.
  ["small lobby", function* (plot) {
    const { leaf } = plot, hall = leaf("hall"), living = leaf("living"), bath = leaf("bath");
    for (const [sides = [], rest = []] of dealt({ ...plot, rooms: plot.rooms.filter(room => room !== "bath") }, 2, ([a = 0, b = 0]) => (a === 1 || a === 2) && b < 4)) {
      const [one, two] = sides.map(leaf) as [Leaf, Leaf?], [first, second, third] = rest.map(leaf);
      const lobby = col(hall, bath), across = row(hall, bath), block = two ? row(one, lobby, two) : row(lobby, one);
      if (!first) yield col(living, block);
      else if (!second) { yield col(row(first, living), block); yield col(row(living, first), block); yield col(first, living, block); }
      else if (!third) { yield col(row(living, col(first, second)), block); yield col(row(col(first, second), living), block); yield col(row(first, second), living, block); yield col(row(first, living, second), block); }
      if (!first || two) continue;
      const others = rest.map(leaf);
      // Beside the living room, the other rooms fill a side of the plot of their own.
      for (const wing of [col(living, row(lobby, one)), col(living, row(one, lobby))]) { yield row(col(...others), wing); yield row(wing, col(...others)); }
      for (const wing of [row(living, col(across, one)), row(col(across, one), living)]) yield col(row(...others), wing);
      if (second) yield row(col(row(first, second), living), col(...(third ? [third] : []), across, one));
      if (second) yield row(col(row(first, second), living), col(one, across, ...(third ? [third] : [])));
    }
  }],
  ["living room in the middle", function* (plot) {
    const { leaf } = plot, rowOf = (rooms: readonly RoomKey[]) => rooms.length ? [row(...rooms.map(leaf))] : [];
    for (const [left = [], above = [], below = [], end = []] of dealt(plot, 4, ([a = 0, b = 0, c = 0, d = 0]) => a > 0 && a < 4 && d > 0 && d < 4 && b + c < 3))
      yield row(col(...left.map(leaf)), col(...rowOf(above), leaf("living"), ...rowOf(below)), col(...end.map(leaf)));
  }],
  ["open living area", function* (plot) {
    const { leaf } = plot, living = leaf("living"), colOf = (rooms: readonly RoomKey[]) => rooms.length ? [col(...rooms.map(leaf))] : [];
    for (const [top = [], left = [], end = []] of dealt(plot, 3, ([a = 0, b = 0, c = 0]) => a > 0 && b < 3 && c < 3))
      yield col(row(...top.map(leaf)), row(...colOf(left), living, ...colOf(end)));
    for (const [above = [], end = []] of dealt(plot, 2, ([a = 0, b = 0]) => a > 0 && b > 0 && b < 4)) {
      const home = col(row(...above.map(leaf)), living), side = col(...end.map(leaf));
      yield row(home, side);
      yield row(side, home);
    }
  }],
  ["L-shaped living area", function* (plot) {
    const { leaf, main, arm } = plot;
    for (const [top = [], end = []] of dealt(plot, 2, ([a = 0, b = 0]) => a > 0 && b < 3)) {
      const above = top.map(leaf), beside = end.map(leaf), tail = end.length ? [col(...beside)] : [];
      yield col(row(arm, ...above), row(main, ...tail));
      yield col(row(...above, arm), row(...tail, main));
      if (!end.length) continue;
      // Bedrooms at the only side with light, the arm beside them, and the other rooms at the back.
      yield col(row(arm, ...above), main, row(...beside));
      yield col(row(...above, arm), main, row(...beside));
      // The long part along the rooms, and the arm down beside them.
      yield row(col(row(...above), main), col(arm, ...beside));
      yield row(col(...beside, arm), col(main, row(...above)));
    }
  }],
];

/** Turned by a quarter, rows become columns. Upside down, a column starts with its last room. */
function turned(node: Node, turn: boolean, flip: boolean): Node {
  if (!node.kids) return node;
  const kids = node.kids.map(kid => turned(kid, turn, flip));
  return { row: node.row !== turn, kids: flip && !node.row ? kids.reverse() : kids, flat: node.flat };
}

const shared = (a: Box, b: Box): readonly [length: number, across: boolean] => {
  if (a[0] + a[2] === b[0] || b[0] + b[2] === a[0]) return [Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]), false];
  if (a[1] + a[3] === b[1] || b[1] + b[3] === a[1]) return [Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0]), true];
  return [0, false];
};
/** How far two cells run along each other. */
export const sharedLength = (a: Box, b: Box) => Math.max(0, shared(a, b)[0]);
export const clearOf = ({ box: [x, y, w, h] }: Cell): Box => [x + INNER / 2, y + INNER / 2, w - INNER, h - INNER];
/** The clear floor of a room, with the opening where its two parts meet. */
export function clearArea(cells: readonly Cell[]) {
  let area = 0;
  cells.forEach((cell, i) => {
    area += (cell.box[2] - INNER) * (cell.box[3] - INNER);
    for (const other of cells.slice(i + 1)) area += Math.max(0, sharedLength(cell.box, other.box) - INNER) * INNER;
  });
  return area;
}

/** A small random number generator, so that a seed always gives the same order. */
export function randomFrom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = state + 0x6d2b79f5 >>> 0;
    let t = Math.imul(state ^ state >>> 15, 1 | state);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

/** The best sketches for a brief, and how many were tried. */
export function sketches(brief: Brief, seed: number, budget: number): { readonly found: Sketch[]; readonly tried: number } {
  const width = brief.width - 2 * FRAME, depth = brief.depth - 2 * FRAME, targets = targetsOf(brief), rooms = roomsOf(brief), others = rooms.filter(room => room !== "living");
  // A little more than the smallest area, because sizes are rounded to 10 mm.
  const leaves = new Map<RoomKey, Leaf>(rooms.map(room => [room, { room, arm: false, least: ownLeast(brief, room) * 1.003, target: targets.get(room) as number, side: SQUARE[room], share: COMFORT[room][2] }]));
  leaves.set("hall", { room: "hall", arm: false, least: 0, target: 0, side: SQUARE.hall, share: 0 });
  const { neighbours = [], outlook, near = [] } = brief, entry = SIDES.indexOf(brief.entry), free = SIDES.map(side => !neighbours.includes(side));
  // Where all light comes from the side of the front door, a narrow part of the living room holds a window and that door.
  const crowded = free.filter(Boolean).length === 1 && free[entry];
  const living = leaves.get("living") as Leaf, arm: Leaf = { ...living, arm: true, least: 5 * M2, target: living.target * 0.3, side: crowded ? 2550 : 1500, share: 0.8 }, main: Leaf = { ...living, least: Math.max(13 * M2, living.least - 7 * M2), target: living.target * 0.7, share: 2.2 };
  const smallest = rooms.reduce((sum, room) => sum + (Math.sqrt(ownLeast(brief, room)) + INNER) ** 2, 0);
  const alike = !["min", "want"].some(k => brief.areas?.["bedroom-2"]?.[k as "min"] !== brief.areas?.["bedroom-3"]?.[k as "min"]) && !near.some(({ rooms }) => rooms.some(room => room === "bedroom-2" || room === "bedroom-3"));
  // Where the plot is the same from both ends, a home and its mirror image are the same idea.
  const even = (a: 0 | 1) => free[a] === free[a + 2] && entry % 2 !== a && (!outlook || SIDES.indexOf(outlook) % 2 !== a), evenDown = even(0), evenAcross = even(1);

  /** Which sides of the home a room lies at, as four bits, before any size is known. */
  const lit = (node: Node, sides: number, seen: { dark: boolean; living: boolean; entry: boolean }) => {
    if (!node.kids) {
      if (isPublic(node.room) && sides & 1 << entry) seen.entry = true;
      if (isBedroom(node.room) && !free.some((open, side) => open && sides & 1 << side)) seen.dark = true;
      if (node.room === "living" && free.some((open, side) => open && sides & 1 << side)) seen.living = true;
      return;
    }
    const [first, last] = node.row ? [8, 2] : [1, 4], end = node.kids.length - 1;
    node.kids.forEach((kid, i) => { lit(kid, sides & ~((i > 0 ? first : 0) | (i < end ? last : 0)), seen); });
  };

  let tried = 0;
  const best = new Map<string, Sketch>(), consider = (family: string, tree: Node) => {
    const seen = { dark: false, living: false, entry: false };
    lit(tree, 15, seen);
    if (seen.dark || !seen.living || !seen.entry) return;
    tried++;
    const cells: Cell[] = [];
    if (!fit(tree, FRAME, FRAME, width, depth, cells)) return;
    const score = judge(cells);
    if (score === undefined) return;
    // Of the same idea in slightly different orders only the best one matters, so keys leave out what looks the same.
    const { cells: named, key, ways } = score.named, known = best.get(`${family}/${key}`);
    if (!known || known.score > score.value) best.set(`${family}/${key}`, { family, kind: `${family}/${ways}`, cells: named, score: score.value });
  };

  const least = new Map(rooms.map(room => [room, ownLeast(brief, room)])), whole = width * depth;
  const judge = (sized: readonly Cell[]) => {
    let cells = sized;
    const byRoom = new Map<RoomKey, Cell[]>();
    const group = () => { byRoom.clear(); for (const cell of cells) { const own = byRoom.get(cell.room); if (own) own.push(cell); else byRoom.set(cell.room, [cell]); } };
    group();
    const home = byRoom.get("living") as Cell[], centre = (home.find(cell => !cell.arm) as Cell).box;
    if (evenAcross && centre[0] + centre[2] / 2 > FRAME + width / 2 + 50) return undefined;
    if (evenDown && centre[1] + centre[3] / 2 > FRAME + depth / 2 + 50) return undefined;
    // The largest bedroom is the main one.
    const beds = cells.filter(cell => isBedroom(cell.room)).sort((a, b) => clearArea([b]) - clearArea([a]) || (a.room < b.room ? -1 : 1));
    if (beds[0]?.room !== "bedroom-1") {
      const main = byRoom.get("bedroom-1")?.[0] as Cell, large = beds[0] as Cell;
      if (clearArea([large]) > clearArea([main])) {
        if (clearArea([main]) < (least.get(large.room) as number)) return undefined;
        cells = cells.map(cell => cell === main ? { ...cell, room: large.room } : cell === large ? { ...cell, room: "bedroom-1" } : cell);
        group();
      }
    }
    let value = 0;
    const areas = new Map<RoomKey, number>();
    for (const [room, own] of byRoom) {
      const area = clearArea(own);
      areas.set(room, area);
      if (area < (least.get(room) ?? 0)) return undefined;
      if (room === "hall") { value += area / whole * 9; continue; }
      const off = Math.log(area / (targets.get(room) as number));
      value += off * off * (brief.areas?.[room]?.want === undefined ? room === "living" ? 1.5 : 1 : 12);
      const [, , w, h] = (own.find(cell => !cell.arm) as Cell).box, long = Math.max(w, h) / Math.min(w, h), most = room === "living" ? 1.75 : room === "bath" ? 1.7 : room === "kitchen" ? 1.8 : 1.5;
      if (long > most) value += (long - most) * 1.8 + Math.max(0, long - most - 0.4) ** 2 * 3;
    }
    const halls = byRoom.get("hall") ?? [];
    // A narrow arm brings light into the living room, but little else.
    const arm = home.find(cell => cell.arm);
    if (arm) value += Math.max(0, 2500 - Math.min(arm.box[2], arm.box[3])) / 900;
    // Every part of the hall and the living room has to be one with the rest.
    const meet = (a: readonly Cell[], b: readonly Cell[]) => { let most = 0; for (const one of a) for (const two of b) most = Math.max(most, sharedLength(one.box, two.box)); return most; };
    if (halls.length && meet(halls, home) < DOORWAY) return undefined;
    if (home.length > 1 && meet([home[0] as Cell], [home[1] as Cell]) < 1500) return undefined;
    let key = "";
    for (const room of others) {
      const own = byRoom.get(room) as Cell[], byHall = halls.length > 0 && meet(own, halls) >= DOORWAY, byHome = meet(own, home) >= DOORWAY;
      if (!byHall && !byHome) return undefined;
      if (room === "kitchen") { if (!byHome) value += 0.7; }
      else if (!byHall) value += room === "bath" ? 0.25 : 0.3;
      key += byHall ? byHome ? "b" : "h" : "l";
    }
    const reaches = ({ box: [x, y, w, h] }: Cell, side: number) => side === 0 ? y === FRAME && w : side === 1 ? x + w === FRAME + width && h : side === 2 ? y + h === FRAME + depth && w : x === FRAME && h;
    const enter = (own: readonly Cell[]) => own.some(cell => (reaches(cell, entry) || 0) >= ENTRANCE);
    if (!enter(halls)) { if (!enter(home)) return undefined; value += 0.35; }
    const sees = (own: readonly Cell[], side: number) => own.some(cell => (reaches(cell, side) || 0) >= 1500);
    let sides = 0;
    for (let side = 0; side < 4; side++) if (free[side] && sees(home, side)) sides++;
    if (!sides) return undefined;
    value -= Math.min(2, sides) * 0.12;
    for (const cell of cells) if (isBedroom(cell.room) && !free.some((open, side) => open && sees([cell], side))) return undefined;
    if (outlook && !sees(home, SIDES.indexOf(outlook))) value += 1.6;
    const middleOf = (room: RoomKey) => { const [x, y, w, h] = ((byRoom.get(room) as Cell[])[0] as Cell).box; return [x + w / 2, y + h / 2] as const; };
    const away = (a: RoomKey, b: RoomKey) => Math.hypot(middleOf(a)[0] - middleOf(b)[0], middleOf(a)[1] - middleOf(b)[1]);
    value += away("bath", "bedroom-1") / 25000;
    for (const { rooms: [a, b], how } of near) {
      const one = byRoom.get(a), two = byRoom.get(b);
      if (!one || !two) { value += 1; continue; }
      const length = meet(one, two);
      if (how === "wall") value += length > 200 ? 0 : 1.6;
      else if (how === "door") value += (isPublic(a) || isPublic(b)) && length >= DOORWAY ? -0.2 : 1.6;
      else value += away(a, b) / 5000;
    }
    return { value, named: { cells, ways: key, key: `${key}/${cells.map(cell => `${cell.room === "bedroom-3" && alike ? "bedroom-2" : cell.room}${Math.round((cell.box[0] + cell.box[2] / 2) / width * 4)}${Math.round((cell.box[1] + cell.box[3] / 2) / depth * 4)}`).sort().join()}` } };
  };

  if (smallest <= whole) {
    const random = randomFrom(seed), queue: { family: string; trees: Iterator<Node>; turn: boolean; flip: boolean }[] = [];
    for (const [family, trees] of FAMILIES) for (const turn of [false, true]) for (const flip of [false, true]) {
      // A leg leads down from the hall to the front door, so it only helps where that side is the one of the entry.
      const legs = entry === (turn ? flip ? 3 : 1 : flip ? 0 : 2);
      queue.push({ family, trees: trees({ rooms: others, leaf: room => leaves.get(room) as Leaf, main, arm, alike, legs })[Symbol.iterator](), turn, flip });
    }
    for (let i = queue.length - 1; i > 0; i--) { const k = Math.floor(random() * (i + 1)); [queue[i], queue[k]] = [queue[k] as typeof queue[number], queue[i] as typeof queue[number]]; }
    // All families take turns, so that a small budget still tries each of them.
    while (queue.length && tried < budget) for (const source of [...queue]) for (let n = 0; n < 40 && tried < budget; n++) {
      const next = source.trees.next();
      if (next.done) { queue.splice(queue.indexOf(source), 1); break; }
      consider(source.family, turned(next.value, source.turn, source.flip));
    }
  }
  return { found: [...best.values()].sort((a, b) => a.score - b.score), tried };
}
