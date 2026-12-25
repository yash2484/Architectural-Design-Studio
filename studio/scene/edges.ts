import type { analyze } from "../../packages/plan/engine.ts";
import { axis } from "../../packages/plan/geometry.ts";
import type { Box, Plan, Point } from "../../packages/plan/model.ts";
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

/** A length of wall and the side it shows to the outside. */
interface Run { lo: number; hi: number; readonly side: Side | undefined }

/** A span of one long side of a wall box that a room looks at. */
export interface Exposure { readonly lo: number; readonly hi: number; readonly edge: Edge }

/** Whether two boxes share at least a point. */
const meet = (a: Box, b: Box) => a[0] <= b[0] + b[2] && a[0] + a[2] >= b[0] && a[1] <= b[1] + b[3] && a[1] + a[3] >= b[1];

/** Looks up which rooms and which other walls touch a wall, from the outlines and wall boxes the engine derives. */
export class Edges {
  readonly #lines = new Map<string, Edge[]>();
  /** Every piece of wall, with the parts that hold an opening. */
  readonly #walls: readonly Box[];
  /** Wall boxes by the line that one of their sides lies on. */
  readonly #ends = new Map<string, Box[]>();
  /** The pieces of walls that run along X. */
  readonly #level = new Set<Box>();
  /** The outside of each stretch of wall, by the pieces that make up the wall. */
  readonly #runs = new Map<Box, readonly Run[]>();
  /** The same by line, with the pieces it was found for. */
  readonly #lined = new Map<string, { readonly boxes: string; readonly runs: readonly Run[] }>();
  /** Where every piece of wall and every edge of a room lies, by all that lookups can tell about it. */
  readonly #places = new Map<string, Box>();
  /** The places that are new since the previous revision, or gone. Everything is without one. */
  readonly #changed: readonly Box[] | undefined;

  constructor(plan: Pick<Plan, "walls" | "openings">, { faces, solids, cuts }: Pick<ReturnType<typeof analyze>, "faces" | "solids" | "cuts">, previous?: Edges) {
    const pieces = new Map<string, Box[]>(plan.walls.map(({ id }) => [id, [...solids.get(id) ?? []]]));
    for (const { id, host } of plan.openings) pieces.get(host)?.push(cuts.get(id) as Box);
    this.#walls = [...pieces.values()].flat();
    for (const box of this.#walls) {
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
        const into = (horizontal ? dx : -dy) as 1 | -1, corners = forward ? [start, end] as const : [end, start] as const;
        const lo = horizontal ? Math.min(p.x, q.x) : Math.min(p.y, q.y), hi = horizontal ? Math.max(p.x, q.x) : Math.max(p.y, q.y);
        line.push({ face, into, corners, lo, hi });
        this.#places.set(`${key} ${face} ${into} ${lo} ${hi} ${corners[0]} ${corners[1]}`, horizontal ? [lo, p.y, hi - lo, 0] : [p.x, lo, 0, hi - lo]);
      }
    });
    // An outline can start at another corner after a change far away, which must not matter here.
    for (const line of this.#lines.values()) line.sort((a, b) => a.lo - b.lo || a.face - b.face);
    // Walls on one axis that touch form a single run, whatever their thickness.
    const runs = new Map<string, Box[]>();
    for (const wall of plan.walls) {
      const { horizontal, at } = axis(wall), key = `${horizontal} ${at}`;
      for (const box of pieces.get(wall.id) as Box[]) {
        if (horizontal) this.#level.add(box);
        this.#places.set(`${horizontal} ${box.join()}`, box);
      }
      runs.set(key, [...runs.get(key) ?? [], ...pieces.get(wall.id) as Box[]]);
    }
    if (previous) this.#changed = [...[...this.#places].filter(([key]) => !previous.#places.has(key)), ...[...previous.#places].filter(([key]) => !this.#places.has(key))].map(([, box]) => box);
    for (const [key, boxes] of runs) {
      const all = boxes.join(" "), before = previous ? previous.#lined.get(key) : undefined;
      const stretches = before?.boxes === all && this.unchanged(boxes) ? before.runs : this.#sides(boxes, key.startsWith("true"));
      this.#lined.set(key, { boxes: all, runs: stretches });
      for (const box of boxes) this.#runs.set(box, stretches);
    }
  }

  /**
   * Whether every wall and room that touches one of these boxes is as it was in the previous revision, so that `along`,
   * `seen`, `across` and `between` answer the same there. `outside` also depends on the rest of the run.
   */
  unchanged(boxes: readonly Box[]): boolean { return this.#changed !== undefined && !this.#changed.some(place => boxes.some(box => meet(box, place))); }

  /** What the rooms see of a wall box on the side `into` points to. */
  along([x, y, w, d]: Box, horizontal: boolean, into: 1 | -1): Exposure[] {
    const [at, lo, hi] = horizontal ? [into > 0 ? y + d : y, x, x + w] : [into > 0 ? x + w : x, y, y + d];
    return (this.#lines.get(`${horizontal} ${at}`) ?? []).filter(edge => edge.into === into && edge.hi > lo && edge.lo < hi)
      .map(edge => ({ lo: Math.max(lo, edge.lo), hi: Math.min(hi, edge.hi), edge }));
  }

  /**
   * Splits an upright face of a wall box that runs along an axis by the room that looks at it. Nothing does where the face is outside.
   * A part against another wall is hidden, but its colour can glint through the seam, so it follows the rooms beside it.
   * What sticks out past that wall is outside again.
   * Between the two halves of a wall, that is the room on the other side of this half.
   */
  seen(box: Box, along: boolean, [horizontal, into]: Upright): Stretch<number | undefined>[] {
    const [x, y, w, d] = box, end = horizontal ? x + w : y + d, found: Stretch<number | undefined>[] = [];
    const exposed = this.along(box, horizontal, into).sort((a, b) => a.lo - b.lo);
    const hidden = (lo: number, hi: number, before: number | undefined, after: number | undefined) => {
      const middle = (lo + hi) / 2;
      if (horizontal === along && this.#halved(box, along, into)) found.push({ lo, hi, finish: before ?? after ?? this.along(box, horizontal, -into as 1 | -1)[0]?.edge.face });
      else if (before === undefined && after === undefined) found.push(...this.across(box, !horizontal, into > 0 ? -1 : 0, middle)
        .filter(part => part.hi > lo && part.lo < hi).map(part => ({ ...part, lo: Math.max(part.lo, lo), hi: Math.min(part.hi, hi) })));
      else found.push({ lo, hi: middle, finish: before ?? after }, { lo: middle, hi, finish: after ?? before });
    };
    const gap = (lo: number, hi: number, before: number | undefined, after: number | undefined) => {
      let from = lo;
      for (const [start, stop] of this.#met(box, horizontal, into)) {
        const first = Math.max(from, start), last = Math.min(hi, stop);
        if (last <= first) continue;
        if (first > from) found.push({ lo: from, hi: first, finish: undefined });
        hidden(first, last, before, after);
        from = last;
      }
      if (from < hi) found.push({ lo: from, hi, finish: undefined });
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

  /** The end of a wall box that runs along an axis, from one long side to the other: the room on each side, parted at a line. Half a wall has a room on one side only. */
  across(box: Box, along: boolean, end: 0 | -1, line: number): Stretch<number | undefined>[] {
    const [x, y, w, d] = box, [lo, hi] = along ? [y, y + d] : [x, x + w];
    const room = (into: 1 | -1) => this.along(box, along, into).sort((a, b) => a.lo - b.lo).at(end)?.edge.face;
    const near = room(-1), far = room(1);
    if (this.#halved(box, along, 1)) return [{ lo, hi, finish: near }];
    if (this.#halved(box, along, -1)) return [{ lo, hi, finish: far }];
    return [{ lo, hi: line, finish: near }, { lo: line, hi, finish: far }];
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

  /** Other walls that stand against the side `into` of a wall box. */
  #touching([x, y, w, d]: Box, horizontal: boolean, into: 1 | -1): Box[] {
    const at = horizontal ? (into > 0 ? y + d : y) : (into > 0 ? x + w : x);
    return (this.#ends.get(`${horizontal} ${into} ${at}`) ?? []).filter(([u, v, across, down]) =>
      horizontal ? u < x + w && u + across > x : v < y + d && v + down > y);
  }

  /** Whether the other half of the same wall lies on the side `into` of a wall box. */
  #halved(box: Box, along: boolean, into: 1 | -1): boolean {
    return this.#touching(box, along, into).some(other => this.#level.has(other) === along);
  }

  /** The stretches of the side `into` of a wall box that other walls stand against, in order and without overlaps. */
  #met(box: Box, horizontal: boolean, into: 1 | -1): [lo: number, hi: number][] {
    const met: [number, number][] = [];
    for (const [u, v, across, down] of this.#touching(box, horizontal, into).sort((a, b) => horizontal ? a[0] - b[0] : a[1] - b[1])) {
      const [lo, hi] = horizontal ? [u, u + across] : [v, v + down], last = met.at(-1);
      if (last && lo <= last[1]) last[1] = Math.max(last[1], hi);
      else met.push([lo, hi]);
    }
    return met;
  }

  /**
   * Which stretches of a run of wall face outside on one side. A join can leave two half as thick pieces side
   * by side, so each stretch looks past both. A stretch that ends another wall, or that no room touches, such
   * as a corner, follows its neighbours. Between two that differ it goes with the one that faces rooms on both
   * sides, so that one keeps its full height.
   */
  #sides(boxes: readonly Box[], horizontal: boolean): Run[] {
    const span = ([x, y, w, d]: Box) => horizontal ? { lo: x, hi: x + w, near: y, far: y + d } : { lo: y, hi: y + d, near: x, far: x + w };
    const pieces = boxes.map(span).sort((a, b) => a.lo - b.lo), stops = new Set<number>();
    for (const [box, { lo, hi }] of boxes.map(box => [box, span(box)] as const)) {
      stops.add(lo).add(hi);
      for (const into of [-1, 1] as const) {
        for (const edge of this.along(box, horizontal, into)) stops.add(edge.lo).add(edge.hi);
        for (const other of this.#touching(box, horizontal, into)) stops.add(Math.max(lo, span(other).lo)).add(Math.min(hi, span(other).hi));
      }
    }
    const found: Run[] = [], sorted = [...stops].sort((a, b) => a - b);
    let open: number | undefined, first = 0;
    const close = (end: number) => {
      const last = found.at(-1);
      if (open !== undefined && last && found.length > first) last.hi = end;
      open = undefined;
      first = found.length;
    };
    for (let i = 1; i < sorted.length; i++) {
      const lo = sorted[i - 1] as number, hi = sorted[i] as number, middle = (lo + hi) / 2;
      const here = pieces.filter(piece => piece.lo < middle && piece.hi > middle);
      if (!here.length) {
        close(lo);
        continue;
      }
      const near = Math.min(...here.map(piece => piece.near)), far = Math.max(...here.map(piece => piece.far));
      const across: Box = horizontal ? [lo, near, hi - lo, far - near] : [near, lo, far - near, hi - lo];
      const before = this.along(across, horizontal, -1).length > 0, after = this.along(across, horizontal, 1).length > 0;
      if (before === after ? !before : this.#touching(across, horizontal, before ? 1 : -1).length) {
        open ??= lo;
        continue;
      }
      const side = before && after ? undefined : (horizontal ? (before ? 2 : 0) : (before ? 1 : 3)) as Side;
      const last = found.length > first ? found.at(-1) : undefined;
      if (last && last.side === side) last.hi = hi;
      else {
        if (last && open !== undefined && last.side === undefined) last.hi = lo;
        found.push({ lo: last ? last.hi : open ?? lo, hi, side });
      }
      open = undefined;
    }
    close(sorted.at(-1) as number);
    return found;
  }

  /** Splits a piece of wall into parts that face outside on one side, and parts that do not. */
  outside(box: Box, horizontal: boolean): { readonly box: Box; readonly side: Side | undefined }[] {
    const [x, y, w, d] = box, start = horizontal ? x : y, end = horizontal ? x + w : y + d;
    const parts = (this.#runs.get(box) ?? []).filter(({ lo, hi }) => hi > start && lo < end);
    if (!parts.length) return [{ box, side: undefined }];
    return parts.map(({ lo, hi, side }) => {
      const from = Math.max(lo, start), size = Math.min(hi, end) - from;
      return { side, box: horizontal ? [from, y, size, d] : [x, from, w, size] };
    });
  }
}
