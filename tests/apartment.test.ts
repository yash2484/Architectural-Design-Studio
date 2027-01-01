// The building around an apartment: it follows the home whatever its shape, leaves every window free, and nobody walks off it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { banyanPlan } from "../fixtures/banyan.ts";
import { willowPlan } from "../fixtures/willow.ts";
import { suggest } from "../packages/layout/index.ts";
import { type Edge, isApartment, surroundOf, type Surround } from "../packages/plan/apartment.ts";
import { analyze, applyEdit } from "../packages/plan/engine.ts";
import { contains } from "../packages/plan/geometry.ts";
import type { Box, Opening, Plan, Point, Wall } from "../packages/plan/model.ts";
import { BODY_MM, walkable } from "../packages/plan/walk.ts";
import { apartmentParts, type Faces } from "../studio/scene/apartment.ts";

/** The same homes in every run. */
function dice(seed: number) { let now = seed; return () => { now = (now * 48271) % 2147483647; return now / 2147483647; }; }
/** A home of square rooms on a grid, some of them left out, with doors and windows on some of its walls. It can have courtyards, wings, parts that only touch at a corner, and several outside doors. */
function shaped(seed: number): Plan | undefined {
  const roll = dice(seed * 7919 + 1), size = 2 + Math.floor(roll() * 3), room = 2400 + 200 * Math.floor(roll() * 8), taken = new Set<string>(), walls: Wall[] = [], openings: Opening[] = [];
  for (let i = 0; i < size; i++) for (let j = 0; j < size; j++) if (roll() < 0.62) taken.add(`${i} ${j}`);
  const at = (i: number, j: number) => taken.has(`${i} ${j}`);
  const add = (i: number, j: number, across: boolean) => {
    const start = { x: i * room, y: j * room }, end = across ? { x: start.x + room, y: start.y } : { x: start.x, y: start.y + room }, one = at(i, j), other = across ? at(i, j - 1) : at(i - 1, j);
    if (!one && !other) return;
    const id = `${across ? "h" : "v"}${i}.${j}`, outer = one !== other, pick = roll();
    walls.push({ id, start, end, thickness: outer ? 200 : 100 });
    if (pick < (outer ? 0.55 : 0.9)) openings.push({ id: `o-${id}`, host: id, kind: outer ? (pick < 0.12 ? "door" : pick < 0.16 ? "passage" : "window") : "door", offset: 500 + Math.floor(roll() * 400), width: 900 });
  };
  for (let i = 0; i <= size; i++) for (let j = 0; j <= size; j++) { if (i < size) add(i, j, true); if (j < size) add(i, j, false); }
  const plan: Plan = { revision: 0, level: { id: "level", elevation: 0 }, home: "apartment", walls, openings, rooms: [], items: [] };
  try { analyze(plan); return walls.length ? plan : undefined; } catch { return undefined; }
}
const layouts = suggest({ version: 1, width: 11000, depth: 8000, bedrooms: 2, bathrooms: 1, kitchen: "open", entry: "south" });
const homes: [string, Plan][] = [
  ["Banyan", banyanPlan], ["Willow", { ...willowPlan, home: "apartment" }],
  ...(layouts.kind === "options" ? layouts.options.slice(0, 2).map(({ plan }, i): [string, Plan] => [`layout ${i}`, { ...plan, home: "apartment" }]) : []),
  ...Array.from({ length: 300 }, (_, i) => shaped(i)).flatMap((plan, i): [string, Plan][] => plan ? [[`home ${i}`, plan]] : []),
];
const cases = homes.map(([name, plan]) => { const view = analyze(plan); return [name, plan, view, surroundOf(plan, view) ?? assert.fail(name)] as const; });
const inside = ([x, y, w, h]: Box, p: Point, air = 0) => p.x > x + air && p.x < x + w - air && p.y > y + air && p.y < y + h - air;
const long = ({ from, to }: Pick<Edge, "from" | "to">) => Math.hypot(to.x - from.x, to.y - from.y);
/** Every window and door that leads outside, with the way out of it. */
const outward = (plan: Plan, view: ReturnType<typeof analyze>) => plan.openings.flatMap(({ id, kind, host }) => {
  const box = view.cuts.get(id) as Box, wall = plan.walls.find(one => one.id === host) as Wall, flat = wall.start.y === wall.end.y, [x, y, w, h] = box, p = { x: x + w / 2, y: y + h / 2 }, room = (q: Point) => view.faces.some(({ outline }) => contains(outline, q));
  const ways = flat ? [{ x: 0, y: -1 }, { x: 0, y: 1 }] : [{ x: -1, y: 0 }, { x: 1, y: 0 }], off = (flat ? h : w) / 2, open = ways.filter(out => !room({ x: p.x + out.x * (off + 10), y: p.y + out.y * (off + 10) }));
  return open.length === 1 ? [{ id, kind, out: open[0] as Point, at: p, off, width: flat ? w : h }] : [];
});

test("only an apartment has a building, and plans saved before the mark keep what they were", () => {
  assert.ok(cases.length > 200, `${cases.length} homes`);
  assert.equal(surroundOf(willowPlan, analyze(willowPlan)), undefined);
  const { home: _, ...earlier } = banyanPlan;
  assert.ok(isApartment(earlier) && !isApartment(willowPlan));
  assert.ok(!isApartment(applyEdit(earlier, { type: "setHome", home: "house" }, 0)));
  assert.equal(applyEdit(willowPlan, { type: "setHome", home: "apartment" }, willowPlan.revision).home, "apartment");
  assert.throws(() => analyze({ ...willowPlan, home: "castle" as "house" }), /house or an apartment/);
  const blank: Plan = { ...banyanPlan, walls: [], openings: [], rooms: [], items: [] };
  assert.equal(surroundOf(blank, analyze(blank)), undefined);
});

test("the walls of the building close around the home", () => {
  for (const [name, , view, { edges }] of cases) {
    const starts = edges.map(({ from }) => `${from.x} ${from.y}`).sort(), stops = edges.map(({ to }) => `${to.x} ${to.y}`).sort();
    assert.deepEqual(starts, stops, name);
    for (const edge of edges) {
      const way = { x: (edge.to.x - edge.from.x) / long(edge), y: (edge.to.y - edge.from.y) / long(edge) }, middle = { x: (edge.from.x + edge.to.x) / 2 + edge.out.x, y: (edge.from.y + edge.to.y) / 2 + edge.out.y };
      assert.ok(way.x * edge.out.y - way.y * edge.out.x > 0, `${name} runs to the right`);
      assert.ok(!view.faces.some(({ outline }) => contains(outline, middle)), `${name} looks out of the home`);
    }
  }
});

test("every window and outside door is a hole in the building, at its own place and as wide as it is", () => {
  for (const [name, plan, view, { edges }] of cases) for (const { id, kind, out, at, off, width } of outward(plan, view)) {
    const face = { x: at.x + out.x * off, y: at.y + out.y * off };
    const holes = edges.filter(edge => edge.out.x === out.x && edge.out.y === out.y && (out.x ? edge.from.x === face.x : edge.from.y === face.y))
      .flatMap(edge => edge.holes.map(hole => ({ ...hole, along: out.x ? (face.y - edge.from.y) * Math.sign(edge.to.y - edge.from.y) : (face.x - edge.from.x) * Math.sign(edge.to.x - edge.from.x) }))).filter(hole => hole.along > hole.from && hole.along < hole.to);
    assert.deepEqual(holes.map(hole => [hole.kind, hole.to - hole.from]), [[kind, width]], `${name} ${id}`);
  }
});

/** How far a look goes before it meets a triangle. */
function looks(from: readonly [number, number, number], way: Point, { position }: Faces): number {
  let least = Infinity;
  for (let i = 0; i < position.length; i += 9) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = position.slice(i, i + 9) as [number, number, number, number, number, number, number, number, number];
    const e = [bx - ax, by - ay, bz - az] as const, f = [cx - ax, cy - ay, cz - az] as const, p = [-way.y * f[1], way.y * f[0] - way.x * f[2], way.x * f[1]] as const, det = e[0] * p[0] + e[1] * p[1] + e[2] * p[2];
    if (Math.abs(det) < 1e-9) continue;
    const t = [from[0] - ax, from[1] - ay, from[2] - az] as const, u = (t[0] * p[0] + t[1] * p[1] + t[2] * p[2]) / det;
    if (u < 0 || u > 1) continue;
    const q = [t[1] * e[2] - t[2] * e[1], t[2] * e[0] - t[0] * e[2], t[0] * e[1] - t[1] * e[0]] as const, v = (way.x * q[0] + way.y * q[2]) / det, far = (f[0] * q[0] + f[1] * q[1] + f[2] * q[2]) / det;
    if (v >= 0 && u + v <= 1 && far > 1e-6) least = Math.min(least, far);
  }
  return least;
}

test("nothing stands right in front of a window or an outside door", () => {
  for (const [name, plan, view, surround] of cases.slice(0, 160)) {
    const { parts } = apartmentParts(surround, true);
    for (const { id, out, at } of outward(plan, view)) for (const part of ["skin", "base", "trim", "door", "pane"] as const) {
      const faces = parts.get(part), far = faces ? looks([at.x / 1000 + 0.0031 * out.y, 1.5, at.y / 1000 + 0.0031 * out.x], out, faces) : Infinity;
      assert.ok(far > 1.2, `${name}: ${part} is ${far.toFixed(2)} m in front of ${id}`);
    }
  }
});

test("the home, its stairs and its decks never share a place, and every open side has a railing", () => {
  for (const [name, , view, { decks, core, edges }] of cases) {
    const all = [...core, ...decks.map(({ box }) => box)];
    all.forEach((a, i) => { for (const b of all.slice(i + 1)) assert.ok(a[0] >= b[0] + b[2] || b[0] >= a[0] + a[2] || a[1] >= b[1] + b[3] || b[1] >= a[1] + a[3], `${name} ${a} and ${b}`); });
    for (const box of all) for (const { outline } of view.faces) assert.ok(!inside(box, { x: outline.reduce((sum, p) => sum + p.x, 0) / outline.length, y: outline.reduce((sum, p) => sum + p.y, 0) / outline.length }), name);
    for (const { box: [x, y, w, h], rails } of decks) {
      // The sides of a deck are railings or the building.
      const wall = edges.reduce((sum, { from, to, out }) => {
        const flat = out.x === 0, line = flat ? from.y : from.x, near = flat ? (out.y < 0 ? y + h : y) : out.x < 0 ? x + w : x, [lo, hi] = flat ? [x, x + w] : [y, y + h], [a, b] = flat ? [from.x, to.x] : [from.y, to.y];
        return line === near ? sum + Math.max(0, Math.min(hi as number, Math.max(a, b)) - Math.max(lo as number, Math.min(a, b))) : sum;
      }, 0);
      assert.equal(rails.reduce((sum, rail) => sum + long(rail), 0) + wall, 2 * (w + h), `${name} ${[x, y, w, h]}`);
    }
  }
});

test("nobody can walk off the landing or a balcony, or out of any door into the air", () => {
  const half = BODY_MM.width / 2;
  for (const [name, plan, view, { decks }] of cases) {
    const floor = walkable(plan, view), solid = [...view.solids.values()].flat(), held = (p: Point) => decks.some(({ box }) => inside(box, p, half - 1)) || view.faces.some(({ outline }) => contains(outline, p)) || [...view.cuts.values(), ...solid].some(box => inside(box, p, -1)) || decks.some(({ box }) => inside(box, p));
    for (const { at, out, off } of outward(plan, view)) {
      const way = { x: out.x * 9000, y: out.y * 9000 }, before = { x: at.x - out.x * (off + 300), y: at.y - out.y * (off + 300) };
      const there = floor.step(before, way);
      assert.ok(held(there), `${name} ends at ${there.x}, ${there.y}`);
      for (const side of [{ x: out.y * 30000, y: out.x * 30000 }, { x: -out.y * 30000, y: -out.x * 30000 }]) { const end = floor.step(there, side); assert.ok(held(end), `${name} goes on to ${end.x}, ${end.y}`); }
    }
  }
});

test("with the front door on any side, the landing runs along that whole side and the stairs stand at its end", () => {
  const corners = [{ x: 100, y: 100 }, { x: 9100, y: 100 }, { x: 9100, y: 6100 }, { x: 100, y: 6100 }], walls = corners.map((start, i): Wall => ({ id: `w${i}`, start, end: corners[(i + 1) % 4] as Point, thickness: 200 }));
  for (const host of walls) {
    const openings: Opening[] = [{ id: "front", host: host.id, kind: "door", offset: 1500, width: 900 }, ...walls.filter(wall => wall !== host).map(({ id }): Opening => ({ id: `o-${id}`, host: id, kind: "window", offset: 400, width: 1200 }))];
    const plan: Plan = { revision: 0, level: { id: "level", elevation: 0 }, home: "apartment", walls, openings, rooms: [], items: [] }, { decks, core, stairs } = surroundOf(plan, analyze(plan)) as Surround, [deck] = decks, flat = host.start.y === host.end.y;
    assert.equal(decks.length, 1);
    assert.deepEqual(flat ? [deck?.box[2], deck?.box[3]] : [deck?.box[3], deck?.box[2]], [flat ? 9200 : 6200, 1900], host.id);
    assert.equal(core.length, 1);
    assert.ok(stairs && (flat ? stairs.out.x : stairs.out.y) !== 0, `${host.id}: the door to the stairs looks along the landing`);
  }
});

test("Banyan keeps the building that was approved: the stairs in the free corner and a landing along the whole side", () => {
  const { decks, core, stairs, front } = surroundOf(banyanPlan, analyze(banyanPlan)) as Surround;
  assert.deepEqual(decks.map(({ box, landing }) => [...box, landing]), [[-200, -2100, 23800, 1900, true]]);
  assert.deepEqual(core, [[-200, -200, 6150, 2500]]);
  assert.deepEqual([front?.at, stairs?.at], [{ x: 11800, y: -200 }, { x: 2875, y: -200 }]);
  const floor = walkable(banyanPlan, analyze(banyanPlan)), stand = floor.spot("") ?? assert.fail();
  assert.equal(floor.room(stand.at), "");
});
