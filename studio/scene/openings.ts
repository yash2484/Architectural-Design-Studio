import { doorGeometry } from "../../packages/plan/door.ts";
import type { Box, Opening } from "../../packages/plan/model.ts";
import type { Edge, Edges } from "./edges.ts";
import type { Surface } from "./finishes.ts";
import type { Side, Solids } from "./solids.ts";

/** Heights shared by every opening of a kind, in millimetres above finished floor. */
export interface Span { readonly sill: number; readonly head: number }
export type OpeningPart = "sill" | "frame" | "glass" | "door" | "handle";

/** Lining inside a door or passage. The clear width in the plan is only this much narrower on each side. */
const LINING = 15;
/** Casing on the wall around it: how wide, and how far it stands off the wall. */
const CASING = 55, PROUD = 12;
/** Skirting on the wall. It keeps its room beside a casing that sits close to a corner. */
export const SKIRTING = { height: 80, depth: 13 };
const BOARD = 30, FRAME = 50, MULLION = 40, LIGHT = 900;
const all = (surface: Surface) => ({ sides: surface, top: surface, bottom: surface });
const { min, max } = Math;

/** Draws the parts of one opening. `a` runs along the wall and `c` across it, both in plan millimetres. */
class Joiner {
  readonly #put: (part: OpeningPart, box: Box, from: number, to: number) => void;
  readonly #horizontal: boolean;

  constructor(horizontal: boolean, put: (part: OpeningPart, box: Box, from: number, to: number) => void) {
    this.#horizontal = horizontal;
    this.#put = put;
  }

  bar(part: OpeningPart, a0: number, a1: number, c0: number, c1: number, from: number, to: number) {
    const [alo, ahi, clo, chi] = [min(a0, a1), max(a0, a1), min(c0, c1), max(c0, c1)];
    this.#put(part, this.#horizontal ? [alo, clo, ahi - alo, chi - clo] : [clo, alo, chi - clo, ahi - alo], from, to);
  }
}

/** Where the frame and the glass stand in the wall, from the outer face `out` to the inner one. */
function frameOf([out, inside]: readonly [number, number]) {
  const thick = Math.abs(inside - out), inward = Math.sign(inside - out), near = out + inward * thick * 0.15, far = near + inward * min(60, thick * 0.3);
  return { near, far, pane: (near + far) / 2 };
}
/** The two faces of a window from outside in. Between two rooms the order does not matter. */
const facing = ([x, y, w, d]: Box, horizontal: boolean, edges: Edges): readonly [number, number] => {
  const [lo, hi] = horizontal ? [y, y + d] : [x, x + w];
  return edges.along([x, y, w, d], horizontal, -1).length && !edges.along([x, y, w, d], horizontal, 1).length ? [hi, lo] : [lo, hi];
};
/** Where the glass of a window parts the recess on one side of its wall from the one on the other. */
export const paneLine = (cut: Box, horizontal: boolean, edges: Edges) => frameOf(facing(cut, horizontal, edges)).pane;

function windowParts(j: Joiner, [lo, hi]: readonly [number, number], [out, inside]: readonly [number, number], { sill, head }: Span, rooms: readonly number[]) {
  const width = hi - lo, inward = Math.sign(inside - out);
  // The board ends flush with the outer face and stands a little into each room it faces.
  j.bar("sill", lo, hi, out - (rooms.includes(out) ? inward * BOARD : 0), inside + (rooms.includes(inside) ? inward * BOARD : 0), sill - BOARD, sill);
  const frame = min(FRAME, width * 0.2), { near, far, pane } = frameOf([out, inside]);
  j.bar("frame", lo, hi, near, far, sill, sill + frame);
  j.bar("frame", lo, hi, near, far, head - frame, head);
  for (const [a, b] of [[lo, lo + frame], [hi - frame, hi]] as const) j.bar("frame", a, b, near, far, sill + frame, head - frame);
  const clear = width - 2 * frame, lights = max(1, Math.round(width / LIGHT)), pitch = (clear + MULLION) / lights;
  for (let i = 0; i < lights; i++) {
    const start = lo + frame + i * pitch;
    j.bar("glass", start, start + pitch - MULLION, pane - 4, pane + 4, sill + frame, head - frame);
    if (i) j.bar("frame", start - MULLION, start, near, far, sill + frame, head - frame);
  }
}

/** Lining and casing around a door or passage. `beside` is the wall next to each jamb. */
function surround(j: Joiner, [lo, hi]: readonly [number, number], [c0, c1]: readonly [number, number], head: number, sides: readonly (readonly [face: number, edge: Edge])[], beside: readonly [number, number]) {
  const lining = min(LINING, (hi - lo) * 0.1);
  j.bar("frame", lo, lo + lining, c0, c1, 0, head - lining);
  j.bar("frame", hi - lining, hi, c0, c1, 0, head - lining);
  j.bar("frame", lo, hi, c0, c1, head - lining, head);
  for (const [face, edge] of sides) {
    const off = face + (face === c0 ? -PROUD : PROUD);
    j.bar("frame", lo - casing(beside[0], lo - edge.lo), lo + lining, face, off, 0, head + CASING);
    j.bar("frame", hi - lining, hi + casing(beside[1], edge.hi - hi), face, off, 0, head + CASING);
    j.bar("frame", lo + lining, hi - lining, face, off, head - lining, head + CASING);
  }
}

/**
 * The open leaf in the exact box the plan keeps clear for it, with a lever on both faces near its free edge.
 * Hinged in a corner, it stands off the wall beside it by the depth of the skirting.
 */
function doorLeaf(opening: Opening, cut: Box, horizontal: boolean, head: number, edges: Edges, put: (part: OpeningPart, box: Box, from: number, to: number) => void) {
  const { leaf, pivot, tip } = doorGeometry(opening, cut, horizontal), width = opening.width;
  // The leaf stands across its wall: `a` runs from the hinge to the free edge, `c` through its thickness.
  const j = new Joiner(!horizontal, put), [hinge, free, line] = horizontal ? [pivot.y, tip.y, pivot.x] : [pivot.x, tip.x, pivot.y];
  const out = Math.sign(free - hinge), at = (u: number) => hinge + out * u, half = min(leaf[2], leaf[3]) / 2, off = SKIRTING.depth + 1 + half;
  const [x, y, w, d] = leaf, [lo, hi] = edges.between(horizontal ? [line - off, y, 2 * off, d] : [x, line - off, w, 2 * off], horizontal);
  const middle = min(max(line, lo + off), hi - off);
  // The hinge edge starts just clear of the casing instead of running through it.
  const start = min(PROUD + 1, width / 4), bottom = 8, top = head - 5, stile = min(95, width * 0.21);
  const bar = (from: number, to: number, u0: number, u1: number, reach = half) => j.bar("door", at(u0), at(u1), middle - reach, middle + reach, from, to);
  bar(bottom, top, start, stile);
  bar(bottom, top, width - stile, width);
  const rails = [[bottom, 150], [top - 95, top]] as const;
  rails.forEach(([from, to], i) => {
    bar(from, to, stile, width - stile);
    const next = rails[i + 1];
    if (next) bar(to, next[0], stile, width - stile, half - 6);
  });
  const grip = width - stile / 2, plate = min(44, stile * 0.6), lever = min(118, width * 0.25);
  for (const side of [-1, 1]) {
    const c = (depth: number) => middle + side * (half + depth);
    j.bar("handle", at(grip - plate / 2), at(grip + plate / 2), c(0), c(6), 968, 1012);
    j.bar("handle", at(grip - 7), at(grip + 7), c(6), c(38), 983, 997);
    j.bar("handle", at(grip - lever), at(grip + 7), c(38), c(50), 981, 999);
  }
}

/** Everything that fills or lines one opening. Whatever stands proud of the wall does so only towards a room. */
export function furnishOpening(
  solids: Solids, opening: Opening, cut: Box, horizontal: boolean, span: Span, edges: Edges, beside: readonly [number, number],
  side: Side | undefined, own: (part: OpeningPart) => number,
) {
  const owners = new Map<OpeningPart, number>();
  const put = (part: OpeningPart, box: Box, from: number, to: number) => {
    let owner = owners.get(part);
    if (owner === undefined) {
      owner = own(part);
      owners.set(part, owner);
    }
    if (part === "glass") solids.box(owner, box, from, to, { sides: "glazing" }, side);
    else solids.box(owner, box, from, to, all(part === "door" || part === "handle" ? part : part === "frame" && opening.kind === "window" ? "joinery" : "trim"), side);
  };
  const [x, y, w, d] = cut, along = horizontal ? [x, x + w] as const : [y, y + d] as const, across = horizontal ? [y, y + d] as const : [x, x + w] as const;
  const [low, high] = [edges.along(cut, horizontal, -1), edges.along(cut, horizontal, 1)];
  const sides = [...low.slice(0, 1).map(({ edge }) => [across[0], edge] as const), ...high.slice(0, 1).map(({ edge }) => [across[1], edge] as const)];
  const j = new Joiner(horizontal, put);
  if (opening.kind === "window") {
    windowParts(j, along, facing(cut, horizontal, edges), span, sides.map(([face]) => face));
    return;
  }
  surround(j, along, across, span.head, sides, beside);
  if (opening.kind === "door") doorLeaf(opening, cut, horizontal, span.head, edges, put);
}

/** Width of the casing beside a jamb, given the wall there and the distance to the corner of the room. Skirting stops against it. */
export const casing = (wall: number, corner: number) => max(0, min(CASING, wall, corner - SKIRTING.depth));
