import type { FurnitureKind } from "../../packages/plan/model.ts";

/**
 * One light in a lamp, in millimetres from the middle of its footprint on the floor, before any turn of the item: X along
 * its width, Z along its depth and Y up, as in `furnitureModel`.
 */
export interface Bulb {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** How much light it gives. A lamp that lights a living room well on its own has 1. */
  readonly power: number;
  /** The share of it that goes straight down, to the sides and straight up. A bare globe has 1, 1, 1. */
  readonly spread: readonly [down: number, side: number, up: number];
  /** How big the glowing part is. */
  readonly radius: number;
}

/** A fabric shade lets some light through and most of it out at both ends. */
const SHADE = [1, 0.45, 0.8] as const;
const { min } = Math;

/** The lights in an object of this kind and size. They lie inside the glowing parts of its model. */
export function bulbsIn(kind: FurnitureKind | undefined, w: number, d: number): readonly Bulb[] {
  switch (kind) {
    case "floor-lamp": { const drop = min(300, min(w, d) * 0.72); return [{ x: 0, y: 1560 - drop * 0.5, z: 0, power: 0.7, spread: SHADE, radius: min(w, d) * 0.38 }]; }
    case "nightstand": return [{ x: w * 0.06, y: 770, z: -d * 0.04, power: 0.3, spread: SHADE, radius: 90 }];
    case "side-table": return [{ x: -w * 0.07, y: 745, z: -d * 0.058, power: 0.3, spread: SHADE, radius: 90 }];
    default: return [];
  }
}
