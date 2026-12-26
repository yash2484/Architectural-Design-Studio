import type { Box, Point } from "../plan/model.ts";
import { cornerRun, type Run, SHORTEST_RUN, straightRun, tallIn, upperRun } from "./kitchen.ts";
import { against, ALL, along, around, beside, bottom, common, deep, floorOf, grow, inside, meets, middle, opposite, type Piece, piece, right, type SideIndex, type Span, spotBeside, without } from "./place.ts";
import { type Glass, type Pane, paneBox, paneIn, panesFor } from "./room.ts";
import { M2, WINDOW } from "./rules.ts";

/** A door or passage of the living room, seen from inside. */
export interface Gate extends Span { readonly side: SideIndex; readonly part: number; /** The open leaf and its swing, for the front door. */ readonly leaf?: Box; readonly swing?: Box; readonly step: Point }
export interface Parlour {
  /** The clear floor in one or two parts, and the box around both. */
  readonly parts: readonly Box[]; readonly box: Box;
  /** What of that box is not part of the room, as solid boxes. */
  readonly blocks: readonly Box[];
  /** The walls of each part, without the opening between the two. */
  readonly walls: readonly (Glass & { readonly part: number })[];
  readonly glass: readonly (Glass & { readonly part: number })[];
  readonly gates: readonly Gate[];
  readonly open: boolean;
  /** Where the kitchen door is, if the kitchen is a room of its own. */
  readonly kitchen?: Point | undefined;
}
export interface Settled { readonly items: readonly Piece[]; readonly windows: readonly (Pane & { readonly part: number })[]; readonly flaws: number }

interface Cooking { readonly run: Run; readonly boxes: readonly Box[]; readonly keep: readonly Box[]; readonly flaws: number; readonly at: Point }
interface Sitting { readonly sofa: Box; readonly back: SideIndex; readonly tv?: Box; readonly core: Box; readonly flaws: number }
interface Eating { readonly table: Box; readonly chairs: readonly (readonly [box: Box, back: SideIndex])[]; readonly all: Box; readonly flaws: number }

const SOFA = 900, TV = 420;
const far = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
/** The distance between two boxes. The search asks this very often. */
function gapTo(a: Box, b: Box) {
  const dx = a[0] > b[0] ? a[0] - b[0] - b[2] : b[0] - a[0] - a[2], dy = a[1] > b[1] ? a[1] - b[1] - b[3] : b[1] - a[1] - a[3];
  return dx <= 0 ? Math.max(0, dy) : dy <= 0 ? dx : Math.sqrt(dx * dx + dy * dy);
}

/** The table with its chairs, which are pushed in a little. */
function tableAt(x: number, y: number, long: number, wide: number, down: boolean, seats: number): Eating {
  const table = around(x, y, down ? wide : long, down ? long : wide), chairs: [Box, SideIndex][] = [], each = seats / 2;
  for (let i = 0; i < each; i++) {
    const at = (down ? table[1] : table[0]) + Math.round(long * (i + 0.5) / each) - 210;
    if (down) chairs.push([[table[0] - 400, at, 500, 420], 3], [[right(table) - 100, at, 500, 420], 1]);
    else chairs.push([[at, table[1] - 400, 420, 500], 0], [[at, bottom(table) - 100, 420, 500], 2]);
  }
  const all: Box = down ? [table[0] - 400, table[1], table[2] + 800, table[3]] : [table[0], table[1] - 400, table[2], table[3] + 800];
  return { table, chairs, all, flaws: 0 };
}

/** Places to cook, sit and eat. Where many doors leave short walls, a smaller sofa may still fit. */
export const furnishLiving = (room: Parlour): Settled | undefined => settle(room, false) ?? settle(room, true);

function settle(room: Parlour, small: boolean): Settled | undefined {
  const { parts, box, blocks, walls, glass, gates, open } = room, area = parts.reduce((sum, part) => sum + part[2] * part[3], 0) / M2;
  const within = (b: Box) => inside(b, box) && !blocks.some(block => meets(b, block));
  // Nothing stands right in front of a door.
  const landings = gates.map(gate => against(parts[gate.part] as Box, gate.side, gate.from, gate.to - gate.from, 750)), swings = gates.flatMap(({ swing }) => swing ? [swing] : []), clear = [...landings, ...swings];
  const free = walls.map(wall => ({ ...wall, spans: without([wall], [
    ...gates.filter(gate => gate.side === wall.side && gate.part === wall.part).map(({ from, to }) => ({ from: from - 80, to: to + 80 })),
    // A front door that opens along this wall needs its part of it.
    ...swings.flatMap(swing => { const met = common(against(parts[wall.part] as Box, wall.side, wall.from, wall.to - wall.from, 600), swing); return met ? [along(met, wall.side)] : []; }),
  ]) }));

  const cooking: (Cooking | undefined)[] = [];
  if (open) for (const { side, part, spans } of free) for (const span of spans) {
    const base = parts[part] as Box, wall = along(base, side), length = span.to - span.from, wide = area > 45 ? 4200 : area > 34 ? 3600 : 3000;
    if (deep(base, side) < 2400) continue;
    const consider = (run: Run | undefined, flaws: number) => {
      if (!run || run.boxes.some(each => !within(each) || clear.some(other => meets(each, other)))) return;
      if (run.boxes.some((each, i) => run.boxes.some((other, k) => k > i && meets(each, other)))) return;
      const centre = run.boxes.reduce((sum, each) => ({ x: sum.x + middle(each).x / run.boxes.length, y: sum.y + middle(each).y / run.boxes.length }), { x: 0, y: 0 });
      // The front door should not open into the kitchen.
      const front = gates.find(gate => gate.swing), near = front ? Math.max(0, 3000 - far(front.step, centre)) / 6000 : 0;
      cooking.push({ run, boxes: run.boxes, keep: run.fronts, flaws: flaws + near, at: centre });
    };
    const lit = glass.some(each => each.side === side && each.part === part);
    for (const most of new Set([Math.min(wide, length), Math.min(length, 2700), Math.min(length, SHORTEST_RUN + 100)])) for (const atStart of [true, false]) {
      const kept = atStart ? { from: span.from, to: span.from + most } : { from: span.to - most, to: span.to }, corner = atStart ? kept.from === wall.from : kept.to === wall.to;
      for (const flip of [false, true]) consider(straightRun(base, side, kept, flip, 900), (corner ? 0 : 0.35) + Math.max(0, 3000 - most) / 2000 + (lit ? 0.12 : 0) + (flip === atStart ? 0.05 : 0));
    }
    for (const next of [(side + 1) % 4, (side + 3) % 4] as SideIndex[]) {
      const end = next === 1 || next === 2, low = side === 1 || side === 2, other = along(base, next);
      if (end ? span.to !== wall.to : span.from !== wall.from) continue;
      const turn = free.find(each => each.side === next && each.part === part)?.spans.find(each => low ? each.to === other.to : each.from === other.from);
      if (!turn) continue;
      const first = Math.min(length, area > 38 ? 3000 : 2400), second = Math.min(turn.to - turn.from, 2100);
      consider(cornerRun(base, side, next, end ? { from: span.to - first, to: span.to } : { from: span.from, to: span.from + first }, low ? { from: turn.to - second, to: turn.to } : { from: turn.from, to: turn.from + second }, 900),
        0.1 + Math.max(0, 4400 - first - second) / 2000 + (lit ? 0.06 : 0));
    }
  } else cooking.push(undefined);
  if (!cooking.length) return undefined;

  const sitting: Sitting[] = [], wideSofa = small ? 1600 : area > 24 ? 2180 : 1900;
  for (const { side, part, spans } of free) for (const span of spans) {
    const base = parts[part] as Box, length = span.to - span.from, reach = deep(base, side), lit = glass.some(each => each.side === side && each.part === part);
    for (const wide of [1800, 1400]) {
      if (length < wide + 100) continue;
      const first = span.from + 50, last = span.to - wide - 50, steps = Math.max(1, Math.ceil((last - first) / 400));
      for (let i = 0; i <= steps; i++) {
        const at = Math.round((first + (last - first) * i / steps) / 10) * 10, tv = against(base, side, at, wide, TV);
        if (!within(tv) || clear.some(other => meets(tv, other))) continue;
        const from = Math.max(along(base, side).from, Math.min(along(base, side).to - wideSofa, at + wide / 2 - wideSofa / 2)), askew = Math.abs(from + wideSofa / 2 - at - wide / 2);
        if (askew > 250) continue;
        const wall = reach - TV - SOFA, gaps = wall <= 3700 ? [wall] : [2500, 3000];
        for (const gap of gaps) {
          if (gap < 1500) continue;
          const sofa = against(base, side, from, wideSofa, SOFA, TV + gap), floats = gap !== wall, core = against(base, side, Math.min(from, at), Math.max(wideSofa, wide), TV + gap + SOFA);
          if (!within(sofa) || !within(core) || clear.some(other => meets(sofa, other))) continue;
          const crossed = clear.filter(other => meets(core, other)).length;
          sitting.push({ sofa, back: opposite(side), tv, core, flaws: Math.abs(gap - 2600) / 2500 + (floats ? 0.25 : 0) + (lit ? 0.45 : 0) + crossed * 0.45 + askew / 1000 + (wide < 1800 ? 0.1 : 0) });
        }
      }
    }
    // Without a wall for a screen, a sofa with a view of the room still makes a place to sit.
    if (length >= wideSofa) for (const at of new Set([span.from, Math.round((span.from + span.to - wideSofa) / 2), span.to - wideSofa])) {
      const sofa = against(base, side, at, wideSofa, SOFA), core = against(base, side, at, wideSofa, Math.min(reach, SOFA + 1400));
      if (within(sofa) && within(core) && !clear.some(other => meets(sofa, other))) sitting.push({ sofa, back: side, core, flaws: 1.3 + clear.filter(other => meets(core, other)).length * 0.45 });
    }
  }
  if (!sitting.length) return undefined;

  const eating: Eating[] = [], tables = area > 40 ? [[2000, 950, 6], [1600, 900, 4]] as const : [[1500, 900, 4], [1200, 800, 4]] as const;
  const views = glass.map(({ side, part, from, to }) => against(parts[part] as Box, side, from, to - from, 1));
  tables.forEach(([long, wide, seats], rank) => {
    for (const down of [false, true]) {
      const half = [(down ? wide / 2 + 400 : long / 2), (down ? long / 2 : wide / 2 + 400)] as const;
      const grid = (from: number, to: number) => { const count = Math.max(1, Math.min(9, Math.round((to - from) / 420))); return to < from ? [] : Array.from({ length: count + 1 }, (_, i) => Math.round((from + (to - from) * i / count) / 10) * 10); };
      for (const part of parts) for (const x of grid(part[0] + half[0] + 250, right(part) - half[0] - 250)) for (const y of grid(part[1] + half[1] + 250, bottom(part) - half[1] - 250)) {
        const set = tableAt(x, y, long, wide, down, seats);
        if (!within(set.all) || clear.some(other => meets(set.all, other))) continue;
        const light = views.length ? Math.min(...views.map(view => gapTo(set.all, view))) : 0;
        eating.push({ ...set, flaws: rank * 0.3 + Math.min(0.5, light / 8000) + (room.kitchen ? far({ x, y }, room.kitchen) / 9000 : 0) });
      }
    }
  });
  const best = <T extends { readonly flaws: number }>(all: readonly T[], most: number) => [...all].sort((a, b) => a.flaws - b.flaws).slice(0, most);

  const sets: { readonly cook: Cooking | undefined; readonly sit: Sitting; readonly eat: Eating; readonly flaws: number }[] = [];
  const seats = best(sitting, 44), boards = best(eating, 150);
  for (const cook of open ? best(cooking as Cooking[], 10) : [undefined]) {
    const tables = !cook ? boards : best(boards.filter(eat => cook.boxes.every(each => gapTo(each, eat.all) >= 850)).map(eat => ({ ...eat, flaws: eat.flaws + Math.max(0, far(middle(eat.table), cook.at) - 2200) / 5000 })), 150);
    if (!tables.length) continue;
    for (const sit of seats) {
      if (cook && (cook.boxes.some(each => meets(each, sit.core)) || cook.keep.some(each => meets(each, sit.sofa) || (sit.tv && meets(each, sit.tv))))) continue;
      const own = (cook ? cook.flaws + Math.max(0, 1200 - Math.min(...cook.boxes.map(each => gapTo(each, sit.sofa)))) / 2500 : 0) + sit.flaws;
      let found: { readonly eat: Eating; readonly flaws: number } | undefined;
      for (const eat of tables) {
        if (found && own + eat.flaws >= found.flaws) break;
        const space = gapTo(eat.all, sit.core);
        if (space === 0 || gapTo(eat.all, sit.sofa) < 250) continue;
        const flaws = own + eat.flaws + (space < 600 ? 0.2 : 0);
        if (!found || flaws < found.flaws) found = { eat, flaws };
      }
      if (found) sets.push({ cook, sit, ...found });
    }
  }
  sets.sort((a, b) => a.flaws - b.flaws);

  let second: Settled | undefined, tries = 0;
  for (const { cook, sit, eat: chosen, flaws } of sets) {
    if (++tries > 24) break;
    const solidOf = (eat: Eating) => [...blocks, ...gates.flatMap(({ leaf }) => leaf ? [leaf] : []), ...(cook?.boxes ?? []), sit.sofa, ...(sit.tv ? [sit.tv] : []), eat.table, ...eat.chairs.map(([chair]) => chair)];
    const eat = centred(chosen, [...blocks, ...(cook?.boxes ?? []), sit.core, ...swings], box);
    const spots = (eat: Eating) => [...gates.map(gate => gate.step), spotBeside(sit.sofa, opposite(sit.back)), ...eat.chairs.map(([chair, back]) => spotBeside(chair, back)), ...(cook ? cook.run.pieces.flatMap((each, i) => ["counter", "tall-cabinet"].includes(each.kind) ? [] : [spotBeside(cook.run.boxes[i] as Box, frontOf(each, cook.run.boxes[i] as Box))]) : [])];
    // Lanes of 700 mm are comfortable. Where that is not possible, a body still has to get through.
    const passes = (eat: Eating, extra: readonly Box[], wide: number) => {
      const floor = floorOf(wide ? grow(box, -wide) : box, [...solidOf(eat), ...extra].map(each => wide ? grow(each, wide) : each)), ends = spots(eat), first = floor.at(wide ? inward(gates[0] as Gate, wide) : ends[0] as Point);
      return wide ? first > 0 && gates.every(gate => { const at = floor.at(inward(gate, wide)); return at === 0 || at === first; }) : first > 0 && ends.every(spot => floor.at(spot) === first) && floor.count === 1;
    };
    const usable = [eat, chosen].find(each => passes(each, [], 0) && !clear.some(other => meets(each.all, other)));
    if (!usable) continue;
    const tall = [...(sit.tv ? [sit.tv] : []), ...(cook ? tallIn(cook.run) : [])], windows: (Pane & { part: number })[] = [];
    parts.forEach((part, i) => {
      for (const stretch of panesFor(part, glass.filter(each => each.part === i), tall)) {
        const length = stretch.to - stretch.from;
        if (length < 900) continue;
        const count = length > 7000 ? 2 : 1;
        for (let k = 0; k < count; k++) windows.push({ ...paneIn({ ...stretch, from: stretch.from + Math.round(length / count) * k, to: stretch.from + Math.round(length / count) * (k + 1) - (k < count - 1 ? 300 : 0) }, 2600), part: i });
      }
    });
    if (!windows.some(({ width }) => width >= WINDOW)) continue;
    const roomy = passes(usable, [], 125), settled = { items: dress(room, area, cook, sit, usable, windows, clear, extra => passes(usable, extra, 0)), windows, flaws: flaws + (roomy ? 0 : 0.6) };
    if (roomy) return settled;
    if (!second || settled.flaws < second.flaws) second = settled;
    if (tries > 10) break;
  }
  return second;
}

const inward = ({ side, step }: Gate, by: number) => side === 0 ? { x: step.x, y: step.y + by } : side === 1 ? { x: step.x - by, y: step.y } : side === 2 ? { x: step.x, y: step.y - by } : { x: step.x + by, y: step.y };
const frontOf = (each: Piece, box: Box) => opposite(ALL.find(side => piece(each.kind, box, side).rotation === each.rotation) ?? 0);

/** Moves a table to the middle of the space around it, so that it does not stand askew between two things. */
function centred(eat: Eating, others: readonly Box[], room: Box): Eating {
  const { all } = eat;
  const shift = (low: 0 | 1) => {
    const size = (low + 2) as 2 | 3, cross = (1 - low) as 0 | 1, wide = (cross + 2) as 2 | 3;
    let before = all[low] - room[low], after = room[low] + room[size] - all[low] - all[size];
    for (const other of others) {
      if (other[cross] >= all[cross] + all[wide] || other[cross] + other[wide] <= all[cross]) continue;
      if (other[low] + other[size] <= all[low]) before = Math.min(before, all[low] - other[low] - other[size]); else if (other[low] >= all[low] + all[size]) after = Math.min(after, other[low] - all[low] - all[size]);
    }
    return before + after < 3400 ? Math.round((after - before) / 20) * 10 : 0;
  };
  const dx = shift(0), dy = shift(1), move = ([x, y, w, h]: Box): Box => [x + dx, y + dy, w, h];
  const moved = { ...eat, table: move(eat.table), all: move(all), chairs: eat.chairs.map(([chair, back]) => [move(chair), back] as const) };
  return others.some(other => meets(moved.all, other)) ? eat : moved;
}

function dress({ parts, box, blocks, gates }: Parlour, area: number, cook: Cooking | undefined, sit: Sitting, eat: Eating, windows: readonly (Pane & { part: number })[], clear: readonly Box[], passes: (extra: readonly Box[]) => boolean): Piece[] {
  const items: Piece[] = [piece("sofa", sit.sofa, sit.back), ...(sit.tv ? [piece("tv-unit", sit.tv, opposite(sit.back))] : []), piece("dining-table", eat.table, eat.table[2] > eat.table[3] ? 1 : 0), ...eat.chairs.map(([chair, back]) => piece("dining-chair", chair, back))];
  const extra: Box[] = [], solids = [...blocks, ...(cook?.boxes ?? []), sit.sofa, ...(sit.tv ? [sit.tv] : []), eat.all], panes = windows.map(pane => ({ pane, box: paneBox(parts[pane.part] as Box, pane) }));
  if (cook) items.push(...cook.run.pieces, ...upperRun(cook.run, panes.map(each => each.box)));
  const lanes = [...clear, ...(cook?.keep ?? [])];
  const add = (kind: Piece["kind"], at: Box, back: SideIndex, gap = 0) => {
    if (!inside(at, box) || solids.some(other => meets(grow(at, gap), other)) || extra.some(other => meets(at, other)) || lanes.some(other => meets(at, other)) || !passes([...extra, at])) return false;
    extra.push(at);
    items.push(piece(kind, at, back));
    return true;
  };
  // The rug joins the sofa and what is in front of it.
  const front = opposite(sit.back), across = front % 2 === 0, gap = sit.tv ? gapTo(sit.sofa, sit.tv) : 1500, size = gap > 2200 ? 900 : 700;
  const centre = middle(sit.sofa), out = SOFA / 2 + (gap > 2200 ? 480 : 420) + size / 2, sign = front === 0 || front === 3 ? -1 : 1, spot = across ? { x: centre.x, y: centre.y + sign * out } : { x: centre.x + sign * out, y: centre.y };
  const lies = across ? [sit.sofa[0] - 150, Math.min(centre.y + sign * 200, centre.y + sign * (SOFA / 2 + Math.min(gap - 250, 1900))), sit.sofa[2] + 300, SOFA / 2 - 200 + Math.min(gap - 250, 1900)] : [Math.min(centre.x + sign * 200, centre.x + sign * (SOFA / 2 + Math.min(gap - 250, 1900))), sit.sofa[1] - 150, SOFA / 2 - 200 + Math.min(gap - 250, 1900), sit.sofa[3] + 300];
  const rug = common(lies as unknown as Box, grow(parts.find(part => meets(part, sit.sofa)) as Box, -40));
  if (rug) items.unshift(piece("rug", rug.map(Math.round) as unknown as Box));
  add("coffee-table", around(spot.x, spot.y, size), 0);
  // What stands beside the sofa: a small table with a lamp, and an armchair that faces the table in front of it.
  const ends = ([(sit.back + 1) % 4, (sit.back + 3) % 4] as SideIndex[]), wall = (end: SideIndex, length: number, off: number): Box => {
    const place = beside(sit.sofa, end, length, off), depth = length;
    return sit.back === 0 ? [place[0], sit.sofa[1] + 40, length, depth] : sit.back === 2 ? [place[0], bottom(sit.sofa) - depth - 40, length, depth] : sit.back === 3 ? [sit.sofa[0] + 40, place[1], depth, length] : [right(sit.sofa) - depth - 40, place[1], depth, length];
  };
  if (area > 24) ends.some(end => add("side-table", wall(end, 430, 40), 0));
  if (area > 26) ends.some(end => add("floor-lamp", wall(end, 340, 90), 0));
  if (area > 27) for (const end of ends) {
    const chair = across ? around(spot.x + (end === 1 ? 1 : -1) * (sit.sofa[2] / 2 + 150), spot.y + sign * 60, 770, 820) : around(spot.x + sign * 60, spot.y + (end === 2 ? 1 : -1) * (sit.sofa[3] / 2 + 150), 820, 770);
    if (gapTo(chair, sit.sofa) > 60 && (!sit.tv || gapTo(chair, sit.tv) > 450) && add("armchair", chair, end)) break;
  }
  const sill = (at: Box) => panes.some(({ box: pane }) => meets(at, pane));
  const lowest = [...ALL].sort((a, b) => deep(box, a) - deep(box, b));
  for (const [kind, length, depth, need] of [["bookshelf", 1000, 330, 27], ["chest-of-drawers", 1200, 450, 36], ["bookshelf", 1000, 330, 48]] as const) if (area > need) {
    parts.some(part => lowest.some(side => {
      const { from, to } = along(part, side);
      for (const at of [from + 60, to - length - 60, Math.round((from + to - length) / 20) * 10]) {
        const stands = against(part, side, at, length, depth), before = beside(stands, opposite(side), 700);
        if (inside(stands, part) && touchesWall(stands, parts, part) && !sill(stands) && !solids.some(other => meets(before, other)) && add(kind, stands, side)) { lanes.push(before); return true; }
      }
      return false;
    }));
  }
  const step = gates[0]?.step ?? { x: box[0], y: box[1] };
  // Where the two parts of the room meet there is no corner to fill.
  const corners = parts.flatMap(part => { const [x, y, w, h] = part; return ([[x, y], [x + w, y], [x, y + h], [x + w, y + h]] as const).filter(([a, b]) => !parts.some(other => other !== part && meets(other, around(a, b, 500)))); });
  corners.sort((a, b) => far({ x: b[0], y: b[1] }, step) - far({ x: a[0], y: a[1] }, step));
  let plants = 0;
  for (const [x, y] of corners) {
    const off = area > 30 ? 380 : 320, size = area > 30 ? 600 : 480, home = parts.find(([a, b, w, h]) => (x === a || x === a + w) && (y === b || y === b + h)) as Box;
    if (plants < (area > 34 ? 2 : 1) && add("plant", around(x === home[0] ? x + off : x - off, y === home[1] ? y + off : y - off, size), 0)) plants++;
  }
  return items;
}
/** Whether a piece at the edge of one part of the room has a wall behind it, and not the other part. */
const touchesWall = (at: Box, parts: readonly Box[], own: Box) => !parts.some(part => part !== own && meets(grow(at, 160), part));
