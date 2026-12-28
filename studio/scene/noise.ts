/** Stable pseudo-random value in [0, 1). */
export const random = (a: number, b = 0) => {
  let h = Math.imul(a + 1, 0x27d4eb2d) ^ Math.imul(b + 7, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return ((h ^ (h >>> 13)) >>> 0) / 2 ** 32;
};

/** Smooth random values from 0 to 1 that repeat at the edges, with `cells` bumps across and `rows` of them. Adds `weight` of them to `sum`. */
export function addNoise(sum: Float32Array, size: number, cells: number, seed: number, weight: number, rows = cells) {
  const ease = (t: number) => t * t * (3 - 2 * t), first = new Float32Array(size), slope = new Float32Array(size);
  /** One row of bumps, spread over the width once and used for every line between it and the next. */
  const spread = (row: number, line: Float32Array) => {
    let left = random((row % rows) * cells, seed), right = left;
    for (let x = 0, cell = -1; x < size; x++) {
      const p = x * cells / size;
      if (Math.floor(p) !== cell) { cell = Math.floor(p); left = random(cell % cells + (row % rows) * cells, seed); right = random((cell + 1) % cells + (row % rows) * cells, seed); }
      line[x] = (left + (right - left) * ease(p - cell)) * weight;
    }
  };
  let above = new Float32Array(size), below = new Float32Array(size), current = -1;
  for (let y = 0; y < size; y++) {
    const p = y * rows / size, row = Math.floor(p), down = ease(p - row);
    if (row !== current) {
      if (row === current + 1 && current >= 0) [above, below] = [below, above]; else spread(row, above);
      spread(row + 1, below);
      current = row;
      for (let x = 0; x < size; x++) { first[x] = above[x] as number; slope[x] = (below[x] as number) - (above[x] as number); }
    }
    for (let x = 0, i = y * size; x < size; x++, i++) sum[i] = (sum[i] as number) + (first[x] as number) + (slope[x] as number) * down;
  }
}
