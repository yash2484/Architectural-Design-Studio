import { TWO_PILLOWS_MM } from "../../../packages/plan/furniture.ts";
import { count, dish, ENDS, fronts, GAP, lamp } from "./common.ts";
import type { Sculptor } from "./shapes.ts";

const { min } = Math;

export function bed(m: Sculptor, w: number, d: number) {
  const board = min(90, d * 0.1), back = -d / 2 + board, long = d - board, middle = back + long / 2;
  const at = (from: number, to: number) => ({ z: back + from + (to - from) / 2, d: to - from });
  m.block("oak", { y: GAP, z: -d / 2 + board / 2, w, h: 1050, d: board }, { corner: 24, edge: 24, bevel: 2 });
  m.block("oak", { y: 130, z: middle, w: w - 24, h: 170, d: long }, { corner: 30, edge: 8 });
  for (const x of ENDS) for (const z of [back + long * 0.12, d / 2 - 70]) m.post("oak", x * (w / 2 - 60), z, GAP, 135, 60, 44);
  m.block("sheet", { y: 296, z: middle - 4, w: w - 40, h: 254, d: long - 16 }, { corner: 70, edge: 50, under: 20, round: 3, bevel: 3 });
  // Covers are blocks a little larger than the mattress they lie on.
  const fold = min(600, long * 0.32), cover = (inset: number) => ({ y: 372 - inset, w: w - 24 + inset, h: 192 + inset * 2 });
  const soft = { corner: 70, edge: 46, round: 3, bevel: 3 };
  m.block("linen", { ...cover(0), ...at(fold, long) }, soft);
  m.block("sheet", { ...cover(8), ...at(fold - 10, fold + min(190, long * 0.1)) }, { ...soft, corner: 30, edge: 30 });
  m.block("sage", { ...cover(8), ...at(long * 0.7, long * 0.87) }, { ...soft, corner: 30, edge: 30 });
  const pillows = w + 2 * GAP < TWO_PILLOWS_MM ? 1 : 2, each = min(820, (w - 110) / pillows - 40), deep = min(420, fold - 60);
  for (let i = 0; i < pillows; i++) m.block("sheet",
    { x: (i - (pillows - 1) / 2) * (each + 50), y: 535, z: back + 30 + deep / 2, w: each, h: 135, d: deep },
    { corner: 95, edge: 50, under: 40, crown: 45, round: 3, bevel: 3 });
}

/** Two drawers and a lamp. The book lies where the plan symbol draws it. */
export function nightstand(m: Sculptor, w: number, d: number) {
  const face = d / 2 - 14, depth = face + d / 2 - 14, n = count(w, 700, 6), r = min(118, min(w, d) * 0.28);
  for (const x of ENDS) for (const z of ENDS) m.post("walnut", x * (w / 2 - 34), z * (d / 2 - 40), GAP, 130, 34, 22);
  m.block("oak", { y: 120, z: -d / 2 + depth / 2, w: w - 12, h: 372, d: depth });
  m.block("oak", { y: 490, w, h: 24, d }, { corner: 18, edge: 6, round: 2 });
  fronts(m, "oak", { from: -w / 2 + 12, to: w / 2 - 12, low: 130, high: 484, face, columns: n, rows: 2 }, (x, y, each, h) =>
    m.block("walnut", { x, y: y + h - 44, z: face, w: min(110, each * 0.4), h: 14, d: 13 }, { front: true }));
  lamp(m, w * 0.06, -d * 0.04, 513, r);
  m.block("sage", { x: -w * 0.27, y: 513, z: d * 0.32, w: min(150, w * 0.34), h: 26, d: min(100, d * 0.24) }, { corner: 4 });
}

export function wardrobe(m: Sculptor, w: number, d: number) {
  const grip = min(24, d * 0.08), face = d / 2 - grip, depth = face + d / 2, high = 2120, n = count(w, 500, 14);
  m.block("walnut", { y: GAP, z: -d / 2 + (depth - 50) / 2, w: w - 20, h: 70, d: depth - 50 });
  m.block("oak", { y: 70, z: -d / 2 + (depth - 16) / 2, w: w - 4, h: high - 98, d: depth - 16 });
  m.block("oak", { y: high - 30, w, h: 30, d }, { corner: 6, edge: 5 });
  // Doors open in pairs, so their handles meet.
  fronts(m, "painted", { from: -w / 2 + 14, to: w / 2 - 14, low: 82, high: high - 34, face, columns: n }, (x, _y, each, _h, i) =>
    m.block("walnut", { x: x + (i % 2 ? -1 : 1) * (each / 2 - min(46, each * 0.16)), y: 880, z: face, w: 16, h: 320, d: grip - 3 }, { front: true }));
}

export function chestOfDrawers(m: Sculptor, w: number, d: number) {
  const face = d / 2 - 16, depth = face + d / 2 - 14, n = count(w, 500, 8), r = min(130, min(w, d) * 0.2);
  for (const x of ENDS) for (const z of ENDS) m.post("walnut", x * (w / 2 - 50), z * (d / 2 - 56), GAP, 130, 44, 28);
  m.block("oak", { y: 120, z: -d / 2 + depth / 2, w: w - 12, h: 672, d: depth });
  m.block("oak", { y: 790, w, h: 28, d }, { corner: 14, edge: 7, round: 2 });
  fronts(m, "painted", { from: -w / 2 + 14, to: w / 2 - 14, low: 132, high: 784, face, columns: n, rows: 3 }, (x, y, each, h) =>
    m.block("walnut", { x, y: y + h / 2 - 8, z: face, w: min(150, each * 0.34), h: 16, d: 14 }, { front: true }));
  dish(m, -w * 0.28, -d * 0.08, 817, r, r * 0.6);
  for (const i of [0, 1]) m.block("sage", { x: w * 0.22 + i * 6, y: 817 + i * 30, z: -d * 0.08, w: min(230, w * 0.3) - i * 24, h: 29, d: min(170, d * 0.4) - i * 14 }, { corner: 4 });
}
