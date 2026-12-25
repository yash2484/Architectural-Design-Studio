import { ClampToEdgeWrapping, DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, SRGBColorSpace } from "three";

/** Real sizes of the patterns in millimetres. All repeat on whole boards or tiles. */
export const BOARD_MM = { width: 160, run: 5120 } as const;
export const TILE_MM = 300;
/** Laid in half bond. Its rows end where a lowered wall does. */
export const WALL_TILE_MM = { width: 200, height: 100 } as const;

/** Stable pseudo-random value in [0, 1). */
const random = (a: number, b = 0) => {
  let h = Math.imul(a + 1, 0x27d4eb2d) ^ Math.imul(b + 7, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return ((h ^ (h >>> 13)) >>> 0) / 2 ** 32;
};

type Colour = readonly [r: number, g: number, b: number];
/** One opaque texel, as the four bytes RGBA. */
const texel = ([r, g, b]: Colour, tone = 1) =>
  (255 << 24 | Math.min(255, b * tone) << 16 | Math.min(255, g * tone) << 8 | Math.min(255, r * tone)) >>> 0;

/** A square repeating texture over `width` by `height` metres of floor or wall. Their UVs are metres too. */
function pattern(size: number, width: number, height: number, texels: Uint32Array) {
  const texture = new DataTexture(new Uint8Array(texels.buffer), size, size);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.repeat.set(1 / width, 1 / height);
  texture.magFilter = LinearFilter;
  // Mipmaps and anisotropy keep seams from shimmering when they are thinner than a pixel.
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

/** Walls darken a little towards the floor, where less sky reaches them. V runs from the floor up to `TONE_M`. */
export const TONE_M = 2.2;
/** They also darken towards the corners of a room. U runs from a corner to where that ends. */
export const CORNER_M = 0.9;
export function wallToneTexture() {
  const across = 32, up = 32, texels = new Uint32Array(across * up);
  for (let y = 0; y < up; y++) for (let x = 0; x < across; x++) {
    const corner = (1 - x / (across - 1)) ** 2.6, foot = 1 - y / (up - 1);
    const tone = (1 - 0.13 * corner) * (1 - 0.06 * foot - 0.07 * foot ** 7);
    // What light a corner still gets came off the floor and the other wall, so it is a little warmer.
    texels[y * across + x] = texel([255, 255 - 10 * (1 - tone), 255 - 26 * (1 - tone)], tone);
  }
  const texture = new DataTexture(new Uint8Array(texels.buffer), across, up);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = texture.wrapT = ClampToEdgeWrapping;
  texture.magFilter = texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/** Two woods that alternate at random, and the gaps between the boards. */
interface Boards { readonly woods: readonly [Colour, Colour]; readonly seam: Colour }
const OAK_BOARDS: Boards = { woods: [[226, 213, 192], [220, 205, 182]], seam: [172, 152, 126] };
export const WALNUT_BOARDS: Boards = { woods: [[158, 122, 94], [144, 110, 84]], seam: [96, 70, 52] };

/** Boards along X with staggered ends, a tone per board and a faint grain. */
export function boardsTexture({ woods: [light, deeper], seam: gap }: Boards = OAK_BOARDS) {
  const size = 1024, rows = 16, deep = size / rows, texels = new Uint32Array(size * size), seam = texel(gap);
  const wave = Float32Array.from({ length: size }, (_, x) => Math.sin(x / size * Math.PI * 2) * 5 + Math.sin(x / size * Math.PI * 6 + 1) * 2.5);
  const grain = Float32Array.from({ length: 256 }, (_, i) => (random(i, 11) * 0.6 + random(i >> 2, 12) * 0.4 - 0.5) * 0.085);
  for (let row = 0; row < rows; row++) {
    const first = Math.floor((((row * 7) % rows) / rows + random(row, 3) * 0.05) * size), length = Math.floor(size * (0.42 + random(row, 5) * 0.16));
    // Two boards share each row. The second one wraps around the edge of the texture.
    for (const [board, start, end] of [[row * 2, first, first + length], [row * 2 + 1, first + length, first + size]] as const) {
      const tone = 0.965 + random(board, 2) * 0.07, colour = random(board, 1) > 0.5 ? light : deeper;
      const tones = Uint32Array.from(grain, line => texel(colour, tone + line)), shift = board * 131;
      for (let inside = 0; inside < deep; inside++) {
        const line = (row * deep + inside) * size;
        for (let x = start; x < end; x++) texels[line + (x & (size - 1))] = inside === 0 || x === start ? seam
          : tones[(inside * 2.2 + (wave[(x + shift) & (size - 1)] as number) + board * 37) & 255] as number;
      }
    }
  }
  return pattern(size, BOARD_MM.run / 1000, rows * BOARD_MM.width / 1000, texels);
}

interface Tiles { readonly faces: readonly [Colour, Colour]; readonly grout: Colour }
const LIGHT_TILES: Tiles = { faces: [[222, 227, 223], [213, 219, 215]], grout: [168, 179, 172] };
export const DARK_TILES: Tiles = { faces: [[104, 111, 114], [96, 103, 106]], grout: [142, 148, 148] };

export function tileTexture({ faces: [light, cool], grout }: Tiles = LIGHT_TILES) {
  const size = 512, tiles = 4, each = size / tiles, texels = new Uint32Array(size * size).fill(texel(grout));
  for (let row = 0; row < tiles; row++) for (let column = 0; column < tiles; column++) {
    const face = texel((column + row) % 2 ? light : cool, 0.985 + random(column, row) * 0.03);
    for (let y = row * each + 2; y < (row + 1) * each; y++) texels.fill(face, y * size + column * each + 2, y * size + (column + 1) * each);
  }
  return pattern(size, tiles * TILE_MM / 1000, tiles * TILE_MM / 1000, texels);
}

/** Small glazed tiles for walls, each a slightly different white. */
export function wallTileTexture() {
  const size = 512, columns = 4, rows = 8, wide = size / columns, high = size / rows, texels = new Uint32Array(size * size).fill(texel([176, 189, 187]));
  for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++) {
    const face = texel([226, 234, 232], 0.965 + random(column, row + 20) * 0.05), start = column * wide + (row % 2) * wide / 2;
    for (let y = row * high + 3; y < (row + 1) * high; y++) for (let x = start + 3; x < start + wide; x++) texels[y * size + (x & (size - 1))] = face;
  }
  return pattern(size, columns * WALL_TILE_MM.width / 1000, rows * WALL_TILE_MM.height / 1000, texels);
}

/** Smooth random values from 0 to 1 that repeat at the edges, with `cells` bumps across. Adds `weight` of them to `sum`. */
function addNoise(sum: Float32Array, size: number, cells: number, seed: number, weight: number) {
  const at = (column: number, row: number) => random((column % cells) + (row % cells) * cells, seed);
  const place = Array.from({ length: size }, (_, i) => { const p = i * cells / size, cell = Math.floor(p), t = p - cell; return [cell, t * t * (3 - 2 * t)] as const; });
  const line = new Float32Array(cells + 1);
  for (let y = 0; y < size; y++) {
    const [row, down] = place[y] as readonly [number, number];
    for (let i = 0; i <= cells; i++) line[i] = (at(i, row) * (1 - down) + at(i, row + 1) * down) * weight;
    for (let x = 0; x < size; x++) {
      const [cell, along] = place[x] as readonly [number, number];
      sum[y * size + x] = (sum[y * size + x] as number) + (line[cell] as number) * (1 - along) + (line[cell + 1] as number) * along;
    }
  }
}

/** Metres of wood that the grain covers before it repeats, along and across. */
const GRAIN_M = { along: 2.4, across: 0.6 };
/**
 * The grain of a plank along U, as a tone that multiplies the colour of its wood: slow bands and fine streaks.
 * Its brightest tone is 1 and its average `GRAIN_MEAN`.
 */
export function grainTexture() {
  const size = 512, texels = new Uint32Array(size * size), mask = size - 1;
  /** Streaks across a plank, from broad to fine. */
  const streaks = (seed: number) => {
    const sum = new Float32Array(size);
    for (const [step, weight] of [[36, 0.24], [10, 0.28], [3, 0.3], [1, 0.18]] as const) {
      const cells = Math.floor(size / step), at = (i: number) => random(i % cells, seed + step);
      for (let i = 0; i < size; i++) {
        const place = i * cells / size, cell = Math.floor(place), t = place - cell, k = t * t * (3 - 2 * t);
        sum[i] = (sum[i] as number) + (at(cell) * (1 - k) + at(cell + 1) * k) * weight;
      }
    }
    return sum;
  };
  // One set of streaks turns into another and back, so no line runs the whole length of a table.
  const one = streaks(300), other = streaks(400);
  for (let x = 0; x < size; x++) {
    const turn = x / size * Math.PI * 2, mix = 0.5 + 0.5 * Math.sin(turn), wander = Math.round(Math.sin(turn + 1) * 9 + Math.sin(turn * 3) * 3 + size);
    for (let y = 0; y < size; y++) {
      const line = (y + wander) & mask, streak = (one[line] as number) * mix + (other[line] as number) * (1 - mix);
      texels[y * size + x] = texel([255, 255, 255], Math.min(1, 1.05 - (1 - streak) * 0.24));
    }
  }
  return pattern(size, GRAIN_M.along, GRAIN_M.across, texels);
}
/** Measured on the texture above, in linear light. Dividing by it keeps every wood at the colour it has in the palette. */
export const GRAIN_MEAN = 0.85;

/** Honed stone in one sheet: cloudy, with fine darker veins and no joints, so it never reads as tile. */
export function stoneTexture() {
  const size = 1024, texels = new Uint32Array(size * size), clouds = new Float32Array(size * size), veins = new Float32Array(size * size);
  for (const [cells, weight] of [[5, 0.45], [11, 0.3], [37, 0.15], [128, 0.1]] as const) addNoise(clouds, size, cells, cells, weight);
  for (const [cells, weight] of [[4, 0.6], [9, 0.28], [24, 0.12]] as const) addNoise(veins, size, cells, cells + 50, weight);
  for (let i = 0; i < texels.length; i++) {
    const cloud = clouds[i] as number, vein = Math.max(0, 1 - Math.abs((veins[i] as number) - 0.5) / 0.012) * Math.max(0, cloud - 0.35) * 0.42;
    texels[i] = texel([190, 186, 176], 0.86 + cloud * 0.28 - vein);
  }
  return pattern(size, 5.12, 5.12, texels);
}

/** Short pile: a grain in every texel and broad soft patches where it leans another way. */
export function carpetTexture() {
  const size = 1024, texels = new Uint32Array(size * size), pile = new Float32Array(size * size);
  for (const [cells, weight] of [[6, 0.5], [17, 0.5]] as const) addNoise(pile, size, cells, cells + 90, weight);
  // Yarn is a few texels long, so neighbours in a row share most of their tone.
  let yarn = 0.5;
  for (let i = 0; i < texels.length; i++) {
    yarn = yarn * 0.45 + random(i, 77) * 0.55;
    texels[i] = texel([184, 170, 160], 0.84 + (pile[i] as number) * 0.14 + yarn * 0.18);
  }
  return pattern(size, 4.096, 4.096, texels);
}
