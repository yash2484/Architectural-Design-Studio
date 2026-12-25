import { FITTED_COUNTER_MM, HOB_BESIDE_MM } from "../../../packages/plan/furniture.ts";
import { count, doors, ENDS, fronts, GAP, PLINTH, tap, WORKTOP } from "./common.ts";
import type { Sculptor } from "./shapes.ts";

const { min } = Math;

/** The appliance front under a hob, or beside a sink. */
function appliance(m: Sculptor, x: number, w: number, face: number, lip: number, glass: boolean) {
  m.block("steel", { x, y: PLINTH + 8, z: face - 18, w: w - 8, h: WORKTOP - 30 - PLINTH - 18, d: 20 }, { corner: 6, edge: 3, front: true });
  if (glass) m.block("graphite", { x, y: 220, z: face, w: w - 110, h: 360, d: 4 }, { corner: 14, front: true, round: 2 });
  m.block("steel", { x, y: glass ? 640 : WORKTOP - 92, z: face, w: w - min(140, w * 0.3), h: 14, d: min(26, lip - 3) }, { front: true });
}

/** Cupboard run with its back to -Z: plain, with a hob over an oven, or with a sink that has a dishwasher beside it when there is room. */
export function counter(m: Sculptor, w: number, d: number, fitted?: "hob" | "sink") {
  const lip = min(30, d * 0.08), face = d / 2 - lip, depth = face + d / 2;
  m.block("walnut", { y: GAP, z: -d / 2 + (depth - 60) / 2, w: w - 8, h: PLINTH, d: depth - 60 });
  const hole = { x: -w * 0.035, z: 0, w: min(540, w * 0.6), d: min(410, d * 0.68), rx: 50, rz: 50, depth: 30 };
  const full = w + 2 * GAP, fits = full >= FITTED_COUNTER_MM, sink = fitted === "sink" && fits, hob = fitted === "hob" && fits;
  m.block("sage", { y: PLINTH, z: -d / 2 + (depth - 18) / 2, w, h: WORKTOP - 30 - PLINTH, d: depth - 18 },
    sink ? { round: 3, hole: { ...hole, depth: 200 } } : {});
  m.block("stone", { y: WORKTOP - 30, w, h: 30, d }, { corner: 8, edge: 5, round: 3, ...(sink ? { hole } : {}) });
  if (sink) {
    m.bowl("steel", { ...hole, y: WORKTOP - 8 }, 170, 8, 3);
    tap(m, hole.x, -d / 2 + min(48, d * 0.08), WORKTOP - 1, 250, min(170, d * 0.28), min(48, d * 0.08));
  }
  // A single 600 mm unit is all oven.
  const unit = full < HOB_BESIDE_MM, cooker = unit ? w : min(600, w * 0.6), cold = sink && w >= 1500;
  if (hob) {
    const x = unit ? 0 : -w * 0.103, plate = { w: min(760, w * 0.74), d: min(504, d * 0.84) };
    m.block("steel", { x, y: WORKTOP - 1, ...plate, h: 9 }, { corner: 28, edge: 3, round: 2 });
    for (const [side, z, r] of [[1, -1, 92], [-1, -1, 74], [1, 1, 74], [-1, 1, 92]] as const) {
      const size = 2 * min(r, plate.d * 0.2);
      m.post("graphite", x + side * plate.w / 4, z * plate.d * 0.258, WORKTOP + 6, WORKTOP + 20, size - 12, size, { corner: 0.5, round: 4 });
    }
    appliance(m, x, cooker, face, lip, true);
    doors(m, "sage", -w / 2, x - cooker / 2, face, lip, 6);
    doors(m, "sage", x + cooker / 2, w / 2, face, lip, 6);
  } else {
    if (cold) appliance(m, w / 2 - 300, 600, face, lip, false);
    doors(m, "sage", -w / 2, w / 2 - (cold ? 600 : 0), face, lip, 12);
  }
}

export function island(m: Sculptor, w: number, d: number) {
  const slab = min(42, w * 0.1), inner = w - 2 * slab, lip = min(24, d * 0.06), face = d / 2 - lip;
  m.block("stone", { y: WORKTOP - 40, w, h: 40, d }, { corner: 6, edge: 5 });
  for (const x of ENDS) m.block("stone", { x: x * (w - slab) / 2, y: GAP, w: slab, h: WORKTOP - 12, d }, { corner: 6 });
  m.block("walnut", { y: GAP, w: inner, h: PLINTH, d: 2 * face - 110 });
  m.block("sage", { y: PLINTH, w: inner, h: WORKTOP - 40 - PLINTH, d: 2 * face - 36 });
  for (const turn of [0, 2]) {
    m.turn = turn;
    doors(m, "sage", -inner / 2, inner / 2, face, lip, 10);
  }
  m.turn = 0;
}

export function fridge(m: Sculptor, w: number, d: number) {
  const grip = min(26, d * 0.08), face = d / 2 - grip, depth = face + d / 2, high = 1850, n = count(w, 750, 8);
  m.block("walnut", { y: GAP, z: -d / 2 + (depth - 40) / 2, w: w - 20, h: 50, d: depth - 40 });
  m.block("steel", { y: 50, z: -d / 2 + (depth - 14) / 2, w, h: high - 50, d: depth - 14 }, { corner: 14, edge: 10, round: 2, bevel: 2 });
  const bar = (y: number, h: number) => (x: number, _y: number, each: number, _h: number, column: number) =>
    m.block("graphite", { x: x + (column % 2 ? -1 : 1) * (each / 2 - min(48, each * 0.14)), y, z: face, w: 14, h, d: grip }, { front: true });
  fronts(m, "steel", { from: -w / 2 + 4, to: w / 2 - 4, low: 62, high: 690, face, columns: n }, bar(400, 230));
  fronts(m, "steel", { from: -w / 2 + 4, to: w / 2 - 4, low: 690, high: high - 14, face, columns: n }, bar(760, 520));
}

/** Doors like those of the counters, with upright bars that meet in pairs. */
function cabinet(m: Sculptor, w: number, d: number, low: number, high: number, splits: readonly number[], bars: readonly number[]) {
  const grip = min(18, d * 0.08), face = d / 2 - grip, depth = face + d / 2, n = count(w, 480, 14);
  m.block("sage", { y: low, z: -d / 2 + (depth - 18) / 2, w, h: high - low, d: depth - 18 });
  for (const [i, from] of splits.entries()) {
    const to = splits[i + 1];
    if (to) fronts(m, "sage", { from: -w / 2, to: w / 2, low: from, high: to, face, columns: n }, (x, _y, each, _h, column) =>
      m.block("steel", { x: x + (column % 2 ? -1 : 1) * (each / 2 - min(40, each * 0.14)), y: bars[i] ?? from, z: face, w: 10, h: 180, d: grip }, { front: true }));
  }
}

/** Closed underneath, because people stand below it. Its doors reach a little past the bottom board. */
export function wallCabinet(m: Sculptor, w: number, d: number) {
  cabinet(m, w, d, 1410, 2090, [1398, 2092], [1430]);
}

export function tallCabinet(m: Sculptor, w: number, d: number) {
  m.block("walnut", { y: GAP, z: -min(30, d * 0.06), w: w - 8, h: PLINTH, d: d - min(80, d * 0.2) });
  cabinet(m, w, d, PLINTH, 2090, [PLINTH, 1396, 2092], [1100, 1430]);
}
