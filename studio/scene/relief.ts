import { DataArrayTexture, DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, type Texture, Vector3, Vector4 } from "three";
import { addNoise } from "./noise.ts";

/**
 * What light does on a surface, beside its colour. Red and green are the slopes along the two directions of the pattern,
 * blue is how much rougher than usual it is, and alpha how much light reaches the bottom of its hollows.
 */
export const RELIEF_SIZE = 512;
/** The steepest slope that fits into a texel. */
const STEEPEST = 0.5;
/** Metres that each pattern covers before it repeats, along and across. */
export const RELIEF_M = {
  /** Pores of planed wood. It lies on the same grain as the colour, so it covers the same part of a plank. */
  wood: [2.4, 0.6],
  /** Yarns over and under each other, some thicker than others. */
  weave: [0.256, 0.256],
  /** The broad soft creases of something filled, or laid over a bed. */
  folds: [1.7, 1.7],
  /** Tufts of a carpet, which lean here and there another way. */
  pile: [0.7, 0.7],
  /** Honed stone is flat, and only its shine varies. */
  stone: [1.3, 1.3],
  /** Paint from a roller. */
  plaster: [0.64, 0.64],
  /** Metal brushed along its length. */
  brushed: [0.5, 0.12],
} as const satisfies Record<string, readonly [number, number]>;
export type Relief = keyof typeof RELIEF_M;
/** How much light each of them leaves on average, measured on the texture. Dividing by it keeps a colour as it was chosen. */
export const RELIEF_OPEN: Readonly<Record<Relief, number>> = { wood: 0.972, weave: 0.873, folds: 0.937, pile: 0.863, stone: 0.958, plaster: 0.993, brushed: 0.983 };
export const RELIEFS = Object.keys(RELIEF_M) as Relief[];

/** How one material feels: its pattern, how deep that is, how much finer than usual, and how much it creases. */
export interface Feel { readonly relief: Relief; readonly deep: number; readonly fine?: number; readonly folds?: number; /** Laid flat on each side of a thing, like cloth or paint, instead of cut from a plank. */ readonly laid?: boolean }
/** For the shaders: the layer, the depth, the creases and the average light, then how often the pattern repeats in a metre, and whether it is laid. */
export function feelUniforms({ relief, deep, fine = 1, folds = 0, laid = false }: Feel): readonly [Vector4, Vector3] {
  const [wide, high] = RELIEF_M[relief];
  return [new Vector4(RELIEFS.indexOf(relief), deep, folds, RELIEF_OPEN[relief]), new Vector3(fine / wide, fine / high, laid ? 1 : 0)];
}

const clamp = (value: number) => Math.min(1, Math.max(0, value));
/** Writes the texels of a height field in metres, which repeats at its edges. `rough` and `open` run from 0 to 1. */
export function writeRelief(into: Uint8Array, start: number, size: number, [wide, high]: readonly [number, number], height: Float32Array, rough: (i: number) => number, open: (i: number) => number) {
  const mask = size - 1, across = size / wide / 2 / STEEPEST * 127, up = size / high / 2 / STEEPEST * 127;
  for (let y = 0, i = 0; y < size; y++) {
    const above = ((y + 1) & mask) * size, below = ((y - 1) & mask) * size;
    for (let x = 0; x < size; x++, i++) {
      const u = ((height[y * size + ((x + 1) & mask)] as number) - (height[y * size + ((x - 1) & mask)] as number)) * across, v = ((height[above + x] as number) - (height[below + x] as number)) * up, at = start + i * 4;
      into[at] = 128.5 + Math.max(-127, Math.min(127, u));
      into[at + 1] = 128.5 + Math.max(-127, Math.min(127, v));
      into[at + 2] = clamp(rough(i)) * 255;
      into[at + 3] = clamp(open(i)) * 255;
    }
  }
}

const noise = (size: number, seed: number, bumps: readonly (readonly [cells: number, weight: number, up?: number])[]) => {
  const sum = new Float32Array(size * size);
  for (const [cells, weight, up] of bumps) addNoise(sum, size, cells, seed + cells, weight, up);
  return sum;
};

type Draw = (size: number) => { readonly height: Float32Array; readonly rough: (i: number) => number; readonly open: (i: number) => number };
const DRAW: Readonly<Record<Relief, Draw>> = {
  wood: size => {
    // Long thin pores, in bands where the tree grew fast.
    const pores = noise(size, 11, [[7, 0.35, 230], [13, 0.65, 256]]), bands = noise(size, 12, [[3, 0.6, 9], [5, 0.4, 31]]), height = new Float32Array(size * size);
    for (let i = 0; i < height.length; i++) height[i] = -0.00022 * clamp(((pores[i] as number) - 0.56) * 4) * (0.35 + (bands[i] as number)) + 0.00025 * (bands[i] as number);
    return { height, rough: i => 0.36 + 0.34 * (bands[i] as number) + 0.3 * clamp(((pores[i] as number) - 0.56) * 4), open: i => 1 - 0.22 * clamp(((pores[i] as number) - 0.56) * 4) * (0.35 + (bands[i] as number)) };
  },
  weave: size => {
    const yarns = 64, each = size / yarns, height = new Float32Array(size * size), tone = new Float32Array(size * size);
    // A yarn is thicker in some places than in others, along its length.
    const slubs = [noise(size, 21, [[6, 0.6, 64], [17, 0.4, 64]]), noise(size, 22, [[64, 0.6, 6], [64, 0.4, 17]])] as const;
    for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i++) {
      const column = Math.floor(x / each), row = Math.floor(y / each), s = (x + 0.5) / each - column - 0.5, t = (y + 0.5) / each - row - 0.5;
      const over = (column + row) % 2 === 0, [along, side] = over ? [s, t] : [t, s], slub = (over ? slubs[0] : slubs[1])[i] as number;
      const round = Math.sqrt(Math.max(0, 1 - side * side * 3.4)) * Math.cos(along * Math.PI * 0.92);
      height[i] = 0.00062 * round * (0.55 + 0.9 * slub);
      tone[i] = 0.7 + 0.3 * round + 0.34 * (slub - 0.5);
    }
    return { height, rough: () => 0.5, open: i => tone[i] as number };
  },
  folds: size => {
    const soft = noise(size, 31, [[3, 0.55], [7, 0.3], [13, 0.15]]), crease = noise(size, 32, [[4, 0.6], [9, 0.4]]), height = new Float32Array(size * size);
    for (let i = 0; i < height.length; i++) { const ridge = 1 - Math.abs((crease[i] as number) - 0.5) * 2; height[i] = 0.026 * (soft[i] as number) + 0.011 * ridge ** 5; }
    return { height, rough: () => 0.5, open: i => 0.9 + 0.2 * ((soft[i] as number) - 0.25) };
  },
  pile: size => {
    const tufts = noise(size, 41, [[128, 0.6], [71, 0.4]]), lean = noise(size, 42, [[4, 0.6], [9, 0.4]]), height = new Float32Array(size * size);
    for (let i = 0; i < height.length; i++) height[i] = 0.0019 * (tufts[i] as number);
    return { height, rough: () => 0.5, open: i => 0.56 + 0.62 * (tufts[i] as number) + 0.2 * ((lean[i] as number) - 0.5) };
  },
  stone: size => {
    const cloud = noise(size, 51, [[5, 0.5], [13, 0.3], [41, 0.2]]), grit = noise(size, 52, [[190, 1]]), height = new Float32Array(size * size);
    for (let i = 0; i < height.length; i++) height[i] = 0.0011 * (cloud[i] as number);
    return { height, rough: i => 0.1 + 0.8 * (cloud[i] as number), open: i => 0.9 + 0.13 * (grit[i] as number) * (0.4 + (cloud[i] as number)) };
  },
  plaster: size => {
    const peel = noise(size, 61, [[83, 0.55], [47, 0.3], [6, 0.15]]), height = new Float32Array(size * size);
    for (let i = 0; i < height.length; i++) height[i] = 0.00058 * (peel[i] as number);
    return { height, rough: () => 0.5, open: i => 0.985 + 0.02 * (peel[i] as number) };
  },
  brushed: size => {
    const lines = noise(size, 71, [[3, 0.5, 256], [9, 0.5, 171]]), height = new Float32Array(size * size);
    for (let i = 0; i < height.length; i++) height[i] = 0.00003 * (lines[i] as number);
    return { height, rough: i => 0.2 + 0.6 * (lines[i] as number), open: i => 0.95 + 0.07 * (lines[i] as number) };
  },
};

const repeating = <T extends Texture>(texture: T): T => {
  texture.colorSpace = NoColorSpace;
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
};

/** A texture that is level at first, and the work that gives it its shape. */
export interface Unfinished<T extends Texture = Texture> { readonly texture: T; readonly jobs: readonly (() => void)[] }
/** Texels that change nothing. */
const level = (bytes: number) => new Uint8Array(new Uint32Array(bytes / 4).fill(0xff808080).buffer);

/** All patterns in one texture with a layer for each, in the order of `RELIEFS`, so that furniture of any finish is still drawn in one call. */
export function reliefTexture(): Unfinished<DataArrayTexture> {
  const size = RELIEF_SIZE, layer = size * size * 4, texels = level(layer * RELIEFS.length), texture = repeating(new DataArrayTexture(texels, size, size, RELIEFS.length));
  return {
    texture,
    jobs: RELIEFS.map((name, i) => () => {
      const { height, rough, open } = DRAW[name](size);
      writeRelief(texels, i * layer, size, RELIEF_M[name], height, rough, open);
      texture.addLayerUpdate(i);
      texture.needsUpdate = true;
    }),
  };
}

/** The relief of one floor or wall, beside its colours. */
export function reliefOf(size: number, metres: readonly [number, number], shape?: () => ReturnType<Draw>): Unfinished {
  const texels = level(size * size * 4), texture = repeating(new DataTexture(texels, size, size));
  return {
    texture,
    jobs: shape ? [() => {
      const { height, rough, open } = shape();
      writeRelief(texels, 0, size, metres, height, rough, open);
      texture.needsUpdate = true;
    }] : [],
  };
}

const FOLDS = (1 / RELIEF_M.folds[0]).toFixed(4);
/** Reads a relief and turns a surface by it. Used from outside and from inside. */
export const reliefShader = /* glsl */`
/** Slopes along both directions of a pattern, from a texel. */
vec2 slopes(vec4 relief) { return (relief.xy * 255.0 - 128.0) / 127.0 * ${STEEPEST.toFixed(2)}; }
/** The way a surface faces once it has these slopes along its pattern \`at\`, in metres. The pattern needs no directions of its own, because the picture tells how it lies. */
vec3 bent(vec3 facing, vec3 place, vec2 at, vec2 slope) {
  vec3 dx = dFdx(place), dy = dFdy(place), a = cross(dy, facing), b = cross(facing, dx);
  float size = dot(dx, a);
  if (abs(size) < 1e-14) return facing;
  vec2 u = vec2(dFdx(at.x), dFdy(at.x)), v = vec2(dFdx(at.y), dFdy(at.y));
  return normalize(facing - ((a * u.x + b * u.y) * slope.x + (a * v.x + b * v.y) * slope.y) / size);
}
uniform mediump sampler2DArray uRelief;
/** What a pattern does at a place: which way the surface faces there, the change in roughness, and the light that it leaves. */
struct Touch { vec3 facing; float rough, open; };
/** The level is how the surface faces as a whole. The metres are where it is on its plank, and own are the joints it has besides. */
Touch touch(vec4 feel, vec3 fine, vec2 metres, vec3 place, vec3 level, vec4 own) {
  bool laid = fine.z > 0.5;
  vec3 across = vec3(1.0, 0.0, 0.0), up = vec3(0.0, 1.0, 0.0), side = abs(level);
  if (laid) {
    // Coordinates that ran around a cushion would bunch up on its corners.
    if (side.y > max(side.x, side.z)) up = vec3(0.0, 0.0, 1.0); else if (side.x > side.z) across = vec3(0.0, 0.0, 1.0);
    metres = vec2(dot(place, across), dot(place, up));
  }
  vec4 relief = texture(uRelief, vec3(metres * fine.xy, feel.x));
  vec2 slope = slopes(relief) * feel.y + slopes(own);
  float open = mix(1.0, relief.w / feel.w, min(feel.y, 1.0)) * own.w;
  if (feel.z > 0.0) {
    vec4 folds = texture(uRelief, vec3(metres * ${FOLDS}, ${RELIEFS.indexOf("folds")}.0));
    slope += slopes(folds) * feel.z;
    open *= mix(1.0, folds.w / ${RELIEF_OPEN.folds.toFixed(3)}, min(feel.z, 1.0));
  }
  return Touch(laid ? normalize(level - across * slope.x - up * slope.y) : bent(level, place, metres, slope), (relief.z - 0.5) * feel.y + own.z - 0.5, open);
}
/** No joints. */
const vec4 WHOLE = vec4(128.0 / 255.0, 128.0 / 255.0, 0.5, 1.0);
`;
