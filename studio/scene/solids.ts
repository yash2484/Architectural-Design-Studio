import { type BufferGeometry, Color, ShapeUtils, Vector2 } from "three";
import type { Box, Point } from "../../packages/plan/model.ts";
import { Floats, Wholes, trianglesOf, trianglesSharing } from "./buffers.ts";
import { isFloor, isPaint, isWood, type Surface } from "./finishes.ts";
import { TONE_M } from "./textures.ts";

/** Outside directions of the building: north (-Z), east (+X), south (+Z) and west (-X). */
export type Side = 0 | 1 | 2 | 3;
export const SIDES: readonly { readonly side: Side; readonly x: number; readonly z: number }[] =
  [{ side: 0, x: 0, z: -1 }, { side: 1, x: 1, z: 0 }, { side: 2, x: 0, z: 1 }, { side: 3, x: -1, z: 0 }];
/** How much of the walls on each side is drawn, in millimetres above finished floor. */
export type Heights = readonly [north: number, east: number, south: number, west: number];

/** Part of one upright face, from `lo` to `hi` along it in plan millimetres. */
export interface Stretch<T = Surface> {
  readonly lo: number;
  readonly hi: number;
  readonly finish: T;
  /** How far each end is from the nearest corner of its room, where 1 is out of reach of its shade. */
  readonly clear?: Clear;
}
export type Clear = readonly [lo: number, hi: number];
const OPEN: Clear = [1, 1];
/** An upright face of a box: whether it runs along X, and which way it looks along the other axis. */
export type Upright = readonly [horizontal: boolean, into: 1 | -1];
export interface Faces { readonly sides?: Surface; readonly top?: Surface; readonly bottom?: Surface }

/**
 * The upright faces of a box, then its top and bottom. A corner tells for each axis whether it lies at the
 * far end. They run anticlockwise seen from outside.
 */
type Corner = readonly [x: 0 | 1, y: 0 | 1, z: 0 | 1];
interface Face { readonly normal: readonly [number, number, number]; readonly corners: readonly Corner[] }
const UPRIGHT: readonly Face[] = [
  { normal: [1, 0, 0], corners: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]] },
  { normal: [-1, 0, 0], corners: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]] },
  { normal: [0, 0, 1], corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
  { normal: [0, 0, -1], corners: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]] }];
const TOP: readonly Face[] = [{ normal: [0, 1, 0], corners: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]] }];
const BOTTOM: readonly Face[] = [{ normal: [0, -1, 0], corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] }];

/** The upright faces of a box in the order they are drawn. */
export const UPRIGHTS: readonly Upright[] = UPRIGHT.map(({ normal: [x, , z] }) => [z !== 0, (x || z) as 1 | -1]);

/** Vertex colours of glass at its foot and head, with how much of the view behind it hides. */
const pane = (color: number, opacity: number): readonly number[] => [...new Color(color).toArray(), opacity];
const GLASS = { low: pane(0xa9bdc4, 0.62), high: pane(0xd3e2e8, 0.5) };

interface Cut { readonly start: number; readonly end: number; readonly side: Side; readonly from: number; readonly upright: boolean }

/** Triangles of one surface, each with the piece it belongs to. */
class Bucket {
  readonly #positions: Floats;
  readonly #normals: Floats;
  readonly #uvs: Floats;
  readonly #indices: Wholes;
  readonly #owners: Wholes;
  /** Vertex runs of the pieces that a lowered outside wall takes with it. */
  readonly cuts: Cut[] = [];

  vertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, clear = 1) {
    this.#positions.three(x, y, z);
    this.#normals.three(nx, ny, nz);
    // Patterns are laid out from the plan origin and the floor, so they stay put when a wall moves. Paint only changes with height and towards corners.
    if (this.#layout === "paint") this.#uvs.two(clear, (y - this.#floor) / TONE_M);
    // Doors and frames stand upright, and so does their grain.
    else if (this.#layout === "wood") this.#uvs.two(y, x + z);
    else if (this.#layout === "floor" || (this.#layout === "tile" && ny)) this.#uvs.two(x, z);
    else if (this.#layout === "tile") this.#uvs.two(nx ? z : x, y - this.#floor);
  }

  /** Vertices so far. */
  get count() { return this.#positions.length / 3; }
  /** Vertex positions at full height. */
  get positions(): Float32Array { return this.#positions.values; }

  /** Metres of wall that one step of V covers, on walls whose texture follows the height. */
  get rise(): number | undefined { return this.#layout === "paint" ? TONE_M : this.#layout === "tile" ? 1 : undefined; }

  /** Marks everything since `start` as part of an outside wall. */
  cut(start: number, side: Side, from: number, upright: boolean) { this.#mark(start, this.count, side, from, upright); }

  #mark(start: number, end: number, side: Side, from: number, upright: boolean) {
    const last = this.cuts.at(-1);
    if (last && last.end === start && last.side === side && last.from === from && last.upright === upright) this.cuts[this.cuts.length - 1] = { ...last, end };
    else if (end > start) this.cuts.push({ start, end, side, from, upright });
  }

  /** Adds everything of another bucket of the same surface, whose owners count from `first`. */
  append(other: Bucket, first: number) {
    const base = this.count;
    this.#positions.many(other.positions);
    this.#normals.many(other.normals);
    this.#uvs.many(other.uvs);
    this.#indices.many(other.indices, base);
    this.#owners.many(other.owners, first);
    for (const { start, end, side, from, upright } of other.cuts) this.#mark(base + start, base + end, side, from, upright);
  }

  readonly #layout: "paint" | "tile" | "floor" | "wood" | undefined;
  readonly #floor: number;

  /** `room` is how many vertices are expected. */
  constructor(surface: Surface, floor: number, room = 64) {
    this.#positions = new Floats(room * 3);
    this.#normals = new Floats(room * 3);
    this.#uvs = new Floats(room * 2);
    // Nearly all is made of rectangles, with two triangles on four vertices.
    this.#indices = new Wholes(room * 1.5);
    this.#owners = new Wholes(room / 2);
    this.#layout = isPaint(surface) ? "paint" : surface === "wall-tile" ? "tile" : isFloor(surface) ? "floor" : isWood(surface) ? "wood" : undefined;
    this.#floor = floor;
  }

  /** Some faces of a box between two corners. */
  box(owner: number, faces: readonly Face[], x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, clear = OPEN) {
    for (const { normal: [nx, ny, nz], corners } of faces) {
      const base = this.count;
      for (const [x, y, z] of corners) this.vertex(x ? x1 : x0, y ? y1 : y0, z ? z1 : z0, nx, ny, nz, clear[nx ? z : x]);
      this.#indices.three(base, base + 1, base + 2);
      this.#indices.three(base, base + 2, base + 3);
      this.#owners.same(owner, 2);
    }
  }

  /** A triangle between three vertices that are there already. */
  triangle(owner: number, a: number, b: number, c: number) {
    this.#indices.three(a, b, c);
    this.#owners.same(owner, 1);
  }

  get indices(): Uint32Array { return this.#indices.values; }
  /** The piece of each triangle. */
  get owners(): Uint32Array { return this.#owners.values; }

  get normals(): Float32Array { return this.#normals.values; }
  get uvs(): Float32Array { return this.#uvs.values; }

  /** A sheet of glass is lighter towards the top like the sky it shows. Each of its faces starts with its two lower corners. */
  glass(): BufferGeometry {
    const colors = new Float32Array(this.count * 4);
    for (let i = 0; i < this.count; i++) colors.set(i % 4 < 2 ? GLASS.low : GLASS.high, i * 4);
    // The positions are a copy, because lowered walls move them away from full height.
    return trianglesOf(this.positions.slice(), this.indices, { normal: [this.normals, 3], color: [colors, 4] });
  }
}

/** What one surface draws, with what `slice` needs to lower it. `base` is where its vertices start in its attributes. */
export interface Drawn { readonly surface: Surface; readonly geometry: BufferGeometry; readonly bucket: Bucket; readonly base: number }

/** Collects axis-aligned solids by surface. Input is plan millimetres, output is metres with Y up. */
export class Solids {
  readonly buckets = new Map<Surface, Bucket>();
  readonly #elevation: number;

  constructor(elevationMm: number) { this.#elevation = elevationMm; }

  /** A geometry per surface, to be disposed together. */
  drawn(): Drawn[] {
    const all = [...this.buckets].filter(([, { indices }]) => indices.length), glass = this.buckets.get("glazing");
    const solid = all.filter(([, bucket]) => bucket !== glass), shared = trianglesSharing(solid.map(([, bucket]) => bucket));
    return all.map(([surface, bucket]) => {
      const { geometry, base } = shared[solid.findIndex(([name]) => name === surface)] ?? { geometry: bucket.glass(), base: 0 };
      return { surface, geometry, bucket, base };
    });
  }

  #bucket(surface: Surface, room?: number) {
    let bucket = this.buckets.get(surface);
    if (!bucket) {
      bucket = new Bucket(surface, this.#elevation / 1000, room);
      this.buckets.set(surface, bucket);
    }
    return bucket;
  }

  /** Several drawn apart as one, each with owners that count from its `first`. The result is the same as drawing them all here. */
  static joined(elevationMm: number, all: readonly { readonly solids: Solids; readonly first: number }[]): Solids {
    const joined = new Solids(elevationMm), room = new Map<Surface, number>();
    for (const { solids } of all) for (const [surface, { count }] of solids.buckets) room.set(surface, (room.get(surface) ?? 0) + count);
    for (const { solids, first } of all) for (const [surface, bucket] of solids.buckets) joined.#bucket(surface, room.get(surface)).append(bucket, first);
    return joined;
  }

  /** A prism over a plan box between two heights above finished floor. `side` marks a part of an outside wall. */
  box(owner: number, [x, y, w, d]: Box, from: number, to: number, faces: Faces, side?: Side) {
    if (!(to > from) || !(w > 0) || !(d > 0)) return;
    const x0 = x / 1000, x1 = (x + w) / 1000, z0 = y / 1000, z1 = (y + d) / 1000;
    const y0 = (this.#elevation + from) / 1000, y1 = (this.#elevation + to) / 1000;
    for (const [surface, shown] of [[faces.sides, UPRIGHT], [faces.top, TOP], [faces.bottom, BOTTOM]] as const) {
      if (!surface) continue;
      const bucket = this.#bucket(surface), start = bucket.count;
      bucket.box(owner, shown, x0, y0, z0, x1, y1, z1);
      if (side !== undefined) bucket.cut(start, side, y0, shown === UPRIGHT);
    }
  }

  /** The upright faces of a wall, each in stretches with their own surface, in the order of `UPRIGHTS`. */
  wall(owner: number, [x, y, w, d]: Box, from: number, to: number, faces: readonly (readonly Stretch[])[], side?: Side) {
    const y0 = (this.#elevation + from) / 1000, y1 = (this.#elevation + to) / 1000;
    UPRIGHTS.forEach(([horizontal], i) => {
      for (const { lo, hi, finish, clear } of faces[i] ?? []) {
        const bucket = this.#bucket(finish), start = bucket.count;
        const [x0, x1, z0, z1] = horizontal ? [lo, hi, y, y + d] : [x, x + w, lo, hi];
        bucket.box(owner, [UPRIGHT[i] as Face], x0 / 1000, y0, z0 / 1000, x1 / 1000, y1, z1 / 1000, clear);
        if (side !== undefined) bucket.cut(start, side, y0, true);
      }
    });
  }

  /** A closed plan outline at finished floor, facing up. */
  floor(owner: number, surface: Surface, outline: readonly Point[]) {
    const bucket = this.#bucket(surface), base = bucket.count;
    for (const p of outline) bucket.vertex(p.x / 1000, this.#elevation / 1000, p.y / 1000, 0, 1, 0);
    for (const triangle of ShapeUtils.triangulateShape(outline.map(p => new Vector2(p.x, p.y)), [])) {
      const [i, j, k] = triangle as [number, number, number], a = outline[i] as Point, b = outline[j] as Point, c = outline[k] as Point;
      const up = (b.y - a.y) * (c.x - a.x) - (b.x - a.x) * (c.y - a.y) >= 0;
      bucket.triangle(owner, base + i, base + (up ? j : k), base + (up ? k : j));
    }
  }
}

/**
 * Slices each outside wall, and everything in it, off at the height of its side. It moves the vertices
 * themselves, so a ray meets exactly what is drawn. The bucket holds the positions at full height.
 */
export function slice({ geometry, bucket: { positions: source, cuts, rise }, base }: Drawn, heights: Heights, elevationMm: number) {
  const position = geometry.getAttribute("position"), out = position.array as Float32Array;
  const uv = rise ? geometry.getAttribute("uv") : undefined, floor = elevationMm / 1000;
  for (const { start, end, side, from, upright } of cuts) {
    const top = (elevationMm + heights[side]) / 1000;
    for (let i = start * 3; i < end * 3; i += 3) {
      // A piece that starts above the slice shrinks to a point, which draws nothing and meets no ray.
      const at = from >= top ? start * 3 : i;
      const to = base * 3 + i, height = Math.min(source[at + 1] as number, top);
      out[to] = source[at] as number;
      out[to + 1] = height;
      out[to + 2] = source[at + 2] as number;
      if (upright && rise) uv?.setY(base + i / 3, (Math.fround(height) - floor) / rise);
    }
  }
  position.needsUpdate = true;
  if (uv) uv.needsUpdate = true;
  // Rays and the picture skip what lies outside these bounds. The tops of all walls make a flat box that has to reach down to the lowered ones.
  const { boundingBox: box, boundingSphere: sphere } = geometry;
  if (!box || !cuts.length) return;
  box.min.y = Math.min(box.min.y, ...cuts.map(({ side }) => (elevationMm + heights[side]) / 1000));
  if (sphere) box.getBoundingSphere(sphere);
}
