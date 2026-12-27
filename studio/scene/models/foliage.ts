import { cardOf, chance, type Leaf, leafAt, LEAVES, LOOK, stalkAt } from "../leaves.ts";
import type { Corner, Sculptor } from "./shapes.ts";

const { cos, hypot, max, min, PI, sin } = Math;
const TURN = PI * (3 - Math.sqrt(5)), DEGREE = PI / 180;
type Point = readonly [x: number, y: number, z: number];

/** Where leaves grow: the middle of the earth in a pot and the radius of it. They reach `w` by `d` around it, and up to `top`. */
export interface Bed { readonly x: number; readonly y: number; readonly z: number; readonly r: number; readonly w: number; readonly d: number; readonly top: number }

/** Heights of a leaf where its card can bend, and how wide it is there. */
interface Card { readonly rows: readonly number[]; readonly reach: readonly number[] }
const card = (leaf: Leaf, ...rows: number[]): Card => ({ rows, reach: cardOf(leaf, rows) });

/**
 * A blade that leaves `at` on the bearing `way`. It starts at the angle `rise` above level, bends down by `bend` until
 * its tip and leans to one side by `roll`. Its card follows the outline, because everything around the leaf costs time too.
 */
interface Blade {
  readonly leaf: Leaf; readonly at: Point; readonly way: number; readonly long: number; readonly rise: number; readonly bend: number; readonly roll: number;
  readonly fold: number; readonly flip: number; readonly card: Card; readonly look: readonly [light: number, deep: number];
}
function blade({ leaf, at, way, long, rise, bend, roll, fold, flip, card, look }: Blade): Corner[][] {
  const { from } = LEAVES[leaf], start = leaf === "pointed" ? 0 : from, ax = cos(way), az = sin(way);
  /** The spine at a height of the leaf. It is an arc, which runs on straight behind the stalk. */
  const spine = (along: number): Point => {
    const s = max(0, along - start) / (1 - start), k = bend, back = min(0, along - start) * long;
    const [u, v] = k ? [(sin(rise) - sin(rise - k * s)) / k, (cos(rise - k * s) - cos(rise)) / k] : [cos(rise) * s, sin(rise) * s], span = long * (1 - start);
    const out = u * span + back * cos(rise), up = v * span + back * sin(rise);
    return [at[0] + ax * out, at[1] + up, at[2] + az * out];
  };
  return card.rows.map((along, i) => {
    const reach = card.reach[i] as number;
    const [x, y, z] = spine(along), angle = rise - bend * max(0, along - start) / (1 - start), wide = reach * long;
    // To the right of the spine, and away from the upper face.
    const side: Point = [-az * cos(roll), sin(roll), ax * cos(roll)], up: Point = [-sin(angle) * ax, cos(angle), -sin(angle) * az];
    return [-1, 0, 1].map((k): Corner => {
      const lift = k ? fold * wide : 0, [u, v] = leafAt(leaf, k * reach * flip, along);
      return { x: x + side[0] * k * wide + up[0] * lift, y: y + side[1] * k * wide + up[1] * lift, z: z + side[2] * k * wide + up[2] * lift, u: u + look[0], v: v + look[1] };
    });
  });
}

/** A stalk with three sides through the points of a curve, `thick` at its foot. */
function stalk(foot: Point, turn: Point, end: Point, thick: number, look: readonly [number, number]): Corner[][] {
  const spans = 3, way = Math.atan2(end[2], end[0]), sx = -sin(way), sz = cos(way);
  return Array.from({ length: spans + 1 }, (_, i) => {
    const t = i / spans, r = thick * (1 - 0.35 * t), [u, v] = stalkAt(t);
    const [x, y, z] = foot.map((value, axis) => value * (1 - t) ** 2 + 2 * (turn[axis] as number) * t * (1 - t) + (end[axis] as number) * t * t) as unknown as Point;
    // The way it grows here, and the direction that crosses both this and one that stays the same, so the stalk never twists.
    const [gx, gy, gz] = foot.map((value, axis) => ((turn[axis] as number) - value) * (1 - t) + ((end[axis] as number) - (turn[axis] as number)) * t) as unknown as Point;
    const cross: Point = [-gy * sz, gx * sz - gz * sx, gy * sx], length = hypot(...cross) || 1, over = cross.map(value => value / length) as unknown as Point;
    return [0, 1, 2, 3].map((k): Corner => {
      const a = -k * 2 * PI / 3, c = cos(a) * r, s = sin(a) * r;
      return { x: x + sx * c + over[0] * s, y: y + over[1] * s, z: z + sz * c + over[2] * s, u: u + look[0], v: v + look[1] };
    });
  });
}

/** Stretches leaves over their bed, so that they reach its sides and its top and stay rooted in the earth. */
function fitted(sheets: readonly Corner[][][], { x, y, z, w, d, top }: Bed): Corner[][][] {
  const all = sheets.flat(2), of = (key: "x" | "y" | "z") => { const values = all.map(corner => corner[key]); return [min(...values), max(...values)] as const; };
  const [[x0, x1], [, y1], [z0, z1]] = [of("x"), of("y"), of("z")], kx = w / (x1 - x0), kz = d / (z1 - z0), ky = (top - y) / y1;
  return sheets.map(rows => rows.map(row => row.map(corner => ({ ...corner, x: x + (corner.x - (x0 + x1) / 2) * kx, y: y + corner.y * ky, z: z + (corner.z - (z0 + z1) / 2) * kz }))));
}

/** The same bed always gets the same leaves. A little larger one keeps them too, so a plant does not change with each step of its size. */
const seedOf = ({ w, d }: Bed) => Math.round(min(w, d) / 80);
const HEART = card("split", 0, 0.17, 0.4, 0.62, 0.82, 1), POINTED = card("pointed", 0, 0.19, 0.32, 0.5, 0.68, 0.85, 1), SMALL = card("pointed", 0, 0.2, 0.45, 0.7, 1);

/** Big split leaves that hang from long stalks, the oldest low and far out and the youngest on top. */
export function monstera(m: Sculptor, bed: Bed) {
  const count = 17, seed = seedOf(bed), of = (i: number, what: number) => chance(i * 8 + what, seed), high = bed.top - bed.y, wide = min(min(bed.w, bed.d) / 2, high * 0.45), sheets: Corner[][][] = [];
  for (let i = 0; i < count; i++) {
    const age = 1 - i / (count - 1), way = i * TURN + (of(i, 0) - 0.5) * 0.5, young = i > count - 4;
    const long = wide * (0.7 + 0.38 * age ** 0.7) * (0.9 + 0.2 * of(i, 1)), out = wide * (0.2 + 0.34 * age ** 0.8) * (0.85 + 0.3 * of(i, 2)), up = high * (0.86 - 0.6 * age ** 1.3 + 0.08 * of(i, 3));
    const end: Point = [cos(way) * out, up, sin(way) * out], root = way + of(i, 4) - 0.5, near = bed.r * (0.1 + 0.35 * age);
    const look = [Math.floor(min(LOOK - 1, (1 - age) * 2.4 + of(i, 5) * 1.6)), Math.floor(age * 2.2 + of(i, 6))] as const;
    sheets.push(
      stalk([cos(root) * near, -high * 0.02, sin(root) * near], [cos(way) * out * 0.3, up * 0.7, sin(way) * out * 0.3], end, wide * 0.02, look),
      blade({ leaf: young ? "young" : "split", at: end, way: way + (of(i, 7) - 0.5) * 0.5, long, rise: (8 - 34 * age + 26 * of(i, 1)) * DEGREE, bend: (40 + 34 * of(i, 2)) * DEGREE, roll: (of(i, 3) - 0.5) * 0.5,
        fold: 0.16 + 0.14 * of(i, 4), flip: of(i, 5) > 0.5 ? 1 : -1, card: HEART, look }),
    );
  }
  for (const sheet of fitted(sheets, bed)) m.sheet("leaf", sheet);
}

/** Pointed leaves that arch out of the earth on stalks of their own, `count` of them. */
export function tuft(m: Sculptor, bed: Bed, count: number, fine: boolean) {
  const seed = seedOf(bed), of = (i: number, what: number) => chance(i * 8 + what, seed + 50), high = bed.top - bed.y, sheets: Corner[][][] = [];
  for (let i = 0; i < count; i++) {
    // The first ones lie low around the edge and the last ones stand up in the middle.
    const age = 1 - i / (count - 1), way = i * TURN + (of(i, 0) - 0.5) * 0.4, near = bed.r * 0.4 * age, rise = (84 - 34 * age - 12 * of(i, 1)) * DEGREE;
    sheets.push(blade({ leaf: "pointed", at: [cos(way) * near, -high * 0.02, sin(way) * near], way, long: high * (0.98 - 0.16 * age + 0.14 * of(i, 2)), rise, bend: rise * (0.5 + 0.5 * age) + (8 + 30 * age) * DEGREE, roll: (of(i, 3) - 0.5) * 0.4,
      fold: 0.25 + 0.2 * of(i, 4), flip: of(i, 5) > 0.5 ? 1 : -1, card: fine ? POINTED : SMALL, look: [Math.floor(min(LOOK - 1, (1 - age) * 2 + of(i, 6) * 2)), Math.floor(age * 1.6 + of(i, 7))] }));
  }
  for (const sheet of fitted(sheets, bed)) m.sheet("leaf", sheet);
}
