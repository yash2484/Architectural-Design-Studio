import { tableCorner } from "../../../packages/plan/furniture.ts";
import { ENDS, GAP, legs } from "./common.ts";
import type { Sculptor } from "./shapes.ts";

const { min, max } = Math;

export function dining(m: Sculptor, w: number, d: number) {
  const corner = tableCorner(w, d), inset = max(corner * 0.42, min(w, d) * 0.1), size = min(76, min(w, d) * 0.16);
  m.block("oak", { y: 704, w, h: 36, d }, { corner, edge: 8, under: 16, round: 7, bevel: 2 });
  legs(m, w, d, inset, 706, size, size * 0.62);
  for (const s of ENDS) {
    m.block("walnut", { y: 636, z: s * (d / 2 - inset), w: w - 2 * inset, h: 69, d: 22 });
    m.block("walnut", { y: 636, x: s * (w / 2 - inset), w: 22, h: 69, d: d - 2 * inset });
  }
}

/** Its back is towards -Z. */
export function diningChair(m: Sculptor, w: number, d: number) {
  const size = min(36, min(w, d) * 0.1), x = w / 2 - size * 0.75, rail = min(24, d * 0.07);
  for (const s of ENDS) {
    m.post("oak", s * x, d / 2 - size, GAP, 440, size, size * 0.62);
    m.post("oak", s * x, -d / 2 + size * 0.8, GAP, 800, size * 0.8, size * 0.8);
  }
  m.block("oak", { y: 416, z: size * 0.2, w: w - 4, h: 34, d: d - size * 0.4 }, { corner: min(60, w * 0.14), edge: 6, round: 2 });
  m.block("linen", { y: 446, z: size * 0.6, w: w - 24, h: 46, d: d - size * 2.2 }, { corner: min(70, w * 0.16), edge: 24, crown: 12, round: 3, bevel: 2 });
  m.block("oak", { y: 520, z: -d / 2 + rail / 2 + 2, w: w - size * 2, h: 40, d: rail * 0.8 });
  m.block("oak", { y: 640, z: -d / 2 + rail / 2, w, h: 170, d: rail }, { corner: rail / 2, edge: rail * 0.4, round: 2, bevel: 2 });
}

export function barStool(m: Sculptor, w: number, d: number) {
  const seat = 0.82, size = min(34, min(w, d) * 0.1), ring = (inset: number, y: number, out: number, up: number) => {
    const across = w - 2 * inset, along = d - 2 * inset;
    return { x: 0, z: 0, w: across, d: along, rx: across / 2, rz: along / 2, y, out, up };
  };
  const bar = min(18, size * 0.6);
  m.loft("walnut", [ring(0, 230, 1, 0), ring(0, 230 + bar, 1, 0), ring(0, 230 + bar, 0, 1), ring(bar, 230 + bar, 0, 1), ring(bar, 230 + bar, -1, 0), ring(bar, 230, -1, 0), ring(bar, 230, 0, -1), ring(0, 230, 0, -1)], { round: 6, open: "both" });
  for (const x of ENDS) for (const z of ENDS)
    m.post("walnut", x * w * 0.22, z * d * 0.22, GAP, 622, size, size * 0.6, { splayX: x * w * 0.15, splayZ: z * d * 0.15, corner: 0.5, round: 2 });
  m.block("clay", { y: 612, w: w * seat, h: 74, d: d * seat }, { corner: min(w, d) * seat / 2, edge: 26, under: 14, crown: 10, round: 6, bevel: 3 });
}
