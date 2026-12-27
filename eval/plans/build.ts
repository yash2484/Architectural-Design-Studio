import { piece } from "../../fixtures/willow.ts";
import type { Box, FurnitureKind, Item, Opening, Plan, Point, Wall } from "../../packages/plan/model.ts";
import type { Brief, RoomKey, Side } from "../../packages/layout/brief.ts";

/**
 * Turns a hand-drawn sketch of a home into a plan. The sketch says which room lies where, how large it is and where the
 * doors are. This file only draws the walls, puts windows in the middle of outside walls and furnishes the given rooms.
 *
 * Every sketch has its front door in the south. `turn` and `mirror` lay the finished home the way its brief asks.
 */
export interface Sketch {
  readonly size: readonly [width: number, depth: number];
  /** Clear widths of the columns from west to east and of the rows from north to south. One 0 takes the rest. */
  readonly cols: readonly number[];
  readonly rows: readonly number[];
  /** One letter for each column and row: L living, K kitchen, B bath, 1 to 3 bedrooms, H hall. */
  readonly map: readonly string[];
  /**
   * Doors as `H1<`: from H, swinging into 1, at the low end of their common wall. `>` is the high end, `=` the middle and
   * `@600` that far from the low end. `LH~=` is a passage, `!` swings into the first room and `:1200` sets the width.
   * `-H<` is the front door.
   */
  readonly ways: string;
  readonly turn?: 0 | 1 | 2 | 3;
  readonly mirror?: true;
  /** Sides of the sketch against a neighbour, as `nesw`. */
  readonly neighbours?: string;
  readonly outlook?: string;
  readonly areas?: Brief["areas"];
  readonly near?: Brief["near"];
  /** How many ways to furnish a room to pass over, where the first ones look or work badly. */
  readonly skip?: Readonly<Record<string, number>>;
}

const ROOMS: Readonly<Record<string, readonly [RoomKey, string]>> = {
  L: ["living", "Living"], K: ["kitchen", "Kitchen"], B: ["bath", "Bath"], H: ["hall", "Hall"],
  1: ["bedroom-1", "Main bedroom"], 2: ["bedroom-2", "Bedroom 2"], 3: ["bedroom-3", "Bedroom 3"],
};
const CLOCK: readonly Side[] = ["north", "east", "south", "west"];

/** A straight piece of a room's edge between two wall faces, and what lies behind it. */
interface Edge { readonly room: string; readonly behind: string; readonly side: number; readonly face: number; readonly lo: number; readonly hi: number; readonly wall: string }

function lines(size: number, clear: readonly number[]) {
  const rest = size - 400 - 100 * (clear.length - 1) - clear.reduce((a, b) => a + b, 0), at = [100];
  let sum = 200;
  clear.forEach((own, i) => { sum += own || rest; at.push(i === clear.length - 1 ? size - 100 : sum + 50); sum += 100; });
  if (rest < 0 || !clear.includes(0)) throw new Error(`The sizes ${clear} do not fill ${size}`);
  return at;
}

function shell({ size: [width, depth], cols, rows, map }: Sketch) {
  const xs = lines(width, cols), ys = lines(depth, rows), walls: Wall[] = [], edges: Edge[] = [];
  const cell = (r: number, c: number) => map[r]?.[c] ?? "-";
  if (map.length !== rows.length || map.some(row => row.length !== cols.length)) throw new Error("The map does not match its columns and rows");
  // Once along the horizontal lines and once along the vertical ones.
  for (const flat of [true, false]) {
    const across = flat ? ys : xs, along = flat ? xs : ys, at = (k: number, i: number) => flat ? cell(k, i) : cell(i, k);
    across.forEach((value, k) => {
      const outer = k === 0 || k === across.length - 1, half = outer ? 100 : 50;
      let from = -1;
      for (let i = 0; i < along.length; i++) {
        const split = i < along.length - 1 && at(k - 1, i) !== at(k, i);
        if (split && from < 0) from = i;
        if (split || from < 0) continue;
        const point = (n: number): Point => flat ? { x: along[n] as number, y: value } : { x: value, y: along[n] as number };
        walls.push({ id: `wall-${walls.length + 1}`, start: point(from), end: point(i), thickness: 2 * half });
        for (const [mine, other, side] of [[k - 1, k, flat ? 2 : 1], [k, k - 1, flat ? 0 : 3]] as const) {
          for (let a = from; a < i; a++) {
            let b = a + 1;
            while (b < i && at(mine, b) === at(mine, a) && at(other, b) === at(other, a)) b++;
            const room = at(mine, a), end = (n: number, inward: 1 | -1) => (along[n] as number) + inward * (n === 0 || n === along.length - 1 ? 100 : 50);
            if (room !== "-") edges.push({ room, behind: at(other, a), side, face: value + (mine < k ? -half : half), lo: end(a, 1), hi: end(b, -1), wall: `wall-${walls.length}` });
            a = b - 1;
          }
        }
        from = -1;
      }
    });
  }
  return { xs, ys, walls, edges, cell };
}

/** A box along an edge, `off` from its low end, reaching `deep` into the room and beginning `from` its face. */
const along = ({ side, face, lo }: Edge, off: number, long: number, deep: number, from = 0): Box => side === 0 ? [lo + off, face + from, long, deep] :
  side === 2 ? [lo + off, face - from - deep, long, deep] : side === 3 ? [face + from, lo + off, deep, long] : [face - from - deep, lo + off, deep, long];
const hits = (a: Box, b: Box) => a[0] < b[0] + b[2] && a[0] + a[2] > b[0] && a[1] < b[1] + b[3] && a[1] + a[3] > b[1];
const middle = ([x, y, w, h]: Box): Point => ({ x: x + w / 2, y: y + h / 2 });
const far = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
type Piece = Omit<Item, "id">;
/** The side of the back before any turn, as in the studio: north for most, east for a washbasin and south for a sofa. */
const backOf = (kind: FurnitureKind | undefined) => kind === "vanity" ? 1 : kind === "sofa" ? 2 : 0;
/** The turn that puts the back of a piece to a side. */
const turnTo = (kind: FurnitureKind, side: number) => (side + 4 - backOf(kind)) % 4 * 90 as 0 | 90 | 180 | 270;
/** Furniture that is set down together. `body` is what it covers and `keep` what stays free for a person. */
interface Spot { readonly items: readonly Piece[]; readonly body: readonly Box[]; readonly keep: readonly Box[] }

const offsets = (room: number, first: "corner" | "middle") => {
  if (room < 0) return [];
  const steps = Array.from({ length: Math.floor(room / 100) + 1 }, (_, i) => i * 100), centre = Math.floor(room / 2);
  return first === "corner" ? [0, room, ...steps.slice(1)] : [centre, ...steps.sort((a, b) => Math.abs(a - centre) - Math.abs(b - centre))];
};
/** Things side by side with their backs to a wall. */
function row(edges: readonly Edge[], parts: readonly (readonly [FurnitureKind, number, number])[], room: number, first: "corner" | "middle" = "corner"): Spot[] {
  const long = parts.reduce((sum, [, w]) => sum + w, 0), deep = Math.max(...parts.map(([, , d]) => d));
  return edges.flatMap(edge => offsets(edge.hi - edge.lo - long, first).map(off => {
    let from = off;
    const items = parts.map(([kind, w, d]) => { const box = along(edge, from, w, d); from += w; return piece(kind, box, turnTo(kind, edge.side)); });
    return { items, body: [along(edge, off, long, deep)], keep: [along(edge, off, long, room, deep)] };
  }));
}
function beds(edges: readonly Edge[], width: number, sides: "both" | "one"): Spot[] {
  const way = 600;
  return edges.flatMap(edge => {
    const length = edge.hi - edge.lo, back = (off: number) => piece("bed", along(edge, off, width, 2000), edge.side * 90 as 0 | 90 | 180 | 270);
    if (sides === "both") return offsets(length - width - 2 * way, "middle").map(off => ({
      items: [back(off + way), ...[off + way - 450, off + way + width].map(at => piece("nightstand", along(edge, at + 25, 400, 400), edge.side * 90 as 0 | 90 | 180 | 270))],
      body: [along(edge, off + way, width, 2000), along(edge, off + 100, 500, 425), along(edge, off + way + width, 500, 425)],
      keep: [along(edge, off, way, 1500, 500), along(edge, off + way + width, way, 1500, 500)],
    }));
    return length < width + way ? [] : [0, length - width].map(off => ({ items: [back(off)], body: [along(edge, off, width, 2000)], keep: [along(edge, off ? off - way : width, way, 2000)] }));
  });
}
/** A table with two chairs on each long side. A short side may touch a wall. */
function tables([left, top, right, bottom]: readonly [number, number, number, number], long: number): Spot[] {
  const spots: Spot[] = [], deep = 800, out = 400, way = 550;
  for (const flat of [true, false]) {
    const w = flat ? long : deep + 2 * out, h = flat ? deep + 2 * out : long;
    const xs = [...new Set([left, right - w, ...Array.from({ length: Math.max(0, Math.floor((right - left - w) / 200)) }, (_, i) => left + i * 200)])], ys = [...new Set([top, bottom - h, ...Array.from({ length: Math.max(0, Math.floor((bottom - top - h) / 200)) }, (_, i) => top + i * 200)])];
    for (const x of xs) for (const y of ys) {
      const items: Piece[] = [piece("dining-table", flat ? [x, y + out, long, deep] : [x + out, y, deep, long], flat ? 0 : 90)];
      for (const at of [long / 4, 3 * long / 4]) items.push(...flat ?
        [piece("dining-chair", [x + at - 210, y, 420, 500], 180), piece("dining-chair", [x + at - 210, y + h - 500, 420, 500], 0)] :
        [piece("dining-chair", [x, y + at - 210, 500, 420], 90), piece("dining-chair", [x + w - 500, y + at - 210, 500, 420], 270)]);
      spots.push({ items, body: [[x, y, w, h]], keep: flat ? [[x, y - way, w, way], [x, y + h, w, way]] : [[x - way, y, way, h], [x + w, y, way, h]] });
    }
  }
  return spots;
}

type Choice = (placed: readonly Spot[]) => Spot[];
/** Whole ways to furnish a room, the most generous first. */
function recipes(room: string, edges: readonly Edge[], frame: readonly [number, number, number, number], open: boolean, door: Point): Choice[][] {
  const from = (spots: Spot[], score: (spot: Spot) => number) => spots.map(spot => ({ spot, value: score(spot) })).sort((a, b) => a.value - b.value).map(({ spot }) => spot);
  const at = (spot: Spot) => middle(spot.body[0] as Box), always = (spots: Spot[]): Choice => () => spots;
  const run = (fridge: number, sink: number, hob: number, way: number) => row(edges, [["fridge", fridge, 600], ["sink-counter", sink, 600], ["hob-counter", hob, 600]], way);
  if (room === "K") return [
    ...([[700, 1400, 1100, 1000], [600, 1200, 900, 900], [600, 1000, 800, 800], [600, 800, 600, 800]] as const).map(([a, b, c, d]) => [always(run(a, b, c, d))]),
    [always(row(edges, [["sink-counter", 1000, 600], ["hob-counter", 600, 600]], 700)), always(row(edges, [["fridge", 600, 600]], 600))],
    [always(row(edges, [["sink-counter", 800, 600]], 700)), always(row(edges, [["hob-counter", 600, 600]], 700)), always(row(edges, [["fridge", 600, 600]], 600))],
  ];
  if (room === "B") return ([["bathtub", 1700, 750, 800], ["shower", 900, 900, 600], ["shower", 800, 800, 600]] as const).map(([kind, w, d, basin]) =>
    [always(row(edges, [[kind, w, d]], 500)), always(row(edges, [["vanity", basin, 460]], 600)), always(row(edges, [["toilet", 400, 680]], 550))]);
  if (room === "L") return [[2200, 1600], [2000, 1400], [1800, 1400]].map(([sofa = 0, table = 0]): Choice[] => {
    const seats = row(edges, [["sofa", sofa, 900]], 950, "middle").map((spot): Spot => {
      const [{ rotation = 0, footprint } = { footprint: [0, 0, 0, 0] as Box }] = spot.items, { x, y } = middle(footprint), [dx, dy] = [[0, -1], [1, 0], [0, 1], [-1, 0]][rotation / 90] as [number, number];
      const low: Box = rotation % 180 ? [x + dx * 1100 - 250, y - 500, 500, 1000] : [x - 500, y + dy * 1100 - 250, 1000, 500];
      return { ...spot, items: [...spot.items, piece("coffee-table", low)], body: [...spot.body, low] };
    });
    // Cook far from the front door, eat near the kitchen, and sit away from both.
    const cook: Choice[] = open ? [always(from([...run(700, 1400, 1100, 1000), ...run(600, 1200, 900, 900)], spot => -far(at(spot), door)))] : [];
    return [...cook,
      ([kitchen]) => from(tables(frame, table), spot => far(at(spot), kitchen ? at(kitchen) : door)),
      placed => from(seats, spot => -Math.min(...placed.map(other => far(at(spot), at(other))))),
    ];
  });
  if (!"123".includes(room)) return [[]];
  const main = room === "1", wide = [1800, 1500, 1200, 1000].map(w => row(edges, [["wardrobe", w, 600]], 650));
  const sleep = main ? [beds(edges, 1600, "both"), beds(edges, 1400, "both"), beds(edges, 1600, "one"), beds(edges, 1400, "one")] :
    [beds(edges, 1400, "both"), beds(edges, 1400, "one"), beds(edges, 900, "one")];
  return sleep.flatMap(bed => wide.map(wardrobe => [always(bed), always(wardrobe)]));
}

function furnish(room: string, plan: ReturnType<typeof shell>, taken: readonly Box[], door: Point, open: boolean, skip: number): readonly Piece[] {
  const edges = plan.edges.filter(edge => edge.room === room), solid = plan.walls.map(({ start, end, thickness }): Box => {
    const half = thickness / 2; return [Math.min(start.x, end.x) - half, Math.min(start.y, end.y) - half, Math.abs(end.x - start.x) + thickness, Math.abs(end.y - start.y) + thickness];
  });
  const xs = edges.filter(({ side }) => side % 2).map(({ face }) => face), ys = edges.filter(({ side }) => !(side % 2)).map(({ face }) => face);
  const frame = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] as const;
  const inside = (box: Box) => { const { x, y } = middle(box), c = plan.xs.findIndex(value => value > x) - 1, r = plan.ys.findIndex(value => value > y) - 1; return plan.cell(r, c) === room && !solid.some(wall => hits(wall, box)); };
  let left = skip;
  const fill = (choices: readonly Choice[], placed: readonly Spot[]): readonly Spot[] | undefined => {
    const [choice, ...rest] = choices;
    if (!choice) return left-- > 0 ? undefined : placed;
    for (const spot of choice(placed)) {
      if (![...spot.body, ...spot.keep].every(inside) || spot.body.some(box => taken.some(other => hits(box, other)))) continue;
      if (placed.some(other => spot.body.some(box => [...other.body, ...other.keep].some(by => hits(box, by))) || spot.keep.some(box => other.body.some(by => hits(box, by))))) continue;
      const found = fill(rest, [...placed, spot]);
      if (found) return found;
    }
    return undefined;
  };
  for (const choices of recipes(room, edges, frame, open, door)) { const found = fill(choices, []); if (found) return found.flatMap(({ items }) => items); }
  throw new Error(`No way to furnish ${room}`);
}

/** A quarter turn clockwise. The low end of a vertical wall becomes the right end of a horizontal one. */
const turned = (plan: Plan, depth: number): Plan => laid(plan, ({ x, y }) => ({ x: depth - y, y: x }), true, flat => flat ? { hinge: false, swing: true } : { hinge: true, swing: false });
const mirrored = (plan: Plan, width: number): Plan => laid(plan, ({ x, y }) => ({ x: width - x, y }), false, flat => ({ hinge: flat, swing: !flat }));
function laid(plan: Plan, to: (p: Point) => Point, turn: boolean, flips: (flat: boolean) => { hinge: boolean; swing: boolean }): Plan {
  const flat = new Map(plan.walls.map(({ id, start, end }) => [id, start.y === end.y]));
  return {
    ...plan,
    walls: plan.walls.map(wall => ({ ...wall, start: to(wall.start), end: to(wall.end) })),
    rooms: plan.rooms.map(room => ({ ...room, anchor: to(room.anchor) })),
    openings: plan.openings.map(opening => {
      if (opening.kind !== "door") return opening;
      const flip = flips(flat.get(opening.host) === true);
      return { ...opening, hinge: (opening.hinge === "min") === flip.hinge ? "max" : "min", swing: (opening.swing === "negative") === flip.swing ? "positive" : "negative" };
    }),
    items: plan.items.map(item => {
      const [, , w, h] = item.footprint, { x, y } = to(middle(item.footprint)), rotation = item.rotation ?? 0;
      // A back in the east or west changes sides in a mirror even without a turn.
      const sideways = 180 * (backOf(item.kind) % 2);
      return { ...item, footprint: [x - w / 2, y - h / 2, w, h], rotation: (turn ? rotation + 90 : 360 - rotation + sideways) % 360 as 0 | 90 | 180 | 270 };
    }),
  };
}

export function draw(sketch: Sketch): { readonly brief: Brief; readonly plan: Plan } {
  const plan = shell(sketch), { map, ways, turn = 0, mirror, neighbours = "", skip = {} } = sketch, [width, depth] = sketch.size;
  const openings: Opening[] = [], taken: Box[] = [], letters = [...new Set(map.join(""))].sort();
  const longest = (edges: readonly Edge[]) => [...edges].sort((a, b) => b.hi - b.lo - a.hi + a.lo)[0];
  const startOf = (id: string) => { const wall = plan.walls.find(each => each.id === id) as Wall; return wall.start.y === wall.end.y ? wall.start.x : wall.start.y; };
  let door: Point = { x: 0, y: 0 }, entrance: { edge: Edge; lo: number; hi: number } | undefined;
  for (const text of ways.split(" ")) {
    const [, a = "", b = "", passage, place = "", back, own] = /^(.)(.)(~)?([<>=]|@\d+)(!)?(?::(\d+))?$/.exec(text) ?? [];
    const edge = longest(plan.edges.filter(({ room, behind, side }) => room === b && behind === a && (a !== "-" || side === 2)));
    if (!edge) throw new Error(`${text} joins no two rooms`);
    const size = own ? Number(own) : passage ? 1200 : a === "-" ? 900 : b === "B" ? 800 : 900, room = edge.hi - edge.lo - size;
    const off = place === "<" ? 100 : place === ">" ? room - 100 : place === "=" ? Math.round(room / 2) : Number(place.slice(1));
    // Seen from b, its own side of the wall lies down or right of it when the wall is in the north or west.
    const into = edge.side === 0 || edge.side === 3, lo = edge.lo + off, thick = a === "-" ? 200 : 100;
    openings.push({ id: `${a === "-" ? "front" : passage ? "passage" : "door"}-${openings.length + 1}`, host: edge.wall, kind: passage ? "passage" : "door", offset: lo - startOf(edge.wall), width: size,
      ...passage ? {} : { hinge: place === ">" ? "max" as const : "min" as const, swing: into !== Boolean(back) ? "positive" as const : "negative" as const } });
    // The whole square of a swing stays free, and a step on the other side.
    taken.push(along(edge, off, size, back || passage ? 700 : size), along(edge, off, size, back ? size : 700, -thick - (back ? size : 700)));
    if (a === "-") { door = middle(along(edge, off, size, 100)); entrance = { edge, lo, hi: lo + size }; }
  }
  for (const room of letters) {
    let outer = plan.edges.filter(edge => edge.room === room && edge.behind === "-" && !neighbours.includes("nesw"[edge.side] as string));
    outer = outer.flatMap(edge => edge !== entrance?.edge ? [edge] : [{ ...edge, hi: entrance.lo - 100 }, { ...edge, lo: entrance.hi + 100 }]);
    const [most, least] = room === "L" ? [2400, 1200] : room === "K" ? [1200, 600] : room === "B" ? [700, 500] : room === "H" ? [0, 1] : [1800, 1200];
    const chosen = room === "L" ? outer : [longest(outer)];
    for (const edge of chosen) {
      const size = edge ? Math.min(most, Math.floor((edge.hi - edge.lo - 200) / 100) * 100) : 0;
      if (edge && size >= least) openings.push({ id: `window-${openings.length + 1}`, host: edge.wall, kind: "window", offset: Math.round((edge.lo + edge.hi - size) / 2) - startOf(edge.wall), width: size });
    }
  }
  const open = !letters.includes("K");
  const items = letters.flatMap(room => room === "H" ? [] : furnish(room, plan, taken, door, open, skip[room] ?? 0)).map((item, i) => ({ ...item, id: `item-${i + 1}` }));
  const rooms = letters.map(letter => {
    const r = map.findIndex(row => row.includes(letter)), c = (map[r] as string).indexOf(letter), [id, name] = ROOMS[letter] as readonly [RoomKey, string];
    const between = (values: readonly number[], i: number) => Math.round(((values[i] as number) + (values[i + 1] as number)) / 2);
    return { id, name, anchor: { x: between(plan.xs, c), y: between(plan.ys, r) } };
  });
  let done: Plan = { revision: 0, level: { id: "ground", elevation: 0 }, walls: plan.walls, openings, rooms, items, furnished: true };
  if (mirror) done = mirrored(done, width);
  for (let i = 0; i < turn; i++) done = turned(done, i % 2 ? width : depth);
  const side = (letter: string) => { const k = "nesw".indexOf(letter), seen = mirror && k % 2 ? 4 - k : k; return CLOCK[(seen + turn) % 4] as Side; };
  const { areas, near, outlook } = sketch;
  return {
    plan: done,
    brief: {
      version: 1, width: turn % 2 ? depth : width, depth: turn % 2 ? width : depth, bedrooms: letters.includes("3") ? 3 : 2, bathrooms: 1,
      kitchen: open ? "open" : "separate", entry: side("s"),
      ...neighbours ? { neighbours: [...neighbours].map(side) } : {}, ...areas ? { areas } : {}, ...near ? { near } : {}, ...outlook ? { outlook: side(outlook) } : {},
    },
  };
}
