import type { FabricFinish, FloorFinish, WallFinish, WoodFinish, WorktopFinish } from "./finishes.ts";

/** World coordinates in integer millimetres, X right, Y down. */
export interface Point { readonly x: number; readonly y: number }

export interface Wall {
  readonly id: string;
  readonly start: Point;
  readonly end: Point;
  readonly thickness: number;
  readonly locked?: boolean;
}

export interface Opening {
  readonly id: string;
  readonly host: string;
  readonly kind: "door" | "window" | "passage";
  /** Distance along the directed run from its start to the first jamb. */
  readonly offset: number;
  readonly width: number;
  /** Door only. Min is left/top in plan, positive swings down/right. */
  readonly hinge?: 'min'|'max';
  readonly swing?: 'negative'|'positive';
  readonly locked?: boolean;
}

export interface Room {
  readonly id: string;
  readonly name: string;
  readonly anchor: Point;
  readonly locked?: boolean;
  /** Chosen finishes, by name. Without a floor the room name decides, and without walls they are white. */
  readonly floor?: FloorFinish;
  readonly walls?: WallFinish;
}

export type Box = readonly [x: number, y: number, width: number, height: number];
export type FurnitureKind =
  | 'bed'|'nightstand'|'wardrobe'|'chest-of-drawers'
  | 'sofa'|'armchair'|'coffee-table'|'side-table'|'tv-unit'|'bookshelf'|'console'|'bench'|'rug'|'round-rug'|'plant'
  | 'dining-table'|'dining-chair'|'bar-stool'
  | 'counter'|'sink-counter'|'hob-counter'|'island'|'fridge'|'wall-cabinet'|'tall-cabinet'
  | 'bathtub'|'shower'|'toilet'|'vanity'|'mirror'|'washing-machine'
  | 'desk'|'office-chair'
  | 'air-conditioner'|'ceiling-fan'|'tv'|'water-heater'
  | 'floor-lamp'|'table-lamp'|'ceiling-light'|'pendant'|'bar-pendants'|'chandelier'|'wall-light'|'mirror-light';
export interface Item {
  readonly id: string;
  readonly kind?: FurnitureKind;
  /** Local millimetre footprint; its origin may be half a millimetre after a centred resize or turn. */
  readonly footprint: Box;
  /** Clockwise quarter-turns of the local footprint around its centre. */
  readonly rotation?: 0|90|180|270;
  readonly locked?: boolean;
  /** Chosen finishes, by name, for the uses its kind has. A missing one means the look the kind has always had. */
  readonly fabric?: FabricFinish;
  readonly wood?: WoodFinish;
  readonly worktop?: WorktopFinish;
}

/**
 * One use of a switch plate. A `socket` and a `power` socket have a switch of their own, as in India. A `switch` turns on
 * lamps or a water heater, and `fan` a ceiling fan with its speed.
 */
export type ModuleKind = "switch" | "fan" | "socket" | "power" | "usb" | "tv" | "network";
export interface Module {
  readonly kind: ModuleKind;
  /** The items that a `switch` or `fan` turns on. Several plates may turn on the same lamp. Without any it is for something that comes later. */
  readonly runs?: readonly string[];
}
/** Switches and sockets behind one cover on a wall. */
export interface Plate {
  readonly id: string;
  /** The wall it is on. It goes where the wall goes. */
  readonly host: string;
  /** Which face of the wall: negative is its left or upper one in plan, as for the swing of a door. */
  readonly side: "negative" | "positive";
  /** Distance along the directed run from its start to the middle of the plate. */
  readonly offset: number;
  /** Its middle above the floor. */
  readonly height: number;
  readonly modules: readonly Module[];
  /** The studio suggested it and nobody has changed it since, so another suggestion may replace it. */
  readonly suggested?: true;
}

export type HomeKind = "house" | "apartment";

export interface Plan {
  readonly revision: number;
  readonly level: { readonly id: string; readonly elevation: number };
  /** What the home is. An apartment is one floor of a building, with air around it. Plans saved before the mark have none. */
  readonly home?: HomeKind;
  readonly walls: readonly Wall[];
  readonly openings: readonly Opening[];
  readonly rooms: readonly Room[];
  readonly items: readonly Item[];
  /** Plans without any switch or socket have no list. */
  readonly plates?: readonly Plate[];
  /**
   * Every piece of furniture in this plan is an item. Plans saved before the full catalog lack the mark,
   * and the studio still draws fixed illustrations for the Willow pieces that were not items yet.
   */
  readonly furnished?: true;
}
