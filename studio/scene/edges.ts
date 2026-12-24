import type { Box, Point } from "../../packages/plan/model.ts";
import type { Side } from "./solids.ts";

/** One straight side of a room, seen from the walls around it. */
export interface Edge {
  /** Index of the enclosure in the plan view. */
  readonly face: number;
  /** Which way the room lies from the edge along the crossing axis. */
  readonly into: 1 | -1;
  readonly lo: number;
  readonly hi: number;
  /** The corner at each end: 1 where the room turns inwards, -1 around a wall end, 0 where the edge runs on. */
  readonly corners: readonly [lo: number, hi: number];
}

/** A span of one long side of a wall box that a room looks at. */
export interface Exposure { readonly lo: number; readonly hi: number; readonly edge: Edge }

/** Looks up which rooms touch a wall, from the outlines the engine derives. */
export class Edges {
  readonly #lines = new Map<string, Edge[]>();

  constructor(faces: readonly { readonly outline: readonly Point[] }[]) {
    faces.forEach(({ outline }, face) => {
      const n = outline.length, at = (i: number) => outline[(i + n) % n] as Point;
      for (let i = 0; i < n; i++) {
        const p = at(i), q = at(i + 1), dx = Math.sign(q.x - p.x), dy = Math.sign(q.y - p.y), horizontal = dy === 0;
        // Outlines run clockwise with Y down, so the room is on the right-hand side of every edge.
        const turn = (a: Point, b: Point, c: Point) => Math.sign((b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x));
        const start = turn(at(i - 1), p, q), end = turn(p, q, at(i + 2)), forward = dx + dy > 0;
        const key = `${horizontal} ${horizontal ? p.y : p.x}`, line = this.#lines.get(key) ?? [];
        this.#lines.set(key, line);
        line.push({
          face, into: (horizontal ? dx : -dy) as 1 | -1, corners: forward ? [start, end] : [end, start],
          lo: horizontal ? Math.min(p.x, q.x) : Math.min(p.y, q.y), hi: horizontal ? Math.max(p.x, q.x) : Math.max(p.y, q.y),
        });
      }
    });
  }

  /** What the rooms see of a wall box on the side `into` points to. */
  along([x, y, w, d]: Box, horizontal: boolean, into: 1 | -1): Exposure[] {
    const [at, lo, hi] = horizontal ? [into > 0 ? y + d : y, x, x + w] : [into > 0 ? x + w : x, y, y + d];
    return (this.#lines.get(`${horizontal} ${at}`) ?? []).filter(edge => edge.into === into && edge.hi > lo && edge.lo < hi)
      .map(edge => ({ lo: Math.max(lo, edge.lo), hi: Math.min(hi, edge.hi), edge }));
  }

  /**
   * Splits a wall box into spans that face outside on one side, and spans that do not. A span no room
   * touches, such as a corner, follows its neighbour.
   */
  outside(box: Box, horizontal: boolean): { readonly box: Box; readonly side: Side | undefined }[] {
    const [x, y, w, d] = box, start = horizontal ? x : y, end = horizontal ? x + w : y + d;
    const [low, high] = [this.along(box, horizontal, -1), this.along(box, horizontal, 1)];
    const stops = [...new Set([start, end, ...[...low, ...high].flatMap(({ lo, hi }) => [lo, hi])])].sort((a, b) => a - b);
    const spans: { lo: number; hi: number; seen: boolean; side: Side | undefined }[] = [];
    for (let i = 1; i < stops.length; i++) {
      const lo = stops[i - 1] as number, hi = stops[i] as number, middle = (lo + hi) / 2;
      const [before, after] = [low, high].map(list => list.some(span => span.lo < middle && span.hi > middle));
      const side = before === after ? undefined : (horizontal ? (before ? 2 : 0) : (before ? 1 : 3)) as Side;
      const last = spans.at(-1), seen = Boolean(before || after);
      if (last && (!seen || !last.seen || last.side === side)) {
        last.hi = hi;
        if (!last.seen) Object.assign(last, { seen, side });
      } else spans.push({ lo, hi, seen, side });
    }
    return spans.map(({ lo, hi, side }) => ({ side, box: horizontal ? [lo, y, hi - lo, d] : [x, lo, w, hi - lo] }));
  }
}
