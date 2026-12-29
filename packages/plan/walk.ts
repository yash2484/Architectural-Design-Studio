import { doorGeometry, intersectsSwing } from "./door.ts";
import type { analyze } from "./engine.ts";
import { furnitureBounds, furnitureHeights, furnitureKind, hangs, hangsFromCeiling, liesFlat, overlap } from "./furniture.ts";
import { axis, contains } from "./geometry.ts";
import type { Box, FurnitureKind, Plan, Point } from "./model.ts";

type View = ReturnType<typeof analyze>;

/** Who walks, in millimetres. Whatever starts above `head` is no obstacle. */
export const BODY_MM = { width: 450, eye: 1600, head: 1750 } as const;

/** Where to stand, and what to look at from there. */
export interface Stand {
  readonly at: Point;
  readonly towards: Point;
  /** Height of what is looked at. Without it the view is level. */
  readonly height?: number;
  /** The selected place has no room for a person, so this is another one. */
  readonly instead?: true;
}

/** A way to a target. It ends `there`, `beside` a target that something stands on, or as near as possible to one that is `cut off`. */
export interface Route { readonly path: readonly Point[]; readonly end: "there" | "beside" | "cut off" }

/** Where a person can go in one revision of a plan. */
export interface Walkable {
  /** Whether a body has room at a point. */
  free(p: Point): boolean;
  /** Where a move ends. It slides along what is in the way and never jumps through it, however long it is. */
  step(from: Point, move: Point): Point;
  /** The way from one point to another through the doors. */
  route(from: Point, to: Point): Route | undefined;
  /** The free point nearest to `p`, which can be `p` itself. */
  near(p: Point): Point | undefined;
  /** The room at a point, `""` outside, and nothing in a doorway, where one room has ended and the next has not begun. */
  room(p: Point): string | undefined;
  /** A good place to stand in a room, or nothing when it is full. `""` is a few steps outside the front door, facing the home, or nothing without a way out. */
  spot(room: string): Stand | undefined;
  /** Where someone is set down who points at the plan: right there, or at the nearest place from where one can walk on, in the same room if it has one. They look at the best view from that place. Nothing outside the home. */
  drop(p: Point): Stand | undefined;
  /** Where a walk starts: in the selected room or beside the selected furniture or opening. Else inside the front door, or in the living room if that is not to be seen from there. */
  start(selected: string): Stand | undefined;
}

/** The doors to the outside, then the passages. The first one counts as the front door. `into` leads into the home, to the room `face`. */
export function waysOut({ walls, openings }: Plan, { cuts, faces }: View) {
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

/** The name of an enclosure. Without a room it is only valid for this revision, as in the 3D view. */
export const roomId = (face: View["faces"][number], index: number) => face.room?.id ?? `face:${index}`;

/**
 * Half a body and a tenth of a millimetre of air. The plan measures in halves, so with the air no two obstacles ever just
 * touch, and every gap is either open or closed.
 */
const REACH = BODY_MM.width / 2 + 0.1;
/** A route keeps this much more distance from corners where there is room for it. */
const EASE = 120;
const AIR = [90, 60, 40, 25, 12, 6];
/** What squeezing past a corner costs, as a detour of this length. */
const SQUEEZE = 200;
/** How much of the ground outside belongs to the walk. */
const OUTSIDE = 3000;
/** Where a curve in a route starts before a corner, at most. */
const CURVE = 380;
/** Rounding errors stay far below this. */
const TINY = 1e-6;
/** Just beside an edge. Any two edges that differ lie further apart than this. */
const BESIDE = 0.01;
const SQUARE = 1000;
/** How far outside the front door someone stands who chooses to be outside, the best first. */
const STEPS_OUT = [2600, 2200, 1800, 1400, 1000, 700];
const LEVEL = { towards: 1000, far: 8000, turns: 36, rays: 72 };
/** People look a little down. This is the height they look at one metre ahead. */
const GAZE = 1500;
/** What makes a good first view of a room, with angles in radians. */
const VIEW = {
  /** Half the angle that counts as in the picture, wide enough for a desktop window and still useful on a phone. */
  half: 0.62,
  /** Closer than this a thing fills the picture, and from there on it is seen better and better. */
  close: 700, clear: 2000,
  tall: 1300,
  /** Nobody comes to see how high a cabinet is, so no more than this height of a thing counts. */
  counts: 1000,
  /** How far from the front door a walk starts. */
  inside: 1450,
  /** Places this near each other show the same. */
  apart: 400,
  /** A look must not run along a wall or an open door this near for longer than `along`, for that takes half of the picture. Passing a corner is fine. */
  beside: 130, along: 250,
  /** Half the angle that a wide window shows, and a phone, and how much a picture that is full of something near counts against a view. */
  wide: 0.75, narrow: 0.38, full: 8,
  /** An open door takes a part of the picture away up to `leaf`, and a wall or something at least `tall` up to `wall`. */
  leaf: 3400, wall: 1100,
  /** With less than this straight ahead, any other view is better. */
  ahead: 1200,
  /** Someone this near to the back of an open door stands behind it. */
  behind: 600,
  /** Whoever starts at something that is `tall` steps back this far, if there is room, to see it whole. */
  back: 1800,
  /** Furniture and windows in the picture that are worth this much make a view, and less is a bare corridor. */
  bare: 2.2,
  /** A part of a room smaller than this, in mm², is no place to see it from. */
  part: 250_000,
  /** How far down to look at most and at least. */
  down: [0.1, 0.42],
} as const;

type Bounds = readonly [left: number, top: number, right: number, bottom: number];
const grown = ([x, y, w, h]: Box, by: number): Bounds => [x - by, y - by, x + w + by, y + h + by];
const middle = ([x, y, w, h]: Box): Point => ({ x: x + w / 2, y: y + h / 2 });
/** The points just beside the four sides of a box. For an opening, two of them lie in its wall. */
const sidesOf = ([x, y, w, h]: Box): Point[] => [{ x: x + w / 2, y: y - 10 }, { x: x + w / 2, y: y + h + 10 }, { x: x - 10, y: y + h / 2 }, { x: x + w + 10, y: y + h / 2 }];
/** Where the front of something on a wall faces, by its turn. */
const FRONT: Readonly<Record<number, Point>> = { 0: { x: 0, y: 1 }, 90: { x: -1, y: 0 }, 180: { x: 0, y: -1 }, 270: { x: 1, y: 0 } };
/** What people come to see in a room counts for more, and what only stores things for less. Everything else has 1. */
const DRAW: ReadonlyMap<string, number> = new Map<FurnitureKind, number>([["bed", 1.5], ["sofa", 1.5], ["dining-table", 1.2], ["wardrobe", 0.7], ["tall-cabinet", 0.7], ["fridge", 0.7], ["washing-machine", 0.7]]);
/** Furniture that makes a room the one to live in. */
const LOUNGE: ReadonlySet<string> = new Set<FurnitureKind>(["sofa", "armchair", "tv-unit"]);
const apart = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
/** The point a part of the way from `a` to `b`. */
const mix = (a: Point, b: Point, part: number): Point => ({ x: a.x + (b.x - a.x) * part, y: a.y + (b.y - a.y) * part });

/** Which part of a line from `p` lies inside an open box, as shares of `d`. Nothing when it misses the box. */
function crossing(p: Point, d: Point, [left, top, right, bottom]: Bounds) {
  let enter = -Infinity, leave = Infinity, side: "x" | "y" = "x";
  for (const [k, lo, hi] of [["x", left + TINY, right - TINY], ["y", top + TINY, bottom - TINY]] as const) {
    if (d[k] === 0) {
      if (p[k] <= lo || p[k] >= hi) return undefined;
      continue;
    }
    const a = (lo - p[k]) / d[k], b = (hi - p[k]) / d[k];
    if (Math.min(a, b) > enter) { enter = Math.min(a, b); side = k; }
    leave = Math.min(leave, Math.max(a, b));
  }
  return enter < leave && leave > 0 ? { enter, leave, side } : undefined;
}

/** Where a line along `d` from `p` enters a box, and where it leaves it again, or `Infinity` when it misses. The choice of a view asks this a million times, so unlike `crossing` it makes no objects. */
let exit = 0;
const enters = (p: Point, d: Point, [left, top, right, bottom]: Bounds) => {
  let enter = 0;
  exit = Infinity;
  if (d.x === 0) { if (p.x <= left || p.x >= right) return Infinity; }
  else { const a = (left - p.x) / d.x, b = (right - p.x) / d.x; if (a < b) { if (a > enter) enter = a; exit = b; } else { if (b > enter) enter = b; exit = a; } }
  if (d.y === 0) { if (p.y <= top || p.y >= bottom) return Infinity; }
  else { const a = (top - p.y) / d.y, b = (bottom - p.y) / d.y; if (a < b) { if (a > enter) enter = a; if (b < exit) exit = b; } else { if (b > enter) enter = b; if (a < exit) exit = a; } }
  return enter < exit ? enter : Infinity;
};

/** What ends a look: the box itself, with no gap to slip through between two parts of a wall, and the space beside it. */
const screen = (box: Box) => ({ of: box, box: grown(box, 1), beside: grown(box, VIEW.beside) });
/** How far one can look in a direction of length 1. A look that goes `out` of the home shows nothing of the room. */
const depth = (at: Point, way: Point, screens: readonly ReturnType<typeof screen>[], out: ReadonlySet<Box>) => {
  let least: number = LEVEL.far, leaves = false;
  for (const { of, box, beside } of screens) {
    const met = enters(at, way, box), from = met < Infinity ? met : enters(at, way, beside);
    if (from < least && (met < Infinity || exit - from > VIEW.along)) { least = from; leaves = out.has(of); }
  }
  return leaves ? 0 : least;
};

export function walkable(plan: Plan, view: View): Walkable {
  const walls = [...view.solids.values()].flat(), doors: ReturnType<typeof doorGeometry>[] = [], hosts = new Map(plan.walls.map(wall => [wall.id, axis(wall).horizontal]));
  for (const opening of plan.openings) {
    const cut = view.cuts.get(opening.id);
    if (!cut) continue;
    if (opening.kind === "window") walls.push(cut);
    if (opening.kind === "door") doors.push(doorGeometry(opening, cut, hosts.get(opening.host) === true));
  }
  const leaves = doors.map(({ leaf }) => leaf);
  /** Whether someone stands where a door swings, or behind it. */
  const doorway = (p: Point) => doors.some((door) => {
    if (intersectsSwing(door, [p.x - REACH, p.y - REACH, 2 * REACH, 2 * REACH])) return true;
    const [x, y, w, h] = door.leaf, flat = w > h, by = flat ? -door.sy : -door.sx, off = flat ? (p.y - y - h / 2) * by : (p.x - x - w / 2) * by;
    return off > 0 && off < VIEW.behind && (flat ? p.x > x - REACH && p.x < x + w + REACH : p.y > y - REACH && p.y < y + h + REACH);
  });
  const standing = plan.items.filter(item => !liesFlat(item) && furnitureHeights(item)[0] < BODY_MM.head);
  /** What ends the view of a room for someone standing in it. The next room behind a door is no part of that. */
  const tall = [...walls, ...view.cuts.values(), ...leaves, ...standing.filter(item => furnitureHeights(item)[1] > BODY_MM.eye).map(furnitureBounds)];
  const solid = [...walls, ...leaves, ...standing.map(furnitureBounds)], blocks = solid.map(box => grown(box, REACH));

  // The edges of all obstacles cut the level into cells, and each cell is free or blocked as a whole.
  const ends = walls.map(box => grown(box, OUTSIDE));
  const limit: Bounds = ends.length ? [Math.min(...ends.map(e => e[0])), Math.min(...ends.map(e => e[1])), Math.max(...ends.map(e => e[2])), Math.max(...ends.map(e => e[3]))] : [-5000, -5000, 5000, 5000];
  const lines = (low: 0 | 1) => {
    const all = blocks.flatMap(b => [b[low], b[low + 2] as number]).filter(value => value > limit[low] && value < (limit[low + 2] as number));
    return Float64Array.from(new Set([limit[low], ...all, limit[low + 2] as number])).sort();
  };
  const xs = lines(0), ys = lines(1), wide = xs.length - 1, high = ys.length - 1;
  /** The first line at or behind a value. */
  const line = (values: Float64Array, value: number) => {
    let lo = 0, hi = values.length;
    while (lo < hi) { const at = (lo + hi) >>> 1; if ((values[at] as number) < value) lo = at + 1; else hi = at; }
    return lo;
  };
  /** 0 is blocked. Free cells that are joined share a number. */
  const areas = new Int32Array(wide * high).fill(-1);
  for (const [left, top, right, bottom] of blocks) {
    const from = line(xs, left), to = Math.min(wide, line(xs, right));
    for (let j = line(ys, top), end = Math.min(high, line(ys, bottom)); j < end; j++) if (to > from) areas.fill(0, j * wide + from, j * wide + to);
  }
  const queue = new Int32Array(wide * high);
  for (let first = 0, area = 0; first < areas.length; first++) {
    if (areas[first] !== -1) continue;
    areas[first] = ++area;
    queue[0] = first;
    for (let next = 0, last = 1; next < last; next++) {
      const cell = queue[next] as number, i = cell % wide;
      for (const other of [i > 0 ? cell - 1 : -1, i < wide - 1 ? cell + 1 : -1, cell - wide, cell + wide])
        if (areas[other] === -1) { areas[other] = area; queue[last++] = other; }
    }
  }
  /** The cells that a value lies in: one, or the two beside a line. */
  const beside = (values: Float64Array, value: number) => [Math.max(0, line(values, value - TINY) - 1), Math.min(values.length - 2, line(values, value + TINY) - 1)] as const;
  const areaIn = ([i0, i1]: readonly [number, number], [j0, j1]: readonly [number, number], wanted = 0) => {
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const area = areas[j * wide + i] as number;
      if (area && (!wanted || area === wanted)) return area;
    }
    return 0;
  };
  /** The free area at a point, or 0. */
  const areaAt = ({ x, y }: Point) => x < limit[0] - TINY || y < limit[1] - TINY || x > limit[2] + TINY || y > limit[3] + TINY ? 0 : areaIn(beside(xs, x), beside(ys, y));

  /** The nearest free point that suits. It lies straight across from `p` on the edge of an obstacle, or in a corner between two. */
  const nearest = (p: Point, wanted = 0, suits: (q: Point) => boolean = () => true): Point | undefined => {
    const sorted = (values: Float64Array, k: "x" | "y") => {
      const own = Math.max(values[0] as number, Math.min(values.at(-1) as number, p[k]));
      return [own, ...values].map(value => ({ value, off: Math.abs(value - p[k]) })).sort((a, b) => a.off - b.off).map(each => ({ ...each, cells: undefined as readonly [number, number] | undefined }));
    };
    const columns = sorted(xs, "x"), rows = sorted(ys, "y");
    let best = Infinity, found: Point | undefined;
    for (const column of columns) {
      if (column.off >= best) break;
      column.cells = beside(xs, column.value);
      for (const row of rows) {
        const off = Math.hypot(column.off, row.off);
        if (off >= best) break;
        row.cells ??= beside(ys, row.value);
        const q = { x: column.value, y: row.value };
        if (!areaIn(column.cells, row.cells, wanted) || !suits(q)) continue;
        best = off;
        found = q;
      }
    }
    return found;
  };
  const near = (p: Point) => areaAt(p) ? p : nearest(p);

  const step = (from: Point, move: Point): Point => {
    const start = near(from);
    if (!start) return from;
    const at = { ...start }, left = {
      x: Math.max(limit[0], Math.min(limit[2], at.x + move.x)) - at.x, y: Math.max(limit[1], Math.min(limit[3], at.y + move.y)) - at.y,
    };
    // Each thing in the way stops one direction, so a third leg can only end freely.
    for (let leg = 0; leg < 3 && (left.x || left.y); leg++) {
      let hit: { enter: number; side: "x" | "y"; edge: number } | undefined;
      const west = Math.min(at.x, at.x + left.x), east = Math.max(at.x, at.x + left.x), north = Math.min(at.y, at.y + left.y), south = Math.max(at.y, at.y + left.y);
      for (const block of blocks) {
        if (block[0] >= east || block[2] <= west || block[1] >= south || block[3] <= north) continue;
        const met = crossing(at, left, block);
        if (met && met.enter < (hit?.enter ?? 1)) hit = { ...met, edge: block[(left[met.side] > 0 ? 0 : 2) + (met.side === "x" ? 0 : 1)] as number };
      }
      const part = hit ? Math.max(0, hit.enter) : 1;
      at.x += left.x * part;
      at.y += left.y * part;
      left.x *= 1 - part;
      left.y *= 1 - part;
      if (!hit) break;
      at[hit.side] = hit.edge;
      left[hit.side] = 0;
    }
    return at;
  };

  // Two points see each other when a body can go straight from one to the other. A route asks this very often, so it avoids any allocation.
  const flat = Float64Array.from(blocks.flatMap(([left, top, right, bottom]) => [left + TINY, top + TINY, right - TINY, bottom - TINY]));
  /** Which obstacles reach into each square of the level, so that a line only meets those near it. */
  const squares: number[][] = [], across = Math.ceil((limit[2] - limit[0]) / SQUARE) + 1, square = (value: number, from: number) => Math.max(0, Math.floor((value - from) / SQUARE));
  blocks.forEach(([left, top, right, bottom], i) => {
    for (let row = square(top, limit[1]); row <= square(bottom, limit[1]); row++) for (let column = square(left, limit[0]); column <= square(right, limit[0]) && column < across; column++) squares[row * across + column] = [...squares[row * across + column] ?? [], i * 4];
  });
  let last = 0;
  const stops = (i: number, ax: number, ay: number, bx: number, by: number) => {
    const left = flat[i] as number, top = flat[i + 1] as number, right = flat[i + 2] as number, bottom = flat[i + 3] as number;
    if ((ax <= left && bx <= left) || (ax >= right && bx >= right) || (ay <= top && by <= top) || (ay >= bottom && by >= bottom)) return false;
    // The box is in the way unless all its corners lie on one side of the line.
    const dx = bx - ax, dy = by - ay, p = dx * (top - ay) - dy * (left - ax), q = dx * (top - ay) - dy * (right - ax), r = dx * (bottom - ay) - dy * (left - ax), t = dx * (bottom - ay) - dy * (right - ax);
    return !((p >= 0 && q >= 0 && r >= 0 && t >= 0) || (p <= 0 && q <= 0 && r <= 0 && t <= 0));
  };
  const sees = (a: Point, b: Point) => {
    // What was in the way last time often is again.
    if (last < flat.length && stops(last, a.x, a.y, b.x, b.y)) return false;
    const [from, to] = a.x < b.x ? [a, b] : [b, a], slope = (to.y - from.y) / (to.x - from.x), steep = to.x - from.x < 1, end = square(to.x, limit[0]);
    for (let column = square(from.x, limit[0]); column <= end; column++) {
      // The part of the line in this column of squares.
      const x0 = Math.max(from.x, limit[0] + column * SQUARE), x1 = Math.min(to.x, limit[0] + (column + 1) * SQUARE), y0 = steep ? from.y : from.y + (x0 - from.x) * slope, y1 = steep ? to.y : from.y + (x1 - from.x) * slope;
      for (let row = square(Math.min(y0, y1) - TINY, limit[1]), low = square(Math.max(y0, y1) + TINY, limit[1]); row <= low; row++) for (const i of squares[row * across + column] ?? [])
        if (stops(i, a.x, a.y, b.x, b.y)) { last = i; return false; }
    }
    return true;
  };

  // The shortest way bends only at corners of obstacles. Those a little further off make a more natural one.
  const turns = blocks.flatMap(([left, top, right, bottom]) => [[left, top, -1, -1], [right, top, 1, -1], [right, bottom, 1, 1], [left, bottom, -1, 1]] as const)
    // Where something else stands against one of the two sides, nobody can go around the corner.
    .filter(([x, y, east, south]) => areaAt({ x: x - east * BESIDE, y: y + south * BESIDE }) && areaAt({ x: x + east * BESIDE, y: y - south * BESIDE }));
  const bends = [EASE, 0].flatMap(ease => turns.map(([x, y, east, south]) => ({ x: x + east * ease, y: y + south * ease, east, south, cost: ease ? 0 : SQUEEZE })))
    .map(bend => ({ ...bend, area: areaAt(bend) })).filter(({ area }) => area);
  const links: { readonly to: number; readonly far: number }[][] = bends.map(() => []);
  bends.forEach((a, i) => {
    for (let k = i + 1; k < bends.length; k++) {
      const b = bends[k] as typeof a, across = (b.x - a.x) * (b.y - a.y);
      // A way only bends around a corner, never away from it. That rules out most pairs before looking.
      if (a.area !== b.area || across * a.east * a.south > 0 || across * b.east * b.south > 0 || !sees(a, b)) continue;
      const far = apart(a, b);
      links[i]?.push({ to: k, far: far + b.cost });
      links[k]?.push({ to: i, far: far + a.cost });
    }
  });

  /** The corners of a good way between two points of one area. */
  const corners = (from: Point, to: Point, area: number): Point[] => {
    if (sees(from, to)) return [from, to];
    const cost = new Float64Array(bends.length).fill(Infinity), before = new Int32Array(bends.length).fill(-1), done = new Uint8Array(bends.length), ahead = bends.map(bend => apart(bend, to));
    bends.forEach((bend, i) => { if (bend.area === area && sees(from, bend)) cost[i] = apart(from, bend) + bend.cost; });
    let best = Infinity, end = -1;
    for (;;) {
      let next = -1, least = best;
      for (let i = 0; i < bends.length; i++) if (!done[i] && (cost[i] as number) + (ahead[i] as number) < least) { next = i; least = (cost[i] as number) + (ahead[i] as number); }
      if (next < 0) break;
      done[next] = 1;
      const bend = bends[next] as Point, so = cost[next] as number;
      if (sees(bend, to)) { best = least; end = next; continue; }
      for (const { to: other, far } of links[next] ?? []) if (so + far < (cost[other] as number)) { cost[other] = so + far; before[other] = next; }
    }
    const way: Point[] = [to];
    for (let i = end; i >= 0; i = before[i] as number) {
      const { x, y, cost: tight, east, south } = bends[i] as typeof bends[number], next = way[0] as Point, prev = bends[before[i] as number] ?? from;
      // A tight corner gets as much air as there is, so that the way can curve around it too.
      const off = tight ? AIR.find(by => { const p = { x: x + east * by, y: y + south * by }; return areaAt(p) && sees(prev, p) && sees(p, next); }) ?? 0 : 0;
      way.unshift({ x: x + east * off, y: y + south * off });
    }
    return [from, ...way];
  };

  /** Turns each corner into a curve as wide as there is room for. */
  const rounded = (way: readonly Point[]): Point[] => way.flatMap((corner, i) => {
    const prev = way[i - 1], next = way[i + 1];
    if (!prev || !next) return [corner];
    const back = apart(prev, corner), on = apart(corner, next);
    for (let cut = Math.min(back / 2, on / 2, CURVE); cut > 1; cut /= 2) {
      const a = mix(corner, prev, cut / back), b = mix(corner, next, cut / on), curve = Array.from({ length: 9 }, (_, k) => mix(mix(a, corner, k / 8), mix(corner, b, k / 8), k / 8));
      if (curve.every((p, k) => k === 0 || sees(curve[k - 1] as Point, p))) return curve;
    }
    return [corner];
    // Two curves can meet halfway, and rounding must not make a step back of that.
  }).filter((p, i, all) => i === 0 || i === all.length - 1 || (apart(p, all[i - 1] as Point) > 1 && apart(p, all.at(-1) as Point) > 1));

  const faces = view.faces, faceAt = (p: Point) => faces.findIndex(({ outline }) => contains(outline, p));
  /** The doors and passages of the home to the outside. */
  const exits = waysOut(plan, view), out = new Set(exits.map(({ cut }) => cut));
  const within = (face: number) => (p: Point) => contains((faces[face] as View["faces"][number]).outline, p);

  const route = (from: Point, to: Point): Route | undefined => {
    const start = near(from), area = start && areaAt(start);
    if (!start || !area) return undefined;
    const face = faceAt(to), here = areaAt(to);
    // Of the places beside a target, one in the same room comes first, also when it is a little further away.
    const by = (wanted: number) => (face < 0 ? undefined : nearest(to, wanted, within(face))) ?? nearest(to, wanted);
    const goal = here === area ? to : by(area);
    if (!goal) return undefined;
    const open = here ? undefined : by(0);
    return { path: rounded(corners(start, goal, area)), end: here === area ? "there" : open && areaAt(open) === area ? "beside" : "cut off" };
  };

  const rooms = new Map(faces.map((face, i) => [roomId(face, i), i]));
  type Cells = { readonly sizes: ReadonlyMap<number, number>; readonly found: readonly { readonly area: number; readonly at: Point; readonly corners: readonly Point[] }[]; readonly close: readonly Bounds[] };
  const cells = new Map<number, Cells>();
  /** The free cells of a room, and how much of it each area takes up. */
  const cellsOf = (face: number): Cells => {
    const known = cells.get(face);
    if (known) return known;
    const outline = (faces[face] as View["faces"][number]).outline, left = Math.min(...outline.map(p => p.x)), right = Math.max(...outline.map(p => p.x)), top = Math.min(...outline.map(p => p.y)), bottom = Math.max(...outline.map(p => p.y));
    const sizes = new Map<number, number>(), found: { area: number; at: Point; corners: Point[] }[] = [], inside = within(face);
    for (let j = Math.max(0, line(ys, top) - 1); j < high && (ys[j] as number) < bottom; j++) for (let i = Math.max(0, line(xs, left) - 1); i < wide && (xs[i] as number) < right; i++) {
      const area = areas[j * wide + i] as number, w = (xs[i + 1] as number) - (xs[i] as number), h = (ys[j + 1] as number) - (ys[j] as number), at = { x: (xs[i] as number) + w / 2, y: (ys[j] as number) + h / 2 };
      if (!area || !inside(at)) continue;
      sizes.set(area, (sizes.get(area) ?? 0) + w * h);
      // A cell can reach through a doorway, so its corners may lie in another room or outside.
      // A large one has places all over it, close enough together that one of them lies beside a door that swings into it.
      const parts = (size: number) => { const count = Math.ceil(size / VIEW.apart * 2); return Array.from({ length: count + 1 }, (_, k) => (k / count - 0.5) * (size - 2)); }, down = parts(h);
      found.push({ area, at, corners: [at, ...parts(w).flatMap(a => down.map(b => ({ x: at.x + a, y: at.y + b }))).filter(inside)] });
    }
    const all = { sizes, found, close: blocks.filter(b => b[0] < right && b[2] > left && b[1] < bottom && b[3] > top) };
    cells.set(face, all);
    return all;
  };
  let spread: ReadonlyMap<number, number> | undefined;
  /** How many rooms an area leads to. Half a room more for one that leads out of the home decides between equals. */
  const leads = (area: number) => {
    if (!spread) {
      const count = new Map<number, number>();
      for (const face of faces.keys()) for (const one of cellsOf(face).sizes.keys()) count.set(one, (count.get(one) ?? 0) + 1);
      for (const one of new Set([...out].map(cut => areaAt(middle(cut))))) if (count.has(one)) count.set(one, (count.get(one) as number) + 0.5);
      spread = count;
    }
    return spread.get(area) ?? 0;
  };
  /** Furniture can cut a room into areas. The one that leads to the most rooms counts, unless hardly anyone could stand in it, and then the largest. */
  const mainArea = (sizes: ReadonlyMap<number, number>) => {
    const all = [...sizes].sort((a, b) => b[1] - a[1]), wide = all.filter(([, size]) => size >= VIEW.part);
    return (wide.length > 1 ? wide.reduce((best, one) => leads(one[0]) > leads(best[0]) ? one : best) : all[0])?.[0];
  };
  const places = new Map<number, { readonly area: number; readonly at: Point; readonly stands: readonly Point[] } | undefined>();
  /** The middle of the most open part of a room, in the area from where one can walk on, and places all over that area. */
  const place = (face: number) => {
    if (places.has(face)) return places.get(face);
    const { sizes, found, close } = cellsOf(face), main = mainArea(sizes);
    const room = ({ x, y }: Point) => close.reduce((least, b) => Math.min(least, Math.hypot(Math.max(b[0] - x, 0, x - b[2]), Math.max(b[1] - y, 0, y - b[3]))), Infinity);
    let most = -1, best: { area: number; at: Point; stands: Point[] } | undefined;
    const stands = new Map<string, Point>();
    for (const { area, at, corners } of found) {
      if (area !== main) continue;
      for (const p of corners) { const key = `${Math.round(p.x / VIEW.apart)},${Math.round(p.y / VIEW.apart)},${doorway(p)}`; if (!stands.has(key)) stands.set(key, p); }
      const size = room(at);
      if (size > most) { most = size; best = { area, at, stands: [] }; }
    }
    // Nobody wants to begin a visit behind a door, or where it swings, unless the room is that small.
    const all = [...stands.values()], clear = all.filter(p => !doorway(p));
    if (best) best = { ...best, at: clear.length && doorway(best.at) ? clear.reduce((a, b) => room(b) > room(a) ? b : a) : best.at, stands: clear.length ? clear : all };
    places.set(face, best);
    return best;
  };
  /** What there is to see in a room and what can be in the way. With `on`, also what shows in the next rooms through passages without a door. */
  const showing = (face: number, on: boolean) => {
    const own = [face];
    if (on) for (const { id, kind } of plan.openings) {
      const cut = view.cuts.get(id), sides = kind === "passage" && cut ? sidesOf(cut).map(faceAt).filter(i => i >= 0) : [];
      if (sides.includes(face)) own.push(...sides.filter(i => i !== face));
    }
    const insides = own.map(within), inside = (p: Point) => insides.some(is => is(p));
    const things = [
      // A light above a head is not what a visitor comes to see, and it does not stand in their way.
      ...plan.items.filter(item => furnitureHeights(item)[0] < BODY_MM.head).map(item => ({ box: furnitureBounds(item), heights: furnitureHeights(item), flat: liesFlat(item), share: liesFlat(item) ? 0.3 : DRAW.get(furnitureKind(item) ?? "") ?? 1 })),
      ...plan.openings.flatMap(({ kind, id }) => { const box = view.cuts.get(id); return kind === "window" && box ? [{ box, heights: [900, 2100] as const, flat: false, share: 0.7 }] : []; }),
    ].filter(({ box }) => { const { x, y } = middle(box), [, , w, h] = box; return inside({ x, y }) || [[w, 0], [-w, 0], [0, h], [0, -h]].some(([dx = 0, dy = 0]) => inside({ x: x + dx, y: y + dy })); })
      .map(({ box, heights: [low, top], flat, share }) => ({ flat, centre: middle(box), middle: (low + top) / 2, worth: Math.sqrt(Math.max(box[2], box[3]) * Math.min(VIEW.counts, Math.max(top - low, 300))) / 1000 * share }));
    // Only what stands around these rooms can hide a part of them.
    const corners = own.flatMap(i => (faces[i] as View["faces"][number]).outline), xsOf = corners.map(p => p.x), ysOf = corners.map(p => p.y);
    const reach: Bounds = [Math.min(...xsOf) - 50, Math.min(...ysOf) - 50, Math.max(...xsOf) + 50, Math.max(...ysOf) + 50];
    const nearby = (boxes: readonly Box[]) => boxes.map(screen).filter(({ box: b }) => b[0] < reach[2] && b[2] > reach[0] && b[1] < reach[3] && b[3] > reach[1]);
    const open = new Set(on ? plan.openings.flatMap(({ id, kind }) => { const cut = view.cuts.get(id); return kind === "passage" && cut && !out.has(cut) ? [cut] : []; }) : []), swung = new Set(leaves);
    const screens = nearby(tall.filter(box => !open.has(box)));
    // One can look over the shade of a floor lamp, but right in front of someone it fills the picture as well.
    const near = [...screens, ...nearby(standing.filter(item => { const [, top] = furnitureHeights(item); return top > VIEW.tall && top <= BODY_MM.eye; }).map(furnitureBounds))].map(({ of, box }) => ({ box, leaf: swung.has(of) }));
    return { things, around: nearby([...walls, ...leaves]), screens, near };
  };
  const shows = new Map<string, ReturnType<typeof showing>>();
  const shown = (face: number, on: boolean) => { const key = `${face} ${on}`, known = shows.get(key) ?? showing(face, on); shows.set(key, known); return known; };

  /**
   * The best view from a point: far to look, with furniture and windows in the picture, and as little of it as possible
   * taken up by an open door, a wall or something tall nearby. `worth` tells how much there is to see. `into` leaves out
   * what lies behind someone who comes in.
   */
  const look = (at: Point, face: number, on = false, into?: Point): { readonly stand: Stand; readonly score: number; readonly worth: number; readonly ahead: number } => {
    const { turns, rays, towards } = LEVEL, { things, around, screens, near: blocks } = shown(face, on);
    const seen = things.map(({ flat, centre, middle: height, worth }) => {
      const d = { x: centre.x - at.x, y: centre.y - at.y }, off = Math.hypot(d.x, d.y);
      // A window is a part of its own wall, at the very end of the line to it.
      const hidden = around.some(({ box }) => enters(at, d, box) < 0.9);
      const shown = hidden ? 0 : worth * Math.max(0, Math.min(1, (off - VIEW.close) / (VIEW.clear - VIEW.close)));
      return { way: Math.atan2(d.y, d.x), down: Math.atan2(BODY_MM.eye - height, Math.max(off, 1)), worth: shown, rises: flat ? 0 : shown };
    });
    /** All around, how far one sees, and how much whatever is there takes away of the picture. */
    const ring = Array.from({ length: rays }, (_, i) => {
      const angle = i / rays * 2 * Math.PI, way = { x: Math.cos(angle), y: Math.sin(angle) };
      let least = Infinity, leaf = false;
      for (const { box, leaf: door } of blocks) { const met = enters(at, way, box); if (met < least) { least = met; leaf = door; } }
      return { far: Math.min(least, 5000), blocked: Math.max(0, 1 - least / (leaf ? VIEW.leaf : VIEW.wall)) };
    });
    const reach = Math.floor(VIEW.wide / (2 * Math.PI) * rays), narrow = Math.floor(VIEW.narrow / (2 * Math.PI) * rays), shares = Array.from({ length: 2 * reach + 1 }, (_, k) => 1 - ((k - reach) * 2 * Math.PI / rays / VIEW.wide) ** 2 * 0.7), whole = shares.reduce((sum, share) => sum + share, 0);
    let most = -Infinity, best = { at, towards: { x: at.x + towards, y: at.y }, height: GAZE }, worth = 0, ahead = 0;
    for (let i = 0; i < turns; i++) {
      const angle = i / turns * 2 * Math.PI, way = { x: Math.cos(angle), y: Math.sin(angle) };
      if (into && way.x * into.x + way.y * into.y < 0.5) continue;
      const far = depth(at, way, screens, out), picture = shares.map((_, k) => ring[(i * rays / turns + k - reach + rays) % rays] as (typeof ring)[number]);
      const near = picture.reduce((sum, { blocked }, k) => sum + (shares[k] as number) * blocked, 0) / whole, open = picture.slice(reach - narrow, reach + narrow + 1).reduce((sum, { far }) => sum + far, 0) / (2 * narrow + 1);
      let score = Math.min(far, 5000) / 5000 + open / 2000 - near * VIEW.full - (far < VIEW.ahead ? 8 * (1 - far / VIEW.ahead) + 2 : 0), sum = 0, down = 0, all = 0;
      for (const each of seen) {
        const turn = Math.abs(Math.atan2(Math.sin(each.way - angle), Math.cos(each.way - angle))), share = Math.max(0, 1 - (turn / VIEW.half) ** 2);
        score += share * each.worth;
        all += share * each.worth;
        // A rug would pull the look to the floor.
        sum += share * each.rises;
        down += share * each.rises * each.down;
      }
      if (score <= most + TINY) continue;
      most = score;
      worth = all;
      ahead = far;
      const tilt = Math.max(VIEW.down[0], Math.min(into ? VIEW.down[1] / 2 : VIEW.down[1], sum ? down / sum * 0.8 : 0));
      best = { at, towards: { x: at.x + way.x * towards, y: at.y + way.y * towards }, height: BODY_MM.eye - Math.tan(tilt) * towards };
    }
    return { stand: best, score: most, worth, ahead };
  };

  const views = new Map<number, ReturnType<typeof look> | undefined>();
  /** The place in a room with the best view. */
  const sight = (face: number) => {
    if (!views.has(face)) views.set(face, place(face)?.stands.map(at => look(at, face)).reduce((best, one) => one.score > best.score + TINY ? one : best));
    return views.get(face);
  };
  /** The place just inside a door with the best view into the home, through open passages too. In a room so small that a wall is right ahead, any other place in it that shows more. */
  const arrival = (face: number, door: Point) => {
    const first = place(face)?.stands.filter(at => apart(at, door) <= VIEW.inside).map(at => look(at, face, true, { x: (at.x - door.x) / apart(at, door), y: (at.y - door.y) / apart(at, door) }))
      .reduce<ReturnType<typeof look> | undefined>((best, one) => one.score > (best?.score ?? -Infinity) + TINY ? one : best, undefined);
    return first && first.ahead >= VIEW.ahead ? first : sight(face) ?? first;
  };

  /** A few steps outside the front door. */
  const outside = (): Stand | undefined => {
    for (const { cut, into, thick } of exits) {
      const door = middle(cut), off = (by: number, aside = 0): Point => ({ x: door.x - into.x * (thick / 2 + by) + into.y * aside, y: door.y - into.y * (thick / 2 + by) + into.x * aside });
      const area = areaAt(off(REACH + 1)) || areaAt(door), good = (p: Point) => areaAt(p) > 0 && (!area || areaAt(p) === area) && faceAt(p) < 0 && !hosted(p) && !doorway(p) && !tall.some(box => !out.has(box) && (crossing(p, { x: door.x - p.x, y: door.y - p.y }, grown(box, 0))?.enter ?? 1) < 0.95);
      const at = STEPS_OUT.flatMap(by => [off(by), off(by, 500), off(by, -500)]).find(good);
      if (at) return { at, towards: door, height: GAZE };
    }
    return undefined;
  };
  /** Whether a point lies in a wall or an opening. */
  const hosted = (p: Point) => [...walls, ...view.cuts.values()].some(([x, y, w, h]) => p.x >= x && p.x <= x + w && p.y >= y && p.y <= y + h);
  const spot = (id: string): Stand | undefined => {
    if (!id) return outside();
    const face = rooms.get(id);
    return face === undefined ? undefined : sight(face)?.stand;
  };

  /** Whether one can walk on from a place as far as from anywhere in its room. A gap behind a sofa, or between a bed and an open door, has room for a person, but no way out. */
  const roomy = (p: Point) => { const face = faceAt(p), area = areaAt(p); return face >= 0 && area > 0 && leads(area) >= leads(place(face)?.area ?? 0); };
  /** The nearest place to walk on from, beside the open doors if there is any. */
  const clearest = (p: Point, suits: (q: Point) => boolean) => nearest(p, 0, q => suits(q) && !doorway(q)) ?? nearest(p, 0, suits);
  const drop = (p: Point): Stand | undefined => {
    const face = faceAt(p);
    // Walls and doorways belong to the home too, and on a small plan they are easily hit.
    if (face < 0 && !hosted(p)) return undefined;
    const at = roomy(p) ? p : (face < 0 ? undefined : clearest(p, q => within(face)(q) && roomy(q))) ?? clearest(p, roomy);
    return at && look(at, faceAt(at)).stand;
  };

  /** A place in a room from where something can be seen well: a step away from it if possible, else as near as one can get. */
  const facing = (box: Box, height: number | undefined, high: boolean, front?: Point): Stand | undefined => {
    const centre = middle(box), face = faceAt(centre), area = face < 0 ? 0 : place(face)?.area ?? 0, [x, y, w, h] = box;
    // An opening lies in a wall and belongs to the rooms on both sides of it, not to one beyond the end of that wall.
    const sides = sidesOf(box).map(faceAt).filter(i => i >= 0);
    const suits = face >= 0 ? within(face) : (p: Point) => sides.length ? sides.includes(faceAt(p)) : faceAt(p) >= 0;
    const good = (p: Point) => (area ? areaAt(p) === area : roomy(p)) && suits(p);
    const best = (at: Point) => look(at, faceAt(at)).stand, passable = out.has(box) || plan.openings.some(({ id, kind }) => kind !== "window" && view.cuts.get(id) === box);
    // Something tall beside it can hide it, such as a fridge from its side.
    const others = tall.filter(other => !overlap(other, box)).map(other => grown(other, 0)), clear = (p: Point) => !others.some(other => (crossing(p, { x: centre.x - p.x, y: centre.y - p.y }, other)?.enter ?? 1) < 1);
    /** Whether an open door takes up much of the picture of someone who looks at it. */
    const shut = (p: Point) => {
      const way = Math.atan2(centre.y - p.y, centre.x - p.x), looks = Array.from({ length: 21 }, (_, i) => way + (i / 20 - 0.5) * 2 * VIEW.half).map(angle => ({ x: Math.cos(angle), y: Math.sin(angle) }));
      const met = (one: Box, by: Point) => enters(p, by, grown(one, 0));
      return looks.filter(by => { const first = Math.min(...tall.map(one => met(one, by))); return first < VIEW.leaf && leaves.some(leaf => met(leaf, by) === first); }).length > 4;
    };
    const fine = (p: Point) => !doorway(p) && (passable || clear(p) && !shut(p));
    const stand = (at: Point): Stand => {
      // Under a ceiling fixture, look into the room rather than straight up.
      const under = height !== undefined && height > BODY_MM.eye && Math.max(Math.abs(at.x - centre.x), Math.abs(at.y - centre.y)) < BODY_MM.width;
      return passable || under || apart(at, centre) < REACH || shut(at) ? best(at) : { at, towards: centre, ...(height === undefined ? {} : { height }) };
    };
    if (front) {
      // What hangs on a wall is seen from the front. A console below a mirror may take the best place, but not one beside that.
      const best = { x: centre.x + front.x * (w / 2 + 1100), y: centre.y + front.y * (h / 2 + 1100) }, before = nearest(best, area, good);
      if (before && apart(before, best) < 500 && fine(before)) return stand(before);
    }
    const around = [...high ? [VIEW.back] : [], 1100, 700].flatMap(off => [{ x: centre.x, y: y - off }, { x: centre.x, y: y + h + off }, { x: x - off, y: centre.y }, { x: x + w + off, y: centre.y }].filter(good));
    const off = (p: Point) => Math.hypot(Math.max(x - p.x, 0, p.x - x - w), Math.max(y - p.y, 0, p.y - y - h));
    // Where a door is in the way of all of these, some other place nearby can still be a good one.
    const elsewhere = () => [...new Set(face >= 0 ? [face] : sides)].flatMap(i => place(i)?.stands ?? []).filter(p => good(p) && off(p) < VIEW.back && fine(p)).sort((a, b) => Math.abs(off(a) - 1100) - Math.abs(off(b) - 1100))[0];
    const found = around.find(fine) ?? elsewhere() ?? around.find(p => !doorway(p) && clear(p)) ?? around.find(p => !doorway(p));
    if (found) return stand(found);
    const at = nearest(centre, area, p => good(p) && !doorway(p)) ?? nearest(centre, area, good) ?? nearest(centre, area, suits);
    return at && stand(at);
  };

  /** The room to live in: the one with the most seats for it, or else the one that is called so. */
  const living = () => {
    const seats = faces.map((_, i) => plan.items.filter(item => LOUNGE.has(furnitureKind(item) ?? "") && within(i)(middle(furnitureBounds(item)))).length), most = Math.max(0, ...seats);
    return most ? seats.indexOf(most) : faces.findIndex(({ room }) => room && /living|lounge/i.test(room.name));
  };
  const start = (selected: string): Stand | undefined => {
    // A wall belongs to several rooms and says little about where to be.
    const item = plan.items.find(({ id }) => id === selected), box = item ? furnitureBounds(item) : view.cuts.get(selected);
    // Nobody looks up at a tall cabinet, but a light above their head would be out of sight.
    const [low, high] = item ? furnitureHeights(item) : [0, 0], half = (low + high) / 2;
    const own = rooms.has(selected) ? spot(selected) : box && facing(box, item && (low < BODY_MM.head ? Math.min(BODY_MM.eye, half) : half), !!item && low === 0 && high > BODY_MM.eye, item && FRONT[hangs(item) && !hangsFromCeiling(item) ? item.rotation ?? 0 : -1]);
    if (own) return own;
    const instead = rooms.has(selected) || box ? { instead: true } as const : {}, home = living();
    for (const { cut, into, thick, face } of exits) {
      const door = middle(cut), by = thick / 2 + 700, at = () => nearest({ x: door.x + into.x * by, y: door.y + into.y * by }, place(face)?.area, within(face));
      const entered = arrival(face, door) ?? (p => p && look(p, face))(at());
      if (!entered) continue;
      // A bare corridor is no first view of a home that has something to show.
      const lounge = face !== home && entered.worth < VIEW.bare && home >= 0 ? sight(home) : undefined;
      return { ...(lounge && lounge.worth > entered.worth ? lounge : entered).stand, ...instead };
    }
    for (const { i } of faces.map(({ areaMm2 }, i) => ({ areaMm2, i })).sort((a, b) => b.areaMm2 - a.areaMm2)) {
      const seen = sight(i);
      if (seen) return { ...seen.stand, ...instead };
    }
    return undefined;
  };

  const doorways = plan.openings.flatMap(({ kind, id }) => { const cut = view.cuts.get(id); return kind === "window" || !cut ? [] : [grown(cut, TINY)]; });
  const room = (p: Point) => {
    const face = faceAt(p);
    if (face >= 0) return roomId(faces[face] as View["faces"][number], face);
    return doorways.some(([left, top, right, bottom]) => p.x >= left && p.x <= right && p.y >= top && p.y <= bottom) ? undefined : "";
  };

  return { free: p => areaAt(p) > 0, step, route, near, room, spot, drop, start };
}
