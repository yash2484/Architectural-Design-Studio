import type { Box, Point } from "../../packages/plan/model.ts";
import type { Side, Stretch, Upright } from "./solids.ts";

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

/** Looks up which rooms and which other walls touch a wall, from the outlines and wall boxes the engine derives. */
export class Edges {
  readonly #lines = new Map<string, Edge[]>();
  readonly #walls: readonly Box[];
  /** Wall boxes by the line that one of their sides lies on. */
  readonly #ends = new Map<string, Box[]>();

  constructor(faces: readonly { readonly outline: readonly Point[] }[], walls: readonly Box[]) {
    this.#walls = walls;
    for (const box of walls) {
      const [x, y, w, d] = box;
      for (const key of [`true -1 ${y + d}`, `true 1 ${y}`, `false -1 ${x + w}`, `false 1 ${x}`]) {
        const ends = this.#ends.get(key);
        if (ends) ends.push(box);
        else this.#ends.set(key, [box]);
      }
    }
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
   * Splits an upright face of a wall box by the room that looks at it. Nothing does where the face is outside.
   * A part against another wall is hidden, but its colour can glint through the seam, so it follows the rooms beside it.
   */
  seen(box: Box, [horizontal, into]: Upright): Stretch<number | undefined>[] {
    const [x, y, w, d] = box, end = horizontal ? x + w : y + d, found: Stretch<number | undefined>[] = [];
    const exposed = this.along(box, horizontal, into).sort((a, b) => a.lo - b.lo);
    const gap = (lo: number, hi: number, before: number | undefined, after: number | undefined) => {
      const middle = (lo + hi) / 2;
      if (!this.#met(box, horizontal, into, middle)) found.push({ lo, hi, finish: undefined });
      else if (before === undefined && after === undefined) found.push(...this.across(box, !horizontal, into > 0 ? -1 : 0, middle));
      else found.push({ lo, hi: middle, finish: before ?? after }, { lo: middle, hi, finish: after ?? before });
    };
    let at = horizontal ? x : y;
    exposed.forEach(({ lo, hi, edge }, i) => {
      if (lo > at) gap(at, lo, exposed[i - 1]?.edge.face, edge.face);
      found.push({ lo, hi, finish: edge.face });
      at = hi;
    });
    if (at < end) gap(at, end, exposed.at(-1)?.edge.face, undefined);
    return found;
  }

  /** The end of a wall box that runs along an axis, from one long side to the other: the room on each side, parted at a line. */
  across(box: Box, along: boolean, end: 0 | -1, line: number): Stretch<number | undefined>[] {
    const [x, y, w, d] = box, [lo, hi] = along ? [y, y + d] : [x, x + w];
    const room = (into: 1 | -1) => this.along(box, along, into).sort((a, b) => a.lo - b.lo).at(end)?.edge.face;
    return [{ lo, hi: line, finish: room(-1) }, { lo: line, hi, finish: room(1) }];
  }

  /** Free room across a box from a line inside it, up to the walls that reach into the box on either side of that line. */
  between([x, y, w, d]: Box, vertical: boolean): readonly [lo: number, hi: number] {
    const middle = vertical ? x + w / 2 : y + d / 2;
    let lo = -Infinity, hi = Infinity;
    for (const [u, v, across, down] of this.#walls) {
      if (u >= x + w || u + across <= x || v >= y + d || v + down <= y) continue;
      const [near, far] = vertical ? [u, u + across] : [v, v + down];
      if (far <= middle) lo = Math.max(lo, far);
      else if (near >= middle) hi = Math.min(hi, near);
    }
    return [lo, hi];
  }

  /** Whether another wall stands against the side `into` of a wall box at a point along it. */
  #met([x, y, w, d]: Box, horizontal: boolean, into: 1 | -1, along: number): boolean {
    const at = horizontal ? (into > 0 ? y + d : y) : (into > 0 ? x + w : x);
    return (this.#ends.get(`${horizontal} ${into} ${at}`) ?? []).some(([u, v, across, down]) =>
      horizontal ? u < along && u + across > along : v < along && v + down > along);
  }

  /**
   * Splits a wall box into spans that face outside on one side, and spans that do not. A span that ends
   * another wall, or that no room touches, such as a corner, follows its neighbours. Between two that
   * differ it goes with the one that faces rooms on both sides, so that one keeps its full height.
   */
  outside(box: Box, horizontal: boolean): { readonly box: Box; readonly side: Side | undefined }[] {
    const [x, y, w, d] = box, start = horizontal ? x : y, end = horizontal ? x + w : y + d;
    const [low, high] = [this.along(box, horizontal, -1), this.along(box, horizontal, 1)];
    const stops = [...new Set([start, end, ...[...low, ...high].flatMap(({ lo, hi }) => [lo, hi])])].sort((a, b) => a - b);
    const spans: { lo: number; hi: number; side: Side | undefined }[] = [];
    let open: number | undefined;
    for (let i = 1; i < stops.length; i++) {
      const lo = stops[i - 1] as number, hi = stops[i] as number, middle = (lo + hi) / 2;
      const [before, after] = [low, high].map(list => list.some(span => span.lo < middle && span.hi > middle));
      const side = before === after ? undefined : (horizontal ? (before ? 2 : 0) : (before ? 1 : 3)) as Side;
      if (before === after ? !before : this.#met(box, horizontal, before ? 1 : -1, middle)) {
        open ??= lo;
        continue;
      }
      const last = spans.at(-1);
      if (last && last.side === side) last.hi = hi;
      else {
        if (last && open !== undefined && last.side === undefined) last.hi = lo;
        spans.push({ lo: last ? last.hi : start, hi, side });
      }
      open = undefined;
    }
    const last = spans.at(-1);
    if (last) last.hi = end;
    else spans.push({ lo: start, hi: end, side: undefined });
    return spans.map(({ lo, hi, side }) => ({ side, box: horizontal ? [lo, y, hi - lo, d] : [x, lo, w, hi - lo] }));
  }
}
