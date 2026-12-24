import { Box3, BufferAttribute, BufferGeometry, Sphere, Vector3 } from "three";

/** Numbers in one typed array that grows. Building a plan adds tens of thousands, so none passes through a plain list. */
export class Floats {
  #values = new Float32Array(3072);
  length = 0;

  /** Everything added so far. Read it before the next addition, which may move the numbers. */
  get values(): Float32Array { return this.#values.subarray(0, this.length); }

  #next(count: number): number {
    const at = this.length;
    this.length += count;
    if (this.length > this.#values.length) {
      const grown = new Float32Array(this.#values.length * 2);
      grown.set(this.#values);
      this.#values = grown;
    }
    return at;
  }

  one(a: number) { this.#values[this.#next(1)] = a; }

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

/** A geometry with its bounds set. It takes over the arrays, so they must not change afterwards. */
export function trianglesOf(positions: Float32Array, indices: readonly number[], attributes: Readonly<Record<string, readonly [values: Float32Array, size: number]>>): BufferGeometry {
  const geometry = new BufferGeometry(), low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i++) {
    const axis = i % 3, value = positions[i] as number;
    if (value < (low[axis] as number)) low[axis] = value;
    if (value > (high[axis] as number)) high[axis] = value;
  }
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  for (const [name, [values, size]] of Object.entries(attributes)) geometry.setAttribute(name, new BufferAttribute(values, size));
  geometry.setIndex(new BufferAttribute(positions.length / 3 > 65535 ? new Uint32Array(indices) : new Uint16Array(indices), 1));
  geometry.boundingBox = new Box3(new Vector3().fromArray(low), new Vector3().fromArray(high));
  geometry.boundingSphere = geometry.boundingBox.getBoundingSphere(new Sphere());
  return geometry;
}
