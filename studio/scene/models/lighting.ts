import { CEILING_MM, chandelierArms, LAMP_FOOT, pendantsAlong } from "../../../packages/plan/furniture.ts";
import type { Finish } from "../finishes.ts";
import { ENDS, GAP, shade } from "./common.ts";
import type { Ring, Sculptor } from "./shapes.ts";

const { abs, max, min } = Math;
const TOP = CEILING_MM - GAP;

/** A round body from its underside up. Each slice has a width, a depth, a height and the way it faces. */
type Slice = readonly [w: number, d: number, y: number, out: number, up: number];
const turned = (m: Sculptor, finish: Finish, x: number, z: number, slices: readonly Slice[], round: number, open: "" | "start" | "end" | "both" = "") =>
  m.loft(finish, slices.map(([w, d, y, out, up]): Ring => ({ x, z, w, d, rx: w / 2, rz: d / 2, y, out, up })), { round, open });
/** A thin cord or stem, and the small plate that holds it at the ceiling. */
const cord = (m: Sculptor, x: number, z: number, from: number, to: number, size: number) => m.post("graphite", x, z, from, to, size, size, { corner: 0.5, round: 1 });
const canopy = (m: Sculptor, size: number, round = 3) => turned(m, "graphite", 0, 0, [[size, size, TOP - 26, 0.3, -1], [size, size, TOP - 26, 1, 0], [size, size, TOP, 1, 0]], round);

/** A flat opal bowl in a metal ring. */
export function ceilingLight(m: Sculptor, w: number, d: number) {
  const low = CEILING_MM - 110 + GAP;
  turned(m, "shade", 0, 0, [[w * 0.62, d * 0.62, low, 0.12, -1], [w * 0.84, d * 0.84, low + 7, 0.5, -1], [w * 0.92, d * 0.92, low + 24, 1, -0.3], [w * 0.92, d * 0.92, TOP - 44, 1, 0]], 7, "end");
  turned(m, "graphite", 0, 0, [[w * 0.9, d * 0.9, TOP - 48, 0, -1], [w, d, TOP - 48, 0, -1], [w, d, TOP - 48, 1, 0], [w, d, TOP, 1, 0]], 7, "start");
}

/** Slices of a round shade above its rim, at these angles of its curve. More of them keep its outline round from near by. */
const dome = (w: number, d: number, low: number, high: number, angles: readonly number[]) => angles.map((angle): Slice => {
  const across = Math.cos(angle * Math.PI / 180), up = Math.sin(angle * Math.PI / 180);
  return [w * across, d * across, low + high * up, across, up];
});

/** One wide shade on a cord, closed below by a diffuser that lies a little inside its rim. */
export function pendant(m: Sculptor, w: number, d: number) {
  const low = 1600 + GAP, high = low + 250;
  turned(m, "shade", 0, 0, [[w * 0.94, d * 0.94, low + 16, 0, -1], [w * 0.98, d * 0.98, low, -1, -0.4], [w, d, low, 1, -0.2], ...dome(w, d, low, 248, [14, 28, 42, 56, 68, 76])], 7, "end");
  turned(m, "graphite", 0, 0, [[w * 0.27, d * 0.27, high - 14, 1, 0], [w * 0.24, d * 0.24, high + 8, 1, 0.4], [w * 0.08, d * 0.08, high + 40, 1, 0.5]], 4, "start");
  cord(m, 0, 0, high + 30, TOP - 20, 9);
  canopy(m, min(120, min(w, d) * 0.3));
}

/** Small bells on cords from one rail. */
export function barPendants(m: Sculptor, w: number, d: number) {
  const low = 1750 + GAP, along = pendantsAlong(w + 2 * GAP), size = min(d, w / along.length * 0.8), rail = min(44, d * 0.4);
  m.block("graphite", { y: TOP - 30, w, h: 30, d: rail }, { corner: 6, under: 4 });
  for (const x of along) {
    turned(m, "shade", x, 0, [[size * 0.96, d * 0.96, low, 0.1, -1], [size, d, low + 14, 1, 0], ...dome(size, d, low + 14, 152, [22, 42, 58, 71])], 4, "end");
    turned(m, "graphite", x, 0, [[size * 0.42, d * 0.42, low + 154, 1, 0], [size * 0.34, d * 0.34, low + 205, 1, 0.2]], 2, "start");
    cord(m, x, 0, low + 200, TOP - 28, 8);
  }
}

/** A stem with six slender arms, each with a small globe. */
export function chandelier(m: Sculptor, w: number, d: number) {
  const small = min(w, d), globe = min(130, small * 0.15), low = 2120 + GAP, seat = low + globe, hub = seat + 88, size = min(16, small * 0.03);
  canopy(m, min(140, small * 0.2), 2);
  m.post("graphite", 0, 0, hub - 40, TOP - 20, min(18, small * 0.04), min(18, small * 0.04), { corner: 0.5, round: 1 });
  turned(m, "graphite", 0, 0, [[small * 0.03, small * 0.03, hub - 62, 0.4, -1], [small * 0.07, small * 0.07, hub - 44, 1, 0], [small * 0.07, small * 0.07, hub + 14, 1, 0], [small * 0.03, small * 0.03, hub + 34, 0.6, 1]], 2);
  for (const { across, along } of chandelierArms) {
    const x = across * (w - globe) / 2, z = along * (d - globe) / 2;
    // An arm runs along the axis it lies nearest to, and drifts sideways on its way.
    m.turn = abs(z) >= abs(x) ? (z > 0 ? 0 : 2) : x > 0 ? 1 : 3;
    const [aside, far] = [[x, z], [-z, x], [-x, -z], [z, -x]][m.turn] as [number, number];
    const slice = (share: number, y: number): Ring => ({ x: aside * share, z: -y, y: far * share, w: size, d: size, rx: size / 2, rz: size / 2, out: 1, up: 0 });
    m.loft("graphite", [slice(0, hub - 6), slice(0.6, hub - 18), slice(1, seat + 12)], { round: 1, open: "both", front: { y: 0, w: 0, h: 0, d: 0 } });
    m.turn = 0;
    turned(m, "graphite", x, z, [[globe * 0.42, globe * 0.42, seat - 10, 1, 0], [globe * 0.3, globe * 0.3, seat + 20, 1, 0.6]], 1, "start");
    turned(m, "shade", x, z, [[globe * 0.34, globe * 0.34, low, 0.35, -1], [globe * 0.82, globe * 0.82, low + globe * 0.19, 1, -0.75], [globe, globe, low + globe / 2, 1, 0], [globe * 0.82, globe * 0.82, low + globe * 0.81, 1, 0.75], [globe * 0.34, globe * 0.34, low + globe, 0.35, 1]], 3, "end");
  }
}

/** A shade that is open above and below, on a small plate. Its back is at the wall behind it. */
export function wallLight(m: Sculptor, w: number, d: number) {
  const low = 1500 + GAP, high = 1720 - GAP, plate = min(16, d * 0.12), deep = d * 0.76, z = (d - deep) / 2;
  m.block("graphite", { y: low + 46, z: -d / 2 + plate / 2, w: min(100, w * 0.62), h: high - low - 92, d: plate }, { corner: 5, edge: 2 });
  m.block("graphite", { y: (low + high) / 2 - 11, z: (z - d / 2) / 2, w: 22, h: 22, d: z + d / 2 - deep * 0.36 });
  turned(m, "shade", 0, z, [[w * 0.9, deep * 0.9, low, -1, 0], [w * 0.9, deep * 0.9, low, 0, -1], [w, deep, low, 0, -1], [w, deep, low, 1, 0], [w * 0.84, deep * 0.84, high, 1, 0], [w * 0.84, deep * 0.84, high, 0, 1], [w * 0.75, deep * 0.75, high, 0, 1], [w * 0.75, deep * 0.75, high, -1, 0], [w * 0.9, deep * 0.9, low, -1, 0]], 5, "both");
}

/** A slim glowing bar between two metal ends, held off the wall behind it. */
export function mirrorLight(m: Sculptor, w: number, d: number) {
  const low = 1950 + GAP, end = min(16, w * 0.06), bar = min(52, d * 0.6), z = d / 2 - bar / 2, y = low + bar / 2, round = { corner: 3, edge: bar * 0.3, under: bar * 0.3, bevel: 2 };
  m.block("shade", { y: y - bar * 0.44, z, w: w - end, h: bar * 0.88, d: bar * 0.88 }, round);
  for (const x of ENDS) m.block("graphite", { x: x * (w - end) / 2, y: y - bar / 2, z, w: end, h: bar, d: bar }, { ...round, corner: 2 });
  m.block("graphite", { y: low + 22, z: -d / 2 + min(12, d * 0.13) / 2, w: min(180, w * 0.3), h: bar - 24, d: min(12, d * 0.13) }, { corner: 3, edge: 2 });
  m.block("graphite", { y: y + 3, z: (z - d / 2) / 2, w: min(110, w * 0.18), h: 18, d: z + d / 2 - 4 }, { corner: 2 });
}

/** A round foot, a stem and a shade. The foot is the part that has to have room on a table. */
export function tableLamp(m: Sculptor, w: number, d: number) {
  const small = min(w, d), foot = small * LAMP_FOOT, high = 420, from = 215;
  turned(m, "graphite", 0, 0, [[foot, foot, GAP, 1, 0], [foot, foot, 14, 1, 0], [foot * 0.92, foot * 0.92, 20, 0.5, 1], [foot * 0.2, foot * 0.2, 26, 0.2, 1]], 5, "start");
  m.post("graphite", 0, 0, 20, from + 60, max(6, small * 0.045), max(6, small * 0.055), { corner: 0.5, round: 2 });
  shade(m, 0, 0, from, high - from, w, d);
}
