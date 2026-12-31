import type { Vector3, Vector4 } from "three";
import { furnitureForm } from "../../packages/plan/furniture.ts";
import type { Item } from "../../packages/plan/model.ts";
import { bulbsIn } from "./lamps.ts";
import { BULB, type Enclosure, type Gap, LAMPS, type Lit, PANES, type RoomLight } from "./roomlight.ts";

/** How many lamps have a glow in the air around them, the nearest ones first. */
export const GLOWS = 6;
/** Where the lamps of a room begin in its row of the table, with four texels each. */
export const LAMPS_AT = 4 + 2 * PANES;
/** Texels in a row of the table in the evening. */
export const LAMP_ROW = LAMPS_AT + 4 * LAMPS;
/** Light that a lamp has to send through an opening before the next room draws it, next to one of power 1 at a metre. */
const FAINT = 0.03;
/** The most lamps of other rooms that shine into one. */
const BORROWED = 3;

/** An item where it stands in the home. */
export interface Standing {
  readonly item: Item;
  readonly object: { readonly position: { readonly x: number; readonly y: number; readonly z: number }; readonly rotation: { readonly y: number } };
}

const NONE: ReadonlySet<string> = new Set();
/** Every light in the home, in metres, but for the lamps that are `off`. */
export function lightsOf(items: readonly Standing[], off = NONE): Lit[] {
  return items.flatMap(({ item, object: { position, rotation } }) => {
    if (off.has(item.id)) return [];
    const { kind, footprint: [, , w, d] } = furnitureForm(item), cos = Math.cos(rotation.y), sin = Math.sin(rotation.y);
    return bulbsIn(kind, w, d).map(({ x, y, z, power, spread, radius }) => ({
      x: position.x + (x * cos + z * sin) / 1000, y: position.y + y / 1000, z: position.z + (z * cos - x * sin) / 1000, power, spread, radius: radius / 1000,
    }));
  });
}

/** A lamp as one room sees it, and the opening it shines through when it is in the next room. */
export interface Seen { readonly lamp: Lit; readonly gap?: Gap | undefined }

/** The lamps that shine into each room: its own, then the strongest ones that reach in through an opening. */
export function lampsSeen(rooms: readonly Enclosure[], lights: readonly RoomLight[]): Seen[][] {
  return rooms.map(({ gaps }, i) => {
    const own: Seen[] = (lights[i]?.lamps ?? []).map(lamp => ({ lamp }));
    const borrowed = gaps.flatMap(gap => gap.beyond === undefined ? [] : (lights[gap.beyond]?.lamps ?? []).map(lamp => {
      const [beside, away] = gap.along ? [lamp.x, lamp.z] : [lamp.z, lamp.x], side = Math.max(gap.lo - beside, 0, beside - gap.hi), far = (away - gap.at) * -gap.into;
      return { lamp, gap, strong: far > 0 ? lamp.power * far / (far * far + side * side + 0.3) ** 1.5 : 0 };
    })).filter(({ strong }) => strong > FAINT).sort((a, b) => b.strong - a.strong);
    return [...own, ...borrowed.slice(0, BORROWED)].slice(0, LAMPS);
  });
}

/** Writes the lamps of a room into its row of the table. */
export function writeLamps(table: Float32Array, row: number, lamps: readonly Seen[], { bent }: RoomLight, floor: number) {
  table.set([lamps.length, bent ? 1 : 0], row + 3 * 4);
  table.set(lamps.flatMap(({ lamp: { x, y, z, radius, power, spread }, gap }) => [
    x, y + floor, z, radius, ...spread.map(share => share * power), gap ? 1 : 0,
    ...gap ? [gap.along ? 1 : 0, gap.at, gap.lo, gap.hi, floor + gap.sill, floor + gap.head, 0, 0] : [0, 0, 0, 0, 0, 0, 0, 0],
  ]), row + LAMPS_AT * 4);
}

/** Puts the lamps nearest to the visitor where the shaders look for their glow. Returns how many there are. */
export function glowing(rooms: readonly RoomLight[], floor: number, eye: Vector3, into: Vector4[]): number {
  const all = rooms.flatMap(({ lamps = [] }, room) => lamps.map(lamp => ({ lamp, room: room + 1, away: (lamp.x - eye.x) ** 2 + (lamp.z - eye.z) ** 2 }))).sort((a, b) => a.away - b.away).slice(0, GLOWS);
  all.forEach(({ lamp: { x, y, z, power, radius }, room }, i) => {
    into[2 * i]?.set(x, y + floor, z, room);
    into[2 * i + 1]?.set(Math.sqrt(power), radius, 0, 0);
  });
  return all.length;
}

/** Expects `uTable`, `uRooms`, `uPlan`, `uClutter` with its place, `roomAt` and `noise`. */
export const lampShader = /* glsl */`
const vec3 LAMPLIGHT = vec3(${BULB.map(value => value.toFixed(3)).join(", ")});
uniform vec4 uGlows[${2 * GLOWS}];
uniform int uGlowCount;

/** How much of a lamp gets past the furniture. It counts what stands around a few places on the way. */
float past(vec3 place, vec3 way, float far) {
  vec3 from = (place + way * 0.24 - uClutterLow).xzy * uClutterSize, each = way.xzy * uClutterSize * max(0.0, far - 0.7) * 0.36;
  float taken = textureLod(uClutter, from, 0.6).r + textureLod(uClutter, from + each, 1.0).r + textureLod(uClutter, from + each * 2.0, 1.2).r;
  return exp(-3.2 * max(0.0, taken - 0.03));
}
/** Whether a room with corners that point inwards has a wall between a place and a lamp. */
float around(int room, vec3 place, vec3 way, float far) {
  float clear = 0.0, start = noise() + 0.5;
  for (int i = 0; i < 6; i++) clear += roomAt(place + way * far * (float(i) + start) / 6.4, vec3(0.0)) == room ? 1.0 : 0.0;
  return smoothstep(4.0, 6.0, clear);
}

/** The part of a lamp in the next room that is seen through the opening between. */
float through(vec4 pane, vec2 tall, vec3 place, vec3 lamp, float radius) {
  vec2 from = mix(place.xz, place.zx, pane.x), to = mix(lamp.xz, lamp.zx, pane.x);
  float part = (pane.y - from.x) / (abs(to.x - from.x) < 1e-4 ? 1e-4 : to.x - from.x);
  // The edge of an opening is softer further behind it.
  float soft = 0.015 + radius * clamp(part, 0.0, 0.8) + 0.02 * part;
  vec2 hit = mix(vec2(from.y, place.y), vec2(to.y, lamp.y), part);
  vec2 share = smoothstep(-soft, soft, min(hit - vec2(pane.z, tall.x), vec2(pane.w, tall.y) - hit));
  return share.x * share.y * step(0.0, part) * step(part, 1.0);
}

/** What the lamps of a room give to a place, and what a surface there mirrors of them. */
struct Lamps { float light, shine; };
Lamps lampsAt(int room, vec3 place, vec3 level, vec3 facing, float gloss) {
  Lamps all = Lamps(0.0, 0.0);
  vec4 about = texelFetch(uTable, ivec2(3, room - 1), 0);
  vec3 mirrored = reflect(normalize(place - cameraPosition), facing);
  for (int i = 0; i < int(about.x); i++) {
    vec4 lamp = texelFetch(uTable, ivec2(${LAMPS_AT} + 4 * i, room - 1), 0), power = texelFetch(uTable, ivec2(${LAMPS_AT + 1} + 4 * i, room - 1), 0);
    vec3 way = lamp.xyz - place;
    float far = length(way), wide = far * far + lamp.w * lamp.w;
    way /= far;
    // A lamp is as wide as its shade, so a surface sees a part of it for a little longer.
    float soft = lamp.w / sqrt(wide), turned = clamp((dot(facing, way) + soft * 0.5) / (1.0 + soft * 0.5), 0.0, 1.0) * smoothstep(-soft - 0.02, soft + 0.02, dot(level, way) + soft * 0.5);
    float up = way.y * way.y, strong = (way.y > 0.0 ? mix(power.y, power.x, up) : mix(power.y, power.z, up)) / wide;
    if (strong * turned < 0.004) continue;
    float arrives = 1.0;
    if (power.w > 0.5) {
      arrives = through(texelFetch(uTable, ivec2(${LAMPS_AT + 2} + 4 * i, room - 1), 0), texelFetch(uTable, ivec2(${LAMPS_AT + 3} + 4 * i, room - 1), 0).xy, place, lamp.xyz, lamp.w);
      if (arrives < 0.004) continue;
    }
    // Shade in light that hardly shows would not be seen either.
    if (strong * turned > 0.02) arrives *= past(place + level * 0.1, way, far);
    if (power.w < 0.5 && about.y > 0.5) arrives *= around(room, place, way, far);
    all.light += strong * turned * arrives;
    if (gloss > 0.01) {
      // The lamp in the mirror, with an edge that is softer on a rougher surface.
      float blur = mix(0.3, 0.012, gloss), size = 0.5 * lamp.w / far, off = length(cross(mirrored, way));
      if (dot(mirrored, way) > 0.0) all.shine += arrives * 3.4 * size * size / (size * size + blur * blur) * (1.0 - smoothstep(max(0.0, size - blur), size + blur * 2.0, off));
    }
  }
  return all;
}

/** Lamps light the air around them a little, which shows as a soft glow. Each surface adds what lies on the way to it. */
float lampsInAir(vec3 from, vec3 to) {
  vec3 way = to - from;
  float far = length(way), sum = 0.0;
  way /= far;
  for (int i = 0; i < uGlowCount; i++) {
    vec4 lamp = uGlows[2 * i], more = uGlows[2 * i + 1];
    vec3 at = lamp.xyz - from;
    float along = dot(at, way);
    if (along < 0.05) continue;
    vec3 nearest = from + way * along;
    float off = sqrt(max(0.0, dot(at, at) - along * along) + more.y * more.y);
    if (off > 1.6 || roomAt(nearest, vec3(0.0)) != int(lamp.w + 0.5)) continue;
    // All light on the way, less what is left at the edge of the glow, so that it ends softly.
    float glow = (atan((far - along) / off) + atan(along / off)) / off - 1.9;
    sum += more.x * max(0.0, glow) * smoothstep(-0.12, 0.12, far - along) * smoothstep(0.0, 1.2, along);
  }
  // Many lamps in a row must not turn the room into fog.
  return 0.095 * (1.0 - exp(-0.13 * sum));
}`;
