import assert from "node:assert/strict";
import { test } from "node:test";
import { banyanPlan as plan } from "../fixtures/banyan.ts";
import { willowPlan } from "../fixtures/willow.ts";
import { activate, backup, begin, fork, importCopy, record, restore, travel } from "../packages/document/history.ts";
import { doorGeometry, intersectsSwing } from "../packages/plan/door.ts";
import { analyze, applyEdit } from "../packages/plan/engine.ts";
import { blocksDoors, furnitureCollisionIds, furnitureHeights, furnitureObstacleBoxes, liesFlat } from "../packages/plan/furniture.ts";
import type { Box, Item, Opening } from "../packages/plan/model.ts";
import { draw } from "../studio/plan/drawing.ts";
import { explain } from "../studio/plan/messages.ts";

const view = analyze(plan);
const solids = [...view.solids.values()].flat();
const cutOf = (opening: Opening): Box => {
  const cut = view.cuts.get(opening.id);
  assert.ok(cut, opening.id);
  return cut;
};
const hostOf = (opening: Opening) => {
  const host = plan.walls.find((wall) => wall.id === opening.host);
  assert.ok(host, opening.host);
  return host;
};
const isHorizontal = (opening: Opening) => hostOf(opening).start.y === hostOf(opening).end.y;
/** What an item covers in the plan, worked out here and not by the product. */
function cover({ footprint: [x, y, w, h], rotation = 0 }: Item): Box {
  return rotation % 180 ? [x + (w - h) / 2, y + (h - w) / 2, h, w] : [x, y, w, h];
}
const meet = (a: Box, b: Box) => a[0] < b[0] + b[2] && a[0] + a[2] > b[0] && a[1] < b[1] + b[3] && a[1] + a[3] > b[1];

/** The rooms on both sides of an opening, or `undefined` for the outside. */
function sides(opening: Opening): (string | undefined)[] {
  const [x, y, w, h] = cutOf(opening), cx = x + w / 2, cy = y + h / 2;
  const beside = isHorizontal(opening) ? [[cx, y - 50], [cx, y + h + 50]] : [[x - 50, cy], [x + w + 50, cy]];
  return beside.map(([u = 0, v = 0]) => view.faces.find(({ outline }) => {
    let inside = false;
    for (const [i, p] of outline.entries()) {
      const q = outline[(i + 1) % outline.length] ?? p;
      if (p.y > v !== q.y > v && u < p.x) inside = !inside;
    }
    return inside;
  })?.room?.id);
}

const BEDROOMS = ["master", "bedroom-2", "bedroom-3", "bedroom-4", "bedroom-5"];

test("Banyan has eighteen named rooms within the area of a large apartment", () => {
  assert.equal(view.faces.length, 18);
  assert.equal(plan.rooms.length, 18);
  assert.ok(view.faces.every((face) => face.room?.name));
  assert.equal(new Set(plan.rooms.map((room) => room.name)).size, 18);
  assert.equal(plan.furnished, true);
  // The outline by hand: the full rectangle to the outer faces without the lift core and without the open corner of the L.
  assert.equal(view.grossAreaMm2, 23_800 * 17_000 - 6_150 * 2_500 - 13_800 * 8_600);
  assert.ok(view.netAreaMm2 > 230e6 && view.netAreaMm2 < 260e6, `${view.netAreaMm2 / 1e6} m²`);
  // Clear sizes read from the drawing.
  const area = (id: string) => view.faces.find((face) => face.room?.id === id)?.areaMm2;
  assert.equal(area("living"), 6_050 * 5_500);
  assert.equal(area("bedroom-2"), 4_600 * 3_500);
  assert.equal(area("bedroom-4"), 3_600 * 4_050);
});

test("nothing overlaps, stands in a wall or blocks a door or passage", () => {
  assert.ok(plan.items.length >= 70);
  assert.equal(new Set(plan.items.map((item) => item.id)).size, plan.items.length);
  assert.deepEqual([...furnitureCollisionIds(plan, furnitureObstacleBoxes(plan, solids, view.cuts))], []);
  assert.deepEqual(draw(plan, view, view, "").warnings, []);
  const obstacles = [...solids, ...plan.openings.filter((each) => each.kind === "window").map(cutOf)];
  const standing = plan.items.filter((item) => !liesFlat(item));
  for (const item of standing) for (const box of obstacles) assert.ok(!meet(cover(item), box), `${item.kind} ${item.id} is in a wall`);
  for (const opening of plan.openings.filter((each) => each.kind !== "window")) {
    const [x, y, w, h] = cutOf(opening);
    // A person needs 600 mm on both sides of the wall to pass.
    const way: Box = isHorizontal(opening) ? [x, y - 600, w, h + 1200] : [x - 600, y, w + 1200, h];
    for (const item of standing) assert.ok(!meet(cover(item), way), `${item.kind} ${item.id} is in the way of ${opening.id}`);
    if (opening.kind !== "door") continue;
    const door = doorGeometry(opening, cutOf(opening), isHorizontal(opening));
    for (const item of standing.filter(blocksDoors)) assert.ok(!intersectsSwing(door, cover(item)), `${opening.id} meets ${item.kind} ${item.id}`);
    for (const box of solids) assert.ok(!intersectsSwing(door, box), `${opening.id} meets a wall`);
  }
});

test("no two open doors meet", () => {
  const doors = plan.openings.filter((each) => each.kind === "door").map((door) => ({ door, swing: doorGeometry(door, cutOf(door), isHorizontal(door)) }));
  for (const { door, swing } of doors) for (const other of doors) {
    if (door !== other.door) assert.ok(!intersectsSwing(swing, other.swing.leaf), `${door.id} meets ${other.door.id}`);
  }
});

test("walls shared with the building have no windows and every main room has one on a facade", () => {
  const windows = plan.openings.filter((each) => each.kind === "window");
  const shared = ["corridor", "core-east", "core-south", "neighbour"], facades = ["facade-living", "facade-west", "facade-south", "facade-east"];
  // Together these are the whole outline, so a window anywhere else would be inside.
  for (const wall of plan.walls) assert.equal(wall.thickness === 200, [...shared, ...facades].includes(wall.id), wall.id);
  for (const window of windows) assert.ok(facades.includes(window.host), window.id);
  const lit = new Set(windows.flatMap(sides));
  for (const id of [...BEDROOMS, "living", "dining", "kitchen"]) assert.ok(lit.has(id), `${id} has daylight`);
  assert.deepEqual(plan.openings.filter((each) => shared.includes(each.host)).map((each) => each.id), ["front-door"]);
});

test("every room is reached from the front door, and no bedroom or bathroom through another bedroom that is not its own", () => {
  const ways = plan.openings.filter((each) => each.kind !== "window").map(sides);
  const reach = (closed: readonly string[]) => {
    const found = new Set<string | undefined>([undefined]);
    for (let size = 0; size !== found.size;) {
      size = found.size;
      for (const [a, b] of ways) for (const [from, to] of [[a, b], [b, a]] as const) if (found.has(from) && !(from && closed.includes(from))) found.add(to);
    }
    return found;
  };
  assert.equal(reach([]).size, plan.rooms.length + 1);
  const open = reach(BEDROOMS);
  const own = new Map([["master", ["dressing", "master-bath"]], ["bedroom-2", ["bath-2"]], ["bedroom-3", ["bath-3"]]]);
  assert.deepEqual(plan.rooms.map((room) => room.id).filter((id) => !open.has(id)).toSorted(), [...own.values()].flat().toSorted());
  for (const [bedroom, rooms] of own) {
    const without = reach([bedroom]);
    for (const id of rooms) assert.ok(!without.has(id), `${id} belongs to ${bedroom}`);
  }
  const wet = ["guest-toilet", "shared-bath", "bath-2", "bath-3", "master-bath"];
  for (const way of ways) assert.ok(!(way.includes("dining") && way.some((id) => id && wet.includes(id))), "no bathroom opens onto the dining room");
});

test("a person 600 mm wide walks from the front door to every bed, toilet, sofa, table and sink", () => {
  // Independent of the engine: 50 mm cells that a square 600 mm wide can stand on. Doors stand open, so their
  // leaves are in the way as well. What hangs above head height or lies on the floor is not.
  const STEP = 50, HALF = 300, west = -200, north = -200, columns = 23_800 / STEP + 1, rows = 17_000 / STEP + 1;
  const leaves = plan.openings.filter((each) => each.kind === "door").map((door) => doorGeometry(door, cutOf(door), isHorizontal(door)).leaf);
  const windows = plan.openings.filter((each) => each.kind === "window").map(cutOf);
  const furniture = plan.items.filter((item) => !liesFlat(item) && furnitureHeights(item)[0] < 1900).map(cover);
  const free = new Uint8Array(columns * rows).fill(1);
  for (const [x, y, w, h] of [...solids, ...windows, ...leaves, ...furniture]) {
    for (let r = Math.max(0, Math.floor((y - HALF - north) / STEP) + 1); r < rows && north + r * STEP < y + h + HALF; r++)
      for (let c = Math.max(0, Math.floor((x - HALF - west) / STEP) + 1); c < columns && west + c * STEP < x + w + HALF; c++) free[r * columns + c] = 0;
  }
  const front = plan.openings.find((each) => each.id === "front-door");
  assert.ok(front);
  const [x, y, w, h] = cutOf(front);
  const start = Math.round((y + h / 2 - north) / STEP) * columns + Math.round((x + w / 2 - west) / STEP);
  assert.equal(free[start], 1, "the front door is clear");
  const walked = new Set([start]);
  for (const cell of walked) {
    const c = cell % columns;
    for (const next of [c ? cell - 1 : -1, c < columns - 1 ? cell + 1 : -1, cell - columns, cell + columns]) if (free[next]) walked.add(next);
  }
  // The outside is not a way round: nobody leaves through a wall.
  for (const cell of walked) assert.ok(west + (cell % columns) * STEP > -100, "stays inside");
  const beside = (item: Item) => {
    const [u, v, a, b] = cover(item), near = HALF + 2 * STEP;
    for (const cell of walked) {
      const px = west + (cell % columns) * STEP, py = north + Math.floor(cell / columns) * STEP;
      if (px > u - near && px < u + a + near && py > v - near && py < v + b + near) return true;
    }
    return false;
  };
  const goals = plan.items.filter((item) => ["bed", "toilet", "sofa", "dining-table", "sink-counter", "hob-counter", "fridge", "wardrobe", "shower", "bathtub", "vanity", "washing-machine", "desk"].includes(item.kind ?? ""));
  assert.equal(goals.filter((item) => item.kind === "bed").length, 5);
  assert.equal(goals.filter((item) => item.kind === "toilet").length, 5);
  for (const item of goals) {
    // A table is reached at its chairs and a desk at its chair.
    const chairs = item.kind === "dining-table" ? "dining-chair" : item.kind === "desk" ? "office-chair" : undefined;
    const spots = chairs ? plan.items.filter((other) => other.kind === chairs && meet(cover(other), cover(item))) : [item];
    assert.ok(spots.length > 0 && spots.every(beside), `${item.kind} ${item.id} can be reached`);
  }
});

test("edits, undo, saving, backups and alternatives work on Banyan and leave Willow alone", () => {
  let doc = fork(begin("Willow House", willowPlan), "Banyan Apartment", plan);
  const edit = (change: Parameters<typeof applyEdit>[1]) => { doc = record(doc, applyEdit(doc.plan, change, doc.plan.revision)); };
  const area = (id: string) => analyze(doc.plan).faces.find((face) => face.room?.id === id)?.areaMm2 ?? 0;
  const [living, dining] = [area("living"), area("dining")];
  edit({ type: "moveWall", id: "living-dining", delta: 200 });
  // The dining room is 25 mm deeper than the living room, because its wall to the foyer is thinner than the lift core.
  assert.equal(area("living") - living, 200 * 5_525);
  assert.ok(area("dining") < dining);
  edit({ type: "createItem", item: { id: "new", kind: "plant", footprint: [500, 7300, 600, 500] } });
  edit({ type: "rotateItem", id: "new" });
  assert.equal(doc.plan.items.at(-1)?.rotation, 90);
  const edited = doc.plan;
  for (let i = 0; i < 3; i++) doc = travel(doc, -1);
  assert.deepEqual({ ...doc.plan, revision: 0 }, plan);
  for (let i = 0; i < 3; i++) doc = travel(doc, 1);
  assert.deepEqual(doc.plan.items, edited.items);
  const reopened = restore(JSON.parse(JSON.stringify(doc)));
  assert.deepEqual(reopened, doc);
  const copied = importCopy(begin("Other", willowPlan), JSON.parse(backup(doc).text));
  assert.deepEqual(copied.branches.map((branch) => branch.steps.at(-1)?.walls.length), [willowPlan.walls.length, willowPlan.walls.length, plan.walls.length]);
  const willow = activate(doc, 0);
  assert.deepEqual({ ...willow.plan, revision: 0 }, willowPlan);
  assert.deepEqual(activate(willow, 1).plan.walls, edited.walls);
});

test("a wall that continues another one says why it cannot move, and the way it suggests works", () => {
  const north = plan.walls.find((wall) => wall.id === "bedroom-4-north");
  assert.ok(north);
  assert.throws(() => applyEdit(plan, { type: "moveWall", id: north.id, delta: 300 }, 0), (error) => {
    assert.match(explain(plan, error), /continues another wall.*Draw a new wall where you want it, then delete this one/);
    return true;
  });
  const lower = { ...north, id: "new", start: { ...north.start, y: north.start.y + 300 }, end: { ...north.end, y: north.end.y + 300 } };
  const drawn = applyEdit(plan, { type: "createWall", wall: lower }, 0);
  assert.equal(analyze(applyEdit(drawn, { type: "deleteWall", id: north.id }, drawn.revision)).faces.length, 18);
});
