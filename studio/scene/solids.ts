import { type BufferGeometry, Color, ShapeUtils, Vector2 } from "three";
import type { Box, Point } from "../../packages/plan/model.ts";
import { Floats, trianglesOf } from "./buffers.ts";
import type { Surface } from "./finishes.ts";
import { TONE_M } from "./textures.ts";

/** Outside directions of the building: north (-Z), east (+X), south (+Z) and west (-X). */
export type Side = 0 | 1 | 2 | 3;
export const SIDES: readonly { readonly side: Side; readonly x: number; readonly z: number }[] =
  [{ side: 0, x: 0, z: -1 }, { side: 1, x: 1, z: 0 }, { side: 2, x: 0, z: 1 }, { side: 3, x: -1, z: 0 }];
/** How much of the walls on each side is drawn, in millimetres above finished floor. */
export type Heights = readonly [north: number, east: number, south: number, west: number];

export interface Faces { readonly sides: Surface; readonly top?: Surface; readonly bottom?: Surface }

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

/** Vertex colours of glass at its foot and head, with how much of the view behind it hides. */
const pane = (color: number, opacity: number): readonly number[] => [...new Color(color).toArray(), opacity];
const GLASS = { low: pane(0xa9bdc4, 0.62), high: pane(0xd3e2e8, 0.5) };

interface Cut { readonly start: number; readonly end: number; readonly side: Side; readonly from: number }

/** Triangles of one surface, each with the piece it belongs to. */
class Bucket {
  readonly #positions = new Floats();
  readonly #normals = new Floats();
  readonly #uvs = new Floats();
  readonly indices: number[] = [];
  readonly owners: number[] = [];
  /** Vertex runs of the pieces that a lowered outside wall takes with it. */
  readonly cuts: Cut[] = [];

  vertex(x: number, y: number, z: number, nx: number, ny: number, nz: number) {
    this.#positions.three(x, y, z);
    this.#normals.three(nx, ny, nz);
    // Floor patterns are laid out from the plan origin, so they stay put when a wall moves. Walls only change with height.
    if (this.#surface === "plaster") this.#uvs.two(0, (y - this.#floor) / TONE_M);
    else if (this.#surface === "boards" || this.#surface === "tile") this.#uvs.two(x, z);
  }

  /** Vertices so far. */
  get count() { return this.#positions.length / 3; }
  /** Vertex positions at full height. */
  get positions(): Float32Array { return this.#positions.values; }

  readonly #surface: Surface;
  readonly #floor: number;

  constructor(surface: Surface, floor: number) {
    this.#surface = surface;
    this.#floor = floor;
  }

  /** Some faces of a box between two corners. */
  box(owner: number, faces: readonly Face[], x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) {
    for (const { normal: [nx, ny, nz], corners } of faces) {
      const base = this.count;
      for (const [x, y, z] of corners) this.vertex(x ? x1 : x0, y ? y1 : y0, z ? z1 : z0, nx, ny, nz);
      this.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
      this.owners.push(owner, owner);
    }
  }

  geometry(): BufferGeometry | undefined {
    if (this.indices.length === 0) return undefined;
    // A sheet of glass is lighter towards the top like the sky it shows. Each of its faces starts with its two lower corners.
    const colors = this.#surface === "glazing" ? new Float32Array(this.count * 4) : undefined;
    if (colors) for (let i = 0; i < this.count; i++) colors.set(i % 4 < 2 ? GLASS.low : GLASS.high, i * 4);
    // The positions are a copy, because lowered walls move them away from full height.
    return trianglesOf(this.#positions.values.slice(), this.indices, {
      normal: [this.#normals.values, 3],
      ...(this.#uvs.length ? { uv: [this.#uvs.values, 2] as const } : {}),
      ...(colors ? { color: [colors, 4] as const } : {}),
    });
  }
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
      if (side !== undefined) bucket.cuts.push({ start, end: bucket.count, side, from: y0 });
    }
  }

  /** A closed plan outline at finished floor, facing up. */
  floor(owner: number, surface: Surface, outline: readonly Point[]) {
    const bucket = this.#bucket(surface), base = bucket.count;
    for (const p of outline) bucket.vertex(p.x / 1000, this.#elevation / 1000, p.y / 1000, 0, 1, 0);
    for (const triangle of ShapeUtils.triangulateShape(outline.map(p => new Vector2(p.x, p.y)), [])) {
      const [i, j, k] = triangle as [number, number, number], a = outline[i] as Point, b = outline[j] as Point, c = outline[k] as Point;
      const up = (b.y - a.y) * (c.x - a.x) - (b.x - a.x) * (c.y - a.y) >= 0;
      bucket.indices.push(base + i, base + (up ? j : k), base + (up ? k : j));
      bucket.owners.push(owner);
    }
  }
}

/**
 * Slices each outside wall, and everything in it, off at the height of its side. It moves the vertices
 * themselves, so a ray meets exactly what is drawn. `source` holds the positions at full height, and
 * `tones` tells that the texture follows the height.
 */
export function slice(geometry: BufferGeometry, source: ArrayLike<number>, cuts: readonly Cut[], heights: Heights, elevationMm: number, tones: boolean) {
  const position = geometry.getAttribute("position"), out = position.array as Float32Array;
  const uv = tones ? geometry.getAttribute("uv") : undefined, floor = elevationMm / 1000;
  for (const { start, end, side, from } of cuts) {
    const top = (elevationMm + heights[side]) / 1000;
    for (let i = start * 3; i < end * 3; i += 3) {
      // A piece that starts above the slice shrinks to a point, which draws nothing and meets no ray.
      const at = from >= top ? start * 3 : i;
      out[i] = source[at] as number;
      out[i + 1] = Math.min(source[at + 1] as number, top);
      out[i + 2] = source[at + 2] as number;
      uv?.setY(i / 3, (out[i + 1] as number - floor) / TONE_M);
    }
  }
  position.needsUpdate = true;
  if (uv) uv.needsUpdate = true;
}
