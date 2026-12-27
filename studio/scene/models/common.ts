import type { Finish } from "../finishes.ts";
import type { Sculptor } from "./shapes.ts";

/**
 * Gap between a model and its footprint or the floor. Plan coordinates fall on half millimetres,
 * so a quarter keeps every outer face off the plane of any wall, sill or floor.
 */
export const GAP = 1.25;
export const WORKTOP = 895, PLINTH = 90;
const { min, max, round } = Math;
export const count = (length: number, each: number, most: number) => max(1, min(most, round(length / each)));
/** Evenly spaced positions from `-reach` to `reach`, no further apart than `span`. */
export const spread = (reach: number, span: number, most = 5) => {
  const gaps = min(most, max(1, Math.ceil(2 * reach / span)));
  return Array.from({ length: gaps + 1 }, (_, i) => -reach + 2 * reach * i / gaps);
};
export const ENDS = [-1, 1] as const;

/** A model of `w` by `d` around the origin with its front towards +Z. */
export type Build = (m: Sculptor, w: number, d: number) => void;

export const legs = (m: Sculptor, w: number, d: number, inset: number, top: number, size: number, foot: number) => {
  for (const x of spread(w / 2 - inset, 2600)) for (const z of spread(d / 2 - inset, 2600)) m.post("walnut", x, z, GAP, top, size, foot);
};

/** A tap that pours towards +Z. `room` is the space from its middle to the nearest edge behind it. */
export function tap(m: Sculptor, x: number, z: number, y: number, height: number, reach: number, room: number) {
  const pipe = { corner: 0.5, round: 2 }, base = min(46, 2 * room - 6);
  m.post("steel", x, z, y, y + 8, base, base, pipe);
  m.post("steel", x, z, y, y + height, 24, 28, pipe);
  m.block("steel", { x, y: y + height - 20, z: z - 8, w: 20, h: 18, d: reach + 8 }, { corner: 9, edge: 3, round: 2, front: true });
  m.post("steel", x, z + reach - 10, y + height - 38, y + height - 18, 16, 16, pipe);
}

/** Doors that fill a run between `from` and `to`, each with a bar near its top edge. `lip` is how far the worktop reaches past them. */
export function doors(m: Sculptor, finish: "sage" | "oak", from: number, to: number, face: number, lip: number, most: number, each = 520) {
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

interface Front { readonly from: number; readonly to: number; readonly low: number; readonly high: number; readonly face: number; readonly columns: number; readonly rows?: number }
/** Drawer or door fronts in a grid up to `face`, over a dark board that keeps the gaps between them visible. Calls `handle` for each. */
export function fronts(m: Sculptor, finish: Finish, { from, to, low, high, face, columns, rows = 1 }: Front, handle?: (x: number, y: number, w: number, h: number, column: number) => void) {
  const w = (to - from) / columns, h = (high - low) / rows;
  if (w < 30) return;
  m.block("walnut", { x: (from + to) / 2, y: low + 3, z: face - 17, w: to - from - 6, h: high - low - 6, d: 5 }, { front: true });
  for (let i = 0; i < columns; i++) for (let k = 0; k < rows; k++) {
    const x = from + w * (i + 0.5), y = low + h * k;
    m.block(finish, { x, y: y + 4, z: face - 16, w: w - 8, h: h - 8, d: 16 }, { corner: 6, edge: 3, front: true });
    handle?.(x, y, w, h, i);
  }
}

/** A table lamp of radius `r` that glows softly. */
export function lamp(m: Sculptor, x: number, z: number, y: number, r: number, height = 330) {
  const foot = r * 0.46, ring = (size: number, at: number, out: number, up: number) => ({ x, z, w: 2 * size, d: 2 * size, rx: size, rz: size, y: at, out, up });
  m.loft("clay", [ring(foot * 0.7, y, 1, 0), ring(foot * 0.95, y + height * 0.12, 1, 0), ring(foot, y + height * 0.24, 1, 0.1), ring(foot * 0.8, y + height * 0.4, 0.7, 0.7), ring(foot * 0.25, y + height * 0.5, 0.5, 0.6)], { round: 4, open: "start" });
  shade(m, x, z, y + height * 0.52, height * 0.48, 2 * r, 2 * r);
}

/** A lampshade, open at the top. */
export function shade(m: Sculptor, x: number, z: number, y: number, height: number, w: number, d: number) {
  const ring = (k: number, at: number, out: number, up: number) => ({ x, z, w: w * k, d: d * k, rx: w * k / 2, rz: d * k / 2, y: at, out, up });
  m.loft("shade", [ring(1, y, 0, -1), ring(1, y, 1, 0.25), ring(0.76, y + height, 1, 0.25), ring(0.76, y + height, 0, 1), ring(0.7, y + height, 0, 1), ring(0.7, y + height, -1, 0.3), ring(0.74, y + height * 0.6, -1, 0.6)], { round: 5 });
}

/** A shallow bowl. */
export function dish(m: Sculptor, x: number, z: number, y: number, r: number, h: number) {
  const ring = (k: number, at: number, out: number, up: number) => ({ x, z, w: 2 * r * k, d: 2 * r * k, rx: r * k, rz: r * k, y: at, out, up });
  m.loft("clay", [ring(0.45, y, 1, -1), ring(0.85, y + h * 0.5, 1, -0.6), ring(1, y + h, 1, 0), ring(1, y + h, 0, 1), ring(0.92, y + h, 0, 1), ring(0.92, y + h, -1, 1), ring(0.4, y + h * 0.25, -0.5, 1)], { round: 4, open: "start" });
}

/** A round or oval top with a softened edge. */
export function disc(m: Sculptor, finish: Finish, w: number, d: number, y: number, h: number, edge: number) {
  const ring = (inset: number, height: number, out: number, up: number) => {
    const across = w - 2 * inset, along = d - 2 * inset;
    return { x: 0, z: 0, w: across, d: along, rx: across / 2, rz: along / 2, y: height, out, up };
  };
  m.loft(finish, [ring(edge, y, 0, -1), ring(edge, y, 1, -1), ring(0, y + edge, 1, 0), ring(0, y + h - 6, 1, 0), ring(2, y + h - 2, 0.7, 0.7), ring(7, y + h, 0, 1)], { round: 9 });
}

/** How far the earth in a pot lies below its rim, as a share of its height, and how wide it is. */
const EARTH = { deep: 0.13, wide: 0.86 };
export const earthIn = (y: number, w: number, h: number) => ({ y: y + h * (1 - EARTH.deep), r: w * EARTH.wide / 2 });
/** A tapered pot with a soft rim and earth in it. A `small` one has fewer sides. */
export function pot(m: Sculptor, x: number, z: number, y: number, w: number, d: number, h: number, small = false) {
  const ring = (k: number, at: number, out: number, up: number) => ({ x, z, w: w * k, d: d * k, rx: w * k / 2, rz: d * k / 2, y: y + h * at, out, up }), round = small ? 3 : 4;
  const body = [ring(0.7, 0, 1, -0.2), ring(0.93, 0.8, 1, -0.2)], rim = [ring(1, 0.84, 1, -0.3), ring(1, 0.94, 1, 0.25), ring(0.96, 1, 0.3, 1), ring(0.9, 0.985, -0.7, 0.7), ring(EARTH.wide, 1 - EARTH.deep - 0.03, -1, 0)];
  m.loft("clay", small ? [body[0], rim[0], rim[2], rim[4]].flatMap(each => each ?? []) : [...body, ...rim], { round, open: "both" });
  m.loft("soil", [ring(EARTH.wide, 1 - EARTH.deep, 0.15, 1)], { round, open: "start", crown: h * 0.05, plank: false });
}
