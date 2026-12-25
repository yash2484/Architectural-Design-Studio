import { type BufferGeometry, Color, ShapeUtils, Vector2 } from "three";
import { floorFinish, wallFinish } from "../../packages/plan/finishes.ts";
import type { Plan, Point } from "../../packages/plan/model.ts";
import { trianglesOf } from "./buffers.ts";
import { openingSpan, type View } from "./building.ts";
import { FLOOR_TONE, WALL_TONE } from "./finishes.ts";
import { rectangles } from "./floors.ts";
import type { Enclosure, Gap, Tint } from "./roomlight.ts";

const tint = (tone: number): Tint => new Color(tone).toArray() as [number, number, number];
/** Every room with the openings in its walls. Rooms are numbered as in the plan view. */
export function enclosures(plan: Plan, view: View): Enclosure[] {
  const boxes = view.faces.map(({ outline }) => rectangles(outline)), horizontal = new Map(plan.walls.map(({ id, start, end }) => [id, start.y === end.y]));
  const roomAt = (x: number, y: number) => {
    const found = boxes.findIndex(parts => parts.some(([u, v, w, d]) => x > u && x < u + w && y > v && y < v + d));
    return found < 0 ? undefined : found;
  };
  const gaps: Gap[][] = view.faces.map(() => []);
  for (const { id, host, kind } of plan.openings) {
    const cut = view.cuts.get(id), along = horizontal.get(host);
    if (!cut || along === undefined) continue;
    const [x, y, w, d] = cut, { sill, head } = openingSpan(kind), [near, far] = along ? [y, y + d] : [x, x + w], [lo, hi] = along ? [x, x + w] : [y, y + d], middle = (lo + hi) / 2;
    const before = along ? roomAt(middle, near - 5) : roomAt(near - 5, middle), after = along ? roomAt(middle, far + 5) : roomAt(far + 5, middle);
    const shared = { along, lo: lo / 1000, hi: hi / 1000, sill: sill / 1000, head: head / 1000, deep: (far - near) / 1000 };
    if (before !== undefined && before !== after) gaps[before]?.push({ ...shared, at: near / 1000, into: -1, beyond: after });
    if (after !== undefined && before !== after) gaps[after]?.push({ ...shared, at: far / 1000, into: 1, beyond: before });
  }
  return view.faces.map(({ outline, room }, i) => ({ id: room?.id ?? `face:${i}`, outline, gaps: gaps[i] as Gap[], floor: tint(FLOOR_TONE[floorFinish(room)]), walls: tint(WALL_TONE[wallFinish(room)]) }));
}

/** Millimetres. Fine enough to tell the two faces of any wall apart. */
const CELL = 50, MOST = 2048;
/** Every wall is at least this thick, twice over. The ceiling reaches this far into the walls, so no gap opens above them. */
const OVERLAP = 20;

/** The home from above as a picture: which room each place belongs to, and how far it is from the nearest wall. */
export interface RoomMap {
  /** Millimetres. */
  readonly x: number;
  readonly y: number;
  readonly cell: number;
  readonly width: number;
  readonly height: number;
  /** One more than the number of the room, or 0 outside. Each half of a wall belongs to the room on its side. */
  readonly rooms: Uint8Array;
  /** 255 where a wall is, less with distance, and 0 far away from any. */
  readonly walls: Uint8Array;
}
/** How quickly the shade beside a wall ends, in millimetres. */
const REACH = 260;

export function roomMap(view: View): RoomMap {
  const solid = [...view.solids.values()].flat(), all = [...solid, ...view.cuts.values()], outlines = view.faces.map(({ outline }) => outline);
  const xs = [...all.flatMap(([x, , w]) => [x, x + w]), ...outlines.flat().map(({ x }) => x)], ys = [...all.flatMap(([, y, , d]) => [y, y + d]), ...outlines.flat().map(({ y }) => y)];
  const left = xs.reduce((a, b) => Math.min(a, b), Infinity), top = ys.reduce((a, b) => Math.min(a, b), Infinity), right = xs.reduce((a, b) => Math.max(a, b), -Infinity), bottom = ys.reduce((a, b) => Math.max(a, b), -Infinity);
  if (!all.length) return { x: 0, y: 0, cell: CELL, width: 1, height: 1, rooms: new Uint8Array(1), walls: new Uint8Array(1) };
  const cell = Math.max(CELL, (right - left + 8 * CELL) / MOST, (bottom - top + 8 * CELL) / MOST), x0 = left - 3 * cell, y0 = top - 3 * cell;
  const width = Math.ceil((right - left) / cell) + 6, height = Math.ceil((bottom - top) / cell) + 6, rooms = new Uint8Array(width * height), walls = new Uint8Array(width * height).fill(255);
  /** The first place whose middle is at or past a coordinate. */
  const column = (x: number) => Math.min(width, Math.max(0, Math.ceil((x - x0) / cell - 0.5))), row = (y: number) => Math.min(height, Math.max(0, Math.ceil((y - y0) / cell - 0.5)));
  outlines.forEach((outline, index) => {
    const parts = rectangles(outline), sides = outline.map((p, i) => [p, outline[(i + 1) % outline.length] as Point] as const);
    for (const [x, y, w, d] of parts) {
      const from = column(x), to = column(x + w);
      for (let r = row(y); r < row(y + d); r++) rooms.fill(Math.min(255, index + 1), r * width + from, r * width + to);
    }
    // One side at a time, over what lies within reach of it.
    for (const [x, y, w, d] of parts) for (let r = row(y); r < row(y + d); r++) walls.fill(0, r * width + column(x), r * width + column(x + w));
    /** Darkens what is `reach` from an edge or a corner. `away` is the distance in millimetres by row or by column. */
    const reach = REACH * 4, shade = (i: number, near: number) => { if (rooms[i] === index + 1 && near > (walls[i] as number)) walls[i] = near; };
    const middleX = (c: number) => x0 + (c + 0.5) * cell, middleY = (r: number) => y0 + (r + 0.5) * cell, fade = (away: number) => 255 * Math.exp(-away / REACH);
    sides.forEach(([p, q], k) => {
      if (p.y === q.y) {
        const first = column(Math.min(p.x, q.x)), last = column(Math.max(p.x, q.x));
        for (let r = row(p.y - reach), end = row(p.y + reach); r < end; r++) {
          const near = fade(Math.abs(middleY(r) - p.y));
          for (let c = first; c < last; c++) shade(r * width + c, near);
        }
      } else {
        const first = row(Math.min(p.y, q.y)), last = row(Math.max(p.y, q.y));
        for (let c = column(p.x - reach), end = column(p.x + reach); c < end; c++) {
          const near = fade(Math.abs(middleX(c) - p.x));
          for (let r = first; r < last; r++) shade(r * width + c, near);
        }
      }
      // Only behind a corner that points into the room is the corner itself the nearest thing.
      const next = (sides[(k + 1) % sides.length] as readonly [Point, Point])[1], dx = Math.sign(q.x - p.x), dy = Math.sign(q.y - p.y), tx = Math.sign(next.x - q.x), ty = Math.sign(next.y - q.y);
      if (dx * ty - dy * tx >= 0) return;
      const [x, y] = [dx - tx, dy - ty], left = x > 0 ? q.x : q.x - reach, top = y > 0 ? q.y : q.y - reach;
      for (let r = row(top), end = row(top + reach); r < end; r++) for (let c = column(left), stop = column(left + reach); c < stop; c++) shade(r * width + c, fade(Math.sqrt((middleX(c) - q.x) ** 2 + (middleY(r) - q.y) ** 2)));
    });
  });
  // A wall belongs to the rooms on both sides of it, each up to its middle, and to one room alone where the other side is outside.
  for (const [x, y, w, d] of all) {
    const c0 = column(x), c1 = column(x + w), r0 = row(y), r1 = row(y + d);
    if (w >= d) for (let c = c0; c < c1; c++) {
      const above = rooms[(r0 - 1) * width + c] as number, below = rooms[r1 * width + c] as number;
      for (let r = r0; r < r1; r++) if (!rooms[r * width + c]) rooms[r * width + c] = (r - r0 < (r1 - r0) / 2 ? above || below : below || above);
    } else for (let r = r0; r < r1; r++) {
      const before = rooms[r * width + c0 - 1] as number, after = rooms[r * width + c1] as number;
      for (let c = c0; c < c1; c++) if (!rooms[r * width + c]) rooms[r * width + c] = (c - c0 < (c1 - c0) / 2 ? before || after : after || before);
    }
  }
  return { x: x0, y: y0, cell, width, height, rooms, walls };
}

/** One flat ceiling per room at `heightMm`, facing down. It reaches a little into the walls around the room. */
export function ceilings(outlines: readonly (readonly Point[])[], heightMm: number): BufferGeometry | undefined {
  const positions: number[] = [], normals: number[] = [], indices: number[] = [];
  for (const outline of outlines) {
    const n = outline.length, base = positions.length / 3;
    // Outlines run clockwise with Y down, so outside is on the left-hand side of every edge.
    const out = (i: number) => { const p = outline[(i + n) % n] as Point, q = outline[(i + 1) % n] as Point; return [Math.sign(q.y - p.y), -Math.sign(q.x - p.x)] as const; };
    const wide = outline.map(({ x, y }, i) => {
      const [ax, ay] = out(i - 1), [bx, by] = out(i);
      return new Vector2(x + (ax || bx) * OVERLAP, y + (ay || by) * OVERLAP);
    });
    for (const { x, y } of wide) {
      positions.push(x / 1000, heightMm / 1000, y / 1000);
      normals.push(0, -1, 0);
    }
    for (const [i, j, k] of ShapeUtils.triangulateShape(wide, []) as [number, number, number][]) {
      const a = wide[i] as Vector2, b = wide[j] as Vector2, c = wide[k] as Vector2, up = (b.y - a.y) * (c.x - a.x) - (b.x - a.x) * (c.y - a.y) >= 0;
      indices.push(base + i, base + (up ? k : j), base + (up ? j : k));
    }
  }
  return indices.length ? trianglesOf(new Float32Array(positions), new Uint32Array(indices), { normal: [new Float32Array(normals), 3] }) : undefined;
}
