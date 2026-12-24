import { ClampToEdgeWrapping, DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, SRGBColorSpace } from "three";

/** Real sizes of the floor patterns in millimetres. Both repeat on whole boards or tiles. */
export const BOARD_MM = { width: 160, run: 5120 } as const;
export const TILE_MM = 300;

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

/** A square repeating texture over `width` by `height` metres of floor. Floor UVs are plan metres. */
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
export function wallToneTexture() {
  const texture = new DataTexture(new Uint8Array(Uint32Array.of(texel([239, 238, 235]), texel([255, 255, 255])).buffer), 1, 2);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = texture.wrapT = ClampToEdgeWrapping;
  texture.magFilter = texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

const OAK: Colour = [226, 213, 192], HONEY: Colour = [220, 205, 182], SEAM: Colour = [172, 152, 126];

/** Oak boards along X with staggered ends, a tone per board and a faint grain. */
export function boardsTexture() {
  const size = 1024, rows = 16, deep = size / rows, texels = new Uint32Array(size * size), seam = texel(SEAM);
  const wave = Float32Array.from({ length: size }, (_, x) => Math.sin(x / size * Math.PI * 2) * 5 + Math.sin(x / size * Math.PI * 6 + 1) * 2.5);
  const grain = Float32Array.from({ length: 256 }, (_, i) => (random(i, 11) * 0.6 + random(i >> 2, 12) * 0.4 - 0.5) * 0.045);
  for (let row = 0; row < rows; row++) {
    const first = Math.floor((((row * 7) % rows) / rows + random(row, 3) * 0.05) * size), length = Math.floor(size * (0.42 + random(row, 5) * 0.16));
    // Two boards share each row. The second one wraps around the edge of the texture.
    for (const [board, start, end] of [[row * 2, first, first + length], [row * 2 + 1, first + length, first + size]] as const) {
      const tone = 0.965 + random(board, 2) * 0.07, colour = random(board, 1) > 0.5 ? OAK : HONEY;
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

const TILE: Colour = [222, 227, 223], TILE_COOL: Colour = [213, 219, 215], GROUT: Colour = [168, 179, 172];

export function tileTexture() {
  const size = 512, tiles = 4, each = size / tiles, texels = new Uint32Array(size * size).fill(texel(GROUT));
  for (let row = 0; row < tiles; row++) for (let column = 0; column < tiles; column++) {
    const face = texel((column + row) % 2 ? TILE : TILE_COOL, 0.985 + random(column, row) * 0.03);
    for (let y = row * each + 2; y < (row + 1) * each; y++) texels.fill(face, y * size + column * each + 2, y * size + (column + 1) * each);
  }
  return pattern(size, tiles * TILE_MM / 1000, tiles * TILE_MM / 1000, texels);
}
