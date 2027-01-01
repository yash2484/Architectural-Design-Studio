import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { willowPlan } from "../fixtures/willow.ts";
import { compare } from "../packages/compare/index.ts";
import { applyEdit, type Edit } from "../packages/plan/engine.ts";
import type { Plan } from "../packages/plan/model.ts";
import { isQuiet, placesOf } from "../studio/compare/places.ts";
import { areaDifference, areaRows, insteadOfList, lineOf } from "../studio/compare/words.ts";
import { useUnits } from "../studio/units.ts";

const edit = (plan: Plan, ...edits: Edit[]) => edits.reduce((now, one) => applyEdit(now, one, now.revision), plan);
const said = (next: Plan, before = willowPlan) => { const all = compare(before, next); return all.changes.map(change => { const { text, note } = lineOf(all, change); return note ? `${text} (${note})` : text; }); };
afterEach(() => useUnits("metric"));

test("changes are told with rooms and sizes, and never with an ID or a number of an object", () => {
  const bed = willowPlan.items.find(({ kind }) => kind === "bed"), door = willowPlan.openings.find(({ kind }) => kind === "door"), window = willowPlan.openings.find(({ kind }) => kind === "window");
  assert.ok(bed && door && window);
  const [x, y, w, h] = bed.footprint, lines = [
    ...said(edit(willowPlan, { type: "moveWall", id: "partition", delta: -300 })), ...said(edit(willowPlan, { type: "setThickness", id: "partition", thickness: 150 })),
    ...said(edit(willowPlan, { type: "moveItem", id: bed.id, x: x - 250, y })), ...said(edit(willowPlan, { type: "resizeItem", id: bed.id, width: w + 200, height: h })),
    ...said(edit(willowPlan, { type: "deleteOpening", id: window.id })), ...said(willowPlan, edit(willowPlan, { type: "deleteOpening", id: window.id })),
    ...said(edit(willowPlan, { type: "renameRoom", id: "bedroom-2", name: "Study" })), ...said(edit(willowPlan, { type: "setFinish", id: "bedroom-1", use: "walls", name: "sage" })),
  ];
  assert.deepEqual(lines, [
    "Wall between Bedroom 1 and Bedroom 2, 300 mm to the left", "Wall between Bedroom 1 and Bedroom 2, now 150 mm thick instead of 100 mm",
    "Bed in Bedroom 1, 250 mm to the left", "Bed in Bedroom 1, now 1800 × 2000 mm instead of 1600 × 2000 mm",
    "Window in Bedroom 1 removed", "New window in Bedroom 1",
    "Bedroom 2 is now called Study", "Bedroom 1, walls now sage instead of white",
  ]);
});

test("furniture is counted, with the right words for more than one", () => {
  const room = compare(willowPlan, willowPlan).a, living = room.view.faces.findIndex(face => face.room?.id === "living"), chairs = room.items.filter(item => item.room === living && item.kind === "dining-chair").map(({ id }) => id);
  const next = { ...willowPlan, items: willowPlan.items.filter(({ id }) => !chairs.includes(id)) };
  assert.deepEqual(said(next), [`Removed from Living: ${chairs.length} dining chairs`]);
  assert.deepEqual(said(willowPlan, next), [`New in Living: ${chairs.length} dining chairs`]);
  const shelves: Plan = { ...willowPlan, items: [...willowPlan.items, { id: "s1", kind: "bookshelf", footprint: [5000, 6900, 300, 300] }, { id: "s2", kind: "bookshelf", footprint: [5400, 6900, 300, 300] }, { id: "b", kind: "bench", footprint: [5800, 6900, 300, 300] }] };
  assert.deepEqual(said(shelves), ["New in Living: 2 bookshelves and bench"]);
});

test("what leans into a wall keeps the room it was in, and a turned piece has the sizes that the properties show", () => {
  const bed = willowPlan.items.find(({ kind }) => kind === "bed"), wall = willowPlan.walls.find(({ id }) => id === "hall-top");
  assert.ok(bed && wall);
  const [x, , w, h] = bed.footprint, leaning = said(edit(willowPlan, { type: "moveItem", id: bed.id, x, y: wall.start.y - h / 2 }));
  assert.equal(leaning.length, 1);
  assert.match(leaning[0] ?? "", /^Bed in Bedroom 1, /);
  const turned = edit(willowPlan, { type: "rotateItem", id: bed.id }), one = turned.items.find(({ id }) => id === bed.id);
  assert.ok(one);
  const was = compare(turned, turned).a.items.find(({ id }) => id === bed.id)?.box ?? [0, 0, 0, 0];
  assert.deepEqual([was[2], was[3]], [h, w]);
  const next = edit(turned, { type: "resizeItem", id: bed.id, width: one.footprint[2] + 100, height: one.footprint[3] }), is = compare(next, next).a.items.find(({ id }) => id === bed.id)?.box ?? [0, 0, 0, 0];
  const [line] = said(next, turned);
  assert.ok(line?.endsWith(`now ${is[2]} × ${is[3]} mm instead of ${h} × ${w} mm`), line);
});

test("lengths follow the units that are chosen", () => {
  useUnits("feet");
  assert.deepEqual(said(edit(willowPlan, { type: "moveWall", id: "partition", delta: -254 })), [`Wall between Bedroom 1 and Bedroom 2, 10" to the left`]);
});

test("the difference of two areas is the one between the numbers that are shown", () => {
  // 13.936 and 12.154 show as 13.94 and 12.15, and the exact difference would show as 1.78.
  assert.equal(areaDifference(13_936_000, 12_154_000), "−1.79 m²");
  assert.equal(areaDifference(12_154_000, 13_936_000), "+1.79 m²");
  assert.equal(areaDifference(12_154_000, 12_151_000), "");
  useUnits("feet");
  assert.equal(areaDifference(13_936_000, 12_154_000), "−19.2 sq ft");
});

test("one sentence stands in the place of the list", () => {
  const blank: Plan = { revision: 0, level: { id: "g", elevation: 0 }, walls: [], openings: [], rooms: [], items: [] };
  assert.match(insteadOfList(compare(blank, blank)), /still empty/);
  assert.match(insteadOfList(compare(blank, willowPlan)), /^The first plan has no walls yet/);
  assert.match(insteadOfList(compare(willowPlan, willowPlan)), /^Nothing is different/);
  assert.equal(insteadOfList(compare(willowPlan, edit(willowPlan, { type: "deleteItem", id: "item-0" }))), "");
});

test("the table tells another name, and nothing for a room without a partner", () => {
  const rows = areaRows(compare(willowPlan, edit(willowPlan, { type: "renameRoom", id: "bedroom-2", name: "Study" })));
  assert.deepEqual(rows.filter(({ other }) => other).map(({ name, other }) => [name, other]), [["Bedroom 2", "Study"]]);
  assert.ok(rows.every(({ a, b }) => a === b));
});

test("marks: where a wall was and is, one place for things that stand together, and a number for each", () => {
  const all = compare(willowPlan, edit(willowPlan, { type: "moveWall", id: "partition", delta: -300 })), change = all.changes[0];
  assert.ok(change);
  const a = placesOf(all, change, "a"), b = placesOf(all, change, "b");
  assert.deepEqual([a.shapes.length, a.numbers.length, a.was.length, b.shapes.length, b.was.length], [1, 1, 0, 1, 1]);
  assert.equal((a.numbers[0]?.x ?? 0) - (b.numbers[0]?.x ?? 0), 300);
  const gone = compare(willowPlan, { ...willowPlan, items: willowPlan.items.filter(({ kind }) => kind !== "dining-chair") });
  const chairs = gone.changes[0];
  assert.ok(chairs); assert.ok(placesOf(gone, chairs, "a").shapes.length <= 2); assert.equal(placesOf(gone, chairs, "b").shapes.length, 0);
  assert.equal(isQuiet(chairs), false);
});
