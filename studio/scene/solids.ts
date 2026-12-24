import { BufferGeometry, Color, Float32BufferAttribute, ShapeUtils, Vector2 } from "three";
import type { Box, Point } from "../../packages/plan/model.ts";
import type { Surface } from "./finishes.ts";
import { TONE_M } from "./textures.ts";

/** Outside directions of the building: north (-Z), east (+X), south (+Z) and west (-X). */
export type Side = 0 | 1 | 2 | 3;
export const SIDES: readonly { readonly side: Side; readonly x: number; readonly z: number }[] =
  [{ side: 0, x: 0, z: -1 }, { side: 1, x: 1, z: 0 }, { side: 2, x: 0, z: 1 }, { side: 3, x: -1, z: 0 }];
/** How much of the walls on each side is drawn, in millimetres above finished floor. */
export type Heights = readonly [north: number, east: number, south: number, west: number];

export interface Faces { readonly sides: Surface; readonly top?: Surface; readonly bottom?: Surface }

/** Vertex colours of glass at its foot and head, with how much of the view behind it hides. */
const pane = (color: number, opacity: number) => [...new Color(color).toArray(), opacity];
const GLASS = { low: pane(0xa9bdc4, 0.62), high: pane(0xd3e2e8, 0.5) };

interface Cut { readonly start: number; readonly end: number; readonly side: Side; readonly from: number }

/** Triangles of one surface, each with the piece it belongs to. */
class Bucket {
  readonly positions: number[] = [];
  readonly normals: number[] = [];
  readonly uvs: number[] = [];
  readonly colors: number[] = [];
  readonly indices: number[] = [];
  readonly owners: number[] = [];
  /** Vertex runs of the pieces that a lowered outside wall takes with it. */
  readonly cuts: Cut[] = [];

  vertex(x: number, y: number, z: number, nx: number, ny: number, nz: number) {
    this.positions.push(x, y, z);
    this.normals.push(nx, ny, nz);
    // Floor patterns are laid out from the plan origin, so they stay put when a wall moves. Walls only change with height.
    if (this.#surface === "plaster") this.uvs.push(0, (y - this.#floor) / TONE_M);
    else if (this.#surface === "boards" || this.#surface === "tile") this.uvs.push(x, z);
    return this.positions.length / 3 - 1;
  }

  readonly #surface: Surface;
  readonly #floor: number;

  constructor(surface: Surface, floor: number) {
    this.#surface = surface;
    this.#floor = floor;
  }

  quad(owner: number, normal: readonly [number, number, number], corners: readonly (readonly [number, number, number])[]) {
    const base = this.positions.length / 3;
    for (const [x, y, z] of corners) this.vertex(x, y, z, ...normal);
    this.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    this.owners.push(owner, owner);
  }

  geometry(): BufferGeometry | undefined {
    if (this.indices.length === 0) return undefined;
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute("normal", new Float32BufferAttribute(this.normals, 3));
    if (this.uvs.length) geometry.setAttribute("uv", new Float32BufferAttribute(this.uvs, 2));
    if (this.colors.length) geometry.setAttribute("color", new Float32BufferAttribute(this.colors, 4));
    geometry.setIndex(this.indices);
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    return geometry;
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
    const draw = (surface: Surface, paint: (bucket: Bucket) => void) => {
      const bucket = this.#bucket(surface), start = bucket.positions.length / 3;
      paint(bucket);
      if (side !== undefined) bucket.cuts.push({ start, end: bucket.positions.length / 3, side, from: y0 });
    };
    draw(faces.sides, bucket => {
      bucket.quad(owner, [1, 0, 0], [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]]);
      bucket.quad(owner, [-1, 0, 0], [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]]);
      bucket.quad(owner, [0, 0, 1], [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]);
      bucket.quad(owner, [0, 0, -1], [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]]);
    });
    if (faces.top) draw(faces.top, bucket => bucket.quad(owner, [0, 1, 0], [[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]]));
    if (faces.bottom) draw(faces.bottom, bucket => bucket.quad(owner, [0, -1, 0], [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]]));
  }

  /** A sheet of glass, lighter towards the top like the sky it shows. */
  glass(owner: number, box: Box, from: number, to: number, side?: Side) {
    this.box(owner, box, from, to, { sides: "glazing" }, side);
    const { positions, colors } = this.#bucket("glazing"), y0 = (this.#elevation + from) / 1000;
    for (let i = colors.length / 4; i < positions.length / 3; i++) colors.push(...(positions[i * 3 + 1] === y0 ? GLASS.low : GLASS.high));
  }

  /** A closed plan outline at finished floor, facing up. */
  floor(owner: number, surface: Surface, outline: readonly Point[]) {
    const bucket = this.#bucket(surface), base = bucket.positions.length / 3;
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
export function slice(geometry: BufferGeometry, source: readonly number[], cuts: readonly Cut[], heights: Heights, elevationMm: number, tones: boolean) {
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
