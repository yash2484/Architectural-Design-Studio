import type { Module } from "../../../packages/plan/model.ts";
import { type Cell, plateFace } from "../../../packages/plan/plates.ts";
import type { Finish } from "../finishes.ts";
import { type Part, type Ring, Sculptor } from "./shapes.ts";

/** Millimetres. How far the cover stands out from the wall, and everything on it but a knob. */
const COVER = 8, DEPTH = 12.5;
export const PLATE_DEPTH = DEPTH;
/** Sockets and ports lie this far above the cover, with a sloping edge. */
const RAISED = 2, SLOPE = 1.2;
/** The sloping edge around the cover. */
const EDGE = 1.4;
/** The end of a rocker that is pressed in, and the one that stands out. */
const IN = 1, OUT = DEPTH - COVER;
/** Prints and holes lie this far in front of what they are on. */
const PROUD = 0.25;
/** Lays a loft down so that it grows out of the wall. */
const LAID = { front: { x: 0, y: 0, z: 0, w: 0, h: 0, d: 0 } } as const;
type Corner = readonly [x: number, y: number, z: number];

/** A flat face. Its corners run anticlockwise for someone who looks at it. */
function face(m: Sculptor, finish: Finish, corners: readonly [Corner, Corner, Corner, Corner]) {
  const [a, b, c, d] = corners.map(([x, y, z]) => ({ x, y, z, u: x / 1000, v: y / 1000 })) as [Place, Place, Place, Place];
  m.sheet(finish, [[a, b], [d, c]]);
}
interface Place { readonly x: number; readonly y: number; readonly z: number; readonly u: number; readonly v: number }
const flat = (x: number, y: number, w: number, h: number, low: number, high = low): [Corner, Corner, Corner, Corner] =>
  [[x - w / 2, y - h / 2, low], [x + w / 2, y - h / 2, low], [x + w / 2, y + h / 2, high], [x - w / 2, y + h / 2, high]];

/** A raised part with a sloping edge. Its lower end is at `low` above the cover and its upper end at `high`. */
function key(m: Sculptor, x: number, y: number, w: number, h: number, low: number, high: number) {
  const foot = flat(x, y, w, h, COVER), top = flat(x, y, w - 2 * SLOPE, h - 2 * SLOPE, COVER + low, COVER + high);
  face(m, "ceramic", top);
  for (let i = 0; i < 4; i++) { const k = (i + 1) % 4; face(m, "ceramic", [foot[i], foot[k], top[k], top[i]] as [Corner, Corner, Corner, Corner]); }
}
/** On, the lower end is pressed in, as in India. The line near its upper end tells a rocker from a blank part. */
function rocker(m: Sculptor, x: number, y: number, w: number, h: number, on: boolean) {
  const [low, high] = on ? [IN, OUT] : [OUT, IN], at = (up: number) => COVER + PROUD + low + (high - low) * (up / (h - 2 * SLOPE) + 0.5);
  key(m, x, y, w, h, low, high);
  const line = h / 2 - 9;
  face(m, "steel", flat(x, y + line, 8, 1.8, at(line - 0.9), at(line + 0.9)));
}
const slice = (x: number, y: number, size: number, z: number, out: number, up: number): Ring => ({ x, z: -y, y: z, w: size, d: size, rx: size / 2, rz: size / 2, out, up });
/** A round hole or a print, drawn as a dark disc. */
const disc = (m: Sculptor, finish: Finish, x: number, y: number, size: number, z: number, round = 2) => m.loft(finish, [slice(x, y, size, z, 0, 1)], { ...LAID, round, open: "start", plank: false });
const print = (m: Sculptor, x: number, y: number, w: number, h: number) => face(m, "graphite", flat(x, y, w, h, COVER + RAISED + PROUD));

/** One use of a plate, in the places that `studio/sockets/plate.ts` draws it in. */
function use(m: Sculptor, { module: { kind }, x, y, width, height }: Cell, on: boolean) {
  const w = width - 2, h = height - 2, hole = COVER + RAISED + PROUD;
  if (kind === "switch") { rocker(m, x, y, w, h, on); return; }
  if (kind === "socket" || kind === "power") {
    // Three holes, as in India: earth at the top, and larger ones for a power socket. Its own switch is at the right and stays on.
    const own = 25, wide = w - own, middle = x - own / 2, size = kind === "power" ? 1.35 : 1;
    key(m, middle, y, wide, h, RAISED, RAISED);
    disc(m, "graphite", middle, y + 9, 6.8 * size, hole);
    for (const side of [-8, 8]) disc(m, "graphite", middle + side, y - 7, 5.4 * size, hole);
    rocker(m, x + w / 2 - 12, y, 24, h, true);
    return;
  }
  key(m, x, y, w, h, RAISED, RAISED);
  if (kind === "usb") for (const up of [9.5, -9.5]) print(m, x, y + up, 12, 5);
  if (kind === "network") { print(m, x, y - 1.5, 14, 9); print(m, x, y + 4.5, 8, 3); }
  if (kind === "tv") {
    disc(m, "graphite", x, y, 14, hole, 3);
    disc(m, "ceramic", x, y, 10, hole + PROUD, 3);
    disc(m, "graphite", x, y, 3.4, hole + 2 * PROUD, 1);
  }
  if (kind === "fan") {
    const foot = COVER + RAISED, top = foot + 9;
    m.loft("ceramic", [slice(x, y, 29, foot, 1, 0), slice(x, y, 27, top - 1.5, 1, 0.2), slice(x, y, 24, top, 0, 1)], { ...LAID, round: 4, open: "start", plank: false });
    // A quarter turn is off. The mark points up at full speed.
    face(m, "graphite", on ? flat(x, y + 5.5, 2.2, 9, top + PROUD) : flat(x - 5.5, y, 9, 2.2, top + PROUD));
  }
}

/** The name of a model. Equal plates with their switches in the same positions share one. */
export const plateKey = (modules: readonly Module[], on: readonly boolean[]) => `plate ${modules.map(({ kind }, i) => `${kind}${on[i] === false ? " off" : ""}`).join()}`;

/**
 * Switches and sockets behind one cover, as merged geometry per finish in metres. The origin is the middle of the back
 * on the face of the wall, +X runs to the right for someone who faces it, +Y up and +Z into the room. A pressed switch
 * only moves vertices, so all positions of a plate have the same parts with as many vertices.
 */
export function plateModel(modules: readonly Module[], on: readonly boolean[]): readonly Part[] {
  const m = new Sculptor(), { width, height, cells } = plateFace({ modules });
  const ring = (more: number, z: number, out: number, up: number): Ring => ({ x: 0, z: 0, y: z, w: width + 2 * more, d: height + 2 * more, rx: 9 + more, rz: 9 + more, out, up });
  m.loft("ceramic", [ring(0, 0, 1, 0), ring(0, COVER - EDGE, 1, 0)], { ...LAID, round: 3, open: "both", plank: false });
  // A narrow metal edge, because a white plate on a white wall has no outline of its own.
  m.loft("steel", [ring(0, COVER - EDGE, 1, 0.6), ring(-EDGE, COVER, 0.6, 1)], { ...LAID, round: 3, open: "both", plank: false });
  m.loft("ceramic", [ring(-EDGE, COVER, 0, 1)], { ...LAID, round: 3, open: "start", plank: false });
  // What shows in the gaps between the parts.
  const rows = new Map<number, [number, number]>();
  for (const { x, y, width: wide } of cells) { const [lo, hi] = rows.get(y) ?? [Infinity, -Infinity]; rows.set(y, [Math.min(lo, x - wide / 2), Math.max(hi, x + wide / 2)]); }
  for (const [y, [lo, hi]] of rows) face(m, "steel", flat((lo + hi) / 2, y, hi - lo, cells[0]?.height ?? 0, COVER + PROUD));
  cells.forEach(cell => { use(m, cell, on[cell.index] !== false); });
  return m.parts();
}
