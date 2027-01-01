// Where a walk stands someone, and what they see first: in the example homes, in suggested layouts and in small homes.
import assert from "node:assert/strict";
import { test } from "node:test";
import { banyanPlan } from "../fixtures/banyan.ts";
import { willowPlan } from "../fixtures/willow.ts";
import type { Brief } from "../packages/layout/brief.ts";
import { suggest } from "../packages/layout/index.ts";
import { intersectsSwing } from "../packages/plan/door.ts";
import { analyze } from "../packages/plan/engine.ts";
import { furnitureBounds, furnitureHeights, liesFlat } from "../packages/plan/furniture.ts";
import type { Box, Opening, Plan, Point } from "../packages/plan/model.ts";
import { BODY_MM, roomId, type Stand, type Walkable, walkable } from "../packages/plan/walk.ts";
import { waysOut } from "../packages/plan/ways-out.ts";
import { wall } from "./grids.ts";
import { doorsOf, far, fault, wayOf } from "./looks.ts";

const HALF = BODY_MM.width / 2;
/** Half of what a phone shows of a room, from side to side. */
const PHONE = 0.385;
const brief = (width: number, depth: number, bedrooms: 2 | 3, kitchen: Brief["kitchen"], entry: Brief["entry"]): Brief => ({ version: 1, width, depth, bedrooms, bathrooms: 1, kitchen, entry });
const suggested = (each: Brief): [string, Plan][] => {
  const answer = suggest(each);
  assert.equal(answer.kind, "options");
  return answer.kind === "options" ? answer.options.map(({ plan, family }) => [`${family} of ${each.width} x ${each.depth}`, plan]) : [];
};
/** With an open and a separate kitchen, with a hall, a lobby or an L-shaped living room, and with the front door on every side. */
const layouts = [brief(11000, 8000, 2, "open", "south"), brief(10600, 8600, 2, "separate", "north"), brief(13000, 9500, 3, "separate", "west"), brief(9000, 10000, 2, "open", "east")].flatMap(suggested);
const homes: [string, Plan][] = [["Willow", willowPlan], ["Banyan", banyanPlan], ...layouts];

/** What the checks need to know about a home. */
function survey(plan: Plan) {
  const view = analyze(plan), floor = walkable(plan, view), doors = doorsOf(plan, view), leaves = doors.map(({ leaf }) => leaf);
  const tall = [...[...view.solids.values()].flat(), ...plan.openings.flatMap(({ id, kind }) => kind === "window" ? [view.cuts.get(id) as Box] : []), ...plan.items.filter(item => !liesFlat(item) && furnitureHeights(item)[1] > BODY_MM.eye && furnitureHeights(item)[0] < BODY_MM.head).map(furnitureBounds)];
  /** How much of a phone's picture an open door closer than two metres takes up. */
  const shut = ({ at, ...stand }: Stand) => Array.from({ length: 41 }, (_, i) => wayOf({ at, ...stand }) + (i / 40 - 0.5) * 2 * PHONE + 1e-5)
    .filter(way => { const door = Math.min(...leaves.map(leaf => far(at, way, leaf))); return door < 2000 && door < Math.min(...tall.map(box => far(at, way, box))); }).length / 41;
  /** Whether someone stands where a door swings. */
  const swept = ({ x, y }: Point) => doors.some(door => intersectsSwing(door, [x - HALF, y - HALF, 2 * HALF, 2 * HALF]));
  /** Furniture in the picture of a phone or a little beside it, and not behind a wall. */
  const seen = (stand: Stand) => plan.items.filter(item => {
    const [x, y, w, h] = furnitureBounds(item), p = { x: x + w / 2, y: y + h / 2 }, way = Math.atan2(p.y - stand.at.y, p.x - stand.at.x), off = Math.hypot(p.x - stand.at.x, p.y - stand.at.y);
    return !liesFlat(item) && furnitureHeights(item)[0] < BODY_MM.head && Math.cos(way - wayOf(stand)) > Math.cos(0.62) && off > 700 && ![...view.solids.values()].flat().some(box => far(stand.at, way, box) < off - Math.max(w, h));
  }).length;
  const spots = (room: string) => {
    const { outline } = view.faces.find((face, i) => roomId(face, i) === room) ?? assert.fail(room), xs = outline.map(p => p.x), ys = outline.map(p => p.y), all: Point[] = [];
    for (let x = Math.min(...xs) + 130; x < Math.max(...xs); x += 400) for (let y = Math.min(...ys) + 130; y < Math.max(...ys); y += 400) if (floor.room({ x, y }) === room && floor.free({ x, y })) all.push({ x, y });
    return all;
  };
  return { view, floor, leaves, tall, shut, swept, seen, spots, rooms: view.faces.map(roomId) };
}
type Survey = ReturnType<typeof survey>;
const surveys = homes.map(([name, plan]) => [name, plan, survey(plan)] as const);
/** Whether two places are joined on foot. */
const joined = (floor: Walkable, a: Point, b: Point) => floor.route(a, b)?.end === "there";

test("the first view of every room shows the room, without a door in the way", () => {
  const wrong: string[] = [];
  for (const [name, plan, { floor, rooms, shut, swept, seen, spots, view, tall, leaves }] of surveys) for (const id of rooms) {
    const stand = floor.spot(id) ?? assert.fail(`${name} ${id}`), found = fault(plan, floor, stand, id, [...tall, ...leaves]), about = `${name}, ${id}`;
    if (found) wrong.push(`${about} ${found}`);
    if (shut(stand) > 0.2) wrong.push(`${about}: a door takes up ${shut(stand).toFixed(2)} of the picture`);
    if (swept(stand.at) && spots(id).some(p => !swept(p) && joined(floor, p, stand.at))) wrong.push(`${about} stands where a door swings`);
    const own = view.faces[rooms.indexOf(id)]?.room?.name ?? "";
    if (!/hall|lobby|entry|foyer/i.test(own) && !seen(stand)) wrong.push(`${about} shows no furniture`);
  }
  assert.deepEqual(wrong, []);
});

test("without a selection a walk starts where there is something to see, never in a bare corridor", () => {
  for (const [name, plan, { floor, seen, shut, tall, leaves }] of surveys) {
    const stand = floor.start("") ?? assert.fail(name);
    // Through an open passage it may look into the next room, such as from a small hall into the living room.
    assert.ok(["", "looks out of the room"].includes(fault(plan, floor, stand, "", [...tall, ...leaves])), `${name} ${fault(plan, floor, stand, "", [...tall, ...leaves])}`);
    assert.ok(seen(stand) >= 2, `${name} starts in ${floor.room(stand.at)} and shows ${seen(stand)} pieces of furniture`);
    assert.ok(shut(stand) <= 0.2, `${name}: a door takes up ${shut(stand)}`);
  }
  assert.ok(layouts.length >= 8, `${layouts.length} layouts`);
});

test("where no room has furniture or a name, a walk starts inside the front door", () => {
  for (const [name, plan] of homes) {
    const bare = { ...plan, items: [], rooms: [] }, view = analyze(bare), floor = walkable(bare, view), [first] = waysOut(bare, view);
    assert.equal(floor.room(floor.start("")?.at ?? assert.fail(name)), roomId(view.faces[first?.face ?? -1] ?? assert.fail(name), first?.face ?? -1), name);
  }
});

/** What is wrong with the view from a place that someone chose. A better one has to be there from that very place. */
function turned({ floor, tall, leaves, shut }: Survey, stand: Stand): string {
  const { at } = stand, room = floor.room(at), clear = (way: number, boxes: readonly Box[]) => Math.min(...boxes.map(box => far(at, way + 1e-5, box))), way = wayOf(stand);
  const ahead = Math.min(clear(way, tall), clear(way, leaves));
  const ways = Array.from({ length: 24 }, (_, i) => i / 24 * 2 * Math.PI), better = ways.some(each => [-0.2, 0, 0.2].every(by => clear(each + by, tall) > 1500 && clear(each + by, leaves) > 2000) && [500, 1000, 1500].every(off => floor.room({ x: at.x + Math.cos(each) * off, y: at.y + Math.sin(each) * off }) === room));
  if (!better) return "";
  if (Math.min(...leaves.map(leaf => far(at, way + 1e-5, leaf))) <= ahead && ahead < 1000) return `looks at a door ${Math.round(ahead)} mm away`;
  return shut(stand) > 0.5 ? `sees a door in ${shut(stand).toFixed(2)} of the picture` : "";
}
test("someone set down anywhere stays there and turns to a good view of that room", () => {
  const wrong: string[] = [];
  let tried = 0;
  for (const [name, plan, own] of surveys) {
    const { floor, rooms, spots, view } = own, solid = [...view.solids.values()].flat();
    for (const id of rooms) for (const p of spots(id)) {
      const stand = floor.drop(p) ?? assert.fail(`${name} ${id}`), found = turned(own, stand), about = `${name}, ${id}, ${p.x}, ${p.y}`;
      tried++;
      if (joined(floor, p, floor.spot(id)?.at as Point)) assert.deepEqual(stand.at, p, about);
      if (found) wrong.push(`${about} ${found}`);
      const near = Math.min(...solid.map(box => far(stand.at, wayOf(stand) + 1e-5, box)));
      if (near < 700) wrong.push(`${about} looks at a wall ${Math.round(near)} mm away`);
    }
    assert.ok(plan.rooms.length);
  }
  assert.ok(tried > 1500, `${tried}`);
  assert.deepEqual(wrong.slice(0, 6), [], `${wrong.length} of ${tried} views`);
});

test("beside anything that is selected no open door fills the picture", () => {
  const wrong: string[] = [];
  for (const [name, plan, { floor, shut, swept, spots }] of surveys) for (const { id, kind } of [...plan.items, ...plan.openings]) {
    const stand = floor.start(id) ?? assert.fail(`${name} ${id}`), room = floor.room(stand.at) as string;
    if (shut(stand) > 0.35) wrong.push(`${name}, ${kind} ${id}: a door takes up ${shut(stand).toFixed(2)}`);
    if (swept(stand.at) && spots(room).some(p => !swept(p) && joined(floor, p, stand.at))) wrong.push(`${name}, ${kind} ${id} stands where a door swings`);
  }
  assert.deepEqual(wrong.slice(0, 6), [], `${wrong.length} starts`);
});

test("outside is a few steps from the front door, with a clear look at it, wherever that door is", () => {
  const check = (name: string, plan: Plan) => {
    const view = analyze(plan), floor = walkable(plan, view), stand = floor.spot("") ?? assert.fail(name), [first] = waysOut(plan, view), [x, y, w, h] = first?.cut ?? assert.fail(name), door = { x: x + w / 2, y: y + h / 2 }, off = Math.hypot(door.x - stand.at.x, door.y - stand.at.y);
    assert.equal(floor.room(stand.at), "", name);
    assert.ok(floor.free(stand.at) && off > 700 && off < 3200, `${name}: ${off}`);
    assert.deepEqual(stand.towards, door, name);
    assert.ok(![...view.solids.values()].flat().some(box => far(stand.at, wayOf(stand) + 1e-5, box) < off - Math.max(w, h)), `${name}: a wall hides the door`);
    assert.equal(floor.route(stand.at, floor.start("")?.at as Point)?.end, "there", `${name}: one can walk in`);
  };
  for (const [name, plan] of homes) check(name, plan);
  // The wing of an L beside the door, and a door that opens outwards.
  const ell = [wall("north", 0, 0, 8000, 0), wall("east", 8000, 0, 8000, 3000), wall("inner", 2500, 3000, 8000, 3000), wall("wing", 2500, 3000, 2500, 7000), wall("south", 0, 7000, 2500, 7000), wall("west", 0, 0, 0, 7000)];
  for (const swing of ["negative", "positive"] as const) for (const hinge of ["min", "max"] as const) for (const kind of ["door", "passage"] as const) for (const [host, offsets] of [["inner", [120, 1500, 4400]], ["wing", [120, 1500, 2900]], ["north", [120, 6900]]] as const) for (const offset of offsets)
    check(`${kind} in ${host} at ${offset}, ${swing} ${hinge}`, { ...willowPlan, walls: ell, items: [], rooms: [], openings: [{ id: "way", host, kind, offset, width: 900, ...kind === "door" ? { swing, hinge } : {} }] });
});

test("without a door to the outside nobody can choose to be there", () => {
  const plan = { ...willowPlan, openings: willowPlan.openings.filter(({ id }) => id !== "entry") }, view = analyze(plan);
  assert.deepEqual(waysOut(plan, view), []);
  assert.equal(walkable(plan, view).spot(""), undefined);
});

test("in small homes nobody is stood behind a door that has a free place beside it, or turned to it", () => {
  const wrong: string[] = [];
  let tried = 0;
  for (const [w, h] of [[2400, 2400], [3000, 2400], [3600, 3000], [5000, 1400]] as const) for (const host of ["north", "south", "west", "east"]) for (const swing of ["negative", "positive"] as const) for (const hinge of ["min", "max"] as const) for (const corner of [false, true]) {
    const run = host === "north" || host === "south" ? w : h, way: Opening = { id: "way", kind: "door", host, offset: corner ? 110 : (run - 900) / 2, width: 900, swing, hinge };
    if (way.offset < 110 || way.offset + 900 > run - 100) continue;
    const plan: Plan = { ...willowPlan, items: [], rooms: [], openings: [way], walls: [wall("north", 0, 0, w, 0), wall("south", 0, h, w, h), wall("west", 0, 0, 0, h), wall("east", w, 0, w, h)] }, own = survey(plan), about = `${w} x ${h}, ${host} at ${way.offset}, ${swing} ${hinge}`;
    for (const stand of [own.floor.start("") ?? assert.fail(), own.floor.spot("face:0") ?? assert.fail()]) if (own.swept(stand.at) && own.spots("face:0").some(p => !own.swept(p) && joined(own.floor, p, stand.at))) wrong.push(`${about} stands where the door swings`);
    for (const p of own.spots("face:0")) { tried++; const found = turned(own, own.floor.drop(p) ?? assert.fail()); if (found) wrong.push(`${about}, ${p.x}, ${p.y} ${found}`); }
  }
  assert.ok(tried > 1000, `${tried}`);
  assert.deepEqual(wrong.slice(0, 6), [], `${wrong.length} faults`);
});
