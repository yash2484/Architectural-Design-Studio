import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { banyanPlan } from "../fixtures/banyan.ts";
import { earlierWillow, willowPlan } from "../fixtures/willow.ts";
import { type Change, type Comparison, compare } from "../packages/compare/index.ts";
import { suggest } from "../packages/layout/index.ts";
import { suggestPlates } from "../packages/layout/sockets.ts";
import { addRoom } from "../packages/plan/add-room.ts";
import { analyze, applyEdit, applyProposal, type Edit } from "../packages/plan/engine.ts";
import { FURNITURE_KINDS, furnitureBounds } from "../packages/plan/furniture.ts";
import { axis } from "../packages/plan/geometry.ts";
import type { Item, Plan, Wall } from "../packages/plan/model.ts";

const edit = (plan: Plan, ...edits: Edit[]) => edits.reduce((now, one) => applyEdit(now, one, now.revision), plan);
const only = ({ changes }: Comparison) => { assert.equal(changes.length, 1, JSON.stringify(changes.map(({ about, act }) => [about, act]))); return changes[0] as Change; };
const as = <About extends Change["about"]>(change: Change, about: About) => { assert.equal(change.about, about); return change as Extract<Change, { about: About }>; };
const blank: Plan = { revision: 0, level: { id: "ground", elevation: 0 }, walls: [], openings: [], rooms: [], items: [] };
const wall = (id: string, x: number, y: number, u: number, v: number, thickness = 200): Wall => ({ id, start: { x, y }, end: { x: u, y: v }, thickness });
const box = [wall("north", 0, 0, 8000, 0), wall("east", 8000, 0, 8000, 5000), wall("south", 0, 5000, 8000, 5000), wall("west", 0, 0, 0, 5000)];

/** Everything that a change is about, as it is in the first and the second plan. */
function ids(change: Change): [string[], string[]] {
  const links: { a: unknown; b: unknown }[] = change.about === "wall" ? [...change.walls, ...change.openings] : change.about === "opening" ? [...change.openings] : change.about === "item" ? [...change.items]
    : change.about === "plate" ? [...change.plates] : change.about === "lock" ? [...change.ids] : [...change.walls, ...change.openings, ...change.rooms];
  const name = (one: unknown) => one === undefined ? [] : [typeof one === "object" && one && "id" in one ? String(one.id) : String(one)];
  return [links.flatMap(({ a }) => name(a)).sort(), links.flatMap(({ b }) => name(b)).sort()];
}
/** A change without the order of its parts, and seen from the first plan or from the second. */
function told(change: Change, back: boolean) {
  const [a, b] = ids(change), turn = { added: "removed", removed: "added", changed: "changed", rearranged: "rearranged" } as const;
  const shift = "shift" in change ? [change.shift.x, change.shift.y].map(mm => (back ? -mm : mm) + 0) : [];
  const finishes = "finishes" in change ? change.finishes.map(({ use, from, to }) => back ? [use, to, from] : [use, from, to]) : [];
  return JSON.stringify([change.about, back ? turn[change.act] : change.act, back ? [b, a] : [a, b], shift, finishes]);
}
function mirrors(a: Plan, b: Plan) {
  const there = compare(a, b), back = compare(b, a);
  assert.equal(there.same, back.same);
  assert.deepEqual(back.changes.map(one => told(one, true)).sort(), there.changes.map(one => told(one, false)).sort());
  const rooms = ({ rooms }: Comparison, swap: boolean) => rooms.map(({ a: i, b: j }) => swap ? `${j} ${i}` : `${i} ${j}`).sort();
  assert.deepEqual(rooms(back, true), rooms(there, false));
  return there;
}

describe("single changes of one home", () => {
  test("equal plans have none, whatever their revision, order and IDs", () => {
    for (const plan of [willowPlan, banyanPlan, earlierWillow, blank]) {
      const shuffled = { ...plan, revision: 40, walls: plan.walls.toReversed(), items: plan.items.toReversed().map(item => plan === earlierWillow ? item : { ...item, id: `again-${item.id}` }), rooms: plan.rooms.toReversed() };
      const found = mirrors(plan, shuffled);
      assert.ok(found.same); assert.deepEqual(found.changes, []);
    }
  });

  test("a wall that moves is one change with its doors, and not one for every wall that reaches to it", () => {
    const change = as(only(mirrors(willowPlan, edit(willowPlan, { type: "moveWall", id: "partition", delta: -300 }))), "wall");
    assert.deepEqual([change.act, change.shift, change.walls.length, change.openings.length], ["changed", { x: -300, y: 0 }, 1, 0]);
    const hall = as(only(mirrors(willowPlan, edit(willowPlan, { type: "moveWall", id: "hall-top", delta: 50 }))), "wall");
    assert.deepEqual(hall.openings.map(({ a }) => a?.id).sort(), willowPlan.openings.filter(({ host }) => host === "hall-top").map(({ id }) => id).sort());
  });

  test("openings keep their distance from a wall that moved, so they moved with it", () => {
    const plan: Plan = { ...blank, walls: box, openings: [{ id: "w", host: "north", kind: "window", offset: 3000, width: 1200 }, { id: "d", host: "south", kind: "door", offset: 5000, width: 900 }] };
    const change = as(only(mirrors(plan, edit(plan, { type: "moveWall", id: "west", delta: -400 }))), "wall");
    assert.equal(change.walls[0]?.a?.id, "west"); assert.deepEqual(change.openings.map(({ a }) => a?.id).sort(), ["d", "w"]);
  });

  test("walls come and go, and get another thickness or length", () => {
    const plan = { ...blank, walls: box }, inner = edit(plan, { type: "createWall", wall: wall("m", 3000, 0, 3000, 5000, 100) });
    assert.equal(as(only(mirrors(plan, inner)), "wall").act, "added"); assert.equal(as(only(compare(inner, plan)), "wall").act, "removed");
    assert.ok(as(only(mirrors(inner, edit(inner, { type: "setThickness", id: "m", thickness: 150 }))), "wall").thicker);
    const loose = { ...plan, walls: [...box, wall("m", 3000, 0, 3000, 2000, 100)] }, longer = { ...plan, walls: [...box, wall("m", 3000, 0, 3000, 2600, 100)] };
    const change = as(only(mirrors(loose, longer)), "wall");
    assert.ok(change.longer && !change.thicker && change.shift.x === 0);
  });

  test("the same wall drawn in two pieces looks the same", () => {
    const plan = { ...blank, walls: [...box, wall("m", 3000, 0, 3000, 5000, 100)], openings: [{ id: "d", host: "m", kind: "passage" as const, offset: 1000, width: 900 }] };
    const pieces = { ...plan, walls: [...box, wall("p", 3000, 2500, 3000, 0, 100), wall("q", 3000, 2500, 3000, 5000, 100)], openings: [{ id: "e", host: "p", kind: "passage" as const, offset: 600, width: 900 }] };
    assert.deepEqual(mirrors(plan, pieces).changes, []);
  });

  test("a room drawn beside the home is one change", () => {
    let n = 0;
    const { plan } = addRoom(willowPlan, { x: 11300, y: 500 }, { x: 14400, y: 3300 }, { wall: () => `wall-${n++}`, room: { id: "study", name: "Study" } });
    assert.equal(as(only(mirrors(willowPlan, plan)), "room").act, "added");
  });

  test("names and finishes of rooms", () => {
    assert.ok(as(only(mirrors(willowPlan, edit(willowPlan, { type: "renameRoom", id: "bedroom-2", name: "Study" }))), "room").renamed);
    const floors = as(only(mirrors(willowPlan, edit(willowPlan, { type: "setFinish", id: "bedroom-1", use: "floor", name: "carpet" }, { type: "setFinish", id: "bedroom-2", use: "floor", name: "carpet" }))), "room");
    assert.equal(floors.rooms.length, 2); assert.deepEqual(floors.finishes, [{ use: "floor", from: "boards", to: "carpet" }]);
    // The look a room has anyway is no change, although the plan stores it now.
    assert.deepEqual(compare(willowPlan, edit(willowPlan, { type: "setFinish", id: "living", use: "walls", name: "white" })).changes, []);
  });

  test("doors turn, widen, slide, come, go and give way to others", () => {
    const door = willowPlan.openings.find(({ kind, hinge }) => kind === "door" && hinge !== "max");
    assert.ok(door);
    const turned = as(only(mirrors(willowPlan, edit(willowPlan, { type: "setDoorSwing", id: door.id, hinge: "max", swing: door.swing ?? "negative" }))), "opening");
    assert.ok(turned.turned && !turned.wider);
    const gone = edit(willowPlan, { type: "deleteOpening", id: door.id });
    assert.equal(as(only(mirrors(willowPlan, gone)), "opening").act, "removed");
    const passage = { ...gone, openings: [...gone.openings, { id: "other", host: door.host, kind: "passage" as const, offset: door.offset, width: door.width }] };
    assert.ok(as(only(mirrors(willowPlan, passage)), "opening").swapped);
    const narrow = as(only(mirrors(willowPlan, edit(willowPlan, { type: "resizeOpening", id: door.id, offset: door.offset, width: door.width - 50 }))), "opening");
    assert.deepEqual([narrow.wider, narrow.shift], [true, { x: 0, y: 0 }]);
    const slid = as(only(mirrors(willowPlan, edit(willowPlan, { type: "resizeOpening", id: door.id, offset: door.offset + 20, width: door.width }))), "opening");
    assert.equal(Math.abs(slid.shift.x + slid.shift.y), 20);
  });

  test("furniture that moved together is one change, and many moves in one room are one as well", () => {
    const living = compare(willowPlan, willowPlan).a.items.filter(({ room }) => room === compare(willowPlan, willowPlan).a.view.faces.findIndex(({ room }) => room?.id === "living"));
    assert.ok(living.length > 5);
    const move = (by: (i: number) => number, many: number) => ({ ...willowPlan, items: willowPlan.items.map((item): Item => { const i = living.findIndex(({ id }) => id === item.id), [x, y, w, h] = item.footprint; return i < 0 || i >= many ? item : { ...item, footprint: [x + by(i), y, w, h] }; }) });
    const together = as(only(mirrors(willowPlan, move(() => 30, 3))), "item");
    assert.deepEqual([together.act, together.items.length, together.shift], ["changed", 3, { x: 30, y: 0 }]);
    const apart = as(only(mirrors(willowPlan, move(i => 10 + i, 6))), "item");
    assert.deepEqual([apart.act, apart.items.length], ["rearranged", 6]);
    assert.equal(mirrors(willowPlan, move(i => 10 + i, 4)).changes.length, 4);
  });

  test("a piece in the place of another one, and one that only grew", () => {
    const sofa = willowPlan.items.find(({ kind }) => kind === "sofa");
    assert.ok(sofa);
    const others = willowPlan.items.filter(item => item !== sofa), [x, y, w, h] = sofa.footprint;
    const bench = as(only(mirrors(willowPlan, { ...willowPlan, items: [...others, { id: "bench", kind: "bench", footprint: sofa.footprint, rotation: sofa.rotation ?? 0 }] })), "item");
    assert.ok(bench.swapped);
    const grown = as(only(mirrors(willowPlan, { ...willowPlan, items: [...others, { ...sofa, footprint: [x, y, w + 200, h] }] })), "item");
    assert.deepEqual([grown.resized, grown.shift], [true, { x: 0, y: 0 }]);
  });

  test("switches and sockets are one change, and locks one each way", () => {
    let n = 0;
    const wired = applyProposal(willowPlan, suggestPlates(willowPlan, [], kind => `${kind}-${n++}`), willowPlan.revision);
    assert.equal(as(only(mirrors(willowPlan, wired)), "plate").plates.length, wired.plates?.length);
    // They go with a wall that moves, and say nothing about it.
    const moved = mirrors(wired, edit(wired, { type: "moveWall", id: "partition", delta: -50 }));
    assert.equal(moved.changes.filter(({ about }) => about === "wall").length, 1);
    assert.equal(as(only(mirrors(willowPlan, edit(willowPlan, { type: "lock", id: "living", locked: true }, { type: "lock", id: "partition", locked: true }))), "lock").ids.length, 2);
  });
});

/** Small repeatable numbers, so that a failure can be looked at again. */
function dice(seed: number) { let now = seed; return (below: number) => { now = (now * 1103515245 + 12345) % 2147483648; return Math.floor(now / 2147483648 * below); }; }
const pick = <T>(all: readonly T[], roll: (below: number) => number) => all[roll(all.length)] as T;

/** One edit that somebody could make and that can be seen, or nothing if the engine refuses it. */
function attempt(plan: Plan, roll: (below: number) => number, n: number): { plan: Plan; id: string } | undefined {
  const item = pick(plan.items, roll), o = pick(plan.openings, roll), w = pick(plan.walls, roll), room = pick(plan.rooms, roll), [x, y, width, height] = item.footprint, by = (1 + roll(12)) * (roll(2) ? 50 : -50);
  const edits: [Edit, string][] = [
    [{ type: "moveItem", id: item.id, x: x + by, y: y - by }, item.id], [{ type: "rotateItem", id: item.id }, item.id], [{ type: "deleteItem", id: item.id }, item.id],
    [{ type: "resizeItem", id: item.id, width: width + 50, height: height + 20 }, item.id], [{ type: "createItem", item: { id: `new-${n}`, kind: pick(FURNITURE_KINDS, roll), footprint: [roll(9000), roll(6000), 430, 410] } }, `new-${n}`],
    [{ type: "moveWall", id: w.id, delta: by }, w.id], [{ type: "setThickness", id: w.id, thickness: w.thickness + 20 }, w.id],
    [{ type: "resizeOpening", id: o.id, offset: Math.max(0, o.offset + by), width: o.width }, o.id], [{ type: "resizeOpening", id: o.id, offset: o.offset, width: o.width + by }, o.id], [{ type: "deleteOpening", id: o.id }, o.id],
    [{ type: "renameRoom", id: room.id, name: `Room ${n}` }, room.id], [{ type: "setFinish", id: room.id, use: "floor", name: room.floor === "stone" ? "carpet" : "stone" }, room.id],
    [{ type: "setFinish", id: room.id, use: "walls", name: room.walls === "sage" ? "clay" : "sage" }, room.id],
  ];
  const [one, id] = pick(edits, roll);
  try { const next = applyEdit(plan, one, plan.revision); return { plan: next, id }; } catch { return undefined; }
}
const shows = ({ changes, a, b }: Comparison, id: string) => changes.some(change => ids(change).some(all => all.includes(id)) || change.about === "room" && change.rooms.some(({ a: i, b: j }) => i !== undefined && a.view.faces[i]?.room?.id === id || j !== undefined && b.view.faces[j]?.room?.id === id));

for (const [name, home, rolls] of [["Willow", willowPlan, 300], ["Banyan", banyanPlan, 160]] as const) describe(`random edits of ${name}`, () => {
  test("every single edit is found, in a short list", () => {
    const roll = dice(7);
    let tried = 0;
    for (let n = 0; n < rolls; n++) {
      const next = attempt(home, roll, n);
      if (!next) continue;
      tried++;
      const found = mirrors(home, next.plan);
      assert.ok(found.same); assert.ok(shows(found, next.id), `edit ${n} of ${next.id}`); assert.ok(found.changes.length <= 1, `edit ${n} of ${next.id}: ${JSON.stringify(found.changes.map(one => [one.about, one.act, ids(one)]))}`);
    }
    assert.ok(tried > rolls / 3, `${tried}`);
  });
  test("a row of edits reads the same both ways, and areas are those of the engine", () => {
    for (let seed = 1; seed <= 15; seed++) {
      const roll = dice(seed * 91);
      let plan: Plan = home;
      for (let n = 0; n < 14; n++) plan = attempt(plan, roll, n)?.plan ?? plan;
      const found = mirrors(home, plan), view = analyze(plan);
      assert.ok(found.same, `seed ${seed}`); assert.ok(found.changes.length > 0);
      assert.deepEqual(found.b.view.faces.map(({ areaMm2 }) => areaMm2), view.faces.map(({ areaMm2 }) => areaMm2));
      for (const [i, count] of [[0, found.a.view.faces.length], [1, found.b.view.faces.length]] as const) assert.deepEqual(found.rooms.flatMap(pair => pair[i ? "b" : "a"] ?? []).sort((x, y) => x - y), Array.from({ length: count }, (_, k) => k));
    }
  });
});

describe("the same home or another one", () => {
  const homes = ([[11400, 7800, 2, "open"], [9000, 9000, 2, "separate"]] as const).flatMap(([width, depth, bedrooms, kitchen]) => { const found = suggest({ version: 1, width, depth, bedrooms, bathrooms: 1, kitchen, entry: "west" } as never); return [found.kind === "options" ? found.options.map(({ plan }) => plan) : []]; });
  test("layouts that only share their outside walls are two homes, although their IDs are the same", () => {
    for (const all of homes) { assert.ok(all.length > 1); const [first, second] = all; if (first && second) { const found = mirrors(first, second); assert.equal(found.same, false); assert.deepEqual(found.changes, []); } }
    assert.equal(mirrors(willowPlan, banyanPlan).same, false);
    for (const plan of homes.flat()) assert.equal(mirrors(willowPlan, plan).same, false);
  });
  test("a copy stays the same home when every inner wall of it moved", () => {
    for (const plan of [willowPlan, banyanPlan, ...homes.flat()]) {
      const inner = plan.walls.filter(({ thickness }) => thickness < Math.max(...plan.walls.map(wall => wall.thickness)));
      let next = plan, moved = 0;
      for (const { id } of inner) for (const delta of [30, -30, 10, -10]) { try { next = applyEdit(next, { type: "moveWall", id, delta }, next.revision); moved++; break; } catch { /* Something is in its way. */ } }
      assert.ok(moved > 0); assert.ok(mirrors(plan, next).same, `${moved} of ${inner.length}`);
    }
  });
  test("a home without furniture stays the same when its only inner wall moved", () => {
    const plan = (x: number) => ({ ...blank, walls: [...box, wall("m", x, 0, x, 5000, 100)] });
    assert.ok(mirrors(plan(3000), plan(3600)).same);
  });
  test("blank plans", () => {
    assert.ok(mirrors(blank, { ...blank }).same);
    const found = mirrors(blank, willowPlan);
    assert.equal(found.same, false); assert.equal(found.rooms.length, willowPlan.rooms.length); assert.ok(found.rooms.every(({ a }) => a === undefined));
  });
});

describe("rooms side by side", () => {
  const names = ({ a, b, rooms }: Comparison) => rooms.map(({ a: i, b: j }) => `${i === undefined ? "None" : a.view.faces[i]?.room?.name} / ${j === undefined ? "None" : b.view.faces[j]?.room?.name}`).sort();
  const row = (...rooms: string[]): Plan => ({
    ...blank, walls: [wall("n", 0, 0, rooms.length * 3000, 0), wall("s", 0, 3000, rooms.length * 3000, 3000), ...Array.from({ length: rooms.length + 1 }, (_, i) => wall(`w${i}`, i * 3000, 0, i * 3000, 3000))],
    rooms: rooms.map((name, i) => ({ id: `r${i}`, name, anchor: { x: i * 3000 + 1500, y: 1500 } })),
  });
  test("other homes pair by name, then by what there is once in both", () => {
    const one = row("Living", "Bath", "Entry", "Bedroom 1", "Bedroom 2"), two = { ...row("Bathroom", "Hall", "Living and kitchen", "Bedroom 1", "Kids", "Store", "Porch", "Cellar") };
    const moved = { ...two, walls: two.walls.map(each => ({ ...each, start: { x: each.start.x, y: each.start.y + 9000 }, end: { x: each.end.x, y: each.end.y + 9000 } })), rooms: two.rooms.map(room => ({ ...room, anchor: { x: room.anchor.x, y: room.anchor.y + 9000 } })) };
    const found = mirrors(one, moved);
    assert.equal(found.same, false);
    assert.deepEqual(names(found), ["Bath / Bathroom", "Bedroom 1 / Bedroom 1", "Bedroom 2 / None", "Entry / Hall", "Living / Living and kitchen", "None / Cellar", "None / Kids", "None / Porch", "None / Store"]);
  });
  test("in a changed home a room without a partner stands alone", () => {
    const plan = row("Living", "Bath", "Bedroom"), merged = applyProposal(plan, [{ type: "unassignRoom", id: "r1" }, { type: "deleteWall", id: "w1" }], 0);
    const found = mirrors(plan, merged);
    assert.ok(found.same); assert.deepEqual(names(found), ["Bath / None", "Bedroom / Bedroom", "Living / Living"]);
    assert.equal(as(only(found), "room").act, "removed");
  });
  test("areas never come from anywhere but the engine", () => {
    for (const plan of [willowPlan, banyanPlan]) { const { a } = compare(plan, plan), view = analyze(plan); assert.equal(a.view.netAreaMm2, view.netAreaMm2); }
  });
});

test("walls and furniture are where the drawing has them", () => {
  const { a } = compare(willowPlan, willowPlan);
  for (const { item, box: found } of a.items) assert.deepEqual(found, furnitureBounds(item));
  for (const { wall: one, run } of a.walls) assert.deepEqual(run, axis(one));
});
