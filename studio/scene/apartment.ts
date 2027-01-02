import type { Deck, Edge, Hole, Surround } from "../../packages/plan/apartment.ts";
import type { Box, Point } from "../../packages/plan/model.ts";
import { HEIGHTS_MM } from "./building.ts";

/** Metres from one floor of the building to the next, and how many floors lie under and over the home. */
export const STOREY = 3.3, UNDER = 3, OVER = 2;
/** Where the street lies, in metres from the floor of the home. */
export const STREET = -UNDER * STOREY;
/** The cladding stands this far in front of the walls of the plan, and a floor slab reaches this far below its floor. */
const OUT = 0.15, SLAB = 0.3;
const SILL = HEIGHTS_MM.windowSill / 1000, HEAD = HEIGHTS_MM.windowHead / 1000, RAIL = 1.04, BALUSTERS = 0.11, PILLARS = 4.66;
/** How wide a wing of a window is, about. */
const WING = 0.95;

export type Part = "skin" | "base" | "deck" | "trim" | "band" | "iron" | "wood" | "door" | "mat" | "ceiling" | "lamp" | "pane";
type Spot = readonly [x: number, y: number, z: number];
type Map2 = readonly (readonly [u: number, v: number])[];

/** Triangles of one material, with a normal and a place in its pattern, in metres, for every corner. */
export class Faces {
  readonly position: number[] = [];
  readonly normal: number[] = [];
  readonly uv: number[] = [];
  /** A flat side with its corners against the clock, as seen from its front. */
  quad(a: Spot, b: Spot, c: Spot, d: Spot, uv: Map2) {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const, v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]] as const;
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]] as const, long = Math.hypot(...n) || 1, corners = [a, b, c, d];
    for (const i of [0, 1, 2, 0, 2, 3]) {
      this.position.push(...corners[i] as Spot);
      this.normal.push(n[0] / long, n[1] / long, n[2] / long);
      this.uv.push(...uv[i] as [number, number]);
    }
  }
}

/** Which of eight painted windows a wing shows, as the corner of its picture. */
const picture = (one: number) => [(one % 4) / 4, one % 8 < 4 ? 0.5 : 0] as const;
const along = ({ from, to }: Pick<Edge, "from" | "to">): Point => { const long = Math.hypot(to.x - from.x, to.y - from.y) || 1; return { x: (to.x - from.x) / long, y: (to.y - from.y) / long }; };

/** What the shader needs to know about the landing. */
export interface Landing {
  /** The floor of it, in metres: least x and z, then most. */
  readonly area: readonly [number, number, number, number];
  /** The face of the building behind it, as a point and the way out. */
  readonly at: Point;
  readonly out: Point;
  /** The lamps on that face, at the height of a door. */
  readonly lamps: readonly Point[];
}

/**
 * The building around an apartment, in metres, with the floor of the home at 0. In a walk it is `whole`, with the floors above.
 * From outside it ends below the home, so that one still looks into the rooms.
 */
export function apartmentParts({ edges, decks, core, front, stairs }: Surround, whole: boolean): { readonly parts: ReadonlyMap<Part, Faces>; readonly landing: Landing | undefined } {
  const parts = new Map<Part, Faces>(), faces = (part: Part) => { let all = parts.get(part); if (!all) { all = new Faces(); parts.set(part, all); } return all; };
  const top = whole ? OVER : -1;

  const box = (part: Part, [x0, y0, z0]: Spot, [x1, y1, z1]: Spot) => {
    const side = (a: Spot, b: Spot, c: Spot, d: Spot, u0: number, u1: number, v0: number, v1: number) => faces(part).quad(a, b, c, d, [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]);
    side([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], x0, x1, y0, y1);
    side([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], -x1, -x0, y0, y1);
    side([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], -z1, -z0, y0, y1);
    side([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], z0, z1, y0, y1);
    side([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], x0, x1, -z1, -z0);
    side([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], x0, x1, z0, z1);
  };
  /** A face of the building to put things on. `s` runs along it in metres, to the right as seen from outside, and `o` out of it. */
  const onto = (from: Point, out: Point, way: Point) => {
    const at = (s: number, y: number, o: number): Spot => [from.x / 1000 + way.x * s + out.x * o, y, from.y / 1000 + way.y * s + out.y * o];
    return {
      at,
      flat: (part: Part, s: number, t: number, low: number, high: number, o: number, uv: Map2 = [[s, low], [t, low], [t, high], [s, high]]) => { if (t > s && high > low) faces(part).quad(at(s, low, o), at(t, low, o), at(t, high, o), at(s, high, o), uv); },
      bar: (part: Part, s: number, t: number, low: number, high: number, o: number, p: number) => { const a = at(s, low, o), b = at(t, high, p); if (t > s) box(part, [Math.min(a[0], b[0]), low, Math.min(a[2], b[2])], [Math.max(a[0], b[0]), high, Math.max(a[2], b[2])]); },
    };
  };
  const behind = ({ from, out }: Edge) => !!front && decks.some(({ landing }) => landing) && out.x === front.out.x && out.y === front.out.y && (out.x === 0 ? from.y === front.at.y : from.x === front.at.x);

  let window = 0;
  /** A window or a door of somebody else, who has curtains. */
  const closed = (face: ReturnType<typeof onto>, u: number, v: number, kind: Hole["kind"], low: number, high: number) => {
    const wings = Math.max(1, Math.round((v - u) / WING)), wide = (v - u) / wings;
    for (let j = 0; j < wings; j++) {
      const s = u + j * wide, t = s + wide, [x, y] = picture(window * 3 + (j >> 1)), half = x + (j % 2 ? 0.13 : 0);
      if (kind === "window") face.flat("pane", s, t, low, high, 0, [[half, y], [half + 0.12, y], [half + 0.12, y + 0.5], [half, y + 0.5]]);
      face.bar("wood", s, s + 0.05, low, high, 0, 0.06);
      face.bar("wood", t - 0.05, t, low, high, 0, 0.06);
    }
    face.bar("wood", u, v, low, low + 0.06, 0, 0.06);
    face.bar("wood", u, v, high - 0.06, high, 0, 0.06);
    if (kind !== "window") face.bar("door", u + 0.05, v - 0.05, low, high, 0, 0.03);
    window++;
  };
  for (const edge of edges) {
    const face = onto(edge.from, edge.out, along(edge)), long = Math.hypot(edge.to.x - edge.from.x, edge.to.y - edge.from.y) / 1000, holes = edge.holes.map(hole => ({ ...hole, from: hole.from / 1000, to: hole.to / 1000 }));
    /** Where a layer this thick starts and ends, so that it goes around an outer corner and stops in an inner one. */
    const ends = (o: number) => [edge.corners[0] ? -o : o, edge.corners[1] ? long + o : long - o] as const, [start, end] = ends(OUT);
    const strip = (part: Part, low: number, high: number, o: number, p: number) => face.bar(part, ...ends(p), low, high, o, p);
    for (let floor = -UNDER; floor <= top; floor++) {
      const y = floor * STOREY, skin = floor === -UNDER ? "base" : "skin", low = y - SLAB, high = y + STOREY - SLAB;
      let s = start;
      for (const { from: u, to: v, kind } of holes) {
        const b = y + (kind === "window" ? SILL : 0), c = y + HEAD;
        face.flat(skin, s, u, low, high, OUT);
        face.flat(skin, u, v, low, b, OUT);
        face.flat(skin, u, v, c, high, OUT);
        s = v;
        // The sides of the hole, as deep as the cladding.
        const inner = floor ? -0.02 : 0, side: Map2 = [[0, b], [0.2, b], [0.2, c], [0, c]];
        faces(skin).quad(face.at(u, b, OUT), face.at(u, b, inner), face.at(u, c, inner), face.at(u, c, OUT), side);
        faces(skin).quad(face.at(v, b, inner), face.at(v, b, OUT), face.at(v, c, OUT), face.at(v, c, inner), side);
        face.bar("trim", u - 0.1, v + 0.1, c, c + 0.2, 0, OUT + 0.05);
        if (kind === "window") face.bar("trim", u - 0.1, v + 0.1, b - 0.1, b, 0, OUT + 0.1);
        // At its own floor the home has windows of its own.
        if (floor) closed(face, u, v, kind, b, c);
      }
      face.flat(skin, s, end, low, high, OUT);
      // A band of stone at each floor, and a stronger one over the ground floor.
      if (!behind(edge)) { if (floor === 1 - UNDER) strip("trim", y - SLAB, y - 0.12, OUT - 0.02, OUT + 0.12); else strip("band", y - SLAB, y - 0.12, OUT - 0.02, OUT + 0.045); }
    }
    const roof = (top + 1) * STOREY - SLAB;
    if (!whole) strip("trim", roof, -0.02, 0, OUT + 0.045);
    else {
      face.flat("skin", start, end, roof, roof + 0.9, OUT);
      strip("trim", roof - 0.1, roof + 0.12, 0, OUT + 0.25);
      strip("trim", roof + 0.9, roof + 1, -0.3, OUT + 0.1);
    }
  }
  const solid = (part: Part, [x, z, w, d]: Box, low: number, high: number) => box(part, [x / 1000, low, z / 1000], [(x + w) / 1000, high, (z + d) / 1000]);
  if (!whole) for (const one of core) solid("trim", one, -SLAB, -0.02);

  const railing = ({ from, to, out }: Deck["rails"][number], y: number) => {
    const way = along({ from, to }), face = onto(from, out, way), long = Math.hypot(to.x - from.x, to.y - from.y) / 1000;
    for (let s = 0.03; s < long; s += BALUSTERS) face.bar("iron", s, s + 0.014, y, y + RAIL, -0.064, -0.05);
    face.bar("iron", 0, long, y + RAIL, y + RAIL + 0.05, -0.09, -0.03);
    face.bar("iron", 0, long, y + 0.1, y + 0.13, -0.07, -0.04);
  };
  for (const { box: [x, z, w, d], rails, landing } of decks) for (let floor = 1 - UNDER; floor <= (landing ? top + 1 : Math.min(top + 1, OVER)); floor++) {
    const y = floor * STOREY - 0.02, slab = (part: Part, low: number, high: number) => solid(part, [x, z, w, d], low, high);
    slab("deck", y - 0.1, y);
    slab("ceiling", y - 0.2, y - 0.1);
    for (const { from, to, out } of rails) onto(from, out, along({ from, to })).bar("trim", -0.02, Math.hypot(to.x - from.x, to.y - from.y) / 1000 + 0.02, y - 0.24, y + 0.03, 0, 0.05);
    // The last one is the roof of the landing below it.
    if (floor > OVER) continue;
    for (const rail of rails) railing(rail, y);
  }

  const landing = decks.find(one => one.landing);
  if (!landing || !front) return { parts, landing: undefined };
  const { at, out } = front, way = { x: out.y, y: -out.x }, face = onto(at, out, way), [x, z, w, d] = landing.box;
  const place = (p: Point) => ((p.x - at.x) * way.x + (p.y - at.y) * way.y) / 1000, reach = [place({ x, y: z }), place({ x: x + w, y: z + d })].sort((a, b) => a - b) as [number, number];
  const edge = edges.find(one => behind(one) && place(one.from) <= 0 && place(one.to) >= 0), holes = edge?.holes.map(hole => [place(edge.from) + hole.from / 1000, place(edge.from) + hole.to / 1000, hole.kind] as const) ?? [];
  const free = (s: number) => s > reach[0] + 0.3 && s < reach[1] - 0.3 && holes.every(([from, to]) => s < from - 0.3 || s > to + 0.3);
  /** The place on the wall nearest to a wish where nothing else is. */
  const near = (wish: number) => Array.from({ length: 24 }, (_, i) => wish + (i % 2 ? -1 : 1) * Math.ceil(i / 2) * 0.3).find(free);
  const door = (holes.find(([from, to]) => from <= 0 && to >= 0)?.[1] ?? 0.5) + 0.8, step = stairs ? place(stairs.at) : undefined, far = (step === undefined ? -reach[0] > reach[1] : step > 0) ? reach[0] / 2 : reach[1] / 2;
  const lamps = [near(door), step === undefined ? undefined : near(step + (step > 0 ? -1.5 : 1.5)), near(far)].filter(s => s !== undefined).filter((s, i, all) => all.findIndex(one => Math.abs(one - s) < 2.5) === i);
  const deep = (out.x === 0 ? d : w) / 1000;
  /** Whether something 20 cm wide at this place along the landing stands right in front of a window or a door in any wall. */
  const hides = (s: number) => edges.some(one => {
    const run = along(one), [px, , py] = face.at(s + 0.1, 0, deep - 0.2), dx = px - one.from.x / 1000, dy = py - one.from.y / 1000, by = dx * run.x + dy * run.y, off = dx * one.out.x + dy * one.out.y;
    return !behind(one) && off > 0 && off < 1.5 && one.holes.some(hole => by > hole.from / 1000 - 0.15 && by < hole.to / 1000 + 0.15);
  });
  /** Pillars stand along the railing. Without one there is another wall. */
  const open = (s: number) => !hides(s) && landing.rails.some(rail => rail.out.x === out.x && rail.out.y === out.y && place(rail.from) <= s && place(rail.to) >= s + 0.2);
  // One at each end and the others evenly between them. Whoever would stand in front of a door moves beside it, or stays away if there is no place.
  const first = reach[0] + 0.15, run = reach[1] - 0.35 - first, gaps = Math.max(1, Math.round(run / PILLARS)), doors = holes.filter(([, , kind]) => kind !== "window");
  const beside = (wish: number) => Array.from({ length: 50 }, (_, i) => wish + (i % 2 ? -1 : 1) * Math.ceil(i / 2) * 0.1)
    .find(s => Math.abs(s - wish) <= Math.max(0, run / gaps / 2 - 0.2) && s >= first && s <= first + run && doors.every(([from, to]) => s + 0.3 < from || s - 0.1 > to));
  const pillars = Array.from({ length: gaps + 1 }, (_, i) => beside(first + run * i / gaps)).filter(s => s !== undefined).filter(open);
  for (let floor = 1 - UNDER; floor <= top; floor++) {
    const y = floor * STOREY - 0.02;
    for (const s of lamps) { face.bar("lamp", s - 0.07, s + 0.07, y + 2.25, y + 2.5, OUT + 0.02, OUT + 0.14); face.bar("iron", s - 0.09, s + 0.09, y + 2.5, y + 2.53, OUT, OUT + 0.16); }
    face.bar("mat", -0.4, 0.4, y, y + 0.015, OUT + 0.15, OUT + 0.75);
    for (const s of pillars) face.bar("trim", s, s + 0.2, y, y + STOREY - 0.2, deep - 0.3, deep - 0.1);
    if (stairs) {
      const wall = onto(stairs.at, stairs.out, { x: stairs.out.y, y: -stairs.out.x });
      wall.bar("door", -0.5, 0.5, y, y + 2.1, OUT, OUT + 0.03);
      wall.bar("trim", -0.62, -0.5, y, y + 2.1, OUT, OUT + 0.05);
      wall.bar("trim", 0.5, 0.62, y, y + 2.1, OUT, OUT + 0.05);
      wall.bar("trim", -0.62, 0.62, y + 2.1, y + 2.22, OUT, OUT + 0.05);
    }
  }
  return { parts, landing: { area: [x / 1000, z / 1000, (x + w) / 1000, (z + d) / 1000], at: { x: at.x / 1000 + out.x * OUT, y: at.y / 1000 + out.y * OUT }, out, lamps: lamps.map(s => { const [x, , y] = face.at(s, 0, OUT + 0.07); return { x, y }; }) } };
}
