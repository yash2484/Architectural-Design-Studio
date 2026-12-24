import type { FurnitureKind } from "../../../packages/plan/model.ts";
import { type Part, Sculptor } from "./shapes.ts";

/**
 * Gap between a model and its footprint or the floor. Plan coordinates fall on half millimetres,
 * so a quarter keeps every outer face off the plane of any wall, sill or floor.
 */
const GAP = 1.25;
/** Below this size a model is drawn at this size and squeezed into its footprint. */
const SMALLEST = 300;
const WORKTOP = 895, PLINTH = 90;

const { min, max, round } = Math;
const count = (length: number, each: number, most: number) => max(1, min(most, round(length / each)));
/** Evenly spaced positions from `-reach` to `reach`, no further apart than `span`. */
const spread = (reach: number, span: number, most = 5) => {
  const gaps = min(most, max(1, Math.ceil(2 * reach / span)));
  return Array.from({ length: gaps + 1 }, (_, i) => -reach + 2 * reach * i / gaps);
};
const ENDS = [-1, 1] as const;

/** A model of `w` by `d` around the origin with its front towards +Z. */
type Build = (m: Sculptor, w: number, d: number) => void;

function bed(m: Sculptor, w: number, d: number) {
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
  const pillows = w < 1250 ? 1 : 2, each = min(820, (w - 110) / pillows - 40), deep = min(420, fold - 60);
  for (let i = 0; i < pillows; i++) m.block("sheet",
    { x: (i - (pillows - 1) / 2) * (each + 50), y: 535, z: back + 30 + deep / 2, w: each, h: 135, d: deep },
    { corner: 95, edge: 50, under: 40, crown: 45, round: 3, bevel: 3 });
}

function sofa(m: Sculptor, w: number, d: number) {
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

/** A tap that pours towards +Z. `room` is the space from its middle to the nearest edge behind it. */
function tap(m: Sculptor, x: number, z: number, y: number, height: number, reach: number, room: number) {
  const pipe = { corner: 0.5, round: 2 }, base = min(46, 2 * room - 6);
  m.post("steel", x, z, y, y + 8, base, base, pipe);
  m.post("steel", x, z, y, y + height, 24, 28, pipe);
  m.block("steel", { x, y: y + height - 20, z: z - 8, w: 20, h: 18, d: reach + 8 }, { corner: 9, edge: 3, round: 2, front: true });
  m.post("steel", x, z + reach - 10, y + height - 38, y + height - 18, 16, 16, pipe);
}

function bathtub(m: Sculptor, w: number, d: number) {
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

const legs = (m: Sculptor, w: number, d: number, inset: number, top: number, size: number, foot: number) => {
  for (const x of spread(w / 2 - inset, 2600)) for (const z of spread(d / 2 - inset, 2600)) m.post("walnut", x, z, GAP, top, size, foot);
};

function dining(m: Sculptor, w: number, d: number) {
  const corner = min(300, min(w, d) * 0.224), inset = max(corner * 0.42, min(w, d) * 0.1), size = min(76, min(w, d) * 0.16);
  m.block("oak", { y: 704, w, h: 36, d }, { corner, edge: 8, under: 16, round: 7, bevel: 2 });
  legs(m, w, d, inset, 706, size, size * 0.62);
  for (const s of ENDS) {
    m.block("walnut", { y: 636, z: s * (d / 2 - inset), w: w - 2 * inset, h: 69, d: 22 });
    m.block("walnut", { y: 636, x: s * (w / 2 - inset), w: 22, h: 69, d: d - 2 * inset });
  }
}

function coffeeTable(m: Sculptor, w: number, d: number) {
  const slab = (y: number, h: number, scale: number, edge: number) => {
    const ring = (inset: number, height: number, out: number, up: number) => {
      const across = w * scale - 2 * inset, along = d * scale - 2 * inset;
      return { x: 0, z: 0, w: across, d: along, rx: across / 2, rz: along / 2, y: height, out, up };
    };
    m.loft("oak", [ring(edge, y, 0, -1), ring(edge, y, 1, -1), ring(0, y + edge, 1, 0), ring(0, y + h - 6, 1, 0), ring(2, y + h - 2, 0.7, 0.7), ring(7, y + h, 0, 1)], { round: 9 });
  };
  slab(364, 36, 1, 12);
  slab(130, 20, 0.62, 5);
  const size = min(44, min(w, d) * 0.1);
  for (const x of ENDS) for (const z of ENDS)
    m.post("walnut", x * w * 0.22, z * d * 0.22, GAP, 368, size, size * 0.6, { splayX: x * w * 0.07, splayZ: z * d * 0.07, corner: 0.5, round: 2 });
}

function desk(m: Sculptor, w: number, d: number) {
  const chest = min(420, w * 0.32), twin = w >= 2200, body = d - min(60, d * 0.1), size = min(52, d * 0.12);
  m.block("oak", { y: 698, w, h: 32, d }, { corner: 14, edge: 6 });
  for (const side of twin ? ENDS : [1] as const) {
    const x = side * (w / 2 - 24 - chest / 2);
    m.block("walnut", { x, y: GAP, w: chest - 40, h: 60, d: body - 60 });
    m.block("painted", { x, y: 60, z: -8, w: chest, h: 639, d: body - 16 }, { corner: 6, edge: 0 });
    [270, 170, 170].reduce((y, h) => {
      m.block("painted", { x, y, z: body / 2 - 16, w: chest - 8, h: h - 8, d: 16 }, { corner: 6, edge: 3, front: true });
      m.block("steel", { x, y: y + h - 44, z: body / 2, w: min(140, chest * 0.5), h: 10, d: min(18, (d - body) / 2) }, { front: true });
      return y + h;
    }, 70);
  }
  if (!twin) for (const z of ENDS) m.post("walnut", -w / 2 + 24 + size / 2, z * (body - size) / 2, GAP, 700, size, size * 0.7);
  if (twin && w > 4200) for (const z of ENDS) m.post("walnut", 0, z * (body - size) / 2, GAP, 700, size, size * 0.7);
  // The panel at the back marks the side the desk faces.
  const from = -w / 2 + 24 + (twin ? chest : size), to = w / 2 - 24 - chest;
  m.block("oak", { x: (from + to) / 2, y: 340, z: -body / 2 + size / 2, w: to - from, h: 360, d: 20 });
}

/** Doors that fill a run between `from` and `to`, each with a bar near its top edge. `lip` is how far the worktop reaches past them. */
function doors(m: Sculptor, finish: "sage" | "oak", from: number, to: number, face: number, lip: number, most: number, each = 520) {
  const n = count(to - from, each, most), pitch = (to - from) / n;
  if (pitch < 30) return;
  // Dark board behind the gaps, so doors stay separate from a distance.
  m.block("walnut", { x: (from + to) / 2, y: PLINTH + 4, z: face - 19, w: to - from - 12, h: WORKTOP - 30 - PLINTH - 8, d: 6 });
  for (let i = 0; i < n; i++) {
    const x = from + pitch * (i + 0.5);
    m.block(finish, { x, y: PLINTH + 8, z: face - 18, w: pitch - 9, h: WORKTOP - 30 - PLINTH - 18, d: 18 }, { corner: 6, edge: 3, front: true });
    m.block("steel", { x, y: WORKTOP - 92, z: face, w: min(160, pitch * 0.5), h: 10, d: min(18, lip - 3) }, { front: true });
  }
}

/** The appliance front under a hob, or beside a sink. */
function appliance(m: Sculptor, x: number, w: number, face: number, lip: number, glass: boolean) {
  m.block("steel", { x, y: PLINTH + 8, z: face - 18, w: w - 8, h: WORKTOP - 30 - PLINTH - 18, d: 20 }, { corner: 6, edge: 3, front: true });
  if (glass) m.block("graphite", { x, y: 220, z: face, w: w - 110, h: 360, d: 4 }, { corner: 14, front: true, round: 2 });
  m.block("steel", { x, y: glass ? 640 : WORKTOP - 92, z: face, w: w - min(140, w * 0.3), h: 14, d: min(26, lip - 3) }, { front: true });
}

/** Cupboard run with its back to -Z: a hob over an oven, or a sink beside a fridge. */
function counter(m: Sculptor, w: number, d: number, cooking: boolean) {
  const lip = min(30, d * 0.08), face = d / 2 - lip, depth = face + d / 2;
  m.block("walnut", { y: GAP, z: -d / 2 + (depth - 60) / 2, w: w - 8, h: PLINTH, d: depth - 60 });
  const hole = { x: -w * 0.035, z: 0, w: min(540, w * 0.6), d: min(410, d * 0.68), rx: 50, rz: 50, depth: 30 };
  const sink = !cooking && w >= 700, hob = cooking && w >= 700;
  m.block("sage", { y: PLINTH, z: -d / 2 + (depth - 18) / 2, w, h: WORKTOP - 30 - PLINTH, d: depth - 18 },
    sink ? { round: 3, hole: { ...hole, depth: 200 } } : {});
  m.block("stone", { y: WORKTOP - 30, w, h: 30, d }, { corner: 8, edge: 5, round: 3, ...(sink ? { hole } : {}) });
  if (sink) {
    m.bowl("steel", { ...hole, y: WORKTOP - 8 }, 170, 8, 3);
    tap(m, hole.x, -d / 2 + min(48, d * 0.08), WORKTOP - 1, 250, min(170, d * 0.28), min(48, d * 0.08));
  }
  const cooker = min(600, w * 0.6), cold = sink && w >= 1500;
  if (hob) {
    const x = -w * 0.103, plate = { w: min(760, w * 0.74), d: min(504, d * 0.84) };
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

function island(m: Sculptor, w: number, d: number) {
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

function vanity(m: Sculptor, w: number, d: number) {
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

/** An object the plan has no symbol for. */
function plain(m: Sculptor, w: number, d: number) {
  m.block("walnut", { y: GAP, w: w * 0.92, h: 60, d: d * 0.92 });
  m.block("painted", { y: 60, w, h: 690, d }, { corner: 14, edge: 14, round: 2, bevel: 2 });
}

/** Quarter turns that take each front from +Z to the side its plan symbol faces. */
const MODELS: Record<FurnitureKind, readonly [turn: 0 | 1 | 2 | 3, build: Build]> = {
  bed: [0, bed],
  "dining-table": [0, dining],
  sofa: [2, sofa],
  bathtub: [0, bathtub],
  desk: [0, desk],
  vanity: [3, vanity],
  counter: [2, (m, w, d) => counter(m, w, d, true)],
  island: [0, island],
  "coffee-table": [0, coffeeTable],
};

/**
 * One item as merged geometry per finish, in metres. The origin is the middle of the footprint on
 * the finished floor, +X runs along its local width and +Z along its local depth.
 */
export function furnitureModel(kind: FurnitureKind | undefined, widthMm: number, depthMm: number): readonly Part[] {
  const [turn, build] = !kind ? [0, plain] as const
    // The plan draws the sink on a run along Y, against its left side, and the hob on a run along X.
    : kind === "counter" && depthMm > widthMm ? [1, (m: Sculptor, w: number, d: number) => counter(m, w, d, false)] as const
    : MODELS[kind];
  const model = new Sculptor(turn);
  const w = max(SMALLEST, widthMm), d = max(SMALLEST, depthMm);
  const [across, deep] = [w - 2 * GAP, d - 2 * GAP];
  if (turn % 2) build(model, deep, across); else build(model, across, deep);
  return model.parts(widthMm / w, depthMm / d);
}

export type { Part } from "./shapes.ts";
