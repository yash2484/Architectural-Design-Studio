import { type BufferGeometry, Color } from "three";
import type { Box, Point } from "../../packages/plan/model.ts";
import { Floats, trianglesOf } from "./buffers.ts";

/** Height of the shading above the floor. Models start 1.25 mm up. */
const LIFT = 0.6;
const SHADE = new Color(0x3a322a);
/** Polygons that were drawn before, to draw them again as they were. Indices count from their first vertex. */
export interface Drawing { readonly positions: Float32Array; readonly shades: Float32Array; readonly indices: readonly number[] }
type Corner = readonly [x: number, y: number, shade: number];

/** An orthogonal outline as rectangles, cut at every corner. */
function rectangles(outline: readonly Point[]): Box[] {
  const rows = [...new Set(outline.map(p => p.y))].sort((a, b) => a - b), boxes: Box[] = [];
  for (let i = 1; i < rows.length; i++) {
    const top = rows[i - 1] as number, bottom = rows[i] as number, middle = (top + bottom) / 2;
    const crossings = outline.flatMap((p, k) => {
      const q = outline[(k + 1) % outline.length] as Point;
      return p.y !== q.y && Math.min(p.y, q.y) < middle && Math.max(p.y, q.y) > middle ? [p.x] : [];
    }).sort((a, b) => a - b);
    for (let k = 1; k < crossings.length; k += 2) boxes.push([crossings[k - 1] as number, top, (crossings[k] as number) - (crossings[k - 1] as number), bottom - top]);
  }
  return boxes;
}

/** Keeps the part of a convex polygon on one side of a line, blending the shade where it cuts. */
function clip(corners: readonly Corner[], axis: 0 | 1, limit: number, sign: 1 | -1): readonly Corner[] {
  if (corners.every(corner => (corner[axis] - limit) * sign >= 0)) return corners;
  const kept: Corner[] = [];
  let a = corners.at(-1);
  for (const b of corners) {
    if (!a) break;
    const da = (a[axis] - limit) * sign, db = (b[axis] - limit) * sign;
    if (da * db < 0) {
      const t = da / (da - db);
      kept.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
    }
    if (db >= 0) kept.push(b);
    a = b;
  }
  return kept;
}

/** Rounded rings from the edge of a box outwards, corner by corner and clockwise with Y down, each fainter than the last. */
const RINGS = [0, 0.2, 0.45, 0.72, 1], STEPS = 4, AROUND = 4 * (STEPS + 1);
const HALO = RINGS.flatMap(r => Array.from({ length: AROUND }, (_, i) => {
  const quarter = Math.floor(i / (STEPS + 1)), angle = (quarter + (i % (STEPS + 1)) / STEPS) * Math.PI / 2;
  return { right: quarter === 0 || quarter === 3, bottom: quarter < 2, x: Math.cos(angle) * r, y: Math.sin(angle) * r, level: (1 - r) ** 2 };
}));
/** Corners of every facet: the box itself, then each ring. */
type Facet = readonly [number, number, number, number];
const FACETS: readonly Facet[] = [[0, STEPS + 1, 2 * (STEPS + 1), 3 * (STEPS + 1)], ...RINGS.slice(1).flatMap((_, r) => Array.from({ length: AROUND }, (_, i): Facet => {
  const inner = r * AROUND, next = (i + 1) % AROUND;
  return [inner + i, inner + AROUND + i, inner + AROUND + next, inner + next];
}))];

/** Keeps the part of a convex polygon inside another one. Both run clockwise with Y down. */
function inside(corners: readonly Corner[], outline: readonly (readonly [x: number, y: number])[]): readonly Corner[] {
  let kept = corners;
  outline.forEach(([ax, ay], i) => {
    const [bx, by] = outline[(i + 1) % outline.length] as readonly [number, number], next: Corner[] = [];
    const depth = ([x, y]: Corner) => (bx - ax) * (y - ay) - (by - ay) * (x - ax);
    let a = kept.at(-1);
    for (const b of kept) {
      if (!a) break;
      const da = depth(a), db = depth(b);
      if (da * db < 0) {
        const t = da / (da - db);
        next.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
      }
      if (db >= 0) next.push(b);
      a = b;
    }
    kept = next;
  });
  return kept;
}

/** Flat polygons at one height, each vertex with a shade between 0 and 1. */
class Shading {
  /** Metres. What is drawn next lies here. */
  height: number;
  readonly #positions = new Floats();
  readonly #shades = new Floats();
  readonly #indices: number[] = [];
  readonly owners: number[] = [];

  constructor(heightMm: number) { this.height = heightMm / 1000; }

  /** Another one that starts with everything drawn so far. */
  copy(): Shading {
    const next = new Shading(this.height * 1000);
    next.#positions.many(this.#positions.values);
    next.#shades.many(this.#shades.values);
    for (const index of this.#indices) next.#indices.push(index);
    for (const owner of this.owners) next.owners.push(owner);
    return next;
  }

  #vertex([x, y, shade]: Corner) {
    this.#positions.three(x / 1000, this.height, y / 1000);
    this.#shades.one(shade);
  }

  /** Corners run clockwise on the drawing. */
  polygon(owner: number, corners: readonly Corner[]) {
    const base = this.#shades.length;
    for (const corner of corners) this.#vertex(corner);
    for (let i = 2; i < corners.length; i++) {
      this.#indices.push(base, base + i, base + i - 1);
      this.owners.push(owner);
    }
  }

  /** A box that fades out over `reach` around it, cut off at the edges of `within` and of a convex `outline` in it. */
  halo(owner: number, [x, y, w, d]: Box, reach: number, shade: number, within?: Box, outline?: readonly (readonly [x: number, y: number])[]) {
    const corners = HALO.map((point): Corner => [
      (point.right ? x + w : x) + point.x * reach, (point.bottom ? y + d : y) + point.y * reach, shade * point.level]);
    const [left, top, width, depth] = within ?? [], base = this.#shades.length;
    if (left === undefined || top === undefined || width === undefined || depth === undefined ||
      (!outline && x - reach >= left && y - reach >= top && x + w + reach <= left + width && y + d + reach <= top + depth)) {
      for (const corner of corners) this.#vertex(corner);
      for (const [i, j, k, l] of FACETS) {
        this.#indices.push(base + i, base + k, base + j, base + i, base + l, base + k);
        this.owners.push(owner, owner);
      }
      return;
    }
    for (const facet of FACETS) this.within(owner, facet.map(i => corners[i] as Corner), [left, top, width, depth], outline);
  }

  /** The part of a convex polygon inside a box, and inside an outline in that box. */
  within(owner: number, corners: readonly Corner[], [x, y, w, d]: Box, outline?: readonly (readonly [x: number, y: number])[]) {
    const kept = clip(clip(clip(clip(corners, 0, x, 1), 0, x + w, -1), 1, y, 1), 1, y + d, -1);
    const shown = outline && kept.length > 2 ? inside(kept, outline) : kept;
    if (shown.length > 2) this.polygon(owner, shown);
  }

  /** How much is drawn so far. */
  get end(): readonly [vertices: number, indices: number] { return [this.#shades.length, this.#indices.length]; }

  /** A copy of everything drawn since `end` was read. */
  since([vertices, indices]: readonly [number, number]): Drawing {
    return { positions: this.#positions.values.slice(vertices * 3), shades: this.#shades.values.slice(vertices), indices: this.#indices.slice(indices).map(index => index - vertices) };
  }

  repeat(owner: number, { positions, shades, indices }: Drawing) {
    const base = this.#shades.length;
    this.#positions.many(positions);
    this.#shades.many(shades);
    for (let i = 0; i < indices.length; i++) this.#indices.push((indices[i] as number) + base);
    for (let i = 0; i < indices.length; i += 3) this.owners.push(owner);
  }

  /** A shade is the opacity of `colour`, or how far an opaque `colour` is darkened. */
  geometry({ r, g, b }: Color, opaque = false): BufferGeometry | undefined {
    if (!this.#indices.length) return undefined;
    const shades = this.#shades.values, colors = new Float32Array(shades.length * 4);
    for (let i = 0, to = 0; i < shades.length; i++, to += 4) {
      const shade = shades[i] as number, left = opaque ? 1 - shade : 1;
      colors[to] = r * left;
      colors[to + 1] = g * left;
      colors[to + 2] = b * left;
      colors[to + 3] = opaque ? 1 : shade;
    }
    return trianglesOf(this.#positions.values, this.#indices, { color: [colors, 4] });
  }
}

/** Soft shading on the floor where something stands on it. It stays within each room, so none shows behind a wall. */
export class ContactShade {
  #shading: Shading;
  /** Every room as rectangles, by its owner. */
  readonly #rooms: ReadonlyMap<number, readonly Box[]>;
  /** The shading of the walls alone, once `clear` was called. */
  #walls: Shading | undefined;

  constructor(rooms: readonly { readonly owner: number; readonly outline: readonly Point[] }[], elevationMm: number) {
    this.#shading = new Shading(elevationMm + LIFT);
    this.#rooms = new Map(rooms.map(({ owner, outline }) => [owner, rectangles(outline)]));
  }

  /** Leaves only the shading of the walls, to shade furniture in other places. */
  clear() {
    this.#walls ??= this.#shading;
    this.#shading = this.#walls.copy();
  }

  /** Floor of each triangle. */
  get owners(): readonly number[] { return this.#shading.owners; }

  /**
   * Shades a box and fades out over `reach` around it. `drawn` keeps the result by the floor within that reach, for
   * the next revision, where most things stand as they did and a wall that moves is mostly out of reach.
   */
  around({ box, reach, shade }: Halo, drawn: Map<string, Drawing>) {
    const [x, y, w, d] = box, left = x - reach, right = x + w + reach, top = y - reach, bottom = y + d + reach;
    for (const [owner, parts] of this.#rooms) for (const part of parts) {
      const [px, py, pw, pd] = part;
      if (!(px < right && px + pw > left && py < bottom && py + pd > top)) continue;
      const key = `${Math.max(px, left)} ${Math.max(py, top)} ${Math.min(px + pw, right)} ${Math.min(py + pd, bottom)}`, before = drawn.get(key), { end } = this.#shading;
      if (before) this.#shading.repeat(owner, before);
      else {
        this.#shading.halo(owner, box, reach, shade, part);
        // Only the last few places of a wall being dragged are worth keeping.
        if (drawn.size > 8) drawn.clear();
        drawn.set(key, this.#shading.since(end));
      }
    }
  }

  /** Shades the foot of a wall, no further than the room reaches. */
  foot(foot: Foot) {
    const { owner, horizontal, at, into, lo, hi, ends } = foot, reach = 380, shade = 0.2, near = Math.min(at, at + into * reach), far = near + reach;
    // As around furniture, only the floor within reach matters.
    const [left, top, right, bottom] = horizontal ? [lo, near, hi, far] : [near, lo, far, hi];
    const key = (this.#rooms.get(owner) ?? []).flatMap(([x, y, w, d]) => x > right || x + w < left || y > bottom || y + d < top ? [] :
      `${Math.max(x, left)} ${Math.max(y, top)} ${Math.min(x + w, right)} ${Math.min(y + d, bottom)}`).join();
    if (foot.drawn?.key === key) {
      this.#shading.repeat(owner, foot.drawn.drawing);
      return;
    }
    const { end } = this.#shading, put = (along: number, away: number, level: number): Corner =>
      horizontal ? [along, at + into * away, level] : [at + into * away, along, level];
    const parts = this.#rooms.get(owner) ?? [], fade = Math.min(reach, (hi - lo) / 2), stops: [along: number, level: number][] = [
      [lo, ends[0] ? 0 : 1], ...(ends[0] ? [[lo + fade, 1] as [number, number]] : []),
      ...(ends[1] ? [[hi - fade, 1] as [number, number]] : []), [hi, ends[1] ? 0 : 1]];
    for (let i = 1; i < stops.length; i++) {
      const [a, ka] = stops[i - 1] as [number, number], [b, kb] = stops[i] as [number, number];
      if (b <= a) continue;
      for (const [near, far, from, to] of [[0, 0.35, 1, 0.42], [0.35, 1, 0.42, 0]] as const) {
        const strip = [put(a, near * reach, shade * ka * from), put(b, near * reach, shade * kb * from), put(b, far * reach, shade * kb * to), put(a, far * reach, shade * ka * to)];
        if (horizontal !== into > 0) strip.reverse();
        for (const part of parts) this.#shading.within(owner, strip, part);
      }
    }
    foot.drawn = { key, drawing: this.#shading.since(end) };
  }

  geometry() { return this.#shading.geometry(SHADE); }
}

/** The foot of a wall along one side of a room, whose floor is `owner`. `ends` tells which ends fade out, because an opening follows. */
export interface Foot {
  readonly owner: number;
  readonly horizontal: boolean;
  readonly at: number;
  readonly into: 1 | -1;
  readonly lo: number;
  readonly hi: number;
  readonly ends: readonly [boolean, boolean];
  /** Its shading as drawn before, by the floor within reach. */
  drawn?: { readonly key: string; readonly drawing: Drawing };
}
/** A rug on the floor, `height` above it. A round one fills its box. */
export interface Rug { readonly box: Box; readonly height: number; readonly round: boolean }
/** What something shades around it. */
export interface Halo { readonly box: Box; readonly reach: number; readonly shade: number }
const CIRCLE = Array.from({ length: 24 }, (_, i) => [0.5 + Math.cos(i * Math.PI / 12) / 2, 0.5 + Math.sin(i * Math.PI / 12) / 2] as const);

/** The same soft shading on top of rugs, which hide the shading of the floor. */
export function rugShade(rugs: readonly Rug[], halos: readonly Halo[], elevationMm: number) {
  const shading = new Shading(0);
  for (const { box: rug, height, round } of rugs) {
    const [x, y, w, d] = rug;
    shading.height = (elevationMm + height + LIFT) / 1000;
    const edge = round ? CIRCLE.map(([u, v]) => [x + u * w, y + v * d] as const) : undefined;
    for (const { box, reach, shade } of halos) if (box[0] < x + w + reach && box[0] + box[2] > x - reach && box[1] < y + d + reach && box[1] + box[3] > y - reach)
      shading.halo(0, box, reach, shade, rug, edge);
  }
  return shading.geometry(SHADE);
}

/** Shade on the ground around the building, `reach` past its outer walls, over a ground of `colour`. */
export function groundShade(outlines: readonly (readonly Point[])[], wall: number, heightMm: number, colour: Color) {
  const shading = new Shading(heightMm), reach = 900;
  for (const outline of outlines) for (const [x, y, w, d] of rectangles(outline))
    shading.halo(0, [x - wall, y - wall, w + 2 * wall, d + 2 * wall], reach, 0.3);
  return shading.geometry(colour, true);
}
