import { pendantsAlong } from "../../packages/plan/furniture.ts";
import type { FurnitureKind } from "../../packages/plan/model.ts";

/**
 * One light in a lamp, in millimetres from the middle of its footprint on the floor, before any turn of the item: X along
 * its width, Z along its depth and Y up, as in `furnitureModel`. A table lamp counts from what it stands on, as its object
 * in the scene does. `restingHeight` tells how high that is.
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
    case "table-lamp": return [{ x: 0, y: 318, z: 0, power: 0.35, spread: SHADE, radius: min(w, d) * 0.36 }];
    case "ceiling-light": return [{ x: 0, y: 2625, z: 0, power: 0.9, spread: [1, 0.7, 0.1], radius: min(w, d) * 0.42 }];
    case "pendant": return [{ x: 0, y: 1690, z: 0, power: 0.8, spread: [1, 0.4, 0.15], radius: min(w, d) * 0.4 }];
    case "bar-pendants": { const along = pendantsAlong(w), radius = min(d, w / along.length * 0.8) * 0.4; return along.map(x => ({ x, y: 1810, z: 0, power: 0.35, spread: [1, 0.35, 0.1], radius })); }
    // One light stands for all six globes, so it is as wide as the ring of them.
    case "chandelier": return [{ x: 0, y: 2120 + min(130, min(w, d) * 0.15) / 2, z: 0, power: 1.3, spread: [1, 0.9, 0.6], radius: min(w, d) * 0.4 }];
    case "wall-light": return [{ x: 0, y: 1610, z: d * 0.12, power: 0.3, spread: [1, 0.3, 1], radius: min(w, d) * 0.36 }];
    case "mirror-light": return [-w / 4, w / 4].map(x => ({ x, y: 1980, z: d / 2 - min(46, d * 0.6) / 2, power: 0.2, spread: [0.9, 1, 0.7], radius: 20 }));
    default: return [];
  }
}
