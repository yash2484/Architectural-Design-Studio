import type { Box, Item, Opening, Plan, Point, Wall } from "../plan/model.ts";
import { type Cell, clearOf, FRAME, type Sketch } from "./arrange.ts";
import { furnishBath } from "./bath.ts";
import { furnishBedroom } from "./bedroom.ts";
import { type Brief, type RoomKey, SIDES } from "./brief.ts";
import { furnishKitchen } from "./kitchen.ts";
import { furnishLiving, type Gate } from "./living.ts";
import { against, ALL, along, bottom, common, meets, middle, opposite, type Piece, piece, right, type SideIndex, type Span, without } from "./place.ts";
import { type Door, doorstep, type Empty, type Furnished, type Glass, leafBox, type Slot, swingBox } from "./room.ts";
import { DOOR, FRONT_DOOR, INNER, isPublic, JAMB, OUTER, roomName } from "./rules.ts";

/** The second half of the search: a sketch with walls, doors, windows and furniture. */
export interface Home { readonly plan: Plan; readonly sketch: Sketch; readonly flaws: number; /** Which rooms open into which, sorted. */ readonly links: readonly string[] }

/** What an opening keeps from the edge of a cell: half a wall and the jamb. */
const EDGE = INNER / 2 + JAMB;

/** The side of cell `a` at which `b` lies, and the stretch that they share. */
function border(a: Box, b: Box): (Span & { readonly side: SideIndex }) | undefined {
  const across = { from: Math.max(a[0], b[0]), to: Math.min(right(a), right(b)) }, down = { from: Math.max(a[1], b[1]), to: Math.min(bottom(a), bottom(b)) };
  const found = a[1] === bottom(b) ? { side: 0, ...across } : right(a) === b[0] ? { side: 1, ...down } : bottom(a) === b[1] ? { side: 2, ...across } : a[0] === right(b) ? { side: 3, ...down } : undefined;
  return found && found.to > found.from ? found as Span & { side: SideIndex } : undefined;
}
const inset = ({ from, to }: Span, by: number): Span => ({ from: from + by, to: to - by });

interface Front { readonly cell: Cell; readonly door: Omit<Door, "leads"> }
/** Places for the front door: into the hall if it reaches the entry side, else into the living room. */
function fronts(brief: Brief, cells: readonly Cell[], atSide: (cell: Cell, side: SideIndex) => boolean): Front[] {
  const side = SIDES.indexOf(brief.entry) as SideIndex, found: (Front & { readonly rank: number })[] = [];
  for (const cell of cells) {
    if (!isPublic(cell.room) || !atSide(cell, side)) continue;
    const { from, to } = inset(along(cell.box, side), EDGE), last = to - FRONT_DOOR, depth = (side % 2 ? cell.box[2] : cell.box[3]) - INNER;
    if (last < from) continue;
    const door = (at: number, hinge: "min" | "max") => ({ side, at, width: FRONT_DOOR, hinge });
    const rank = cell.room === "hall" ? 0 : 10;
    found.push({ cell, door: door(from, "min"), rank }, { cell, door: door(last, "max"), rank: rank + 0.1 });
    // In the middle of a long wall the open door needs a deep room behind it.
    if (last - from > 1500 && depth > 1500) found.push({ cell, door: door(Math.round((from + last) / 20) * 10, "min"), rank: rank + 1 });
  }
  return found.sort((a, b) => a.rank - b.rank);
}

/** Rooms that are furnished already. The same room turns up in many sketches, often in another place. */
export type Known = Map<string, Furnished | undefined>;
function furnish(room: Empty, known: Known): Furnished | undefined {
  const { key, box: [x, y, w, h], slots, glass } = room, off = ({ side }: { readonly side: SideIndex }) => side % 2 ? y : x;
  const own = { ...room, box: [0, 0, w, h] as const, slots: slots.map(slot => ({ ...slot, from: slot.from - off(slot), to: slot.to - off(slot) })), glass: glass.map(each => ({ ...each, from: each.from - off(each), to: each.to - off(each) })) };
  const name = `${key === "bedroom-3" ? "bedroom-2" : key}/${w}/${h}/${own.slots.map(slot => `${slot.side}${slot.from}-${slot.to}${slot.leads}`).join()}/${own.glass.map(each => `${each.side}${each.from}-${each.to}`).join()}`;
  if (!known.has(name)) known.set(name, key === "bath" ? furnishBath(own) : key === "kitchen" ? furnishKitchen(own) : furnishBedroom(own, key === "bedroom-1"));
  const done = known.get(name);
  return done && {
    ...done, door: { ...done.door, at: done.door.at + off(done.door) }, windows: done.windows.map(pane => ({ ...pane, at: pane.at + off(pane) })),
    items: done.items.map(item => ({ ...item, footprint: [item.footprint[0] + x, item.footprint[1] + y, item.footprint[2], item.footprint[3]] })),
  };
}

/** Every door towards a room and its own furniture are chosen together, and the living room comes last, around all doors. */
export function buildHome(brief: Brief, sketch: Sketch, known: Known = new Map()): Home | undefined {
  const { cells } = sketch, { width, depth, neighbours = [] } = brief, frame: Box = [FRAME, FRAME, width - 2 * FRAME, depth - 2 * FRAME];
  const atSide = ({ box }: Cell, side: SideIndex) => side === 0 ? box[1] === FRAME : side === 1 ? right(box) === right(frame) : side === 2 ? bottom(box) === bottom(frame) : box[0] === FRAME;
  const homes = cells.filter(cell => cell.room === "living").sort((a, b) => Number(a.arm) - Number(b.arm)), halls = cells.filter(cell => cell.room === "hall");
  const lit = (cell: Cell): Glass[] => ALL.filter(side => atSide(cell, side) && !neighbours.includes(SIDES[side] as "north")).map(side => ({ side, ...inset(along(cell.box, side), EDGE) })).filter(({ from, to }) => to > from);

  let best: { readonly home: Home; readonly flaws: number } | undefined, tries = 0;
  for (const front of fronts(brief, cells, atSide)) {
    if (++tries > 4) break;
    const floor = clearOf(front.cell), leaf = leafBox(floor, front.door), swing = swingBox(floor, front.door), entrance = middle(swing);
    // An open front door must not stand in front of another door.
    const usable = (cell: Cell, side: SideIndex, span: Span): Span[] => {
      if (cell !== front.cell) return [span];
      const strip = against(clearOf(cell), side, span.from, Math.max(1, span.to - span.from), 450), met = common(strip, leaf);
      return met ? without([span], [{ from: along(met, side).from - 60, to: along(met, side).to + 60 }]) : [span];
    };
    const rooms = new Map<RoomKey, Furnished>();
    let flaws = 0, whole = true;
    for (const cell of cells) {
      if (isPublic(cell.room)) continue;
      const slots = [...halls, ...homes].flatMap((other): Slot[] => {
        const met = border(cell.box, other.box);
        if (!met) return [];
        return usable(other, opposite(met.side), inset(met, EDGE)).filter(({ from, to }) => to - from >= DOOR).map(span => ({ ...span, side: met.side, leads: other.room as "hall" }));
      });
      const empty: Empty = { key: cell.room, box: clearOf(cell), slots, glass: lit(cell) };
      const done = slots.length ? furnish(empty, known) : undefined;
      if (!done) { whole = false; break; }
      rooms.set(cell.room, done);
      flaws += done.flaws * (cell.room === "bedroom-1" ? 0.7 : cell.room === "kitchen" ? 0.6 : 0.45);
    }
    // What fails here fails with every other front door as well, or nearly always.
    if (!whole) { if (tries > 1) return best?.home; continue; }

    // The hall opens into the living room as near as possible to the front door.
    let passage: { readonly hall: Cell; readonly home: Cell; readonly side: SideIndex; readonly at: number; readonly width: number } | undefined, way = Infinity;
    for (const hall of halls) for (const home of homes) {
      const met = border(hall.box, home.box);
      if (!met) continue;
      for (const span of usable(hall, met.side, inset(met, EDGE)).flatMap(each => usable(home, opposite(met.side), each))) {
        const size = Math.min(1600, Math.floor((span.to - span.from) / 10) * 10);
        if (size < DOOR) continue;
        const towards = met.side % 2 ? entrance.y : entrance.x, at = Math.round(Math.max(span.from, Math.min(span.to - size, towards - size / 2))), centre = middle(against(clearOf(hall), met.side, at, size, 1));
        const off = Math.hypot(centre.x - entrance.x, centre.y - entrance.y) - size;
        if (off < way) { way = off; passage = { hall, home, side: met.side, at, width: size }; }
      }
    }
    if (halls.length && !passage) continue;

    const parts = homes.map(clearOf), gates: Gate[] = [];
    const gate = (part: number, door: Omit<Door, "leads" | "hinge">, more: Pick<Gate, "leaf" | "swing"> = {}) => { gates.push({ part, side: door.side, from: door.at, to: door.at + door.width, step: doorstep(parts[part] as Box, door), ...more }); };
    if (front.cell.room === "living") gate(homes.indexOf(front.cell), front.door, { leaf, swing });
    if (passage) gate(homes.indexOf(passage.home), { ...passage, side: opposite(passage.side) });
    let kitchen: Point | undefined;
    for (const [room, { door }] of rooms) if (door.leads === "living") {
      const own = cells.find(cell => cell.room === room) as Cell;
      const home = homes.findIndex(other => { const met = border(own.box, other.box); return met?.side === door.side && met.from <= door.at && met.to >= door.at + door.width; });
      gate(home, { ...door, side: opposite(door.side) });
      if (room === "kitchen") kitchen = gates.at(-1)?.step;
    }
    if (!kitchen && passage && brief.kitchen === "separate") kitchen = gates.find(({ side }) => side === opposite(passage.side))?.step;
    const box: Box = homes.length > 1 ? around(parts) : parts[0] as Box;
    const walls = homes.flatMap((home, part) => ALL.flatMap(side => {
      const other = homes.find(each => each !== home), met = other && border(home.box, other.box);
      return without([along(parts[part] as Box, side)], met?.side === side ? [inset(met, INNER / 2)] : []).map(span => ({ part, side, ...span }));
    }));
    const glass = homes.flatMap((home, part) => lit(home).flatMap(each => {
      const taken = gates.filter(gate => gate.part === part && gate.side === each.side).map(({ from, to }) => ({ from: from - 150, to: to + 150 }));
      return without([each], taken).map(span => ({ part, side: each.side, ...span }));
    }));
    const settled = furnishLiving({ parts, box, blocks: missing(parts, box), walls, glass, gates, open: brief.kitchen === "open", kitchen });
    if (!settled) continue;
    const total = sketch.score + flaws + settled.flaws * 0.8 + (front.cell.room === "living" ? 0.1 : 0);
    if (best && best.flaws <= total) continue;

    const plan = assemble(brief, sketch, front, rooms, passage, settled.items, settled.windows.map(({ part, ...pane }) => ({ ...pane, cell: homes[part] as Cell })), lit, atSide);
    const links = [`front ${front.cell.room}`, ...(passage ? ["hall living"] : []), ...[...rooms].map(([room, { door }]) => `${room} ${door.leads}`)].sort();
    best = { home: { plan, sketch, flaws: total, links }, flaws: total };
    if (tries >= 2) break;
  }
  return best?.home;
}

const around = (parts: readonly Box[]): Box => {
  const x = Math.min(...parts.map(b => b[0])), y = Math.min(...parts.map(b => b[1]));
  return [x, y, Math.max(...parts.map(right)) - x, Math.max(...parts.map(bottom)) - y];
};
/** What lies in the box around two rooms without being part of either, with the opening between them left free. */
function missing(parts: readonly Box[], box: Box): Box[] {
  const [a, b] = parts;
  if (!a || !b) return [];
  const xs = [...new Set([box[0], right(box), a[0], right(a), b[0], right(b)])].sort((p, q) => p - q), ys = [...new Set([box[1], bottom(box), a[1], bottom(a), b[1], bottom(b)])].sort((p, q) => p - q);
  const reach = 2 * INNER, across = common([a[0] - reach, a[1], a[2] + 2 * reach, a[3]], b), down = common([a[0], a[1] - reach, a[2], a[3] + 2 * reach], b);
  const joint: Box = across ? [Math.min(right(a), right(b)), across[1], INNER, across[3]] : [down?.[0] ?? 0, Math.min(bottom(a), bottom(b)), down?.[2] ?? 0, INNER], blocks: Box[] = [];
  xs.slice(1).forEach((end, i) => {
    ys.slice(1).forEach((low, j) => {
      const cell: Box = [xs[i] as number, ys[j] as number, end - (xs[i] as number), low - (ys[j] as number)];
      if (![a, b].some(part => meets(part, cell))) blocks.push(...cut(cell, joint));
    });
  });
  return blocks;
}
/** A box without the part that another one covers. */
function cut(box: Box, other: Box): Box[] {
  const met = common(box, other);
  if (!met) return [box];
  const parts: Box[] = [[box[0], box[1], met[0] - box[0], box[3]], [right(met), box[1], right(box) - right(met), box[3]], [met[0], box[1], met[2], met[1] - box[1]], [met[0], bottom(met), met[2], bottom(box) - bottom(met)]];
  return parts.filter(([, , w, h]) => w > 0 && h > 0);
}

type Passage = { readonly hall: Cell; readonly side: SideIndex; readonly at: number; readonly width: number };
function assemble(brief: Brief, { cells }: Sketch, front: Front, rooms: ReadonlyMap<RoomKey, Furnished>, passage: Passage | undefined, living: readonly Piece[],
  panes: readonly { readonly cell: Cell; readonly side: SideIndex; readonly at: number; readonly width: number }[], lit: (cell: Cell) => Glass[], atSide: (cell: Cell, side: SideIndex) => boolean): Plan {
  const { width, depth } = brief, half = OUTER / 2, walls: Wall[] = [
    { id: "north", start: { x: half, y: half }, end: { x: width - half, y: half }, thickness: OUTER }, { id: "east", start: { x: width - half, y: half }, end: { x: width - half, y: depth - half }, thickness: OUTER },
    { id: "south", start: { x: half, y: depth - half }, end: { x: width - half, y: depth - half }, thickness: OUTER }, { id: "west", start: { x: half, y: half }, end: { x: half, y: depth - half }, thickness: OUTER },
  ];
  // Where two rooms meet there is a wall in the middle, and stretches in one line are one wall.
  const lines = new Map<string, { readonly across: boolean; readonly at: number; readonly spans: Span[] }>();
  cells.forEach((a, i) => {
    for (const b of cells.slice(i + 1)) {
      const met = border(a.box, b.box);
      if (!met || a.room === b.room) continue;
      const across = met.side % 2 === 0, at = met.side === 0 ? a.box[1] : met.side === 1 ? right(a.box) : met.side === 2 ? bottom(a.box) : a.box[0], line = lines.get(`${across}${at}`) ?? { across, at, spans: [] };
      line.spans.push({ from: met.from, to: met.to });
      lines.set(`${across}${at}`, line);
    }
  });
  for (const { across, at, spans } of [...lines.values()].sort((a, b) => Number(b.across) - Number(a.across) || a.at - b.at)) {
    const end = (across ? width : depth) - FRAME, joined: { from: number; to: number }[] = [];
    for (const { from, to } of [...spans].sort((a, b) => a.from - b.from)) { const last = joined.at(-1); if (last && from <= last.to) last.to = Math.max(last.to, to); else joined.push({ from, to }); }
    for (const span of joined) {
      // Outside walls are thicker, so a wall goes on to the middle of the one that it meets.
      const from = span.from === FRAME ? half : span.from, to = span.to === end ? end + FRAME - half : span.to;
      walls.push({ id: `wall-${walls.length - 3}`, start: across ? { x: from, y: at } : { x: at, y: from }, end: across ? { x: to, y: at } : { x: at, y: to }, thickness: INNER });
    }
  }
  const openings: Opening[] = [], count = new Map<string, number>(), named = (name: string) => { const n = (count.get(name) ?? 0) + 1; count.set(name, n); return `${name}-${n}`; };
  const open = (id: string, kind: Opening["kind"], cell: Cell, { side, at, width }: { readonly side: SideIndex; readonly at: number; readonly width: number }, hinge?: "min" | "max") => {
    const across = side % 2 === 0, line = side === 0 ? cell.box[1] : side === 1 ? right(cell.box) : side === 2 ? bottom(cell.box) : cell.box[0];
    const host = atSide(cell, side) ? walls[side] as Wall : walls.slice(4).find(({ start, end }) => (start.y === end.y) === across && (across ? start.y : start.x) === line && (across ? start.x : start.y) <= at && (across ? end.x : end.y) >= at + width) as Wall;
    // Doors open into the room that they belong to.
    openings.push({ id, host: host.id, kind, offset: at - (across ? host.start.x : host.start.y), width, ...(hinge ? { hinge, swing: side === 0 || side === 3 ? "positive" as const : "negative" as const } : {}) });
  };
  open("front-door", "door", front.cell, front.door, front.door.hinge);
  for (const [room, { door, windows }] of rooms) {
    const cell = cells.find(each => each.room === room) as Cell;
    open(`door-${room}`, "door", cell, door, door.hinge);
    for (const pane of windows) open(named(`window-${room}`), "window", cell, pane);
  }
  if (passage) open("passage", "passage", passage.hall, passage);
  for (const pane of panes) open(named("window-living"), "window", pane.cell, pane);
  const hall = dressHall(cells.filter(cell => cell.room === "hall"), front, lit);
  for (const pane of hall.panes) open(named("window-hall"), "window", pane.cell, pane);

  const items: Item[] = [...living, ...[...rooms.values()].flatMap(each => each.items), ...hall.items].map(each => ({ id: named(each.kind), ...each }));
  return {
    revision: 0, level: { id: "ground", elevation: 0 }, walls, openings,
    rooms: [...new Set(cells.map(cell => cell.room))].map(id => {
      const cell = cells.filter(each => each.room === id).sort((a, b) => b.box[2] * b.box[3] - a.box[2] * a.box[3])[0] as Cell, { x, y } = middle(cell.box);
      return { id, name: roomName(id), anchor: { x: Math.round(x), y: Math.round(y) } };
    }),
    items, furnished: true,
  };
}

/** Light from the end of a hall, and a runner along it. */
function dressHall(halls: readonly Cell[], front: Front, lit: (cell: Cell) => Glass[]) {
  const panes: { cell: Cell; side: SideIndex; at: number; width: number }[] = [], items: Piece[] = [];
  halls.forEach(cell => {
    const floor = clearOf(cell), wide = Math.min(floor[2], floor[3]), long = Math.max(floor[2], floor[3]), across = floor[2] > floor[3];
    for (const { side, from, to } of lit(cell)) {
      if (cell === front.cell && side === front.door.side || side % 2 === (across ? 0 : 1) || to - from < 600) continue;
      const size = Math.min(1000, Math.floor((to - from) / 50) * 50);
      panes.push({ cell, side, at: Math.round((from + to - size) / 2), width: size });
    }
    if (long < 2600 || wide > 2600) return;
    const thick = Math.min(700, wide - 400), length = Math.min(long - 900, 3200), x = floor[0] + (floor[2] - (across ? length : thick)) / 2, y = floor[1] + (floor[3] - (across ? thick : length)) / 2;
    items.push(piece("rug", [Math.round(x), Math.round(y), across ? length : thick, across ? thick : length]));
  });
  return { panes, items };
}
