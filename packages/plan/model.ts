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
}

export type Box = readonly [x: number, y: number, width: number, height: number];
export interface Item { readonly id: string; readonly footprint: Box }

export interface Plan {
  readonly revision: number;
  readonly level: { readonly id: string; readonly elevation: number };
  readonly walls: readonly Wall[];
  readonly openings: readonly Opening[];
  readonly rooms: readonly Room[];
  readonly items: readonly Item[];
}
