import type { Box, Point } from "../../packages/plan/model.ts";
import { rectangles } from "./floors.ts";

/** Metres. An opening that a room sees, in one of its walls. */
export interface Gap {
  /** The part of the wall line it takes up, from `lo` to `hi` along X when `along`, and along Z otherwise. */
  readonly along: boolean;
  readonly lo: number;
  readonly hi: number;
  /** The wall face it is in, on the other axis, and which way the room lies from there. */
  readonly at: number;
  readonly into: 1 | -1;
  readonly sill: number;
  readonly head: number;
  /** How deep the wall is, which narrows what the sun reaches. */
  readonly deep: number;
  /** The room on the other side, or nothing where that is outside. */
  readonly beyond: number | undefined;
}
/** How many windows of a room its polished surfaces mirror, the largest ones first. */
export const PANES = 3;
/** Red, green and blue in linear light. */
export type Tint = readonly [number, number, number];
export interface Enclosure {
  /** Stays the same while the room does, whatever its shape. */
  readonly id: string;
  readonly outline: readonly Point[];
  readonly gaps: readonly Gap[];
  readonly floor: Tint;
  readonly walls: Tint;
}
/** Points from the home to the sun, length 1. */
export interface Sun { readonly x: number; readonly y: number; readonly z: number }

/** Places above each other where light is stored, from the floor to the ceiling. */
export const LEVELS = 7;
/** Values at one place for one axis: daylight and reflected light on a surface that faces up the axis, then the same down it. */
const VALUES = 4;
/** Metres between the places where light is stored, at most. */
const STEP = 0.32;
/** What the light looks like that went from surface to surface in a room, for walls of an average white. */
const PALE = 0.72;
/** Light of the sky and of the ground outside. */
const SKY = 1, YARD = 0.62;
/** Reflected light is a little warm, and the light that helps out in a room without a window more so. */
const WARM: Tint = [1.03, 1, 0.93];
/** Sun on the floor, next to the light of the sky. */
const SUNSHINE = 1.7;

/** The light in one room, at `nx` by `nz` places in the box around it and on `LEVELS` levels. */
export interface RoomLight {
  readonly low: readonly [x: number, z: number];
  readonly size: readonly [x: number, z: number];
  readonly nx: number;
  readonly nz: number;
  /** By axis (X, up, Z), level, Z and X, four values each. */
  readonly values: Float32Array;
  /** Colour of what the surfaces of the room throw back. */
  readonly tint: Tint;
  /** Whether sun can come in from outside. */
  readonly sunny: boolean;
}

/** A small flat thing that gives off light: part of a window, a door or a lit surface. */
interface Source { readonly x: number; readonly y: number; readonly z: number; readonly nx: number; readonly ny: number; readonly nz: number; readonly area: number; light: number; readonly sky?: boolean }

const { min, max, ceil, sqrt, exp, PI } = Math;
const smooth = (a: number, b: number, x: number) => { const t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** The room as numbers that do not change with its light. */
class Shape {
  readonly boxes: readonly (readonly [x: number, z: number, w: number, d: number])[];
  readonly low: readonly [number, number];
  readonly size: readonly [number, number];
  /** Its sides, each with the ends in metres. */
  readonly sides: readonly { readonly along: boolean; readonly at: number; readonly lo: number; readonly hi: number; readonly into: 1 | -1 }[];
  readonly area: number;
  readonly high: number;
  /** Everything a room can throw light back with. */
  readonly surface: number;
  /** Whether it has more than four corners, so a wall can be in the way. */
  readonly bent: boolean;

  constructor(outline: readonly Point[], high: number) {
    this.high = high;
    this.boxes = rectangles(outline).map(([x, y, w, d]: Box) => [x / 1000, y / 1000, w / 1000, d / 1000] as const);
    const xs = outline.map(({ x }) => x / 1000), zs = outline.map(({ y }) => y / 1000);
    this.low = [min(...xs), min(...zs)];
    this.size = [max(...xs) - this.low[0], max(...zs) - this.low[1]];
    // Outlines run clockwise with Y down, so the room is on the right-hand side of every edge.
    this.sides = outline.map((p, i) => {
      const q = outline[(i + 1) % outline.length] as Point, along = p.y === q.y;
      return along ? { along, at: p.y / 1000, lo: min(p.x, q.x) / 1000, hi: max(p.x, q.x) / 1000, into: q.x > p.x ? 1 : -1 } as const
        : { along, at: p.x / 1000, lo: min(p.y, q.y) / 1000, hi: max(p.y, q.y) / 1000, into: q.y > p.y ? -1 : 1 } as const;
    });
    this.area = this.boxes.reduce((sum, [, , w, d]) => sum + w * d, 0);
    this.surface = 2 * this.area + this.sides.reduce((sum, { lo, hi }) => sum + hi - lo, 0) * high;
    this.bent = outline.length > 4;
  }

  /** Whether nothing of the room's own walls is between two points. */
  sees(x: number, z: number, u: number, v: number): boolean {
    for (const { along, at, lo, hi } of this.sides) {
      const [from, to, a, b] = along ? [z, v, x, u] : [x, u, z, v];
      if ((from - at) * (to - at) >= -1e-9) continue;
      const cross = a + (b - a) * (at - from) / (to - from);
      if (cross > lo && cross < hi) return false;
    }
    return true;
  }

  /** The nearest point inside the room, a little away from its walls. */
  inward(x: number, z: number): readonly [number, number] {
    let best: readonly [number, number] = [x, z], away = Infinity;
    for (const [bx, bz, w, d] of this.boxes) {
      const gap = min(0.06, w / 4, d / 4), u = min(bx + w - gap, max(bx + gap, x)), v = min(bz + d - gap, max(bz + gap, z)), far = (u - x) ** 2 + (v - z) ** 2;
      if (far < away) [best, away] = [[u, v], far];
    }
    return best;
  }

  /** Floor, ceiling and walls in pieces of about a metre. They give off no light yet. */
  patches(): Source[] {
    const found: Source[] = [], parts = (length: number, each: number) => max(1, Math.round(length / each));
    for (const [bx, bz, w, d] of this.boxes) {
      const nx = parts(w, 1.1), nz = parts(d, 1.1), area = w * d / nx / nz;
      for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) {
        const x = bx + (i + 0.5) * w / nx, z = bz + (k + 0.5) * d / nz;
        found.push({ x, y: 0, z, nx: 0, ny: 1, nz: 0, area, light: 0 }, { x, y: this.high, z, nx: 0, ny: -1, nz: 0, area, light: 0 });
      }
    }
    for (const { along, at, lo, hi, into } of this.sides) {
      const n = parts(hi - lo, 1.3), area = (hi - lo) / n * this.high / 2;
      for (let i = 0; i < n; i++) for (const y of [this.high * 0.25, this.high * 0.75]) {
        const middle = lo + (i + 0.5) * (hi - lo) / n;
        found.push(along ? { x: middle, y, z: at, nx: 0, ny: 0, nz: into, area, light: 0 } : { x: at, y, z: middle, nx: into, ny: 0, nz: 0, area, light: 0 });
      }
    }
    return found;
  }
}

/** An opening as sources of light, small enough to fall off naturally close to it. */
function openings(gaps: readonly Gap[], each: number, light: (beyond: number) => number): Source[] {
  return gaps.flatMap(({ along, lo, hi, at, into, sill, head, beyond }) => {
    const n = max(1, ceil((hi - lo) / each)), m = max(1, Math.round((head - sill) / each)), area = (hi - lo) * (head - sill) / n / m;
    return Array.from({ length: n * m }, (_, i): Source => {
      const middle = lo + (i % n + 0.5) * (hi - lo) / n, y = sill + (Math.floor(i / n) + 0.5) * (head - sill) / m;
      return { ...(along ? { x: middle, z: at, nx: 0, nz: into } : { x: at, z: middle, nx: into, nz: 0 }), y, ny: 0, area, light: beyond === undefined ? 1 : light(beyond), sky: beyond === undefined };
    });
  });
}

/** Whether the sun reaches a point on the floor of a room through one of these openings. */
export function sunAt(x: number, z: number, gaps: readonly Gap[], sun: Sun): boolean {
  return gaps.some(({ along, lo, hi, at, into, sill, head, deep, beyond }) => {
    const towards = along ? sun.z : sun.x;
    if (beyond !== undefined || towards * into >= -0.05) return false;
    // It has to pass both faces of the wall.
    return [at, at - into * deep].every(face => {
      const t = (face - (along ? z : x)) / towards, place = (along ? x : z) + (along ? sun.x : sun.z) * t, y = sun.y * t;
      return t > 0 && place > lo && place < hi && y > sill && y < head;
    });
  });
}

/** Sources in a row, nine numbers each: place, way they face, light times area, area over pi, and whether the sky is behind. */
const FIELDS = 9;
const inRow = (sources: readonly Source[]) => {
  const row = new Float64Array(sources.length * FIELDS);
  sources.forEach(({ x, y, z, nx, ny, nz, area, light, sky }, i) => { row.set([x, y, z, nx, ny, nz, light * area / PI, area / PI, sky ? 1 : 0], i * FIELDS); });
  return row;
};
/** Which of these sources can be seen from a place in the room. Most rooms have no corner that hides any. */
function seenFrom(row: Float64Array, x: number, z: number, shape: Shape): Float64Array {
  if (!shape.bent) return row;
  const seen: number[] = [];
  for (let i = 0; i < row.length; i += FIELDS) if (shape.sees(x, z, row[i] as number, row[i + 2] as number)) for (let k = 0; k < FIELDS; k++) seen.push(row[i + k] as number);
  return new Float64Array(seen);
}
/** The light of these sources on a surface facing each of six ways: +X, -X, up, down, +Z and -Z. */
function gather(into: Float64Array, x: number, y: number, z: number, row: Float64Array) {
  let east = 0, west = 0, up = 0, down = 0, south = 0, north = 0;
  for (let i = 0; i < row.length; i += FIELDS) {
    const dx = (row[i] as number) - x, dy = (row[i + 1] as number) - y, dz = (row[i + 2] as number) - z;
    const facing = -(dx * (row[i + 3] as number) + dy * (row[i + 4] as number) + dz * (row[i + 5] as number));
    if (facing <= 0) continue;
    const far = dx * dx + dy * dy + dz * dz + 1e-6;
    let strength = (row[i + 6] as number) * facing / ((far + (row[i + 7] as number)) * far);
    if (row[i + 8]) {
      // Sky above the horizon and ground below it.
      const t = (dy / sqrt(far) + 0.12) / 0.28;
      strength *= t <= 0 ? YARD : t >= 1 ? SKY : YARD + (SKY - YARD) * t * t * (3 - 2 * t);
    }
    if (dx > 0) east += strength * dx; else west -= strength * dx;
    if (dy > 0) up += strength * dy; else down -= strength * dy;
    if (dz > 0) south += strength * dz; else north -= strength * dz;
  }
  into[0] = east; into[1] = west; into[2] = up; into[3] = down; into[4] = south; into[5] = north;
}

/** Light that comes in from outside, for all surfaces of a room together. */
const inflow = (gaps: readonly Gap[]) => gaps.reduce((sum, { lo, hi, sill, head, beyond }) => beyond === undefined ? sum + (hi - lo) * (head - sill) * (SKY + YARD) / 2 : sum, 0);
const luminance = ([r, g, b]: Tint) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/** The average light on the surfaces of each room, once light went through the doors between them. */
export function averages(rooms: readonly Enclosure[], shapes: readonly { readonly surface: number }[]): number[] {
  const light = rooms.map(() => 0);
  for (let round = 0; round < 24; round++) rooms.forEach(({ gaps }, i) => {
    const through = gaps.reduce((sum, { lo, hi, sill, head, beyond }) => beyond === undefined ? sum : sum + (hi - lo) * (head - sill) * ((light[beyond] ?? 0) * PALE - (light[i] as number) * PALE), 0);
    light[i] = max(0, (inflow(gaps) + through) / ((shapes[i]?.surface ?? 1) * (1 - PALE)));
  });
  return light;
}

/** A room with this much daylight on average needs no help. */
const ENOUGH = 0.12;
/**
 * The eye adapts to a room, so every room ends up at nearly the same brightness, and a dark one stays a little darker.
 * What is far above that is held back, as a window would otherwise blind the wall beside it.
 */
const adapted = (average: number) => 0.92 + 0.02 * smooth(0, ENOUGH, average);
const held = (value: number) => 1.6 * (1 - exp(-value / 1.6));

/** Works out the light in one room. `average` is its own daylight and `others` that of every room. */
function lit(room: Enclosure, shape: Shape, average: number, others: readonly number[], sun: Sun): RoomLight {
  const { low, size, high } = shape, nx = max(3, ceil(size[0] / STEP) + 1), nz = max(3, ceil(size[1] / STEP) + 1);
  const own = max(average, 1e-4), gain = adapted(average) / max(own, ENOUGH), helped = 1 - smooth(0.25 * ENOUGH, ENOUGH, average);
  // A neighbour is seen as its own adapted brightness allows, not as a hole or a lamp.
  const through = (beyond: number) => min((others[beyond] ?? 0) * PALE, 1.3 * adapted(others[beyond] ?? 0) / gain);
  const near = inRow(openings(room.gaps, 0.7, through)), far = inRow(openings(room.gaps, 1.5, through));
  const patches = shape.patches(), six = new Float64Array(6), pale = (luminance(room.walls) * 0.55 + luminance(room.floor) * 0.25 + 0.2 * 0.85);
  const sunny = room.gaps.some(({ beyond, along, into }) => beyond === undefined && (along ? sun.z : sun.x) * into < -0.05);
  for (const patch of patches) {
    gather(six, patch.x + patch.nx * 0.02, patch.y + patch.ny * 0.02, patch.z + patch.nz * 0.02, seenFrom(far, patch.x + patch.nx * 0.02, patch.z + patch.nz * 0.02, shape));
    let light = patch.nx > 0 ? six[0] : patch.nx < 0 ? six[1] : patch.ny > 0 ? six[2] : patch.ny < 0 ? six[3] : patch.nz > 0 ? six[4] : six[5];
    if (patch.ny > 0 && sunny) {
      const reach = sqrt(patch.area) / 3;
      let hits = 0;
      for (const i of [-1, 0, 1]) for (const k of [-1, 0, 1]) if (sunAt(patch.x + i * reach, patch.z + k * reach, room.gaps, sun)) hits++;
      light = (light as number) + hits / 9 * SUNSHINE * 0.5;
    }
    patch.light = (light as number) * (patch.ny > 0 ? luminance(room.floor) : patch.ny < 0 ? 0.86 : luminance(room.walls));
  }
  // Light that went around more than once has no direction left.
  const bounced = patches.reduce((sum, { light, area }) => sum + light * area, 0) / shape.surface, rest = bounced * pale / (1 - min(0.85, pale));
  // A room without a window gets a soft light from above instead, as if the sky came through the ceiling.
  const lamp = helped * ENOUGH * 0.95;

  // Reflected light changes slowly, so fewer places are enough for it.
  const cx = max(2, ceil(size[0] / 1.1) + 1), cz = max(2, ceil(size[1] / 1.1) + 1), cy = 4, lamps = inRow(patches), coarse = new Float32Array(cx * cz * cy * 6);
  for (let k = 0, to = 0; k < cz; k++) for (let i = 0; i < cx; i++) {
    const [x, z] = shape.inward(low[0] + size[0] * i / (cx - 1), low[1] + size[1] * k / (cz - 1)), seen = seenFrom(lamps, x, z, shape);
    for (let j = 0; j < cy; j++, to += 6) {
      gather(six, x, 0.05 + (high - 0.1) * j / (cy - 1), z, seen);
      coarse.set(six, to);
    }
  }

  const values = new Float32Array(nx * nz * LEVELS * 3 * VALUES), block = nx * nz * LEVELS * VALUES;
  let total = 0;
  /** How open it is around a point, for each wall at a distance. */
  const shade = (away: number, deep: number) => 1 - deep * exp(-away / 0.3);
  for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) {
    const px = low[0] + size[0] * i / (nx - 1), pz = low[1] + size[1] * k / (nz - 1), [x, z] = shape.inward(px, pz);
    let west = Infinity, east = Infinity, north = Infinity, south = Infinity;
    for (const { along, at, lo, hi, into } of shape.sides) {
      const place = along ? x : z, from = along ? z : x;
      if (place < lo || place > hi || (from - at) * into < 0) continue;
      if (along) { if (into > 0) north = min(north, from - at); else south = min(south, at - from); }
      else if (into > 0) west = min(west, from - at);
      else east = min(east, at - from);
    }
    const besideX = shade(west, 0.16) * shade(east, 0.16), besideZ = shade(north, 0.16) * shade(south, 0.16);
    // Windows further away than this look like fewer, larger ones.
    const close = room.gaps.some(({ along, lo, hi, at }) => { const u = along ? x : z, v = along ? z : x; return Math.abs(v - at) < 2 && u > lo - 1.5 && u < hi + 1.5; });
    const seen = seenFrom(close ? near : far, x, z, shape), fx = (cx - 1) * i / (nx - 1), fz = (cz - 1) * k / (nz - 1), ix = min(cx - 2, Math.floor(fx)), iz = min(cz - 2, Math.floor(fz)), tx = fx - ix, tz = fz - iz;
    for (let j = 0; j < LEVELS; j++) {
      const y = high * j / (LEVELS - 1), fy = (cy - 1) * j / (LEVELS - 1), iy = min(cy - 2, Math.floor(fy)), ty = fy - iy;
      gather(six, x, min(high - 0.05, max(0.05, y)), z, seen);
      const upright = shade(y, 0.2) * shade(high - y, 0.14);
      const c0 = ((iz * cx + ix) * cy + iy) * 6, dx = cy * 6, dz = cx * dx, a = (1 - tz) * (1 - tx), b = (1 - tz) * tx, c = tz * (1 - tx), d = tz * tx;
      for (let side = 0; side < 6; side++) {
        const i0 = c0 + side, i1 = i0 + 6, lower = (coarse[i0] as number) * a + (coarse[i0 + dx] as number) * b + (coarse[i0 + dz] as number) * c + (coarse[i0 + dz + dx] as number) * d;
        const upper = (coarse[i1] as number) * a + (coarse[i1 + dx] as number) * b + (coarse[i1 + dz] as number) * c + (coarse[i1 + dz + dx] as number) * d, back = lower + (upper - lower) * ty;
        const axis = side >> 1, open = axis === 0 ? besideZ * upright : axis === 1 ? besideX * besideZ : besideX * upright;
        const above = side === 2 ? 1.25 : side === 3 ? 0.8 : 0.82 + 0.3 * y / high;
        const at = axis * block + ((j * nz + k) * nx + i) * VALUES + (side & 1) * 2, direct = six[side] as number, reflected = (back + rest + lamp * above) * open;
        values[at] = direct;
        values[at + 1] = reflected;
        total += direct + reflected;
      }
    }
  }
  // Dark walls and floors throw little back. The eye makes up for that too.
  const scale = adapted(average) / max(1e-6, total / (nx * nz * LEVELS * 6));
  for (let i = 0; i < values.length; i += 2) {
    const direct = (values[i] as number) * scale, reflected = (values[i + 1] as number) * scale, all = direct + reflected, keep = all > 0 ? held(all) / all : 0;
    values[i] = direct * keep;
    values[i + 1] = reflected * keep;
  }
  const mean = room.floor.map((value, i) => value * 0.45 + (room.walls[i] as number) * 0.55) as unknown as Tint, level = luminance(mean) || 1;
  return { low, size, nx, nz, values, sunny, tint: mean.map((value, i) => (1 + (value / level - 1) * 0.28) * (1 + ((WARM[i] as number) - 1) * (0.4 + 0.6 * helped))) as unknown as Tint };
}

interface Wanted { readonly room: Enclosure; readonly shape: Shape; readonly key: string; readonly average: number }
/** The daylight in every room. A room whose walls, openings, colours and neighbours stayed as they were keeps its light. */
export class RoomLights {
  /** By room, with everything the light was made from. */
  #known = new Map<string, { readonly key: string; readonly light: RoomLight }>();
  #shapes = new Map<string, Shape>();
  #wanted: readonly Wanted[] = [];
  #averages: readonly number[] = [];
  #sun: Sun = { x: 0, y: 1, z: 0 };

  /** Takes over a plan. `highM` is the height of the rooms. The light itself is made by `work`. */
  plan(rooms: readonly Enclosure[], highM: number, sun: Sun) {
    const shapes = new Map<string, Shape>(), made = rooms.map(({ outline }) => {
      const key = `${highM} ${outline.map(({ x, y }) => `${x},${y}`).join(" ")}`, shape = this.#shapes.get(key) ?? new Shape(outline, highM);
      shapes.set(key, shape);
      return { key, shape };
    });
    // Small changes far away are not worth new light.
    const light = averages(rooms, made.map(({ shape }) => shape)).map(value => Math.round(value * 300) / 300);
    this.#wanted = rooms.map((room, i) => {
      const { key: outline, shape } = made[i] as { key: string; shape: Shape };
      return { room, shape, average: light[i] as number, key: JSON.stringify([outline, room.gaps.map(gap => [gap, gap.beyond === undefined ? 0 : light[gap.beyond]]), room.floor, room.walls, light[i], sun]) };
    });
    this.#averages = light;
    this.#sun = sun;
    this.#shapes = shapes;
    const ids = new Set(rooms.map(({ id }) => id));
    for (const id of this.#known.keys()) if (!ids.has(id)) this.#known.delete(id);
  }

  /** Makes new light where it is missing, for about `ms` milliseconds but at least for one room. Returns whether all rooms have theirs. */
  work(ms = Infinity): boolean {
    const start = performance.now();
    for (const { room, shape, key, average } of this.#wanted) {
      if (this.#known.get(room.id)?.key === key) continue;
      if (performance.now() - start >= ms) return false;
      this.#known.set(room.id, { key, light: lit(room, shape, average, this.#averages, this.#sun) });
      // Without a limit nothing is worth measuring, and with one the next room has to fit in as well.
      if (ms < Infinity && performance.now() - start > ms / 2) return this.#wanted.every(({ room: { id }, key }) => this.#known.get(id)?.key === key);
    }
    return true;
  }

  /** The light of every room in the order of the plan. One that waits for `work` shows its earlier light, stretched to its new size, and a new room gets its own at once. */
  get rooms(): readonly RoomLight[] {
    return this.#wanted.map(({ room, shape, key, average }) => {
      const found = this.#known.get(room.id);
      if (found?.key === key) return found.light;
      if (found) return { ...found.light, low: shape.low, size: shape.size };
      const light = lit(room, shape, average, this.#averages, this.#sun);
      this.#known.set(room.id, { key, light });
      return light;
    });
  }

  clear() {
    this.#known.clear();
    this.#shapes.clear();
    this.#wanted = [];
  }
}
