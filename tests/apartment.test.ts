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
/** A home of rooms on a grid whose columns and rows differ in size, some of them left out, with doors and windows on some of its walls. It can have courtyards, wings, parts that only touch at a corner, and several outside doors. */
function shaped(seed: number): Plan | undefined {
  const roll = dice(seed * 7919 + 1), size = 2 + Math.floor(roll() * 3), lines = () => Array.from({ length: size }).reduce<number[]>(all => [...all, all.at(-1) as number + 1500 + 100 * Math.floor(roll() * 25)], [0]), xs = lines(), ys = lines(), taken = new Set<string>(), walls: Wall[] = [], openings: Opening[] = [];
  for (let i = 0; i < size; i++) for (let j = 0; j < size; j++) if (roll() < 0.62) taken.add(`${i} ${j}`);
  const at = (i: number, j: number) => taken.has(`${i} ${j}`);
  const add = (i: number, j: number, across: boolean) => {
    const start = { x: xs[i] as number, y: ys[j] as number }, end = across ? { x: xs[i + 1] as number, y: start.y } : { x: start.x, y: ys[j + 1] as number }, long = Math.max(end.x - start.x, end.y - start.y), one = at(i, j), other = across ? at(i, j - 1) : at(i - 1, j);
    if (!one && !other) return;
    const id = `${across ? "h" : "v"}${i}.${j}`, outer = one !== other, pick = roll();
    walls.push({ id, start, end, thickness: outer ? 200 : 100 });
    // Many openings stand close to a corner, and some walls have two.
    const offset = 150 + 50 * Math.floor(roll() * 8), second = offset + 900 + 50 * (1 + Math.floor(roll() * 28)), kind = (pick: number): Opening["kind"] => outer ? (pick < 0.16 ? "door" : pick < 0.2 ? "passage" : "window") : "door";
    if (pick < (outer ? 0.6 : 0.9)) openings.push({ id: `o-${id}`, host: id, kind: kind(pick), offset, width: 900 });
    if (outer && pick < 0.3 && second + 1050 <= long) openings.push({ id: `p-${id}`, host: id, kind: kind(roll() / 2), offset: second, width: 900 });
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

test("no pillar of the landing stands in front of a door to it", () => {
  let doors = 0;
  for (const [name, plan, view, surround] of cases) {
    const { front, decks } = surround, landing = decks.find(one => one.landing);
    if (!front || !landing) continue;
    const { out } = front, deep = (out.x ? landing.box[2] : landing.box[3]) / 1000, trim = apartmentParts(surround, true).parts.get("trim") as Faces;
    for (const one of outward(plan, view)) {
      const at = { x: one.at.x + out.x * one.off, y: one.at.y + out.y * one.off };
      if (one.kind === "window" || one.out.x !== out.x || one.out.y !== out.y || !inside(landing.box, { x: at.x + out.x * 5, y: at.y + out.y * 5 })) continue;
      doors++;
      for (const part of [-0.48, -0.24, 0.003, 0.24, 0.48]) {
        const far = looks([(at.x + Math.abs(out.y) * part * one.width) / 1000, 1.5, (at.y + Math.abs(out.x) * part * one.width) / 1000], out, trim);
        assert.ok(far > deep - 0.05, `${name}: something is ${far.toFixed(2)} m in front of ${one.id}`);
      }
    }
  }
  assert.ok(doors > 100, `${doors} doors`);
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
      // Or another deck, and then one walks on to it.
      const next = decks.reduce((sum, { box: [a, b, c, d] }) => sum + (a + c === x || a === x + w ? Math.max(0, Math.min(y + h, b + d) - Math.max(y, b)) : b + d === y || b === y + h ? Math.max(0, Math.min(x + w, a + c) - Math.max(x, a)) : 0), 0);
      assert.equal(rails.reduce((sum, rail) => sum + long(rail), 0) + wall + next, 2 * (w + h), `${name} ${[x, y, w, h]}`);
    }
  }
});

test("nobody can walk off the landing or a balcony, or out of any door into the air", () => {
  const half = BODY_MM.width / 2;
  /** Whoever stands on a deck keeps half a body away from every railing of it. */
  const aired = (decks: Surround["decks"], p: Point) => decks.every(({ rails }) => rails.every(({ from, to, out }) => {
    const along = out.x ? p.y : p.x, [a, b] = out.x ? [from.y, to.y] : [from.x, to.x], off = (p.x - from.x) * out.x + (p.y - from.y) * out.y;
    return along < Math.min(a, b) || along > Math.max(a, b) || off > 1 || off < 1 - half;
  }));
  for (const [name, plan, view, { decks }] of cases) {
    const floor = walkable(plan, view), solid = [...view.solids.values()].flat(), held = (p: Point) => view.faces.some(({ outline }) => contains(outline, p)) || [...view.cuts.values(), ...solid].some(box => inside(box, p, -1)) || decks.some(({ box }) => inside(box, p, -1)) && aired(decks, p);
    for (const { at, out, off } of outward(plan, view)) {
      const way = { x: out.x * 9000, y: out.y * 9000 }, before = { x: at.x - out.x * (off + 300), y: at.y - out.y * (off + 300) };
      const there = floor.step(before, way);
      assert.ok(held(there), `${name} ends at ${there.x}, ${there.y}`);
      for (const side of [{ x: out.y * 30000, y: out.x * 30000 }, { x: -out.y * 30000, y: -out.x * 30000 }]) { const end = floor.step(there, side); assert.ok(held(end), `${name} goes on to ${end.x}, ${end.y}`); }
    }
  }
});

/** A home with these corners and openings, each by its wall, its distance from the start of the wall and its width. */
function drawn(corners: readonly (readonly [number, number])[], inner: readonly (readonly [number, number, number, number])[], openings: readonly (readonly [wall: number, kind: Opening["kind"], offset: number, width: number])[]): Plan {
  const at = corners.map(([x, y]) => ({ x, y })), walls = [...at.map((start, i): Wall => ({ id: `w${i}`, start, end: at[(i + 1) % at.length] as Point, thickness: 200 })), ...inner.map(([a, b, c, d], i): Wall => ({ id: `w${at.length + i}`, start: { x: a, y: b }, end: { x: c, y: d }, thickness: 100 }))];
  return { revision: 0, level: { id: "level", elevation: 0 }, home: "apartment", walls, openings: openings.map(([wall, kind, offset, width], i): Opening => ({ id: `o${i}`, host: `w${wall}`, kind, offset, width })), rooms: [], items: [] };
}
const around = (plan: Plan) => { const view = analyze(plan); return { view, ...surroundOf(plan, view) as Surround }; };

test("nobody walks through a railing", () => {
  const half = BODY_MM.width / 2;
  let crossed = 0;
  for (const [name, plan, view, { decks }] of cases) {
    const floor = walkable(plan, view);
    for (const { rails } of decks) for (const { from, to, out } of rails) for (const part of [0.1, 0.5, 0.9]) {
      const p = { x: from.x + (to.x - from.x) * part, y: from.y + (to.y - from.y) * part }, start = { x: p.x - out.x * (half + 60), y: p.y - out.y * (half + 60) }, here = floor.step(start, { x: 0, y: 0 });
      // Nobody can stand there, for instance in the corner beside a wall.
      if (Math.abs(here.x - start.x) + Math.abs(here.y - start.y) > 1) continue;
      const end = floor.step(start, { x: out.x * 3000, y: out.y * 3000 });
      crossed++;
      assert.ok((end.x - p.x) * out.x + (end.y - p.y) * out.y < 0, `${name}: through the railing at ${p.x}, ${p.y}`);
    }
  }
  assert.ok(crossed > 1000, `${crossed} places`);
});

test("an outside door stands on a deck with its whole width, or on none", () => {
  for (const [name, plan, view, { decks }] of cases) for (const { id, kind, out, at, off, width } of outward(plan, view)) if (kind !== "window") {
    const held = Array.from({ length: 31 }, (_, i) => { const along = (i / 30 - 0.5) * (width - 4), p = { x: at.x + out.x * (off + 5) + Math.abs(out.y) * along, y: at.y + out.y * (off + 5) + Math.abs(out.x) * along }; return decks.some(({ box: [x, y, w, h] }) => p.x >= x && p.x <= x + w && p.y >= y && p.y <= y + h); });
    assert.ok(held.every(one => one === held[0]), `${name}: ${id} is half in the air`);
  }
});

test("the corners that are filled keep away from the front of every window and door", () => {
  for (const [name, plan, view, { core }] of cases) for (const { id, out, at, off, width } of outward(plan, view)) {
    const reach = 2500, x = at.x + out.x * off, y = at.y + out.y * off, zone: Box = out.x ? [out.x < 0 ? x - reach : x, y - width / 2, reach, width] : [x - width / 2, out.y < 0 ? y - reach : y, width, reach];
    for (const [a, b, w, h] of core) assert.ok(a >= zone[0] + zone[2] || zone[0] >= a + w || b >= zone[1] + zone[3] || zone[1] >= b + h, `${name}: ${id} looks at the bricks`);
  }
  const filled = cases.filter(([, , , { core }]) => core.length).length;
  assert.ok(filled > 20, `${filled} homes with a filled corner`);
});

test("two doors beside each other share a balcony, whatever lies between them", () => {
  for (let gap = 150; gap <= 2000; gap += 50) {
    const plan = drawn([[0, 0], [9000, 0], [9000, 6000], [0, 6000]], gap < 200 ? [] : [[6100 - gap / 2, 0, 6100 - gap / 2, 6000]], [[0, "door", 4000, 900], [2, "door", 2000, 900], [2, "door", 2900 + gap, 900]]), { view, decks } = around(plan);
    const first = { x: 9000 - 2450, y: 6000 + 600 }, second = { x: 9000 - 2900 - gap - 450, y: 6000 + 600 };
    const holds = (p: Point) => decks.findIndex(({ box }) => inside(box, p, -1));
    assert.ok(holds(first) >= 0 && holds(second) >= 0, `${gap}: both doors have a place to stand`);
    const end = walkable(plan, view).step(first, { x: -(900 + gap), y: 0 }), shared = gap < 1800;
    assert.equal(Math.abs(end.x - second.x) < 2, shared, `${gap}: ends at ${end.x}`);
  }
});

test("a window in a recess looks across it, not at the bricks of the stairs", () => {
  const plan = drawn([[0, 0], [13000, 0], [13000, 8000], [10000, 8000], [10000, 4000], [4000, 4000], [4000, 8000], [0, 8000]], [[4000, 0, 4000, 4000], [9400, 0, 9400, 4000], [10000, 0, 10000, 4000]], [[6, "door", 1500, 900], [3, "window", 1500, 1200]]), surround = around(plan);
  const skin = apartmentParts(surround, true).parts.get("skin") as Faces;
  assert.ok(looks([10, 1.5, 5.9], { x: -1, y: 0 }, skin) >= 2.3);
  assert.ok(surround.stairs && surround.decks.length === 1);
});

test("with the front door on any side, the landing runs along that whole side and both its ends are open with a railing", () => {
  const corners = [{ x: 100, y: 100 }, { x: 9100, y: 100 }, { x: 9100, y: 6100 }, { x: 100, y: 6100 }], walls = corners.map((start, i): Wall => ({ id: `w${i}`, start, end: corners[(i + 1) % 4] as Point, thickness: 200 }));
  for (const host of walls) {
    const openings: Opening[] = [{ id: "front", host: host.id, kind: "door", offset: 1500, width: 900 }, ...walls.filter(wall => wall !== host).map(({ id }): Opening => ({ id: `o-${id}`, host: id, kind: "window", offset: 400, width: 1200 }))];
    const plan: Plan = { revision: 0, level: { id: "level", elevation: 0 }, home: "apartment", walls, openings, rooms: [], items: [] }, surround = surroundOf(plan, analyze(plan)) as Surround, { edges, decks, core, stairs, front } = surround, [deck] = decks, flat = host.start.y === host.end.y;
    assert.equal(decks.length, 1);
    assert.deepEqual(flat ? [deck?.box[2], deck?.box[3]] : [deck?.box[3], deck?.box[2]], [flat ? 9200 : 6200, 1900], host.id);
    // Nothing is built beside the home, so the building is exactly as large as the home.
    assert.deepEqual([core, stairs, edges.length], [[], undefined, 4], host.id);
    assert.deepEqual(deck?.rails.filter(({ out }) => (flat ? out.x : out.y) !== 0).map(long), [1900, 1900], `${host.id}: a railing at both ends`);
    // 25 cm from each end somebody who looks out from the middle of the landing has a pillar in front of them.
    const [x, y, w, h] = (deck ?? assert.fail()).box, { out } = front ?? assert.fail(), trim = apartmentParts(surround, true).parts.get("trim") as Faces;
    for (const end of [250, (flat ? w : h) - 250]) assert.ok(looks([(flat ? x + end : x + w / 2) / 1000, 1.5, (flat ? y + h / 2 : y + end) / 1000], out, trim) < 1, `${host.id}: a pillar at both ends`);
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
