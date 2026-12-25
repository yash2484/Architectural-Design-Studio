import { Box3, BufferAttribute, BufferGeometry, Sphere, Vector3 } from "three";

/** Numbers in one typed array that grows. Building a plan adds tens of thousands, so none passes through a plain list. */
export class Floats {
  #values: Float32Array;
  length = 0;

  /** Makes room for `room` numbers at first. One wall needs a few hundred, and every wall keeps its own. */
  constructor(room = 192) { this.#values = new Float32Array(room); }

  /** Everything added so far. Read it before the next addition, which may move the numbers. */
  get values(): Float32Array { return this.#values.subarray(0, this.length); }

  #next(count: number): number {
    const at = this.length;
    this.length += count;
    if (this.length > this.#values.length) {
      const grown = new Float32Array(Math.max(this.#values.length * 2, this.length));
      grown.set(this.#values);
      this.#values = grown;
    }
    return at;
  }

  many(values: Float32Array) {
    const at = this.#next(values.length);
    this.#values.set(values, at);
  }

  one(a: number) {
    // Making room may replace the array, so the place comes first.
    const at = this.#next(1);
    this.#values[at] = a;
  }

  two(a: number, b: number) {
    const at = this.#next(2);
    this.#values[at] = a;
    this.#values[at + 1] = b;
  }

  three(a: number, b: number, c: number) {
    const at = this.#next(3);
    this.#values[at] = a;
    this.#values[at + 1] = b;
    this.#values[at + 2] = c;
  }
}

/** The same for whole numbers that name vertices or pieces. */
export class Wholes {
  #values: Uint32Array;
  length = 0;

  constructor(room = 192) { this.#values = new Uint32Array(room); }

  /** Everything added so far. Read it before the next addition, which may move the numbers. */
  get values(): Uint32Array { return this.#values.subarray(0, this.length); }

  #next(count: number): number {
    const at = this.length;
    this.length += count;
    if (this.length > this.#values.length) {
      const grown = new Uint32Array(Math.max(this.#values.length * 2, this.length));
      grown.set(this.#values);
      this.#values = grown;
    }
    return at;
  }

  /** Adds `count` times the same number. */
  same(value: number, count: number) {
    const at = this.#next(count);
    this.#values.fill(value, at, at + count);
  }

  three(a: number, b: number, c: number) {
    const at = this.#next(3);
    this.#values[at] = a;
    this.#values[at + 1] = b;
    this.#values[at + 2] = c;
  }
}

/** The least and the most of the coordinates of some vertices. */
export interface Extent { readonly low: readonly [number, number, number]; readonly high: readonly [number, number, number] }
export function extentOf(positions: Float32Array): Extent {
  const low: [number, number, number] = [Infinity, Infinity, Infinity], high: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (let axis = 0; axis < 3; axis++) {
    let least = Infinity, most = -Infinity;
    for (let i = axis; i < positions.length; i += 3) {
      const value = positions[i] as number;
      if (value < least) least = value;
      if (value > most) most = value;
    }
    low[axis] = least;
    high[axis] = most;
  }
  return { low, high };
}

/** Sets the bounds of a geometry whose vertices have these extents. */
export function bounded(geometry: BufferGeometry, extents: Iterable<Extent>): BufferGeometry {
  const box = new Box3(), corner = new Vector3();
  for (const { low, high } of extents) box.expandByPoint(corner.fromArray(low)).expandByPoint(corner.fromArray(high));
  geometry.boundingBox = box;
  geometry.boundingSphere = box.getBoundingSphere(new Sphere());
  return geometry;
}

/** A geometry with its bounds set. It takes over the arrays, so they must not change afterwards. */
export function trianglesOf(positions: Float32Array, indices: Uint32Array, attributes: Readonly<Record<string, readonly [values: Float32Array, size: number]>>, extents: Iterable<Extent> = [extentOf(positions)]): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  for (const [name, [values, size]] of Object.entries(attributes)) geometry.setAttribute(name, new BufferAttribute(values, size));
  return bounded(geometry.setIndex(new BufferAttribute(indices, 1)), extents);
}

/** Copies whole numbers to `at` in a longer array, where they count from `first`. */
export function shifted(to: Uint32Array, at: number, values: Uint32Array, first: number) {
  for (let i = 0; i < values.length; i++) to[at + i] = (values[i] as number) + first;
}
