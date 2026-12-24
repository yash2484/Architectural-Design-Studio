import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { willowPlan } from "../fixtures/willow.ts";
import { analyze, applyEdit } from "../packages/plan/engine.ts";
import { FURNITURE_KINDS, furnitureClashes, furnitureCollides, furnitureCollisionIds, furnitureObstacleBoxes, isFurnitureKind } from "../packages/plan/furniture.ts";
import type { Box, FurnitureKind, Item, Plan } from "../packages/plan/model.ts";
import { furnitureCatalog } from "../studio/furnishings.ts";
import { draw } from "../studio/plan/drawing.ts";
import { BuildingModel } from "../studio/scene/building.ts";

const wall = { id: "wall", start: { x: 0, y: -3000 }, end: { x: 0, y: 3000 }, thickness: 100 };
const empty: Plan = { revision: 0, level: { id: "level", elevation: 0 }, walls: [], openings: [], rooms: [], items: [] };
const item = (id: string, kind: FurnitureKind, footprint: Box): Item => ({ id, kind, footprint });
/** What the plan warns about and what 3D paints red, which must be the same items. */
function judge(plan: Plan) {
  const view = analyze(plan), obstacles = furnitureObstacleBoxes(plan, [...view.solids.values()].flat(), view.cuts);
  const flagged = [...furnitureCollisionIds(plan, obstacles)].toSorted(), model = new BuildingModel();
  model.update(plan);
  const red = new Set<string>();
  model.root.traverse(object => { if ((object as { material?: { name: string } }).material?.name === "warning") red.add(object.userData.id); });
  model.dispose();
  assert.deepEqual([...red].toSorted(), flagged, "3D and the rules agree");
  const { lines, warnings } = draw(plan, view, view, "");
  assert.equal(lines.split("colliding").length - 1, flagged.length, "the plan and the rules agree");
  for (const each of plan.items) assert.equal(furnitureCollides(plan, each, obstacles), flagged.includes(each.id));
  return { flagged, warnings };
}

describe("fit rules", () => {
  test("a chair or stool goes under a table, desk or island without a warning", () => {
    for (const top of ["dining-table", "desk", "island"] as const) for (const seat of ["dining-chair", "bar-stool", "office-chair"] as const) {
      const { flagged, warnings } = judge({ ...empty, items: [item("top", top, [0, 0, 1400, 800]), item("seat", seat, [300, 500, 450, 500])] });
      assert.deepEqual([flagged, warnings], [[], ""], `${seat} under ${top}`);
    }
  });

  test("a chair still warns against walls, other chairs and everything without room under it", () => {
    for (const kind of FURNITURE_KINDS) {
      const { flagged } = judge({ ...empty, items: [item("a", kind, [0, 0, 1400, 800]), item("seat", "dining-chair", [300, 500, 450, 500])] });
      const free = ["dining-table", "desk", "island", "rug", "round-rug"].includes(kind);
      assert.deepEqual(flagged, free ? [] : ["a", "seat"], kind);
    }
    const inWall = judge({ ...empty, walls: [wall], items: [item("table", "dining-table", [100, 0, 1400, 800]), item("seat", "dining-chair", [-200, 100, 450, 500])] });
    assert.deepEqual(inWall.flagged, ["seat"], "the table it tucks under does not excuse the wall");
    assert.match(inWall.warnings, /^dining chair 2 overlaps a wall\.$/);
    // One chair can be fine under the table and still be in the way of its neighbour.
    const pair = judge({ ...empty, items: [item("table", "dining-table", [0, 0, 1400, 800]), item("a", "dining-chair", [100, 500, 420, 500]), item("b", "dining-chair", [400, 500, 420, 500])] });
    assert.deepEqual(pair.flagged, ["a", "b"]);
  });

  test("a table, desk or island still warns against furniture that is not a seat", () => {
    for (const top of ["dining-table", "desk", "island"] as const)
      assert.deepEqual(judge({ ...empty, items: [item("top", top, [0, 0, 1400, 800]), item("x", "sofa", [1000, 0, 2000, 900])] }).flagged, ["top", "x"], top);
  });

  test("a rug is never in the way of furniture, a wall or another rug", () => {
    for (const rug of ["rug", "round-rug"] as const) for (const kind of FURNITURE_KINDS)
      assert.deepEqual(judge({ ...empty, walls: [wall], items: [item("rug", rug, [-500, 0, 2400, 1700]), item("on", kind, [100, 100, 900, 900])] }).flagged, [], `${kind} on ${rug}`);
  });

  test("a door opens over a rug but not over a chair", () => {
    const door = { id: "door", host: "wall", kind: "door", offset: 2600, width: 900 } as const;
    const warn = (kind: FurnitureKind) => judge({ ...empty, walls: [wall], openings: [door], items: [item("x", kind, [200, -200, 420, 500])] }).warnings;
    assert.equal(warn("rug"), "");
    assert.equal(warn("round-rug"), "");
    assert.match(warn("dining-chair"), /swing meets furniture/);
  });

  test("an earlier table without a kind has room for a chair too", () => {
    const plan: Plan = { ...empty, items: [{ id: "item-7", footprint: [0, 0, 1340, 1800] }, item("seat", "dining-chair", [100, 1500, 420, 500])] };
    assert.deepEqual(judge(plan).flagged, []);
    assert.equal(furnitureClashes(plan, plan.items[0] as Item).length, 0);
  });

  test("rugs that cross lie on each other, and none rises above the feet that stand on it", () => {
    const model = new BuildingModel();
    model.update({ ...empty, items: [item("a", "rug", [0, 0, 2000, 1500]), item("b", "rug", [1000, 500, 2000, 1500]), item("c", "round-rug", [5000, 0, 1500, 1500])] });
    const height = (id: string) => model.building?.group.children.find(child => child.userData.id === id)?.position.y;
    assert.deepEqual([height("a"), height("b"), height("c")], [0, 0.005, 0]);
    model.dispose();
  });

  test("the furnished Willow starts without a single warning", () => {
    assert.deepEqual(judge(willowPlan), { flagged: [], warnings: "" });
  });
});

describe("every catalog entry", () => {
  for (const { id, kind, width, height } of furnitureCatalog()) test(`${id} places, turns, resizes and is drawn`, () => {
    let plan = applyEdit(empty, { type: "createItem", item: { id, kind, footprint: [1000, 1000, width, height], rotation: 0 } }, 0);
    const rounds: [number, number][] = [[width, height], [1, 1], [6000, 300], [300, 6000]];
    for (const [w, h] of rounds) for (let turn = 0; turn < 4; turn++) {
      plan = applyEdit(plan, { type: "resizeItem", id, width: w, height: h }, plan.revision);
      plan = applyEdit(plan, { type: "rotateItem", id }, plan.revision);
      const view = analyze(plan), { lines, warnings } = draw(plan, view, view, id);
      assert.equal(warnings, "");
      assert.ok(lines.includes(`data-furniture="${id}"`) && !/NaN|undefined|Infinity/.test(lines), `${w}x${h}`);
    }
    assert.deepEqual(plan.items[0]?.kind, kind);
  });

  test("an unknown kind or a damaged mark is rejected", () => {
    for (const kind of ["", "door", "toString", "__proto__", 3, null]) {
      assert.equal(isFurnitureKind(kind), false);
      assert.throws(() => analyze({ ...empty, items: [{ id: "x", kind: kind as never, footprint: [0, 0, 1, 1] }] }), /kind/);
    }
    for (const furnished of [false, "yes", 1, null]) assert.throws(() => analyze({ ...empty, furnished: furnished as never }), /furnished/);
  });
});
