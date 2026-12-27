import type { Box, FurnitureKind, Item, Point } from "../plan/model.ts";
import { BODY_MM } from "../plan/walk.ts";
import { SIDES, type Side } from "./brief.ts";

/** A side of a box: north, east, south or west, as in `SIDES`. */
export type SideIndex = 0 | 1 | 2 | 3;
export const ALL: readonly SideIndex[] = [0, 1, 2, 3];
export const sideIndex = (side: Side) => SIDES.indexOf(side) as SideIndex;
export const opposite = (side: SideIndex) => (side + 2) % 4 as SideIndex;
/** Whether a wall on this side runs from west to east. */
export const runsAcross = (side: SideIndex) => side % 2 === 0;

export type Piece = Omit<Item, "id"> & { readonly kind: FurnitureKind };
/** A stretch of a wall, along x or y. */
export interface Span { readonly from: number; readonly to: number }

/** Half a body and a little air, as in `walkable`. */
export const REACH = BODY_MM.width / 2 + 0.1;

export const right = (b: Box) => b[0] + b[2];
export const bottom = (b: Box) => b[1] + b[3];
export const middle = (b: Box): Point => ({ x: b[0] + b[2] / 2, y: b[1] + b[3] / 2 });
export const meets = (a: Box, b: Box) => a[0] < b[0] + b[2] && a[0] + a[2] > b[0] && a[1] < b[1] + b[3] && a[1] + a[3] > b[1];
export const inside = (a: Box, b: Box) => a[0] >= b[0] && a[1] >= b[1] && a[0] + a[2] <= b[0] + b[2] && a[1] + a[3] <= b[1] + b[3];
export const grow = ([x, y, w, h]: Box, by: number): Box => [x - by, y - by, w + 2 * by, h + 2 * by];
/** The common part of two boxes, or nothing. */
export const common = (a: Box, b: Box): Box | undefined => {
  const x = Math.max(a[0], b[0]), y = Math.max(a[1], b[1]), w = Math.min(right(a), right(b)) - x, h = Math.min(bottom(a), bottom(b)) - y;
  return w > 0 && h > 0 ? [x, y, w, h] : undefined;
};

/** Where a side of a box starts and ends. */
export const along = (b: Box, side: SideIndex): Span => runsAcross(side) ? { from: b[0], to: b[0] + b[2] } : { from: b[1], to: b[1] + b[3] };
/** How far a box reaches from one side to the other. */
export const deep = (b: Box, side: SideIndex) => runsAcross(side) ? b[3] : b[2];

/** A box in `room` with its back `off` from a side. */
export function against(room: Box, side: SideIndex, from: number, length: number, depth: number, off = 0): Box {
  switch (side) {
    case 0: return [from, room[1] + off, length, depth];
    case 1: return [room[0] + room[2] - off - depth, from, depth, length];
    case 2: return [from, room[1] + room[3] - off - depth, length, depth];
    case 3: return [room[0] + off, from, depth, length];
  }
}
/** The strip of floor beside a box, on one of its sides. */
export function beside(b: Box, side: SideIndex, depth: number, off = 0): Box {
  switch (side) {
    case 0: return [b[0], b[1] - off - depth, b[2], depth];
    case 1: return [b[0] + b[2] + off, b[1], depth, b[3]];
    case 2: return [b[0], b[1] + b[3] + off, b[2], depth];
    case 3: return [b[0] - off - depth, b[1], depth, b[3]];
  }
}

/** The side of the back before any turn, where it is not the north. */
const BACK: Partial<Record<FurnitureKind, SideIndex>> = { sofa: 2, armchair: 2, "dining-chair": 2, "office-chair": 2, vanity: 1 };
/** The side that a piece turns its back to. */
export const backOf = ({ kind, rotation }: Pick<Item, "kind" | "rotation">) => (((kind && BACK[kind]) ?? 0) + (rotation ?? 0) / 90) % 4 as SideIndex;

/** An item that covers `box` in the plan with its back to a side. */
export function piece(kind: FurnitureKind, [x, y, w, h]: Box, back: SideIndex = 0): Piece {
  const rotation = ((back - (BACK[kind] ?? 0) + 4) % 4 * 90) as 0 | 90 | 180 | 270;
  return { kind, footprint: rotation % 180 ? [x + (w - h) / 2, y + (h - w) / 2, h, w] : [x, y, w, h], ...(rotation ? { rotation } : {}) };
}
export const boxOf = ({ footprint, rotation = 0 }: Pick<Item, "footprint" | "rotation">): Box => {
  const [x, y, w, h] = footprint;
  return rotation % 180 ? [x + (w - h) / 2, y + (h - w) / 2, h, w] : footprint;
};
export const around = (x: number, y: number, w: number, h = w): Box => [Math.round(x - w / 2), Math.round(y - h / 2), w, h];

/** The parts of a span that are left without some others. */
export function without(spans: readonly Span[], taken: readonly Span[]): Span[] {
  let left = [...spans];
  for (const { from, to } of taken) left = left.flatMap(span => to <= span.from || from >= span.to ? [span] : [{ from: span.from, to: from }, { from: to, to: span.to }].filter(part => part.to > part.from));
  return left;
}

/**
 * Where a body can go in a rectangle of floor with solid boxes in it: the edges of the boxes, grown by half a body, cut
 * the floor into cells that are free or not, as `walkable` does for a whole home.
 */
export function floorOf(room: Box, solids: readonly Box[]) {
  const left = room[0] + REACH, top = room[1] + REACH, end = right(room) - REACH, low = bottom(room) - REACH;
  const blocks = solids.map(box => grow(box, REACH));
  const lines = (from: number, to: number, low: 0 | 1) => {
    const all = [from, to];
    for (const b of blocks) for (const v of [b[low], b[low] + b[low + 2 as 2 | 3]]) if (v > from && v < to) all.push(v);
    all.sort((a, b) => a - b);
    return all.filter((v, i) => i === 0 || v !== all[i - 1]);
  };
  const xs = lines(left, end, 0), ys = lines(top, low, 1), wide = xs.length - 1, high = ys.length - 1;
  const area = new Int32Array(Math.max(0, wide * high)).fill(-1);
  for (let j = 0; j < high; j++) for (let i = 0; i < wide; i++) {
    const x = ((xs[i] as number) + (xs[i + 1] as number)) / 2, y = ((ys[j] as number) + (ys[j + 1] as number)) / 2;
    if (blocks.some(b => x > b[0] && x < b[0] + b[2] && y > b[1] && y < b[1] + b[3])) area[j * wide + i] = 0;
  }
  let count = 0;
  const queue: number[] = [];
  for (let first = 0; first < area.length; first++) {
    if (area[first] !== -1) continue;
    area[first] = ++count;
    queue.push(first);
    for (let cell = queue.pop(); cell !== undefined; cell = queue.pop()) {
      const i = cell % wide;
      for (const other of [i > 0 ? cell - 1 : -1, i < wide - 1 ? cell + 1 : -1, cell - wide, cell + wide])
        if (area[other] === -1) { area[other] = count; queue.push(other); }
    }
  }
  return {
    /** How many separate places there are. One means that nobody gets stuck between things. */
    count,
    /** The place that a body at this point is in, or 0. */
    at({ x, y }: Point) {
      if (x < left || y < top || x > end || y > low) return 0;
      for (let j = 0; j < high; j++) if (y >= (ys[j] as number) && y <= (ys[j + 1] as number))
        for (let i = 0; i < wide; i++) if (x >= (xs[i] as number) && x <= (xs[i + 1] as number)) {
          const found = area[j * wide + i] as number;
          if (found) return found;
        }
      return 0;
    },
  };
}

/** The spot where someone stands who uses a piece: right in front of the middle of a side. */
export function spotBeside(b: Box, side: SideIndex): Point {
  const strip = middle(beside(b, side, 2 * REACH, 1));
  return strip;
}
