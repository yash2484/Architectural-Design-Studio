import assert from "node:assert/strict";
import { test } from "node:test";
import { outline, verify } from "../eval/plans/check.ts";
import { bounds, contradictions } from "../eval/plans/contradictions.ts";
import { distinct } from "../eval/plans/distinct.ts";
import { feasible } from "../eval/plans/feasible.ts";
import { unsupported } from "../eval/plans/unsupported.ts";
import { piece } from "../fixtures/willow.ts";
import type { Brief } from "../packages/layout/brief.ts";
import { analyze } from "../packages/plan/engine.ts";
import { furnitureBounds } from "../packages/plan/furniture.ts";
import type { Box, FurnitureKind, Item, Opening, Plan, Wall } from "../packages/plan/model.ts";

const home = (id: string) => {
  const found = feasible.find(each => each.id === id);
  assert.ok(found, id);
  return found;
};
// Bedroom 1, bath and bedroom 2 above a hall from side to side, and the living room with an open kitchen below it.
const rows = home("home-05");
// Bedroom 1, bath and bedroom 2 from north to south, a hall of 1,100 mm with the front door, and the living room in the east.
const columns = home("home-07");

const wall = (plan: Plan, id: string, change: (wall: Wall) => Partial<Wall>): Plan => ({ ...plan, walls: plan.walls.map(each => each.id === id ? { ...each, ...change(each) } : each) });
const opening = (plan: Plan, id: string, change: Partial<Opening>): Plan => ({ ...plan, openings: plan.openings.map(each => each.id === id ? { ...each, ...change } : each) });
const without = (plan: Plan, id: string): Plan => ({ ...plan, openings: plan.openings.filter(each => each.id !== id), items: plan.items.filter(each => each.id !== id) });
const add = (plan: Plan, kind: FurnitureKind, box: Box, rotation: 0 | 90 | 180 | 270 = 0): Plan => ({ ...plan, items: [...plan.items, { ...piece(kind, box, rotation), id: `extra-${plan.items.length}` }] });
const item = (plan: Plan, kind: FurnitureKind): Item => { const found = plan.items.find(each => each.kind === kind); assert.ok(found, kind); return found; };
const moved = (plan: Plan, id: string, change: (item: Item) => Partial<Item>): Plan => ({ ...plan, items: plan.items.map(each => each.id === id ? { ...each, ...change(each) } : each) });
/** The wall that runs along a line, and its ends moved with it where they lie on another. */
function shift(plan: Plan, axis: "x" | "y", from: number, to: number): Plan {
  assert.ok(plan.walls.some(({ start, end }) => start[axis] === from && end[axis] === from), `no wall on ${axis} ${from}`);
  const at = (point: Wall["start"]) => point[axis] === from ? { ...point, [axis]: to } : point;
  return { ...plan, walls: plan.walls.map(each => ({ ...each, start: at(each.start), end: at(each.end) })) };
}
const opener = (plan: Plan, id: string) => { const found = plan.openings.find(each => each.id === id); assert.ok(found, id); return found; };
const breaks = (brief: Brief, plan: Plan, rule: RegExp) => { const wrong = verify(brief, plan); assert.ok(wrong.some(text => rule.test(text)), `${rule} is not in:\n${wrong.join("\n")}`); };
const holds = (brief: Brief, plan: Plan) => assert.deepEqual(verify(brief, plan), []);

test("every witness passes, and its rooms are as large as the plan engine measures them", () => {
  assert.equal(feasible.length, 60);
  for (const { id, brief, witness } of feasible) assert.deepEqual(verify(brief, witness), [], id);
  for (const { id, brief, witness } of feasible) {
    const { areas } = outline(brief, witness), { faces } = analyze(witness);
    assert.deepEqual(new Map(faces.map(face => [face.room?.id, face.areaMm2])), new Map(faces.map(face => [face.room?.id, areas.get(face.room?.id ?? "")])), id);
    assert.equal(faces.length, areas.size, id);
  }
});

test("the checker names a wall that breaks a rule", () => {
  const { brief, witness } = rows, outer = witness.walls.find(({ start, end }) => start.y === 100 && end.y === 100) as Wall, inner = witness.walls.find(({ start, end }) => start.y === 4950 && end.y === 4950) as Wall;
  breaks(brief, wall(witness, outer.id, () => ({ thickness: 250 })), /^walls: .*250 mm thick instead of 200/);
  breaks(brief, wall(witness, inner.id, () => ({ thickness: 120 })), /^walls: .*120 mm thick instead of 100/);
  breaks({ ...brief, width: brief.width + 10 }, witness, /^walls: /);
  breaks({ ...brief, depth: brief.depth - 10 }, witness, /^walls: the home is larger/);
});

test("the checker names a room that breaks a rule", () => {
  const { brief, witness } = rows;
  breaks(brief, { ...witness, rooms: witness.rooms.filter(({ id }) => id !== "bath") }, /^rooms: there is no bath/);
  breaks(brief, { ...witness, rooms: witness.rooms.filter(({ id }) => id !== "hall") }, /^rooms: an enclosed space has no name/);
  breaks(brief, { ...witness, rooms: witness.rooms.map(room => room.id === "hall" ? { ...room, id: "study" } : room) }, /^rooms: study is no room/);
  breaks({ ...brief, kitchen: "separate" }, witness, /^rooms: there is no kitchen/);
  // The bath is 2,060 mm wide.
  breaks(brief, shift(witness, "x", 3750, 4050), /^clear: bath has no clear 1800/);
  holds(brief, shift(witness, "x", 3750, 3751));
  breaks({ ...brief, areas: { living: { min: 40_000_000 } } }, witness, /^area: living has 37\.03 m² and needs 40/);
  breaks({ ...brief, areas: { bath: { min: 9_000_000 } } }, witness, /^area: bath/);
  const names: Readonly<Record<string, string>> = { "bedroom-1": "bedroom-2", "bedroom-2": "bedroom-1" };
  breaks(brief, { ...witness, rooms: witness.rooms.map(room => ({ ...room, id: names[room.id] ?? room.id })) }, /^main bedroom: bedroom-2 is larger/);
});

test("the checker names a hall that is too narrow, also in one place only", () => {
  const { brief, witness } = rows;
  // The hall has 1,100 mm between the walls at 3,750 and 4,950.
  breaks(brief, shift(witness, "y", 4950, 4840), /^hall: /);
  holds(brief, shift(witness, "y", 4950, 4850));
  // A stub leaves 700 mm beside it.
  breaks(brief, { ...witness, walls: [...witness.walls, { id: "stub", start: { x: 7800, y: 3750 }, end: { x: 7800, y: 4150 }, thickness: 100 }] }, /^hall: /);
});

test("the checker names a door or window that breaks a rule", () => {
  const { brief, witness } = rows, bath = opener(witness, "door-4"), first = opener(witness, "door-3");
  breaks(brief, opening(witness, "door-5", { offset: opener(witness, "door-5").offset - 60 }), /^corner: door-5/);
  holds(brief, opening(witness, "door-5", { offset: opener(witness, "door-5").offset - 1 }));
  breaks(brief, opening(witness, "door-4", { width: 780 }), /^door width: door-4 is 780/);
  holds(brief, opening(witness, "door-4", { width: 799 }));
  breaks(brief, opening(witness, "front-1", { width: 880 }), /^door width: front-1 is 880 mm wide and needs 900/);
  breaks(brief, { ...witness, openings: [...witness.openings, { ...bath, id: "twin", offset: bath.offset + 300 }] }, /^openings: .* overlaps another/);
  breaks({ ...brief, neighbours: ["north"] }, witness, /^neighbour: .* in the north/);
  breaks({ ...brief, neighbours: ["north", "west"] }, witness, /^window: bedroom-1 has 0 mm/);
  breaks(brief, { ...witness, openings: witness.openings.filter(({ kind }) => kind !== "window") }, /^window: living has 0 mm/);
  breaks({ ...brief, entry: "north" }, witness, /^front door: it is in the south and not in the north/);
  breaks(brief, without(witness, "front-1"), /^front door: there are 0/);
  breaks(brief, { ...witness, openings: [...witness.openings, { ...opener(witness, "front-1"), id: "back", offset: 6000 }] }, /^front door: there are 2/);
  const { hinge: _, swing: __, ...gap } = opener(witness, "front-1");
  breaks(brief, { ...witness, openings: witness.openings.map(each => each.id === "front-1" ? { ...gap, kind: "passage" } : each) }, /^front door: the way in is a passage/);
  breaks(brief, { ...witness, openings: witness.openings.map(each => each.id === "front-1" ? { ...each, host: first.host.replace(/.*/, witness.walls.find(({ start, end }) => start.y === 100 && end.y === 100)?.id ?? ""), offset: 600 } : each) }, /^front door: it leads into bedroom-1/);
});

test("the checker refuses a way through a bedroom", () => {
  const { brief, witness } = rows, between = witness.walls.find(({ start, end }) => start.x === 3750 && end.x === 3750) as Wall;
  const plan = { ...without(witness, "door-4"), openings: [...without(witness, "door-4").openings, { id: "ensuite", host: between.id, kind: "passage" as const, offset: 1500, width: 900 }] };
  breaks(brief, plan, /^ways: bath does not open from the hall or the living room/);
  breaks(brief, plan, /^ways: bath is only reached through a private room/);
  breaks(brief, plan, /^walk: nobody gets into bath/);
  // As a second way into the bath it is allowed.
  assert.ok(!verify(brief, { ...witness, openings: [...witness.openings, ...plan.openings.slice(-1)] }).some(text => /^(ways|walk: nobody gets into)/.test(text)));
});

test("the checker names furniture that is missing or too small", () => {
  const { brief, witness } = rows;
  for (const [kind, text] of [["sofa", "living has no sofa"], ["dining-table", "living has no dining table"], ["dining-chair", "living has no dining table with four chairs"], ["sink-counter", "living has no sink"], ["hob-counter", "living has no hob"],
    ["fridge", "living has no fridge"], ["toilet", "bath has no toilet"], ["vanity", "bath has no washbasin"], ["bathtub", "bath has no shower or bathtub"], ["bed", "bedroom-1 has no bed"], ["wardrobe", "bedroom-1 has no wardrobe"]] as const)
    breaks(brief, without(witness, item(witness, kind).id), new RegExp(`^furniture: ${text}`));
  const bed = item(witness, "bed").id;
  breaks(brief, moved(witness, bed, ({ footprint: [x, y, , h] }) => ({ footprint: [x, y, 1300, h] })), /^furniture: bedroom-1 has no bed of 1400/);
  breaks(brief, moved(witness, item(witness, "dining-chair").id, () => ({ footprint: [3000, 5200, 420, 500] })), /^furniture: living has no dining table with four chairs/);
});

test("the checker names furniture that is in the way of something, with the allowances of the studio", () => {
  const { brief, witness } = rows, [x, y, w, h] = item(witness, "bed").footprint;
  breaks(brief, add(witness, "plant", [x + w - 50, y + 1000, 300, 300]), /^overlap: .*\(bed\) and .*\(plant\) overlap/);
  holds(brief, add(witness, "plant", [x + w - 1, y + h - 300, 300, 300]));
  breaks(brief, add(witness, "plant", [150, 3000, 300, 300]), /^overlap: .*\(plant\) stands in a wall/);
  holds(brief, add(witness, "rug", [x - 200, y + 1200, w + 400, 1200]));
  // The door of bedroom 1 swings over the square that ends at its hinge.
  const door = opener(witness, "door-3"), left = 100 + door.offset;
  breaks(brief, add(witness, "plant", [left + 500, 3300, 200, 200]), /^swing: .*\(plant\) is in the way of door-3/);
  breaks(brief, add(witness, "wall-cabinet", [left + 500, 3300, 200, 200]), /^swing: .*\(wall-cabinet\) is in the way of door-3/);
  // The far corner of that square lies outside the quarter circle.
  assert.ok(!verify(brief, add(witness, "plant", [left + 5, 2810, 80, 80])).some(text => text.startsWith("swing")));
  const sink = item(witness, "sink-counter"), [u, v, s, t] = sink.footprint, middle = { x: u + s / 2, y: v + t / 2 };
  holds(brief, { ...witness, items: [...witness.items, { id: "above", kind: "wall-cabinet", footprint: [middle.x - s / 2, middle.y - 175, s, 350], rotation: sink.rotation ?? 0 }] });
});

test("the checker walks with the furniture in place", () => {
  const { brief, witness } = columns;
  // The hall is 1,100 mm wide and lies between the walls at 3,600 and 4,800. The chest leaves 450 mm, then 430.
  holds(brief, add(witness, "chest-of-drawers", [3650, 5500, 650, 300]));
  breaks(brief, add(witness, "chest-of-drawers", [3650, 5500, 670, 300]), /^walk: nobody gets into bedroom-1/);
  breaks(brief, add(witness, "wardrobe", [3650, 7000, 1100, 600]), /^walk: nobody gets into living/);
  holds(brief, add(witness, "wall-cabinet", [3650, 5500, 300, 300]));
  // A wardrobe that faces the wall is no use.
  const wardrobe = rows.witness.items.find(({ kind }) => kind === "wardrobe") as Item;
  breaks(rows.brief, moved(rows.witness, wardrobe.id, ({ rotation = 0 }) => ({ rotation: (rotation + 180) % 360 as 0 | 90 | 180 | 270 })), /^walk: nobody gets to the wardrobe in bedroom-1/);
  // An unturned washbasin has its back in the east. Here it stands at the wall in the west, so it has to be turned by 180.
  const basin = item(rows.witness, "vanity"), box = furnitureBounds(basin), others = without(rows.witness, basin.id);
  assert.equal(box[0], 3800);
  holds(rows.brief, add(others, "vanity", box, 180));
  breaks(rows.brief, add(others, "vanity", box, 0), /^walk: nobody gets to the washbasin in bath/);
  // The same basin at the wall in the north, away from the bathtub: 270 faces the room and 90 the wall.
  const north: Box = [4200, 200, 600, 460], free = without(others, item(others, "bathtub").id), shower = add(free, "shower", [4960, 200, 900, 900]);
  holds(rows.brief, add(shower, "vanity", north, 270));
  breaks(rows.brief, add(shower, "vanity", north, 90), /^walk: nobody gets to the washbasin in bath/);
  // A shelf in front of the toilet, although the room can still be entered.
  const toilet = item(rows.witness, "toilet"), [x, y, w, h] = toilet.footprint, turn = toilet.rotation ?? 0;
  assert.equal(turn % 180, 0);
  breaks(rows.brief, add(rows.witness, "bookshelf", [x + w / 2 - 250, turn ? y - 330 : y + h + 30, 500, 300]), /^walk: nobody gets to the toilet in bath/);
});

test("options are told apart by their rooms and not by their side", () => {
  const { brief, witness } = rows, mirror = (point: Wall["start"]) => ({ ...point, x: brief.width - point.x });
  const turned: Plan = { ...witness, walls: witness.walls.map(each => ({ ...each, start: mirror(each.start), end: mirror(each.end) })), rooms: witness.rooms.map(room => ({ ...room, anchor: mirror(room.anchor) })) };
  assert.equal(distinct(brief, witness, witness), false);
  assert.equal(distinct(brief, witness, turned), false);
  assert.equal(distinct(brief, witness, without(witness, "door-4")), true);
  const three = home("home-36"), swap: Readonly<Record<string, string>> = { "bedroom-2": "bedroom-3", "bedroom-3": "bedroom-2" };
  assert.equal(distinct(three.brief, three.witness, { ...three.witness, rooms: three.witness.rooms.map(room => ({ ...room, id: swap[room.id] ?? room.id })) }), false);
});

test("the arithmetic of every contradiction holds, and it calls no feasible brief impossible", () => {
  assert.equal(contradictions.length, 20);
  for (const { id, by, brief } of contradictions) { const { need, have } = bounds(brief)[by]; assert.ok(need > have, `${id}: ${need} of ${have}`); }
  for (const { id, brief } of feasible) for (const [by, { need, have }] of Object.entries(bounds(brief))) assert.ok(need <= have, `${id} ${by}: ${need} of ${have}`);
  assert.equal(unsupported.length, 20);
});
