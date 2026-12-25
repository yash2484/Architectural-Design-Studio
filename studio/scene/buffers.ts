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

  /** Adds numbers that count from `first`. */
  many(values: Uint32Array, first: number) {
    const at = this.#next(values.length), all = this.#values;
    for (let i = 0; i < values.length; i++) all[at + i] = (values[i] as number) + first;
  }

  three(a: number, b: number, c: number) {
    const at = this.#next(3);
    this.#values[at] = a;
    this.#values[at + 1] = b;
    this.#values[at + 2] = c;
  }
}

/** The bounds and index of a geometry. `positions` are the vertices it draws, which start at `base` in its attributes. */
function finished(geometry: BufferGeometry, positions: Float32Array, indices: Uint32Array, base = 0): BufferGeometry {
  const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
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
  const index = base + positions.length / 3 > 65535 ? new Uint32Array(indices.length) : new Uint16Array(indices.length);
  for (let i = 0; i < indices.length; i++) index[i] = (indices[i] as number) + base;
  geometry.setIndex(new BufferAttribute(index, 1));
  geometry.boundingBox = new Box3(new Vector3().fromArray(low), new Vector3().fromArray(high));
  geometry.boundingSphere = geometry.boundingBox.getBoundingSphere(new Sphere());
  return geometry;
}

/** A geometry with its bounds set. It takes over the arrays, so they must not change afterwards. */
export function trianglesOf(positions: Float32Array, indices: Uint32Array, attributes: Readonly<Record<string, readonly [values: Float32Array, size: number]>>): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  for (const [name, [values, size]] of Object.entries(attributes)) geometry.setAttribute(name, new BufferAttribute(values, size));
  return finished(geometry, positions, indices);
}

interface Shared { readonly positions: Float32Array; readonly normals: Float32Array; readonly uvs: Float32Array; readonly indices: Uint32Array }
/**
 * One geometry per part, all on the same vertex buffers. Uploading a buffer costs about as much whether it is long or
 * short, so a home with many finishes updates as fast as a white one. The geometries have to be disposed together.
 */
export function trianglesSharing(parts: readonly Shared[]): { readonly geometry: BufferGeometry; readonly base: number }[] {
  const count = parts.reduce((sum, { positions }) => sum + positions.length / 3, 0);
  const position = new BufferAttribute(new Float32Array(count * 3), 3), normal = new BufferAttribute(new Float32Array(count * 3), 3);
  const uv = parts.some(({ uvs }) => uvs.length) ? new BufferAttribute(new Float32Array(count * 2), 2) : undefined;
  let next = 0;
  return parts.map(({ positions, normals, uvs, indices }) => {
    const base = next, geometry = new BufferGeometry();
    next += positions.length / 3;
    position.array.set(positions, base * 3);
    normal.array.set(normals, base * 3);
    uv?.array.set(uvs, base * 2);
    geometry.setAttribute("position", position).setAttribute("normal", normal);
    if (uv) geometry.setAttribute("uv", uv);
    return { geometry: finished(geometry, positions, indices, base), base };
  });
}
