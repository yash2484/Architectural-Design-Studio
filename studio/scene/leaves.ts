import { Color, DataTexture, DoubleSide, LinearFilter, LinearMipmapLinearFilter, MeshStandardMaterial, RepeatWrapping } from "three";
import { PALETTE } from "./finishes.ts";

/** Stable pseudo-random value in [0, 1). */
export const chance = (a: number, b = 0) => {
  let h = Math.imul(a + 11, 0x27d4eb2d) ^ Math.imul(b + 3, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return ((h ^ (h >>> 13)) >>> 0) / 2 ** 32;
};

const { abs, max, min, PI, sin, sqrt } = Math;
// The edge of a leaf is stored as a slope and made sharp for each pixel, so a small texture is enough also from near by.
const WIDE = 512, HIGH = 256, LEVELS = 6;
/** Texels kept free around a leaf, so that no neighbour shows through its edge in the smaller levels. */
const FREE = 4;

/** A part of the texture, in texels. One leaf fills it, with its tip at the top. */
interface Place { readonly x: number; readonly y: number; readonly w: number; readonly h: number }
/**
 * How a leaf grows. Lengths are shares of its length, and across it counts from the midrib. `half` is how wide it is
 * on one side of the midrib at a height. `from` is where its stalk ends, which is above the lobes of a heart.
 */
interface Kind extends Place {
  readonly from: number;
  readonly half: (at: number) => number;
  /** Veins on one side leave the midrib this far apart, at a slope that goes from `low` at the stalk to `low + turn` at the tip. */
  readonly step: number; readonly low: number; readonly turn: number;
  readonly split?: boolean; readonly stalk?: number;
}
/** A heart that is widest near the stalk. */
const heart = (at: number) => 0.47 * max(0, sin(PI * at ** 0.62)) ** 0.75;
/** A narrow blade on a stalk that takes a fifth of its length. */
const lance = (at: number) => at < 0.2 ? 0 : 0.205 * max(0, sin(PI * ((at - 0.2) / 0.8) ** 0.78)) ** 1.25;
/** The big leaf of a Monstera with its slits, a young one that is still whole, and a pointed one with its stalk. */
export const LEAVES = {
  split: { x: 0, y: 0, w: 256, h: 256, from: 0.17, half: heart, step: 0.104, low: -0.85, turn: 2.5, split: true },
  young: { x: 384, y: 0, w: 128, h: 128, from: 0.17, half: heart, step: 0.09, low: -0.85, turn: 2.5 },
  pointed: { x: 256, y: 0, w: 128, h: 256, from: 0.2, half: lance, step: 0.062, low: 0.8, turn: 0.5, stalk: 0.01 },
} as const satisfies Record<string, Kind>;
export type Leaf = keyof typeof LEAVES;
/** Plain green for stalks. */
const STALK: Place = { x: 384, y: 128, w: 128, h: 128 };

/** Where a point of a leaf is in the texture. `across` goes from -1 to 1 over the width of a card that is `half` wide on each side. */
export function leafAt(leaf: Leaf, across: number, along: number): readonly [u: number, v: number] {
  const { x, y, w, h } = LEAVES[leaf];
  return [(x + w / 2 + across * (h - 2 * FREE)) / WIDE, (y + FREE + along * (h - 2 * FREE)) / HIGH];
}
export const stalkAt = (along: number): readonly [u: number, v: number] => [(STALK.x + STALK.w / 2) / WIDE, (STALK.y + STALK.h * (0.1 + 0.8 * along)) / HIGH];
/** How far a card reaches on each side of the midrib at each of its rows. Everything it holds beside the leaf costs time, so its straight edges lie as close to the outline as they can. */
export function cardOf(leaf: Leaf, rows: readonly number[]): readonly number[] {
  const { half, stalk = 0 }: Kind = LEAVES[leaf], reach = rows.map(along => max(half(along), along < 0.25 ? stalk : 0));
  // Wherever the outline sticks out, both ends of the edge move out, the nearer one more.
  for (let round = 0; round < 40; round++) for (let i = 1; i < rows.length; i++) for (let k = 0; k <= 16; k++) {
    const from = rows[i - 1] as number, t = k / 16, along = from + ((rows[i] as number) - from) * t, a = reach[i - 1] as number, b = reach[i] as number;
    const out = max(half(along), along < 0.25 ? stalk : 0) - a * (1 - t) - b * t;
    if (out > 0) { reach[i - 1] = a + out * (1 - t); reach[i] = b + out * t; }
  }
  return reach.map(value => value + 0.012);
}

/**
 * Draws one leaf into `texels`. Red is the tone between the deep and the pale green, green and blue are how steep the
 * leaf is across and along, and alpha is the share of a texel that the leaf covers.
 */
function draw(texels: Uint8Array, kind: Kind, seed: number) {
  const { x: left, y: low, w, h, half, from, step, low: slope, turn, split = false, stalk = 0 } = kind, size = h - 2 * FREE, bend = 0.45;
  // A line thinner than this would come and go from texel to texel.
  const fine = 1.5 / size;
  const height = new Float32Array(w * h);
  // How deep the slit between two veins goes and whether there is a hole, by the number of the gap and the side it is on.
  const gaps = Array.from({ length: 80 }, (_, i) => {
    const luck = chance(i, seed), index = i >> 1;
    return { deep: split && index > 0 && index < 7 && luck > 0.08 ? 0.24 + 0.32 * chance(i, seed + 1) : 9, hole: split && index > 0 && index < 6 && chance(i, seed + 2) > 0.45 };
  });
  for (let row = 0; row < h; row++) {
    const y = (row + 0.5 - FREE) / size, reach = y > 0 && y < 1 ? half(y) : 0, edge = max(reach, stalk && y > -0.004 && y < 0.25 ? stalk : 0);
    if (!edge) continue;
    // How far the outline is away counts at a right angle to it.
    const lean = (half(min(1, y + 0.004)) - half(max(0, y - 0.004))) / 0.008, upright = 1 / sqrt(1 + lean * lean), across = Math.ceil((edge + 0.01) * size);
    const rib = max(fine, 0.0025 + 0.009 * (1 - y)), near = max(0, 1 - abs(y - from) / 0.2);
    for (let column = max(0, w / 2 - across); column < min(w, w / 2 + across); column++) {
      const x = (column + 0.5 - w / 2) / size, ax = abs(x), side = x < 0 ? 0 : 1;
      // The place on the midrib where the vein through this point starts.
      const start = (y - from - slope * ax - bend * ax * ax) / (1 + turn * ax), j = start / step + (side ? 0.62 : 0.2), gap = Math.round(j), off = abs(j - gap);
      const steep = slope + turn * start + 2 * bend * ax, apart = off * step * (1 + turn * ax) / sqrt(1 + steep * steep), out = reach ? ax / reach : 2;
      // How far the nearest vein is, from 0 to a half, and what grows in the gap behind it.
      const vein = 0.5 - off, { deep, hole } = gaps[max(0, gap) * 2 + side] as (typeof gaps)[number];
      let inside = (reach * (deep < 1 ? 1 - 0.72 * vein * vein * vein : 1) - ax) * upright;
      if (stalk && y < 0.25) inside = max(inside, stalk - ax);
      if (y < from && !stalk) inside = min(inside, (ax - (from - y) * 0.4 + 0.004) * 0.92);
      if (deep < 1) {
        const into = out - deep;
        inside = min(inside, into < 0 ? sqrt(apart * apart + into * reach * into * reach) : apart - (0.006 + 0.021 * into / (1 - deep)) * min(1, sqrt(into * 9)));
      }
      if (hole) {
        const u = (out - 0.2) * reach / 0.036, v = apart / 0.0105;
        inside = min(inside, (sqrt(u * u + v * v) - 1) * 0.0105);
      }
      const cover = 0.5 + inside * size / 3;
      if (cover <= 0) continue;
      const line = max(0, 1 - ax / rib), thread = start > -0.02 && y > from * 0.3 ? max(0, 1 - vein * step * 1.4 / max(fine, 0.0035 + 0.004 * max(0, 1 - out))) * (1 - 0.5 * out) : 0;
      const at = ((low + row) * WIDE + left + column) * 4;
      height[row * w + column] = (split ? 0.013 : 0.007) * sqrt(max(0, 4 * vein * (1 - vein))) * ax / (ax + 0.05) - 0.002 * thread - 0.007 * line;
      const tone = 0.36 + 0.4 * vein * vein - 0.12 * near * max(0, 1 - ax * 7) + 0.08 * out * out + 0.1 * sin(start * 23 + side) * out + max(line * 0.55, thread * 0.32);
      texels[at] = 255 * min(1, max(0, tone));
      texels[at + 3] = 255 * min(1, cover);
    }
  }
  // The slopes of the surface, which light needs. A texel beside the leaf is level.
  for (let row = 1; row < h - 1; row++) for (let column = 1; column < w - 1; column++) {
    const i = row * w + column, at = ((low + row) * WIDE + left + column) * 4;
    if (!texels[at + 3]) continue;
    texels[at + 1] = 128 + 127 * max(-1, min(1, ((height[i + 1] as number) - (height[i - 1] as number)) * size / 2));
    texels[at + 2] = 128 + 127 * max(-1, min(1, ((height[i + w] as number) - (height[i - w] as number)) * size / 2));
  }
}

/** The least alpha of the texels that show, when as many of them should show as `share` tells. */
function least(texels: Uint8Array, wide: number, { x, y, w, h }: Place, share: number) {
  const counts = new Uint32Array(256);
  for (let row = y; row < y + h; row++) for (let i = (row * wide + x) * 4 + 3, end = i + w * 4; i < end; i += 4) { const alpha = texels[i] as number; counts[alpha] = (counts[alpha] as number) + 1; }
  let left = share * w * h, alpha = 255;
  for (; alpha > 1; alpha--) {
    const more = counts[alpha] as number;
    // Whichever comes closer, with these texels or without them.
    if (more >= left) return more - left < left ? alpha : alpha + 1;
    left -= more;
  }
  return alpha;
}

/**
 * The texture of all leaves. Averaged alpha falls below the limit at narrow places, so leaves would get thinner and
 * vanish with distance. Each smaller level gets its alpha raised until as much of every leaf shows as in the largest.
 */
export function leafTexture() {
  const texels = new Uint8Array(WIDE * HIGH * 4), whole = new Uint32Array(texels.buffer);
  // Beside a leaf the tone stays green, so its edge never turns dark.
  whole.fill((128 << 16 | 128 << 8 | 105) >>> 0);
  const kinds: readonly Kind[] = Object.values(LEAVES);
  kinds.forEach((kind, i) => { draw(texels, kind, i * 10 + 5); });
  for (let row = STALK.y; row < STALK.y + STALK.h; row++) whole.fill((255 << 24 | 128 << 16 | 128 << 8 | 120) >>> 0, row * WIDE + STALK.x, row * WIDE + STALK.x + STALK.w);
  const levels = [{ data: texels, width: WIDE, height: HIGH }], shares = kinds.map(({ x, y, w, h }) => {
    let shown = 0;
    for (let row = y; row < y + h; row++) for (let i = (row * WIDE + x) * 4 + 3, end = i + w * 4; i < end; i += 4) if ((texels[i] as number) > 127) shown++;
    return shown / w / h;
  });
  let averaged = whole;
  const HALF = 0xff00ff;
  for (let level = 1; level < LEVELS; level++) {
    const width = WIDE >> level, height = HIGH >> level, across = width * 2, next = new Uint32Array(width * height);
    for (let row = 0, to = 0; row < height; row++) for (let i = row * 2 * across, end = i + across; i < end; i += 2, to++) {
      // Two of the four bytes at a time, with room for their sum between them.
      const a = averaged[i] as number, b = averaged[i + 1] as number, c = averaged[i + across] as number, d = averaged[i + across + 1] as number;
      next[to] = ((a & HALF) + (b & HALF) + (c & HALF) + (d & HALF) + 0x20002) >>> 2 & HALF | (((a >>> 8 & HALF) + (b >>> 8 & HALF) + (c >>> 8 & HALF) + (d >>> 8 & HALF) + 0x20002) >>> 2 & HALF) << 8;
    }
    averaged = next;
    const data = new Uint8Array(next.slice().buffer);
    kinds.forEach(({ x, y, w, h }, i) => {
      const place = { x: x >> level, y: y >> level, w: w >> level, h: h >> level }, more = 128 / least(data, width, place, shares[i] as number);
      for (let row = place.y; row < place.y + place.h; row++) for (let at = (row * width + place.x) * 4 + 3, end = at + place.w * 4; at < end; at += 4) data[at] = min(255, (data[at] as number) * more);
    });
    levels.push({ data, width, height });
  }
  const texture = new DataTexture(texels, WIDE, HIGH);
  texture.name = "leaves";
  texture.mipmaps = levels;
  texture.generateMipmaps = false;
  // Whole numbers added to a place tell which leaf it is, so the texture repeats.
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

/** How a leaf looks, for both ways of drawing. Its UVs hold two whole numbers from 0 to 3: how light its green is, and how deep in the plant it is. */
export const LOOK = 4;
const green = (color: number, times: number) => new Color(color).multiplyScalar(times);
export const leafColours = () => ({
  uDeep: { value: [new Color(0x3e6039), green(PALETTE.warning.color, 0.8)] }, uPale: { value: [new Color(0xa0b685), green(PALETTE.warning.color, 1.9)] },
});
/** For the vertices. Expects `finish` as a number and gives the two greens of this leaf and how much light reaches it. */
export const leafVertex = (warning: number) => /* glsl */`
attribute float finish;
uniform vec3 uDeep[2], uPale[2];
flat varying vec3 vDeep, vPale;
/** How much light gets this deep into the plant, and how much of it a leaf lets through. */
flat varying vec2 vLit;
void leafOf(vec2 at) {
  vec2 number = floor(at);
  int look = int(finish) == ${warning} ? 1 : 0;
  // The lightest leaves are the young ones, which are more yellow as well.
  vec3 light = look == 1 ? vec3(0.9 + 0.07 * number.x) : mix(vec3(0.82, 0.88, 0.92), vec3(1.18, 1.14, 1.0), number.x / 3.0);
  vDeep = uDeep[look] * light;
  vPale = uPale[look] * light;
  vLit = vec2(1.0 - 0.13 * number.y, look == 1 ? 0.0 : 1.0);
}`;
export const leafFragment = /* glsl */`
flat varying vec3 vDeep, vPale;
flat varying vec2 vLit;
/** The share of a pixel that the leaf covers, with an edge one pixel wide at any distance. */
float leafCover(float alpha) { return clamp((alpha - 0.5) / max(fwidth(alpha), 0.001) + 0.5, 0.0, 1.0); }
/** The colour of a leaf. The underside is paler and duller. */
vec3 leafColour(float tone, bool front) {
  vec3 color = mix(vDeep, vPale, tone);
  return front ? color : mix(color, vec3(dot(color, vec3(0.3, 0.6, 0.1))), 0.25) * 1.25;
}
/** What light turns into on its way through a leaf. */
vec3 leafThrough(float tone) { return mix(vDeep, vPale, 0.25 + 0.5 * tone) * vec3(1.0, 1.0, 0.5) * vLit.y; }
/** The way a leaf faces, with the veins and folds that \`slope\` holds. \`normal\` is that of its upper side. The result is on the side one sees. */
vec3 leafFacing(vec3 normal, vec3 place, vec2 at, vec2 slope, bool front) {
  vec3 px = dFdx(place), py = dFdy(place), across = cross(py, normal), along = cross(normal, px);
  vec2 ux = dFdx(at), uy = dFdy(at);
  vec3 u = across * ux.x + along * uy.x, v = across * ux.y + along * uy.y;
  float size = max(dot(u, u), dot(v, v)), side = front ? 1.0 : -1.0;
  return size == 0.0 ? normal * side : normalize(normal * side - (u * slope.x + v * slope.y) * inversesqrt(size));
}`;

/** Leaves seen from outside, all in one call. Shadows are cut out along the same edge, which three.js does for a `map` with an \`alphaTest\`. */
export function leafMaterial(warning: number) {
  const map = leafTexture(), material = new MeshStandardMaterial({ name: "leaves", map, alphaTest: 0.5, alphaToCoverage: true, side: DoubleSide, roughness: 0.5 });
  material.addEventListener("dispose", () => map.dispose());
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, leafColours());
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${leafVertex(warning)}`)
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nleafOf(uv);");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${leafFragment}`)
      .replace("#include <map_fragment>", `vec4 leaf = texture2D(map, vMapUv);
        diffuseColor = vec4(leafColour(leaf.r, gl_FrontFacing), leafCover(leaf.a));`)
      .replace("#include <alphatest_fragment>", "if (diffuseColor.a <= 0.0) discard;")
      .replace("#include <normal_fragment_maps>", "normal = leafFacing(normalize(vNormal), -vViewPosition, vMapUv, leaf.gb * 2.0 - 1.004, gl_FrontFacing);")
      .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>
        #if NUM_DIR_LIGHTS > 0
          // Sun from behind shines through. \`directLight\` still holds the sun with its shadow.
          reflectedLight.directDiffuse += max(0.0, -dot(normal, directLight.direction)) * directLight.color * leafThrough(leaf.r) * RECIPROCAL_PI;
        #endif`)
      .replace("#include <aomap_fragment>", "reflectedLight.indirectDiffuse *= vLit.x;\nreflectedLight.directDiffuse *= 0.5 + 0.5 * vLit.x;");
  };
  return material;
}
