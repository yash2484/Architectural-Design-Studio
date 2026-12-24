import { BufferAttribute, BufferGeometry, Color, Float32BufferAttribute } from "three";
import type { Box, Point, Room } from "../../packages/plan/model.ts";
import type { FloorFinish } from "./finishes.ts";

const WET = /\b(bath(room)?s?|en[- ]?suite|shower|wet ?room|wc|w\.c|toilet|lavatory|powder|laundry|utility|washroom|restroom)\b/i;

/** The floor of a room, or of an enclosure without a name. The plan stores no finishes yet, so wet rooms go by name. */
export function floorFinish(room: Pick<Room, "name"> | undefined): FloorFinish {
  return room && WET.test(room.name) ? "tile" : "boards";
}

/** Height of the shading above the floor. Models start 1.25 mm up. */
const LIFT = 0.6;
const SHADE = new Color(0x3a322a);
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

/** Flat polygons at one height, each vertex with a shade between 0 and 1. */
class Shading {
  readonly #height: number;
  readonly #positions: number[] = [];
  readonly #shades: number[] = [];
  readonly #indices: number[] = [];
  readonly owners: number[] = [];

  constructor(heightMm: number) { this.#height = heightMm / 1000; }

  #vertex([x, y, shade]: Corner) {
    this.#positions.push(x / 1000, this.#height, y / 1000);
    this.#shades.push(shade);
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

  /** A box that fades out over `reach` around it, cut off at the edges of `within`. */
  halo(owner: number, [x, y, w, d]: Box, reach: number, shade: number, within?: Box) {
    const corners = HALO.map((point): Corner => [
      (point.right ? x + w : x) + point.x * reach, (point.bottom ? y + d : y) + point.y * reach, shade * point.level]);
    const [left, top, width, depth] = within ?? [], base = this.#shades.length;
    if (left === undefined || top === undefined || width === undefined || depth === undefined ||
      (x - reach >= left && y - reach >= top && x + w + reach <= left + width && y + d + reach <= top + depth)) {
      for (const corner of corners) this.#vertex(corner);
      for (const [i, j, k, l] of FACETS) {
        this.#indices.push(base + i, base + k, base + j, base + i, base + l, base + k);
        this.owners.push(owner, owner);
      }
      return;
    }
    for (const facet of FACETS) {
      const kept = clip(clip(clip(clip(facet.map(i => corners[i] as Corner), 0, left, 1), 0, left + width, -1), 1, top, 1), 1, top + depth, -1);
      if (kept.length > 2) this.polygon(owner, kept);
    }
  }

  /** `colour` gives the red, green, blue and opacity of a shade. */
  geometry(colour: (shade: number) => readonly [number, number, number, number]): BufferGeometry | undefined {
    if (!this.#indices.length) return undefined;
    const geometry = new BufferGeometry(), colors = new Float32Array(this.#shades.length * 4);
    for (let i = 0; i < this.#shades.length; i++) colors.set(colour(this.#shades[i] as number), i * 4);
    geometry.setAttribute("position", new Float32BufferAttribute(this.#positions, 3));
    geometry.setAttribute("color", new BufferAttribute(colors, 4));
    geometry.setIndex(this.#indices);
    return geometry;
  }
}

/** Soft shading on the floor where something stands on it. It stays within each room, so none shows behind a wall. */
export class ContactShade {
  readonly #shading: Shading;
  readonly #rooms: readonly { readonly owner: number; readonly parts: readonly Box[] }[];

  constructor(rooms: readonly { readonly owner: number; readonly outline: readonly Point[] }[], elevationMm: number) {
    this.#shading = new Shading(elevationMm + LIFT);
    this.#rooms = rooms.map(({ owner, outline }) => ({ owner, parts: rectangles(outline) }));
  }

  /** Floor of each triangle. */
  get owners(): readonly number[] { return this.#shading.owners; }

  /** Shades a box and fades out over `reach` around it. */
  around(box: Box, reach: number, shade: number) {
    const [x, y, w, d] = box;
    for (const { owner, parts } of this.#rooms) for (const part of parts) {
      const [px, py, pw, pd] = part;
      if (px < x + w + reach && px + pw > x - reach && py < y + d + reach && py + pd > y - reach) this.#shading.halo(owner, box, reach, shade, part);
    }
  }

  /** Shades the foot of a wall. `ends` tells which ends fade out, because an opening follows. */
  foot(owner: number, horizontal: boolean, at: number, into: 1 | -1, lo: number, hi: number, ends: readonly [boolean, boolean], reach: number, shade: number) {
    const put = (along: number, away: number, level: number): Corner =>
      horizontal ? [along, at + into * away, level] : [at + into * away, along, level];
    const fade = Math.min(reach, (hi - lo) / 2), stops: [along: number, level: number][] = [
      [lo, ends[0] ? 0 : 1], ...(ends[0] ? [[lo + fade, 1] as [number, number]] : []),
      ...(ends[1] ? [[hi - fade, 1] as [number, number]] : []), [hi, ends[1] ? 0 : 1]];
    for (let i = 1; i < stops.length; i++) {
      const [a, ka] = stops[i - 1] as [number, number], [b, kb] = stops[i] as [number, number];
      if (b <= a) continue;
      for (const [near, far, from, to] of [[0, 0.35, 1, 0.42], [0.35, 1, 0.42, 0]] as const) {
        const strip = [put(a, near * reach, shade * ka * from), put(b, near * reach, shade * kb * from), put(b, far * reach, shade * kb * to), put(a, far * reach, shade * ka * to)];
        this.#shading.polygon(owner, horizontal === into > 0 ? strip : strip.reverse());
      }
    }
  }

  geometry() { return this.#shading.geometry(shade => [SHADE.r, SHADE.g, SHADE.b, shade]); }
}

/** Shade on the ground around the building, `reach` past its outer walls, over a ground of `colour`. */
export function groundShade(outlines: readonly (readonly Point[])[], wall: number, heightMm: number, colour: Color) {
  const shading = new Shading(heightMm), reach = 900;
  for (const outline of outlines) for (const [x, y, w, d] of rectangles(outline))
    shading.halo(0, [x - wall, y - wall, w + 2 * wall, d + 2 * wall], reach, 0.3);
  return shading.geometry(shade => [colour.r * (1 - shade), colour.g * (1 - shade), colour.b * (1 - shade), 1]);
}
