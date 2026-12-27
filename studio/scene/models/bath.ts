import { doors, ENDS, GAP, PLINTH, tap, WORKTOP } from "./common.ts";
import type { Sculptor } from "./shapes.ts";

const { min, max } = Math;

export function bathtub(m: Sculptor, w: number, d: number) {
  const end = min(130, w * 0.14), side = min(90, d * 0.11), height = 580;
  const outer = (inset: number, y: number, out: number, up: number) => {
    const r = max(20, min(90, d * 0.2) - inset * 0.6);
    return { x: 0, z: 0, w: w - 2 * inset, d: d - 2 * inset, rx: r, rz: r, y, out, up };
  };
  const rim = { x: 0, z: 0, w: w - 2 * end, d: d - 2 * side, rx: min(330, (d - 2 * side) * 0.46, w * 0.3), rz: min(330, (d - 2 * side) * 0.46), y: height - 10 };
  m.loft("ceramic", [
    outer(64, GAP, 0, -1), outer(64, GAP, 1, 0), outer(64, 50, 1, 0), outer(64, 50, 0, -1), outer(36, 50, 0, -1), outer(36, 50, 1, 0), outer(16, height - 60, 1, 0),
    outer(16, height - 60, 0, -1), outer(0, height - 60, 0, -1), outer(0, height - 60, 1, 0), outer(0, height - 14, 1, 0), outer(5, height - 4, 0.7, 0.7), outer(16, height, 0, 1),
    { ...rim, w: rim.w + 24, d: rim.d + 24, rx: rim.rx + 12, rz: rim.rz + 12, y: height, out: 0, up: 1 },
    { ...rim, w: rim.w + 6, d: rim.d + 6, rx: rim.rx + 3, rz: rim.rz + 3, y: height - 3, out: -0.7, up: 0.7 },
    { ...rim, out: -1, up: 0.2 },
  ], { round: 7, open: "end" });
  m.bowl("ceramic", rim, 420, min(60, d * 0.07), 7);
  const drain = -w * (0.5 - 0.17);
  m.post("steel", drain, 0, 149, 154, 62, 62, { corner: 0.5, round: 3 });
  m.turn = 1;
  tap(m, 0, -w / 2 + end * 0.46, height - 1, 130, end * 1.4, end * 0.46);
  m.turn = 0;
}

export function vanity(m: Sculptor, w: number, d: number) {
  const room = min(26, d * 0.08), face = d / 2 - room, depth = face + d / 2, lip = min(40, d * 0.06), z = d * 0.028;
  const basin = { x: 0, z, w: min(660, w * 0.55), d: min(430, d * 0.62) }, oval = { ...basin, rx: basin.w / 2, rz: basin.d / 2 };
  m.block("walnut", { y: GAP, z: -d / 2 + (depth - 60) / 2, w: w - 60, h: PLINTH, d: depth - 60 });
  m.block("oak", { y: PLINTH, z: -d / 2 + (depth - 18) / 2, w: w - 8, h: WORKTOP - 30 - PLINTH, d: depth - 18 }, { round: 7, hole: { ...oval, depth: 200 } });
  m.block("stone", { y: WORKTOP - 30, w, h: 30, d }, { corner: 18, edge: 5, round: 7, hole: { ...oval, depth: 30 } });
  m.block("stone", { y: WORKTOP - 1, z: -d / 2 + lip / 2, w: w - 12, h: 70, d: lip - 4 }, { corner: 4, edge: 4 });
  const ring = (grow: number, y: number, out: number, up: number) =>
    ({ x: 0, z, w: basin.w + grow, d: basin.d + grow, rx: (basin.w + grow) / 2, rz: (basin.d + grow) / 2, y, out, up });
  m.loft("ceramic", [ring(26, WORKTOP - 1, 1, 0), ring(26, WORKTOP + 10, 1, 0), ring(16, WORKTOP + 18, 0, 1), ring(-14, WORKTOP + 18, 0, 1), ring(-26, WORKTOP + 8, -1, 0.3)], { round: 7, open: "end" });
  m.bowl("ceramic", { ...ring(-26, WORKTOP + 8, 0, 0) }, 140, basin.d * 0.12, 7);
  tap(m, 0, -d / 2 + min(80, d * 0.115), WORKTOP - 1, 170, min(170, d * 0.24), min(80, d * 0.115) - lip);
  doors(m, "oak", -w / 2 + 4, w / 2 - 4, face, room, 12, 420);
}

/** A pane in a slim frame, flat on the wall behind it. */
export function mirror(m: Sculptor, w: number, d: number) {
  const low = 1080 + GAP, high = 1930 - GAP, bar = min(20, w * 0.08), front = d / 2 - min(5, d * 0.12), soft = { corner: 2, edge: 2, front: true };
  m.block("silver", { y: low + bar - 2, z: -d / 2, w: w - 2 * bar + 4, h: high - low - 2 * bar + 4, d: front + d / 2 }, { front: true });
  for (const y of [low, high - bar]) m.block("oak", { y, z: -d / 2, w, h: bar, d }, soft);
  for (const x of ENDS) m.block("oak", { x: x * (w - bar) / 2, y: low + bar, z: -d / 2, w: bar, h: high - low - 2 * bar, d }, soft);
}

/** A tray with glass on three sides. The door is in front. */
export function shower(m: Sculptor, w: number, d: number) {
  const high = 2000, glass = 8, post = min(24, min(w, d) * 0.06), door = min(700, (w - 2 * post) * 0.62), head = min(240, min(w, d) * 0.28);
  m.block("ceramic", { y: GAP, w, h: 60, d }, { corner: 16, edge: 8, round: 2 });
  m.post("steel", 0, 0, 58, 64, min(110, min(w, d) * 0.12), min(110, min(w, d) * 0.12), { corner: 0.5, round: 4 });
  for (const x of ENDS) {
    for (const z of ENDS) m.post("steel", x * (w / 2 - post / 2), z * (d / 2 - post / 2), 60, high, post);
    m.block("steel", { x: x * (w / 2 - post / 2), y: high - post, w: post, h: post, d: d - 2 * post });
    m.block("glass", { x: x * (w / 2 - post / 2), y: 62, w: glass, h: high - 64 - post, d: d - 2 * post });
  }
  m.block("steel", { y: high - post, z: d / 2 - post / 2, w: w - 2 * post, h: post, d: post });
  const left = -w / 2 + post, right = w / 2 - post, split = right - door;
  m.block("glass", { x: (left + split) / 2, y: 62, z: d / 2 - post / 2, w: split - left - 6, h: high - 64 - post, d: glass });
  m.block("glass", { x: (split + right) / 2, y: 70, z: d / 2 - post / 2, w: door - 6, h: high - 80 - post, d: glass });
  m.block("steel", { x: split + min(60, door * 0.15), y: 900, z: d / 2 - post / 2, w: 16, h: 340, d: post });
  // The riser and its head hang from the wall at the back.
  m.post("steel", 0, -d / 2 + 24, 1000, 2060, 24, 24, { corner: 0.5, round: 2 });
  m.block("steel", { y: 1040, z: -d / 2 + 34, w: min(260, w * 0.3), h: 50, d: 50 }, { corner: 14, edge: 8, round: 2 });
  m.block("steel", { y: 2040, z: -d / 2 + 14, w: 20, h: 20, d: d * 0.26 }, { front: true });
  const rose = { x: 0, z: -d * 0.26, w: head, d: head, rx: head / 2, rz: head / 2 };
  m.loft("steel", [{ ...rose, y: 2022, out: 0, up: -1 }, { ...rose, y: 2022, out: 1, up: 0 }, { ...rose, y: 2036, out: 1, up: 0 }, { ...rose, y: 2036, out: 0, up: 1 }], { round: 5 });
}

/** The cistern stands against the wall at the back and the seat is open. */
export function toilet(m: Sculptor, w: number, d: number) {
  const tank = d * 0.27, rim = 400, wide = w * 0.88, z = (0.5 - 0.365) * d;
  const oval = (k: number, y: number, out: number, up: number, shift = 0) => ({ x: 0, z: z + shift, w: wide * k, d: d * 0.73 * k, rx: wide * k / 2, rz: d * 0.365 * k, y, out, up });
  m.loft("ceramic", [oval(0.58, GAP, 1, 0, -d * 0.05), oval(0.56, 120, 1, 0, -d * 0.05), oval(0.72, 250, 1, -0.7, -d * 0.03), oval(0.94, 350, 1, -0.4), oval(0.96, rim, 1, 0), oval(0.96, rim, 0, 1), oval(0.72, rim, 0, 1)], { round: 7, open: "end" });
  m.bowl("ceramic", { x: 0, z, w: wide * 0.74, d: d * 0.73 * 0.74, rx: wide * 0.37, rz: d * 0.365 * 0.74, y: rim + 2 }, 190, min(w, d) * 0.06, 7);
  m.loft("sheet", [oval(0.97, rim + 3, 1, 0), oval(1, rim + 14, 1, 0), oval(0.97, rim + 26, 0.4, 1), oval(0.72, rim + 26, -0.2, 1), oval(0.68, rim + 14, -1, 0), oval(0.68, rim + 2, -1, 0)], { round: 7, open: "both" });
  m.block("ceramic", { y: GAP, z: -d / 2 + d * 0.17, w: w * 0.5, h: rim - 6, d: d * 0.32 }, { corner: 40, round: 2 });
  m.block("ceramic", { y: rim - 20, z: -d / 2 + tank / 2, w: w - 8, h: 390, d: tank - 4 }, { corner: 40, edge: 4, under: 20, round: 3 });
  m.block("ceramic", { y: rim + 368, z: -d / 2 + tank / 2, w, h: 34, d: tank }, { corner: 44, edge: 12, round: 3, bevel: 2 });
  const button = min(64, tank * 0.4);
  m.post("steel", 0, -d / 2 + tank / 2, rim + 400, rim + 408, button, button, { corner: 0.5, round: 4 });
}

/** A front-loader. */
export function washingMachine(m: Sculptor, w: number, d: number) {
  const bulge = min(34, d * 0.08), face = d / 2 - bulge, depth = face + d / 2, size = min(430, w * 0.72);
  const round = (finish: "steel" | "graphite" | "ceramic", x: number, y: number, r: number, z: number, thick: number, edge = 0) =>
    m.block(finish, { x, y: y - r, z, w: 2 * r, h: 2 * r, d: thick }, { corner: r, round: 6, edge, bevel: 2, front: true });
  m.block("graphite", { y: GAP, z: -d / 2 + depth / 2, w: w - 40, h: 24, d: depth - 40 });
  m.block("ceramic", { y: 22, z: -d / 2 + depth / 2, w: w - 4, h: 808, d: depth }, { corner: 18, edge: 3, round: 2 });
  m.block("ceramic", { y: 826, z: -bulge / 2, w, h: 24, d: d - bulge }, { corner: 18, edge: 6, round: 2 });
  round("steel", 0, 400, size / 2, face - 1, bulge * 0.6, 8);
  round("graphite", 0, 400, size / 2 - min(52, size * 0.13), face - 1, bulge + 1, 12);
  m.block("steel", { x: -w * 0.27, y: 722, z: face, w: w * 0.32, h: 76, d: 5 }, { corner: 6, front: true });
  m.block("graphite", { x: w * 0.27, y: 734, z: face, w: w * 0.26, h: 50, d: 4 }, { corner: 6, front: true });
  round("steel", w * 0.02, 760, min(32, w * 0.06), face, bulge * 0.6, 4);
}
