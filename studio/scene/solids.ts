import { BufferAttribute, BufferGeometry, Color, ShapeUtils, Vector2 } from "three";
import type { Box, Point } from "../../packages/plan/model.ts";
import { bounded, type Extent, extentOf, Floats, shifted, trianglesOf, Wholes } from "./buffers.ts";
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

/** Everything in a bucket, once nothing more is added. Positions are at full height. */
interface Sealed {
  readonly count: number;
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  readonly uvs: Float32Array;
  readonly indices: Uint32Array;
  /** The piece of each triangle. */
  readonly owners: Uint32Array;
  readonly cuts: readonly Cut[];
  /** Metres of wall that one step of V covers, on walls whose texture follows the height. */
  readonly rise: number | undefined;
  readonly extent: Extent;
}
/** Triangles of one surface, each with the piece it belongs to. */
class Bucket {
  readonly #positions = new Floats();
  readonly #normals = new Floats();
  readonly #uvs = new Floats(128);
  readonly #indices = new Wholes(96);
  readonly #owners = new Wholes(32);
  /** Vertex runs of the pieces that a lowered outside wall takes with it. */
  readonly cuts: Cut[] = [];
  #sealed: Sealed | undefined;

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
  cut(start: number, side: Side, from: number, upright: boolean) {
    const last = this.cuts.at(-1), end = this.count;
    if (last && last.end === start && last.side === side && last.from === from && last.upright === upright) this.cuts[this.cuts.length - 1] = { ...last, end };
    else if (end > start) this.cuts.push({ start, end, side, from, upright });
  }

  readonly #layout: "paint" | "tile" | "floor" | "wood" | undefined;
  readonly #floor: number;

  constructor(surface: Surface, floor: number) {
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
  /** The finished bucket. It is read again for every revision that keeps it, and reading it from the growing arrays costs more than the copy. */
  get sealed(): Sealed {
    this.#sealed ??= { count: this.count, positions: this.positions.slice(), normals: this.normals.slice(), uvs: this.uvs.slice(), indices: this.indices.slice(), owners: this.owners.slice(), cuts: this.cuts, rise: this.rise, extent: extentOf(this.positions) };
    return this.#sealed;
  }

}

/** Solids drawn apart from others, with owners that count from `first`. */
export interface Apart { readonly solids: Solids; readonly first: number }
/** What one surface draws, with the piece of each triangle. `cuts` is what `slice` needs to lower it, where `base` is the vertex that a bucket starts at. */
export interface Drawn {
  readonly surface: Surface;
  readonly geometry: BufferGeometry;
  readonly owners: Uint32Array;
  readonly cuts: readonly { readonly bucket: Sealed; readonly cut: Cut; readonly base: number }[];
}

/**
 * One geometry per surface for everything in these solids, in their order. All but glass share their vertices, so that
 * a home with many finishes updates as fast as a white one. The geometries have to be disposed together.
 */
export function drawn(all: readonly Apart[]): Drawn[] {
  const surfaces = new Map<Surface, { bucket: Sealed; first: number }[]>();
  for (const { solids, first } of all) for (const [surface, { sealed: bucket }] of solids.buckets) {
    const parts = surfaces.get(surface);
    if (parts) parts.push({ bucket, first });
    else surfaces.set(surface, [{ bucket, first }]);
  }
  const sum = (parts: readonly { bucket: Sealed }[], size: (bucket: Sealed) => number) => parts.reduce((total, { bucket }) => total + size(bucket), 0);
  const solid = [...surfaces].flatMap(([surface, parts]) => surface === "glazing" ? [] : parts), count = sum(solid, bucket => bucket.count);
  const position = new BufferAttribute(new Float32Array(count * 3), 3), normal = new BufferAttribute(new Float32Array(count * 3), 3);
  const uv = solid.some(({ bucket }) => bucket.uvs.length) ? new BufferAttribute(new Float32Array(count * 2), 2) : undefined;
  let next = 0;
  return [...surfaces].map(([surface, parts]) => {
    const glass = surface === "glazing", own = glass ? sum(parts, bucket => bucket.count) : 0, length = sum(parts, ({ owners }) => owners.length);
    // Glass has colours instead of a pattern.
    const positions = glass ? new Float32Array(own * 3) : position.array as Float32Array, normals = glass ? new Float32Array(own * 3) : normal.array as Float32Array, colors = new Float32Array(own * 4);
    const indices = new Uint32Array(length * 3), owners = new Uint32Array(length), cuts: { bucket: Sealed; cut: Cut; base: number }[] = [];
    let base = glass ? 0 : next, at = 0;
    for (const { bucket, first } of parts) {
      positions.set(bucket.positions, base * 3);
      normals.set(bucket.normals, base * 3);
      if (!glass) uv?.array.set(bucket.uvs, base * 2);
      // A sheet of glass is lighter towards the top like the sky it shows. Each of its faces starts with its two lower corners.
      else for (let i = 0; i < bucket.count; i++) colors.set(i % 4 < 2 ? GLASS.low : GLASS.high, (base + i) * 4);
      shifted(indices, at * 3, bucket.indices, base);
      shifted(owners, at, bucket.owners, first);
      for (const cut of bucket.cuts) cuts.push({ bucket, cut, base });
      at += bucket.owners.length;
      base += bucket.count;
    }
    const extents = parts.map(({ bucket }) => bucket.extent);
    if (glass) return { surface, owners, cuts, geometry: trianglesOf(positions, indices, { normal: [normals, 3], color: [colors, 4] }, extents) };
    next = base;
    const geometry = new BufferGeometry().setAttribute("position", position).setAttribute("normal", normal).setIndex(new BufferAttribute(indices, 1));
    if (uv) geometry.setAttribute("uv", uv);
    return { surface, owners, cuts, geometry: bounded(geometry, extents) };
  });
}

/** Collects axis-aligned solids by surface. Input is plan millimetres, output is metres with Y up. */
export class Solids {
  readonly buckets = new Map<Surface, Bucket>();
  readonly #elevation: number;

  constructor(elevationMm: number) { this.#elevation = elevationMm; }

  #bucket(surface: Surface) {
    let bucket = this.buckets.get(surface);
    if (!bucket) {
      bucket = new Bucket(surface, this.#elevation / 1000);
      this.buckets.set(surface, bucket);
    }
    return bucket;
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
 * themselves, so a ray meets exactly what is drawn. The buckets hold the positions at full height.
 */
export function slice({ geometry, cuts }: Drawn, heights: Heights, elevationMm: number) {
  const position = geometry.getAttribute("position"), out = position.array as Float32Array, uv = geometry.getAttribute("uv"), floor = elevationMm / 1000;
  for (const { bucket: { positions: source, rise }, cut: { start, end, side, from, upright }, base } of cuts) {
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
  // This tells what draws the walls that they changed in place.
  if (cuts.length) position.needsUpdate = true;
  // Rays and the picture skip what lies outside these bounds. The tops of all walls make a flat box that has to reach down to the lowered ones.
  const { boundingBox: box, boundingSphere: sphere } = geometry;
  if (!box || !cuts.length) return;
  box.min.y = Math.min(box.min.y, ...cuts.map(({ cut: { side } }) => (elevationMm + heights[side]) / 1000));
  if (sphere) box.getBoundingSphere(sphere);
}
