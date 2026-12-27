import { liesFlat } from "../plan/furniture.ts";
import type { Box, FurnitureKind, Point } from "../plan/model.ts";
import type { RoomKey } from "./brief.ts";
import { against, along, around, beside, bottom, common, floorOf, inside, meets, type Piece, piece, REACH, right, type SideIndex, type Span, without } from "./place.ts";
import { WINDOW } from "./rules.ts";

/** A part of a wall where a door can go. All positions are measured in the home. */
export interface Slot extends Span { readonly side: SideIndex; readonly leads: "hall" | "living" }
export interface Door { readonly side: SideIndex; readonly at: number; readonly width: number; readonly hinge: "min" | "max"; readonly leads: Slot["leads"] }
export interface Pane { readonly side: SideIndex; readonly at: number; readonly width: number }
export interface Glass extends Span { readonly side: SideIndex }
/** A room to furnish: its clear floor, where doors may go, and the outside walls that may have a window. */
export interface Empty { readonly key: RoomKey; readonly box: Box; readonly slots: readonly Slot[]; readonly glass: readonly Glass[] }
/** `flaws` counts what someone would dislike. Nothing is perfect, but below 1 a room works well. */
export interface Furnished { readonly door: Door; readonly windows: readonly Pane[]; readonly items: readonly Piece[]; readonly flaws: number }

type Leaf = Pick<Door, "side" | "at" | "width" | "hinge">;
/** The floor that an open door sweeps over, as a square. */
export const swingBox = (box: Box, { side, at, width }: Omit<Leaf, "hinge">) => against(box, side, at, width, width);
/** The open leaf, which people walk around. */
export const leafBox = (box: Box, { side, at, width, hinge }: Leaf) => against(box, side, hinge === "min" ? at - 17 : at + width - 17, 34, width);
/** The place where someone stands who has just come in. */
export function doorstep(box: Box, { side, at, width }: Omit<Leaf, "hinge">): Point {
  const middle = at + width / 2, off = REACH + 1;
  return side === 0 ? { x: middle, y: box[1] + off } : side === 1 ? { x: right(box) - off, y: middle } : side === 2 ? { x: middle, y: bottom(box) - off } : { x: box[0] + off, y: middle };
}

/** Doors stand at the end of a wall and open against the next one, which leaves the longest free walls. */
export const doorsIn = (slots: readonly Slot[], wide: number): Door[] => slots.flatMap(({ side, from, to: end, leads }) => {
  const width = end - from >= wide ? wide : 800;
  if (end - from < width) return [];
  const door = (at: number, hinge: "min" | "max"): Door => ({ side, at, width, hinge, leads }), last = end - width;
  if (last - from < 150) return [door(from, "min"), door(last, "max")];
  return [door(from, "min"), door(last, "max"), ...(last - from > 1800 ? [door(Math.round((from + last) / 2), "min")] : [])];
});

/** The parts of the outside walls where a window fits beside tall furniture. */
export function panesFor(box: Box, glass: readonly Glass[], tall: readonly Box[]): Glass[] {
  return glass.flatMap(({ side, from, to }) => {
    const wall = against(box, side, from, to - from, 250);
    const taken = tall.flatMap(each => { const met = common(wall, each); if (!met) return []; const { from: a, to: b } = along(met, side); return [{ from: a - 60, to: b + 60 }]; });
    return without([{ from, to }], taken).map(part => ({ side, ...part }));
  });
}
const round = (value: number, by = 10) => Math.round(value / by) * by;
/** A window of a pleasant width in a stretch of wall, in the middle or as near as possible to `centre`. */
export function paneIn({ side, from, to }: Glass, most: number, centre = (from + to) / 2): Pane {
  const width = Math.min(most, Math.floor((to - from) / 50) * 50), at = Math.max(from, Math.min(to - width, round(centre - width / 2)));
  return { side, at, width };
}
export const paneBox = (box: Box, { side, at, width }: Pane) => against(box, side, at, width, 100);
export const longest = (panes: readonly Glass[]) => panes.reduce<Glass | undefined>((most, pane) => !most || pane.to - pane.from > most.to - most.from ? pane : most, undefined);
export { WINDOW };

/** Adds the pieces that make a room pleasant, as long as they leave the ways free. */
export class Fitting {
  readonly items: Piece[];
  /** Everything that people walk around. */
  readonly solids: Box[];
  /** Floor that has to stay free, such as the swing of a door or the place in front of a wardrobe. */
  readonly keep: Box[];
  /** Spots that someone has to get to, all from the first one. */
  readonly spots: Point[];
  readonly room: Box;
  constructor(room: Box, items: readonly Piece[], boxes: readonly Box[], leaves: readonly Box[], keep: readonly Box[], spots: readonly Point[]) {
    this.room = room;
    this.items = [...items];
    this.solids = [...boxes, ...leaves];
    this.keep = [...keep];
    this.spots = [...spots];
  }
  /** Whether all spots are joined and nobody can get stuck between things. */
  open(extra: readonly Box[] = []) {
    const floor = floorOf(this.room, [...this.solids, ...extra]), first = floor.at(this.spots[0] as Point);
    return first > 0 && floor.count === 1 && this.spots.every(spot => floor.at(spot) === first);
  }
  clear(box: Box, gap = 0) {
    const wide: Box = gap ? [box[0] - gap, box[1] - gap, box[2] + 2 * gap, box[3] + 2 * gap] : box;
    return inside(box, this.room) && !this.solids.some(other => meets(wide, other)) && !this.keep.some(other => meets(box, other));
  }
  /** Places a piece if there is room, with `front` mm to use it. */
  add(kind: FurnitureKind, box: Box, back: SideIndex, front = 0) {
    if (!this.clear(box)) return false;
    const before = beside(box, (back + 2) % 4 as SideIndex, front);
    if (front && (!inside(before, this.room) || this.solids.some(other => meets(before, other))) || !this.open([box])) return false;
    this.items.push(piece(kind, box, back));
    this.solids.push(box);
    if (front) this.keep.push(before);
    return true;
  }
  /** Lays a rug under what is there. It ends at the walls and in front of cupboards. */
  rug(box: Box, kind: "rug" | "round-rug" = "rug") {
    const lies = common(box, [this.room[0] + 60, this.room[1] + 60, this.room[2] - 120, this.room[3] - 120]);
    if (!lies || lies[2] < 500 || lies[3] < 400) return;
    this.items.unshift(piece(kind, lies.map(Math.round) as unknown as Box));
  }
  /** Tries a piece at both ends and in the middle of every wall, in the order of the sides given. */
  along(kind: FurnitureKind, length: number, depth: number, sides: readonly SideIndex[], front: number, avoid: readonly Box[] = []) {
    for (const side of sides) {
      const { from, to } = along(this.room, side);
      for (const at of [from + 50, to - length - 50, round((from + to - length) / 2)]) {
        const box = against(this.room, side, at, length, depth);
        if (!avoid.some(other => meets(box, other)) && this.add(kind, box, side, front)) return box;
      }
    }
    return undefined;
  }
  /** Puts a plant or a lamp into the corner that is furthest from the door. */
  corner(kind: "plant" | "floor-lamp", size: number, off = 60) {
    const [x, y, w, h] = this.room, door = this.spots[0] as Point, gap = size / 2 + off;
    const corners = [[x + gap, y + gap], [x + w - gap, y + gap], [x + gap, y + h - gap], [x + w - gap, y + h - gap]] as const;
    return [...corners].sort((a, b) => Math.hypot(b[0] - door.x, b[1] - door.y) - Math.hypot(a[0] - door.x, a[1] - door.y))
      .some(([a, b]) => this.add(kind, around(a, b, size), 0));
  }
  /** What lies flat does not count here. */
  get standing() { return this.items.filter(item => !liesFlat({ id: "", ...item })); }
}
