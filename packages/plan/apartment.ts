import type { analyze } from "./engine.ts";
import { axis, contains } from "./geometry.ts";
import type { Box, Opening, Plan, Point } from "./model.ts";
import { waysOut } from "./ways-out.ts";

type View = ReturnType<typeof analyze>;

/** How far the landing at the front door and a balcony reach out, in millimetres. */
const LANDING = 1900, BALCONY = 1400;
/** Less than this is no place to stand. */
const NARROW = 700;
/** What a balcony has beside its door, on both sides. With less than this up to the next one, both are one balcony. */
const BESIDE = 600;
/** The stairs stand in a corner that the home leaves free if it is at least this large. Else they get a tower of their own. */
const STAIRS = { least: 2000, wide: 2600, out: 4200, door: 1000 } as const;
/** The stairs stay this far away from the front of any window or outside door, and this far beside it, where the cladding goes. */
const SIGHT = 2500, MARGIN = 150;
/** A corner deeper than this belongs to somebody else's windows. */
const DEEP = 8000;

/** An opening in an outside wall, by its distance from the start of the edge. */
export interface Hole { readonly from: number; readonly to: number; readonly kind: Opening["kind"] }
/** One straight outside wall of the building. Seen from outside it runs from left to right. */
export interface Edge {
  readonly from: Point;
  readonly to: Point;
  /** Where outside is, as a step of length 1. */
  readonly out: Point;
  /** Whether the building has an outer corner at its start and its end, rather than an inner one. */
  readonly corners: readonly [start: boolean, end: boolean];
  readonly holes: readonly Hole[];
}
/** A floor outside the home that people can stand on. */
export interface Deck {
  readonly box: Box;
  /** Its open sides, which need a railing. Where it meets another deck one walks on. */
  readonly rails: readonly { readonly from: Point; readonly to: Point; readonly out: Point }[];
  /** The landing at the front door leads to the stairs. Any other deck is a balcony. */
  readonly landing: boolean;
}
/** The building around one apartment. It repeats the outline of the home on every floor, with the stairs beside it. */
export interface Surround {
  readonly edges: readonly Edge[];
  readonly decks: readonly Deck[];
  /** Parts of the building that are not the home: the stairs, and the corner they stand in. */
  readonly core: readonly Box[];
  /** The middle of the front door and of the door to the stairs, on the face of the building, and where outside is. */
  readonly front?: { readonly at: Point; readonly out: Point };
  readonly stairs?: { readonly at: Point; readonly out: Point };
}

/** Plans saved before the mark do not say what they are. Of those only Banyan shares a wall with a neighbour. */
export const isApartment = ({ home, walls }: Pick<Plan, "home" | "walls">) => home ? home === "apartment" : walls.some(({ id }) => id === "neighbour");

const EMPTY = 0, HOME = 1, CORE = 2;
const overlaps = (a: Box, b: Box) => a[0] < b[0] + b[2] && a[0] + a[2] > b[0] && a[1] < b[1] + b[3] && a[1] + a[3] > b[1];
const ends = (box: Box) => [box[0], box[1], box[0] + box[2], box[1] + box[3]] as const;

/** The level cut into cells by every edge that matters, so that each cell is one thing as a whole. */
class Cells {
  readonly xs: readonly number[];
  readonly ys: readonly number[];
  readonly #of: Uint8Array;
  constructor(boxes: readonly Box[], lines: readonly Point[]) {
    const sorted = (values: number[]) => [...new Set(values)].sort((a, b) => a - b);
    this.xs = sorted([...boxes.flatMap(([x, , w]) => [x, x + w]), ...lines.map(p => p.x)]);
    this.ys = sorted([...boxes.flatMap(([, y, , h]) => [y, y + h]), ...lines.map(p => p.y)]);
    this.#of = new Uint8Array(Math.max(0, this.wide * this.high));
  }
  get wide() { return this.xs.length - 1; }
  get high() { return this.ys.length - 1; }
  at(i: number, j: number) { return i < 0 || j < 0 || i >= this.wide || j >= this.high ? EMPTY : this.#of[j * this.wide + i] as number; }
  set(i: number, j: number, what: number) { this.#of[j * this.wide + i] = what; }
  box(i: number, j: number): Box { const x = this.xs[i] as number, y = this.ys[j] as number; return [x, y, (this.xs[i + 1] as number) - x, (this.ys[j + 1] as number) - y]; }
  middle(i: number, j: number): Point { const [x, y, w, h] = this.box(i, j); return { x: x + w / 2, y: y + h / 2 }; }
  /** Every cell that lies in a box. Its sides have to be lines of the cells. */
  within([x, y, w, h]: Box, act: (i: number, j: number) => void) {
    for (let j = this.ys.indexOf(y); j < this.high && (this.ys[j] as number) < y + h; j++) for (let i = this.xs.indexOf(x); i < this.wide && (this.xs[i] as number) < x + w; i++) act(i, j);
  }
  /** What a cell at a point is. A point on a line has no cell of its own, so nobody may ask for one. */
  of({ x, y }: Point) { return this.at(this.xs.findLastIndex(value => value < x), this.ys.findLastIndex(value => value < y)); }
  /** All cells of some kinds, joined into as few boxes as rows and equal rows give. */
  joined(wanted: (what: number) => boolean): Box[] {
    const done: Box[] = [];
    let open: Box[] = [];
    for (let j = 0; j < this.high; j++) {
      const row: Box[] = [];
      for (let i = 0; i < this.wide; i++) {
        if (!wanted(this.at(i, j))) continue;
        const from = i;
        while (i + 1 < this.wide && wanted(this.at(i + 1, j))) i++;
        const x = this.xs[from] as number, y = this.ys[j] as number, above = open.find(box => box[0] === x && box[0] + box[2] === this.xs[i + 1]);
        row.push(above ? [x, above[1], above[2], (this.ys[j + 1] as number) - above[1]] : [x, y, (this.xs[i + 1] as number) - x, (this.ys[j + 1] as number) - y]);
      }
      done.push(...open.filter(box => !row.some(next => next[0] === box[0] && next[1] === box[1] && next[2] === box[2])));
      open = row;
    }
    return [...done, ...open];
  }
}

/** Marks the home: its rooms with the walls around them. Walls that enclose nothing are no building. */
function home(cells: Cells, walls: readonly Box[], view: View) {
  const WALL = 9, queue: [number, number][] = [];
  for (const box of walls) cells.within(box, (i, j) => cells.set(i, j, WALL));
  for (let j = 0; j < cells.high; j++) for (let i = 0; i < cells.wide; i++) {
    const p = cells.middle(i, j);
    if (cells.at(i, j) !== WALL && !view.faces.some(({ outline }) => contains(outline, p))) continue;
    if (cells.at(i, j) === WALL) continue;
    cells.set(i, j, HOME);
    queue.push([i, j]);
  }
  for (let next = queue.pop(); next; next = queue.pop()) {
    const [i, j] = next;
    for (const [a, b] of [[i - 1, j], [i + 1, j], [i, j - 1], [i, j + 1]] as const) if (cells.at(a, b) === WALL) { cells.set(a, b, HOME); queue.push([a, b]); }
  }
  for (const box of walls) cells.within(box, (i, j) => { if (cells.at(i, j) === WALL) cells.set(i, j, EMPTY); });
}

/** The outline of the building, each wall from left to right as seen from outside. */
function outline(cells: Cells, cuts: readonly { readonly box: Box; readonly kind: Opening["kind"] }[]): Edge[] {
  type Side = { readonly from: Point; readonly to: Point; readonly out: Point };
  const sides = new Map<string, Side[]>(), key = (p: Point) => `${p.x} ${p.y}`;
  const add = (side: Side) => sides.set(key(side.from), [...sides.get(key(side.from)) ?? [], side]);
  for (let j = 0; j < cells.high; j++) for (let i = 0; i < cells.wide; i++) {
    if (!cells.at(i, j)) continue;
    const [left, top, right, bottom] = ends(cells.box(i, j));
    if (!cells.at(i, j - 1)) add({ from: { x: right, y: top }, to: { x: left, y: top }, out: { x: 0, y: -1 } });
    if (!cells.at(i - 1, j)) add({ from: { x: left, y: top }, to: { x: left, y: bottom }, out: { x: -1, y: 0 } });
    if (!cells.at(i, j + 1)) add({ from: { x: left, y: bottom }, to: { x: right, y: bottom }, out: { x: 0, y: 1 } });
    if (!cells.at(i + 1, j)) add({ from: { x: right, y: bottom }, to: { x: right, y: top }, out: { x: 1, y: 0 } });
  }
  /** An outer corner turns away from outside. */
  const turns = (a: Side, b: Side) => a.out.x * b.out.y - a.out.y * b.out.x < 0;
  const edges: Edge[] = [];
  for (const start of [...sides.values()].flat()) {
    if (!sides.get(key(start.from))?.includes(start)) continue;
    const loop: Side[] = [];
    for (let side: Side | undefined = start; side;) {
      const from = sides.get(key(side.from)) as Side[];
      from.splice(from.indexOf(side), 1);
      const last = loop.at(-1);
      if (last && last.out.x === side.out.x && last.out.y === side.out.y) loop[loop.length - 1] = { ...last, to: side.to };
      else loop.push(side);
      // Two parts of a building that only touch at a corner stay apart.
      const before: Side = side, next: Side[] = sides.get(key(side.to)) ?? [];
      side = next.find(one => turns(before, one)) ?? next[0];
    }
    const first = loop[0] as Side, last = loop.at(-1) as Side;
    if (loop.length > 1 && first.out.x === last.out.x && first.out.y === last.out.y) { loop[0] = { ...first, from: last.from }; loop.pop(); }
    loop.forEach((side, i) => {
      const { from, to, out } = side, flat = out.x === 0, before = loop.at(i - 1) as Side, after = loop[(i + 1) % loop.length] as Side;
      const along = (x: number, y: number) => flat ? Math.abs(x - from.x) : Math.abs(y - from.y), long = along(to.x, to.y), line = flat ? from.y : from.x;
      const holes = cuts.flatMap(({ box, kind }): Hole[] => {
        const [left, top, right, bottom] = ends(box), face = out.x < 0 ? left : out.x > 0 ? right : out.y < 0 ? top : bottom;
        if (face !== line) return [];
        // The distance along the edge, which can run against the axis.
        const low = flat ? Math.min(from.x, to.x) : Math.min(from.y, to.y), high = flat ? Math.max(from.x, to.x) : Math.max(from.y, to.y), a = Math.max(low, flat ? left : top), b = Math.min(high, flat ? right : bottom);
        if (a >= b) return [];
        const s = along(a, a), t = along(b, b);
        return [{ from: Math.min(s, t), to: Math.max(s, t), kind }];
      }).sort((a, b) => a.from - b.from);
      if (long) edges.push({ from, to, out, corners: [turns(before, side), turns(side, after)], holes });
    });
  }
  return edges;
}

/** Lengths along a wall and outwards from it, as a box of the plan. */
const placed = (line: number, out: Point, [from, to]: readonly [number, number], [near, far]: readonly [number, number]): Box => {
  const a = line + (out.x + out.y) * near, b = line + (out.x + out.y) * far, low = Math.min(a, b);
  return out.x === 0 ? [from, low, to - from, far - near] : [low, from, far - near, to - from];
};

function build(plan: Plan, view: View): Surround | undefined {
  if (!view.faces.length) return undefined;
  const cuts = plan.openings.flatMap(({ id, kind }) => { const box = view.cuts.get(id); return box ? [{ box, kind }] : []; });
  const walls = [...[...view.solids.values()].flat(), ...cuts.map(({ box }) => box)], outlines = view.faces.flatMap(({ outline }) => outline);
  const bare = new Cells(walls, outlines);
  home(bare, walls, view);
  const own = bare.joined(what => what === HOME), x0 = Math.min(...own.map(b => b[0])), y0 = Math.min(...own.map(b => b[1])), x1 = Math.max(...own.map(b => b[0] + b[2])), y1 = Math.max(...own.map(b => b[1] + b[3]));
  const clear = (box: Box, others: readonly Box[] = own) => box[2] > 0 && box[3] > 0 && !others.some(one => overlaps(one, box));
  /** How far one can go out from a wall before something is in the way. */
  const room = (line: number, out: Point, span: readonly [number, number], most: number) => own.reduce((least, one) => {
    if (!overlaps(one, placed(line, out, span, [0, most]))) return least;
    const [left, top, right, bottom] = ends(one), face = out.x > 0 ? left : out.x < 0 ? right : out.y > 0 ? top : bottom;
    return Math.min(least, Math.max(0, (face - line) * (out.x + out.y)));
  }, most);

  const level = new Map(plan.walls.map(wall => [wall.id, axis(wall).horizontal]));
  const exits = waysOut(plan, view).map(({ cut, into }) => {
    const out = { x: -into.x, y: -into.y }, flat = into.x === 0, [left, top, right, bottom] = ends(cut);
    return { out, flat, thick: flat ? cut[3] : cut[2], line: out.x < 0 ? left : out.x > 0 ? right : out.y < 0 ? top : bottom, span: (flat ? [left, right] : [top, bottom]) as readonly [number, number] };
  });
  /** What lies in front of the openings that lead outside. */
  const sights = plan.openings.flatMap(({ id, host }): Box[] => {
    const cut = view.cuts.get(id), flat = level.get(host) === true;
    if (!cut || clear(cut)) return [];
    const [left, top, right, bottom] = ends(cut), span = flat ? [left, right] as const : [top, bottom] as const;
    return [-1, 1].flatMap(by => {
      const out = flat ? { x: 0, y: by } : { x: by, y: 0 }, line = flat ? (by < 0 ? top : bottom) : by < 0 ? left : right;
      return clear(placed(line, out, span, [0, 1])) ? [placed(line, out, [span[0] - MARGIN, span[1] + MARGIN], [0, SIGHT])] : [];
    });
  });
  const decks: { box: Box; landing: boolean }[] = [], core: Box[] = [];
  let stairs: Surround["stairs"], front: Surround["front"];
  const point = (flat: boolean, along: number, across: number): Point => flat ? { x: along, y: across } : { x: across, y: along };
  const [main, ...others] = exits;
  if (main) {
    const { out, flat, line, span, thick } = main, sign = out.x + out.y, far = flat ? [x0, x1] as const : [y0, y1] as const, deep = room(line, out, span, LANDING);
    front = { at: point(flat, (span[0] + span[1]) / 2, line), out };
    if (deep >= NARROW) {
      // The landing runs along the whole side of the building, or up to what stands in its way.
      const reach = [...span] as [number, number], cellsAlong = [...new Set([...flat ? bare.xs : bare.ys, ...sights.flatMap(([x, y, w, h]) => flat ? [x, x + w] : [y, y + h])])].filter(value => value >= far[0] && value <= far[1]).sort((a, b) => a - b);
      let corner: { from: number; to: number; deep: number } | undefined;
      for (const side of [0, 1] as const) {
        const steps = side ? cellsAlong.filter(value => value > span[1]) : cellsAlong.filter(value => value < span[0]).reverse();
        for (const next of steps) {
          const part: readonly [number, number] = side ? [reach[1], next] : [next, reach[0]], back = { x: -out.x, y: -out.y };
          if (!clear(placed(line, out, part, [0, deep]))) break;
          // Where the home steps back, the building goes on behind the landing. Nobody's window may end up inside it.
          const free = room(line, back, part, DEEP + 1);
          if (free > 0) {
            const behind = placed(line, back, part, [0, free]);
            if (free > DEEP || !clear(behind, sights)) break;
            core.push(behind);
            corner = corner && (corner.to === part[0] || corner.from === part[1]) ? { from: Math.min(corner.from, part[0]), to: Math.max(corner.to, part[1]), deep: Math.min(corner.deep, free) } : { from: part[0], to: part[1], deep: free };
          }
          reach[side] = next;
        }
      }
      decks.push({ box: placed(line, out, reach, [0, deep]), landing: true });
      if (corner && corner.to - corner.from >= STAIRS.least && corner.deep >= STAIRS.least) stairs = { at: point(flat, (corner.from + corner.to) / 2, line), out };
      else {
        // At the end of the landing that is nearer to the front door, if it gets that far.
        const sides = ([0, 1] as const).filter(side => reach[side] === far[side]).sort((a, b) => Math.abs(reach[a] - span[a]) - Math.abs(reach[b] - span[b]));
        // A tower that would hide a window is only as deep as the landing, or stands at the other end.
        const towers = sides.flatMap(side => [Math.max(STAIRS.out, deep), deep].map(far => {
          const end = reach[side];
          return { box: placed(line, out, side ? [end, end + STAIRS.wide] : [end - STAIRS.wide, end], [-thick, far]), at: point(flat, end, line + sign * deep / 2), out: point(flat, side ? -1 : 1, 0) };
        }));
        const tower = towers.find(({ box }) => clear(box, sights));
        if (tower) { core.push(tower.box); stairs = { at: tower.at, out: tower.out }; }
      }
    }
  }
  const taken = [...own, ...core];
  /** What is left of a box beside the decks that are there already, in boxes of its own. */
  const left = (box: Box) => {
    const there = decks.map(one => one.box).filter(one => overlaps(one, box)), cells = new Cells([box, ...there], []);
    cells.within(box, (i, j) => cells.set(i, j, HOME));
    for (const one of there) cells.within(one, (i, j) => cells.set(i, j, EMPTY));
    return cells.joined(what => what === HOME);
  };
  for (const { out, flat, line, span } of others) {
    // A deck that is there already can hold this door, or only a part of it. The rest gets a balcony that joins it.
    const threshold = placed(line, out, span, [0, 1]), rest = left(threshold);
    if (!rest.length) continue;
    const wide = [span[0] - BESIDE, span[1] + BESIDE] as [number, number];
    for (const { box } of decks) {
      if (!overlaps(box, placed(line, out, [wide[0] - BESIDE, wide[1] + BESIDE], [0, 1]))) continue;
      const [x, y, right, bottom] = ends(box), from = flat ? x : y, to = flat ? right : bottom;
      if (to < wide[0]) wide[0] = to; else if (from > wide[1]) wide[1] = from;
    }
    const held = rest.length > 1 || rest[0]?.[flat ? 2 : 3] !== span[1] - span[0], free = room(line, out, span, NARROW);
    const places = [wide, [span[0] - BESIDE, span[1] + BESIDE] as const, span].flatMap(wide => [BALCONY, NARROW, ...held && free ? [free] : []].map(deep => placed(line, out, wide, [0, deep])));
    const place = places.find(box => clear(box, taken));
    if (place) decks.push(...left(place).map(box => ({ box, landing: false })));
  }

  // The whole building, with what was added beside the home.
  const cells = new Cells([...walls, ...core, ...decks.map(({ box }) => box)], outlines);
  for (const box of core) cells.within(box, (i, j) => cells.set(i, j, CORE));
  for (const box of own) cells.within(box, (i, j) => cells.set(i, j, HOME));
  const rails = ({ box }: { readonly box: Box }): Deck["rails"] => {
    const firm = [...taken, ...decks.map(one => one.box)];
    const [left, top, right, bottom] = ends(box), sides = [
      { from: { x: right, y: top }, to: { x: left, y: top }, out: { x: 0, y: -1 } }, { from: { x: left, y: top }, to: { x: left, y: bottom }, out: { x: -1, y: 0 } },
      { from: { x: left, y: bottom }, to: { x: right, y: bottom }, out: { x: 0, y: 1 } }, { from: { x: right, y: bottom }, to: { x: right, y: top }, out: { x: 1, y: 0 } },
    ];
    return sides.flatMap(({ from, to, out }) => {
      const flat = out.x === 0, a = flat ? from.x : from.y, b = flat ? to.x : to.y, line = flat ? from.y : from.x, low = Math.min(a, b), high = Math.max(a, b);
      const open: [number, number][] = [], lines = (flat ? cells.xs : cells.ys).filter(value => value >= low && value <= high);
      for (let i = 1; i < lines.length; i++) {
        const part = [lines[i - 1] as number, lines[i] as number] as const, last = open.at(-1);
        if (!clear(placed(line, out, part, [0, 1]), firm)) continue;
        if (last && last[1] === part[0]) last[1] = part[1]; else open.push([...part]);
      }
      return open.map(([from, to]) => a < b ? { from: point(flat, from, line), to: point(flat, to, line), out } : { from: point(flat, to, line), to: point(flat, from, line), out });
    });
  };
  return { edges: outline(cells, cuts), decks: decks.map(deck => ({ ...deck, rails: rails(deck) })), core: cells.joined(what => what === CORE), ...(front && { front }), ...(stairs && { stairs }) };
}

const KNOWN = new WeakMap<View, { readonly surround: Surround | undefined }>();
/** The building around an apartment, or nothing for a house and for a plan without a closed room. */
export function surroundOf(plan: Plan, view: View): Surround | undefined {
  if (!isApartment(plan)) return undefined;
  const known = KNOWN.get(view) ?? { surround: build(plan, view) };
  KNOWN.set(view, known);
  return known.surround;
}

/** Where nobody can stand outside an apartment: everything in `limit` that is neither home nor deck, because it is in the air. */
export function beyond(plan: Plan, view: View, limit: Box): Box[] {
  const surround = surroundOf(plan, view);
  if (!surround) return [];
  const walls = [...view.solids.values(), ...[...view.cuts.values()].map(box => [box])].flat(), decks = surround.decks.map(({ box }) => box);
  const cells = new Cells([...walls, ...decks, limit], view.faces.flatMap(({ outline }) => outline));
  home(cells, walls, view);
  for (const box of decks) cells.within(box, (i, j) => cells.set(i, j, CORE));
  return cells.joined(what => what === EMPTY);
}
