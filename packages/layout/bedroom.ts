import type { Box } from "../plan/model.ts";
import { against, ALL, along, beside, bottom, deep, inside, meets, opposite, type Piece, piece, right, type SideIndex, spotBeside } from "./place.ts";
import { type Door, doorsIn, doorstep, type Empty, Fitting, type Furnished, leafBox, longest, type Pane, paneIn, panesFor, swingBox, WINDOW } from "./room.ts";
import { M2 } from "./rules.ts";

const BED = 2000, WARDROBE = 600, STAND = [450, 400] as const;
interface Lying { readonly box: Box; readonly side: SideIndex; readonly width: number; readonly foot: Box; readonly flaws: number }
interface Cupboard { readonly box: Box; readonly side: SideIndex; readonly front: Box; readonly flaws: number }

/** The bed first, then a wardrobe and a door that leave room around it. */
export function furnishBedroom(room: Empty, main: boolean): Furnished | undefined {
  const { box, slots, glass } = room, area = box[2] * box[3] / M2;
  const widths = main ? area > 21 ? [1800, 1600] : [1600, 1400] : area > 14.5 ? [1600, 1400, 900] : area > 11.8 ? [1400, 900] : [900];
  const beds: Lying[] = [], cupboards: Cupboard[] = [];
  for (const side of ALL) {
    const wall = along(box, side), length = wall.to - wall.from, reach = deep(box, side), lit = glass.some(each => each.side === side);
    widths.forEach((width, rank) => {
      const free = reach - BED, single = width < 1200;
      if (free < 500 || length < width + 500) return;
      const middle = wall.from + Math.round((length - width) / 20) * 10;
      const places = new Set(single ? [wall.from, wall.to - width] : [middle, wall.from + 550, wall.to - width - 550]);
      for (const at of places) {
        const near = Math.min(at - wall.from, wall.to - at - width), lies = against(box, side, at, width, BED);
        if (near < 0) continue;
        const off = Math.abs(at - middle) / 1000;
        beds.push({ box: lies, side, width, foot: beside(lies, opposite(side), 500), flaws: rank * 0.35 + (lit ? 0.6 : 0) + (free < 700 ? 0.3 : 0) + (single ? 0 : near < 500 ? 0.9 : 0) + Math.min(0.5, off * 0.35) });
      }
    });
    const wide = main ? area > 16 ? 2400 : 2000 : area > 13 ? 2000 : 1500;
    for (const width of [2400, 2000, 1800, 1500, 1200, 1000]) if (width <= wide && width <= length)
      for (const at of new Set([wall.from, wall.to - width])) {
        const stands = against(box, side, at, width, WARDROBE), front = beside(stands, opposite(side), 600);
        if (inside(front, box)) cupboards.push({ box: stands, side, front, flaws: (wide - width) / 1000 * (main ? 0.45 : 0.35) + (lit ? 0.35 : 0) });
      }
  }
  const doors = doorsIn(slots, 900).map(door => ({ door, swing: swingBox(box, door), flaws: door.leads === "hall" ? 0 : 0.25 }));

  const sets: { readonly bed: Lying; readonly cupboard: Cupboard; readonly door: Door; readonly swing: Box; readonly flaws: number }[] = [];
  for (const { door, swing, flaws: own } of doors) for (const bed of beds) {
    if (meets(bed.box, swing)) continue;
    // Coming in beside the head of the bed is less pleasant than seeing the room first.
    const view = own + bed.flaws + (bed.side === door.side ? 0.25 : 0);
    const sides = ([(bed.side + 1) % 4, (bed.side + 3) % 4] as SideIndex[]).map(side => beside(bed.box, side, 500));
    for (const cupboard of cupboards) {
      const { box: stands, front } = cupboard;
      if (meets(stands, bed.box) || meets(front, bed.box) || meets(stands, swing) || meets(stands, bed.foot)) continue;
      const free = sides.filter(side => inside(side, box) && !meets(side, stands)).length;
      if (!free) continue;
      sets.push({ bed, cupboard, door, swing, flaws: view + cupboard.flaws + (free < 2 && bed.width > 1200 ? 0.8 : 0) });
    }
  }
  sets.sort((a, b) => a.flaws - b.flaws);

  let tries = 0;
  for (const { bed, cupboard, door, swing, flaws } of sets) {
    const windows = panesFor(box, glass, [cupboard.box]);
    if (!windows.some(({ from, to }) => to - from >= WINDOW)) continue;
    if (++tries > 40) break;
    const spots = [doorstep(box, door), spotBeside(bed.box, opposite(bed.side)), spotBeside(cupboard.box, opposite(cupboard.side))];
    const items: Piece[] = [piece("bed", bed.box, bed.side), piece("wardrobe", cupboard.box, cupboard.side)];
    const fitting = new Fitting(box, items, [bed.box, cupboard.box], [leafBox(box, door)], [swing, cupboard.front, bed.foot], spots);
    if (!fitting.open()) continue;
    return { door, items: dress(fitting, bed, main, area, windows), windows: panes(box, windows, bed), flaws };
  }
  return undefined;
}

/** One good window, away from the head of the bed if there is another place, and a second one in a corner room. */
function panes(box: Box, stretches: ReturnType<typeof panesFor>, bed: Lying): Pane[] {
  const head = along(bed.box, bed.side), clear = stretches.filter(({ side, from, to }) => to - from >= WINDOW && (side !== bed.side || head.to <= from || head.from >= to));
  const first = longest(clear) ?? longest(stretches);
  if (!first) return [];
  const most = deep(box, first.side) > 4200 || first.to - first.from > 4000 ? 2000 : 1600;
  const windows = [first.side === bed.side && !clear.length ? paneIn(first, most, (head.from + head.to) / 2) : paneIn(first, most)];
  const second = longest(clear.filter(({ side, from, to }) => side !== first.side && side !== bed.side && to - from >= 1500));
  if (second) windows.push(paneIn(second, 1200));
  return windows;
}

function dress(fitting: Fitting, bed: Lying, main: boolean, area: number, windows: ReturnType<typeof panesFor>): Piece[] {
  const { room } = fitting, [x, y, w, h] = bed.box, side = bed.side, head = along(bed.box, side);
  for (const at of [head.from - STAND[0] - 20, head.to + 20]) fitting.add("nightstand", against(room, side, at, STAND[0], STAND[1]), side);
  // The rug starts below the pillows and shows on three sides.
  const out = bed.width > 1200 ? 550 : 450, across = side % 2 === 0, from = 650;
  const rug: Box = across ? [x - out, side === 0 ? y + from : y - out, w + 2 * out, h - from + out] : [side === 3 ? x + from : x - out, y - out, w - from + out, h + 2 * out];
  const walls = [...ALL].sort((a, b) => Number(windows.some(each => each.side === b)) - Number(windows.some(each => each.side === a)));
  if (!main && area > 10.5) {
    const desk = fitting.along("desk", area > 13 ? 1400 : 1200, 600, walls, 700);
    if (desk) {
      const back = ALL.find(side => fitting.items.some(({ kind }) => kind === "desk") && touching(desk, room, side)) ?? 0;
      const seat = beside(desk, opposite(back), 660, -200), centre = [seat[0] + seat[2] / 2, seat[1] + seat[3] / 2] as const, turned = back % 2 === 0;
      const chair: Box = [Math.round(centre[0] - (turned ? 345 : 330)), Math.round(centre[1] - (turned ? 330 : 345)), turned ? 690 : 660, turned ? 660 : 690];
      const index = fitting.solids.indexOf(desk);
      fitting.solids.splice(index, 1);
      if (inside(chair, room) && !fitting.solids.some(other => meets(chair, other)) && fitting.open([desk, chair])) { fitting.items.push(piece("office-chair", chair, opposite(back))); fitting.solids.push(chair); }
      fitting.solids.push(desk);
    }
  }
  const dark = walls.filter(side => !windows.some(each => each.side === side)), tall = [...dark, ...walls.filter(side => !dark.includes(side))];
  if (area > (main ? 13.5 : 15)) fitting.along("chest-of-drawers", 1000, 480, tall, 700);
  if (main && area > 19) fitting.along("armchair", 820, 770, walls, 500);
  if (area > 11) fitting.corner("plant", area > 16 ? 600 : 480);
  if (rug[0] < right(room) && rug[1] < bottom(room)) {
    const cupboard = fitting.items.find(({ kind }) => kind === "wardrobe");
    fitting.rug(cupboard ? trimmed(rug, fitting.solids[1] as Box, bed.box) : rug);
  }
  return fitting.items;
}
const touching = (a: Box, room: Box, side: SideIndex) => side === 0 ? a[1] === room[1] : side === 1 ? right(a) === right(room) : side === 2 ? bottom(a) === bottom(room) : a[0] === room[0];
/** Cuts a rug where it would lie under a cupboard. */
export function trimmed(rug: Box, other: Box, around: Box): Box {
  let [x, y, w, h] = rug;
  if (!meets(rug, other)) return rug;
  if (right(other) <= around[0]) { w -= right(other) + 40 - x; x = right(other) + 40; }
  else if (other[0] >= right(around)) w = other[0] - 40 - x;
  else if (bottom(other) <= around[1]) { h -= bottom(other) + 40 - y; y = bottom(other) + 40; }
  else if (other[1] >= bottom(around)) h = other[1] - 40 - y;
  return [x, y, w, h];
}
