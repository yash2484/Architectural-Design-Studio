import { count, disc, dish, earthIn, ENDS, fronts, GAP, lamp, legs, pot, shade, spread } from "./common.ts";
import { monstera, tuft } from "./foliage.ts";
import type { Sculptor } from "./shapes.ts";

const { min, max } = Math;

export function sofa(m: Sculptor, w: number, d: number) {
  const arm = min(190, w * 0.2), inner = w - 2 * arm, back = min(170, d * 0.2), front = d / 2 - 16;
  const soft = { corner: 45, edge: 45, round: 3, bevel: 3 };
  for (const x of ENDS) m.block("linen", { x: x * (w - arm) / 2, y: 95, w: arm, h: 515, d }, soft);
  m.block("linen", { y: 95, z: -(d - back) / 2, w: inner + 30, h: 640, d: back }, soft);
  m.block("linen", { y: 95, z: -8, w: inner + 30, h: 200, d: d - 24 }, { corner: 10, edge: 10 });
  for (const x of spread(w / 2 - 80, 1500)) for (const z of ENDS) m.post("walnut", x, z * (d / 2 - 80), GAP, 100, 52, 34);
  const seats = count(inner, 800, 6), fine = seats > 4 ? { round: 2, bevel: 2 } : { round: 3, bevel: 3 }, each = inner / seats, rest = min(210, d * 0.24), start = -d / 2 + back;
  for (let i = 0; i < seats; i++) {
    const x = (i - (seats - 1) / 2) * each;
    m.block("linen", { x, y: 292, z: (start + front) / 2, w: each - 10, h: 148, d: front - start },
      { corner: 45, edge: 36, under: 14, crown: 16, ...fine });
    m.block("linen", { x, y: 428, z: start + rest / 2 + 34, w: each - 14, h: 372, d: rest - 10 },
      { corner: 70, edge: 60, under: 30, crown: 6, lean: -34, ...fine });
  }
}

export function coffeeTable(m: Sculptor, w: number, d: number) {
  disc(m, "oak", w, d, 364, 36, 12);
  disc(m, "oak", w * 0.62, d * 0.62, 130, 20, 5);
  const size = min(44, min(w, d) * 0.1);
  for (const x of ENDS) for (const z of ENDS)
    m.post("walnut", x * w * 0.22, z * d * 0.22, GAP, 368, size, size * 0.6, { splayX: x * w * 0.07, splayZ: z * d * 0.07, corner: 0.5, round: 2 });
}

export function armchair(m: Sculptor, w: number, d: number) {
  const arm = min(150, w * 0.19), back = min(190, d * 0.25), inner = w - 2 * arm, soft = { corner: 80, edge: 60, round: 3, bevel: 3 };
  for (const x of ENDS) {
    m.block("linen", { x: x * (w - arm) / 2, y: 130, z: d * 0.02, w: arm, h: 440, d: d * 0.96 }, soft);
    for (const z of ENDS) m.post("walnut", x * (w / 2 - 90), z * (d / 2 - 100), GAP, 150, 46, 26);
  }
  m.block("linen", { y: 130, z: -(d - back) / 2, w: w - 30, h: 660, d: back }, { ...soft, corner: 95 });
  m.block("linen", { y: 130, z: back / 2 - 20, w: inner + 40, h: 170, d: d - back - 30 }, { corner: 20, edge: 10 });
  m.block("linen", { y: 290, z: back / 2 - 8, w: inner - 8, h: 160, d: d - back - 24 }, { corner: 70, edge: 44, under: 16, crown: 24, round: 3, bevel: 3 });
  m.block("clay", { y: 430, z: -d / 2 + back + min(70, d * 0.09), w: min(400, inner * 0.8), h: 250, d: min(120, d * 0.16) }, { corner: 60, edge: 50, under: 40, lean: -50, round: 3, bevel: 3 });
}

/** One foot, a lamp and a cup. */
export function sideTable(m: Sculptor, w: number, d: number) {
  const small = min(w, d), r = small * 0.23;
  disc(m, "oak", w, d, 496, 28, 8);
  m.post("walnut", 0, 0, 20, 500, 44, 44, { corner: 0.5, round: 3 });
  m.loft("walnut", [1, 1, 0.94].map((k, i) => ({ x: 0, z: 0, w: w * 0.6 * k, d: d * 0.6 * k, rx: w * 0.3 * k, rz: d * 0.3 * k, y: [GAP, 16, 24][i] as number, out: i === 2 ? 0 : 1, up: i === 2 ? 1 : 0 })), { round: 5 });
  lamp(m, -w * 0.07, -d * 0.058, 523, r, 300);
  dish(m, w * 0.24, d * 0.26, 523, min(44, small * 0.1), min(80, small * 0.18));
}

export function tvUnit(m: Sculptor, w: number, d: number) {
  const face = d / 2 - 14, depth = face + d / 2 - 14, n = count(w, 600, 12), wide = min(1500, w * 0.66), z = -d * 0.14, top = 460;
  legs(m, w, d, min(60, d * 0.2), 130, min(46, d * 0.14), min(30, d * 0.1));
  m.block("oak", { y: 120, z: -d / 2 + depth / 2, w: w - 8, h: top - 142, d: depth });
  m.block("oak", { y: top - 26, w, h: 26, d }, { corner: 8, edge: 6 });
  fronts(m, "painted", { from: -w / 2 + 12, to: w / 2 - 12, low: 130, high: top - 32, face, columns: n }, (x, y, each, h) =>
    m.block("walnut", { x, y: y + h - 40, z: face, w: min(140, each * 0.3), h: 14, d: 13 }, { front: true }));
  m.block("graphite", { y: top - 1, z, w: wide * 0.33, h: 14, d: min(180, d * 0.36) }, { corner: 10, edge: 4 });
  m.block("graphite", { y: top + 10, z, w: min(90, wide * 0.2), h: 60, d: min(40, d * 0.1) });
  m.block("graphite", { y: top + 60, z, w: wide, h: wide * 0.565, d: min(44, d * 0.12) }, { corner: 6, edge: 5 });
}

export function bookshelf(m: Sculptor, w: number, d: number) {
  const high = 1900, board = 26, bays = count(w, 900, 8), each = (w - board) / bays, rows = 5, step = (high - 60 - board) / rows;
  for (let i = 0; i <= bays; i++) m.block("oak", { x: -w / 2 + board / 2 + each * i, y: GAP, w: board, h: high - GAP, d }, { corner: 3, edge: 3 });
  m.block("oak", { y: 40, z: -d / 2 + 8, w: w - 10, h: high - 50, d: 12 });
  for (let k = 0; k <= rows; k++) m.block("oak", { y: 60 + step * k, z: 2, w: w - 10, h: board, d: d - 10 });
  // Uneven rows of books, thicker on a long shelf so their number stays small.
  const room = each - board - 20, finishes = ["sage", "sheet", "clay"] as const, deep = min(190, d - 50), books = max(4, min(12, Math.floor(110 / (bays * rows))));
  let seed = 7;
  const next = () => { seed = (seed * 137 + 61) % 1009; return seed / 1009; };
  for (let bay = 0; bay < bays; bay++) for (let k = 0; k < rows; k++) {
    const fill = room * (0.55 + 0.4 * next()), left = -w / 2 + board + each * bay + 10 + (next() > 0.6 ? room - fill : 0);
    for (let i = 0, x = left; i < books; i++) {
      const thick = fill / books * (0.7 + 0.6 * next()), tall = (step - board) * (0.6 + 0.3 * next());
      if (x + thick > left + fill + 1) break;
      // Plan positions fall on half millimetres. Books stay between them, so none lines up with a wall or window.
      const from = Math.round(x) + 0.25, to = Math.round(x + thick - min(4, thick * 0.1)) - 0.25;
      m.block(finishes[Math.floor(next() * 3)] ?? "sage", { x: (from + to) / 2, y: 60 + board + step * k - 1, z: d / 2 - 28 - deep / 2 - Math.round(20 * next()), w: to - from, h: tall, d: deep - 20 });
      x += thick;
    }
  }
}

/** A narrow hall table with a bowl, books and a small plant. */
export function console(m: Sculptor, w: number, d: number) {
  const r = min(120, d * 0.29, w * 0.12), size = min(38, d * 0.14), wide = 2.9 * r;
  m.block("oak", { y: 752, w, h: 28, d }, { corner: 10, edge: 6 });
  m.block("oak", { y: 660, w: w - 50, h: 93, d: d - 50 });
  for (const x of spread(w / 2 - 40, 2600)) for (const z of ENDS) m.post("walnut", x, z * (d / 2 - 40), GAP, 753, size, size * 0.65);
  m.block("walnut", { y: 180, w: w - 90, h: 18, d: d - 90 }, { corner: 6 });
  dish(m, -w * 0.3, 0, 779, r, r * 0.6);
  for (const i of [0, 1]) m.block("sage", { x: w * 0.02 + i * 6, y: 779 + i * 28, w: min(240, w * 0.24) - i * 24, h: 27, d: min(170, d * 0.52) - i * 14 }, { corner: 4 });
  pot(m, w * 0.32, 0, 779, wide * 0.44, wide * 0.44, wide * 0.4, true);
  tuft(m, { ...earthIn(779, wide * 0.44, wide * 0.4), x: w * 0.32, z: 0, w: wide, d: wide, top: 779 + wide * 1.26 }, 11, false);
}

export function bench(m: Sculptor, w: number, d: number) {
  const boards = count(d, 113, 5), each = d / boards, soft = min(w, d);
  for (let i = 0; i < boards; i++) {
    const back = i * each + (i ? 5 : 0), front = (i + 1) * each - (i < boards - 1 ? 5 : 0);
    m.block("oak", { y: 418, z: (back + front - d) / 2, w, h: 30, d: front - back }, { corner: 6, edge: 5 });
  }
  legs(m, w, d, min(70, soft * 0.24), 420, min(48, soft * 0.16), min(34, soft * 0.12));
  for (const x of spread(w / 2 - min(70, soft * 0.24), 2600)) m.block("walnut", { x, y: 360, w: 28, h: 59, d: d - 2 * min(70, soft * 0.24) });
  m.block("sage", { x: -w * 0.24, y: 440, w: w * 0.4, h: 85, d: d * 0.76 }, { corner: soft * 0.17, edge: 34, under: 20, crown: 14, round: 3, bevel: 3 });
}

/** A border, a field a little above it and a line within. The fringe lies on the short sides, like on the plan. */
export function rug(m: Sculptor, w: number, d: number) {
  const across = w >= d, short = min(w, d), fringe = min(55, short * 0.04), b = short * 0.07;
  const body = across ? { w: w - 2 * fringe, d } : { w, d: d - 2 * fringe };
  if (fringe > 0) m.block("sheet", { y: GAP, w: across ? w : w - 8, h: 4, d: across ? d - 8 : d });
  m.block("sheet", { y: GAP, ...body, h: 7 }, { edge: 2 });
  m.block("sage", { y: GAP, w: body.w - 2 * b, h: 9, d: body.d - 2 * b });
  for (const s of ENDS) {
    m.block("sheet", { x: 0, y: GAP, z: s * (body.d / 2 - 1.9 * b), w: body.w - 3.8 * b + b * 0.16, h: 11, d: b * 0.16 });
    m.block("sheet", { x: s * (body.w / 2 - 1.9 * b), y: GAP, z: 0, w: b * 0.16, h: 11, d: body.d - 3.8 * b - b * 0.16 });
  }
}

export function roundRug(m: Sculptor, w: number, d: number) {
  const layer = (finish: "clay" | "linen", k: number, top: number) => m.loft(finish, [[1, GAP, 1, 0], [1, top - 2, 1, 0], [1, top, 0, 1]].map(([, y, out, up], i) => {
    const inset = i === 2 ? 2 : 0, across = w * k - inset, along = d * k - inset;
    return { x: 0, z: 0, w: across, d: along, rx: across / 2, rz: along / 2, y: y as number, out: out as number, up: up as number };
  }), { round: 12 });
  layer("clay", 1, GAP + 7);
  layer("linen", 0.86, GAP + 9);
}

export function floorLamp(m: Sculptor, w: number, d: number) {
  const small = min(w, d), high = 1560, drop = min(300, small * 0.72);
  const foot = (inset: number, y: number, out: number, up: number) => {
    const size = min(330, small * 0.78) - inset;
    return { x: 0, z: 0, w: size, d: size, rx: size / 2, rz: size / 2, y, out, up };
  };
  m.loft("graphite", [foot(0, GAP, 1, 0), foot(0, 18, 1, 0), foot(6, 24, 0, 1)], { round: 6 });
  m.post("graphite", 0, 0, 20, high - drop * 0.42, 22, 22, { corner: 0.5, round: 2 });
  shade(m, 0, 0, high - drop, drop, w, d);
}

/** A Monstera, or a bushy plant with pointed leaves where that has no room. */
export function plant(m: Sculptor, w: number, d: number) {
  const small = min(w, d), size = min(420, small * 0.5), tall = min(360, small * 0.5), bed = { ...earthIn(GAP, size, tall), x: 0, z: 0, w, d, top: min(1380, small * 1.95) };
  pot(m, 0, 0, GAP, size, size, tall);
  if (small < 500) tuft(m, bed, 26, true); else monstera(m, bed);
}
