import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { Layers, Raycaster, Vector3 } from "three";
import { willowPlan } from "../fixtures/willow.ts";
import { analyze, applyEdit } from "../packages/plan/engine.ts";
import { FURNITURE_KINDS, blocksDoors, DOOR_HEAD_MM, furnitureBounds, furnitureClashes, furnitureCollides, furnitureCollisionIds, furnitureObstacleBoxes, isFurnitureKind } from "../packages/plan/furniture.ts";
import type { Box, FurnitureKind, Item, Plan } from "../packages/plan/model.ts";
import { furnitureCatalog } from "../studio/furnishings.ts";
import { draw } from "../studio/plan/drawing.ts";
import { caption } from "../studio/plan/inspector.ts";
import { BuildingModel, HEIGHTS_MM } from "../studio/scene/building.ts";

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
  assert.equal(lines.join("").split("colliding").length - 1, flagged.length, "the plan and the rules agree");
  for (const each of plan.items) assert.equal(furnitureCollides(plan, each, obstacles), flagged.includes(each.id));
  return { flagged, warnings: warnings.map(({ text }) => text).join("; ") };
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
      const free = ["dining-table", "desk", "island", "rug", "round-rug", "wall-cabinet", "ceiling-light", "pendant", "bar-pendants", "chandelier", "wall-light", "mirror-light", "mirror", "air-conditioner", "ceiling-fan", "tv", "water-heater"].includes(kind);
      assert.deepEqual(flagged, free ? [] : ["a", "seat"], kind);
    }
    const inWall = judge({ ...empty, walls: [wall], items: [item("table", "dining-table", [100, 0, 1400, 800]), item("seat", "dining-chair", [-200, 100, 450, 500])] });
    assert.deepEqual(inWall.flagged, ["seat"], "the table it tucks under does not excuse the wall");
    assert.match(inWall.warnings, /^Dining chair overlaps a wall$/);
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

  test("appliances on walls and ceilings hang over low furniture and are in the way of what is as high", () => {
    const pair = (kind: FurnitureKind, other: FurnitureKind) => judge({ ...empty, items: [item("a", kind, [0, 0, 900, 300]), item("b", other, [0, 0, 1000, 480])] }).flagged.length > 0;
    for (const [kind, clear, clash] of [
      ["tv", ["chest-of-drawers", "console", "bench", "desk", "rug", "air-conditioner", "water-heater", "ceiling-fan"], ["tv", "tv-unit", "mirror", "wardrobe", "wall-cabinet", "wall-light", "bookshelf"]],
      ["air-conditioner", ["wardrobe", "bed", "sofa", "tv", "tall-cabinet", "bookshelf", "mirror"], ["air-conditioner", "water-heater", "ceiling-fan", "chandelier", "pendant"]],
      ["water-heater", ["toilet", "shower", "vanity", "bathtub", "washing-machine", "mirror", "mirror-light"], ["water-heater", "air-conditioner", "ceiling-fan"]],
      ["ceiling-fan", ["bed", "dining-table", "sofa", "wardrobe", "mirror", "tv"], ["ceiling-fan", "chandelier", "ceiling-light", "pendant", "bar-pendants"]],
    ] as const) {
      for (const other of clear) assert.equal(pair(kind, other), false, `${kind} and ${other}`);
      for (const other of clash) assert.equal(pair(kind, other), true, `${kind} and ${other}`);
    }
  });

  test("a door opens over a rug but not over a chair", () => {
    const door = { id: "door", host: "wall", kind: "door", offset: 2600, width: 900 } as const;
    const warn = (kind: FurnitureKind) => judge({ ...empty, walls: [wall], openings: [door], items: [item("x", kind, [200, -200, 420, 500])] }).warnings;
    assert.equal(warn("rug"), "");
    assert.equal(warn("round-rug"), "");
    assert.match(warn("dining-chair"), /Door 1 cannot open fully, because furniture is in the way/);
  });

  test("a wall cabinet hangs over low furniture and warns against tall furniture, walls and windows", () => {
    const tall = ["wardrobe", "bookshelf", "floor-lamp", "mirror", "fridge", "wall-cabinet", "tall-cabinet", "shower", "pendant", "bar-pendants", "wall-light", "mirror-light", "tv"];
    for (const kind of FURNITURE_KINDS) {
      const { flagged } = judge({ ...empty, items: [item("a", kind, [0, 0, 1400, 800]), item("cabinet", "wall-cabinet", [100, 0, 800, 350])] });
      assert.deepEqual(flagged, tall.includes(kind) ? ["a", "cabinet"] : [], kind);
    }
    // A box of no known kind may be any height.
    assert.deepEqual(judge({ ...empty, items: [{ id: "a", footprint: [0, 0, 500, 500] }, item("cabinet", "wall-cabinet", [0, 0, 800, 350])] }).flagged, ["a", "cabinet"]);
    const onWall = (footprint: Box) => judge({ ...empty, walls: [wall], openings: [{ id: "window", host: "wall", kind: "window", offset: 2600, width: 900 }], items: [item("cabinet", "wall-cabinet", footprint)] });
    assert.deepEqual(onWall([50, 1000, 350, 800]).flagged, [], "against the wall");
    assert.match(onWall([0, 1000, 350, 800]).warnings, /^Wall cabinet overlaps a wall$/);
    assert.match(onWall([0, -300, 350, 500]).warnings, /^Wall cabinet overlaps a wall$/, "in the window");
  });

  test("a wall cabinet hangs lower than a door, so it stops one", () => {
    const door = { id: "door", host: "wall", kind: "door", offset: 2600, width: 900 } as const;
    const { warnings } = judge({ ...empty, walls: [wall], openings: [door], items: [item("cabinet", "wall-cabinet", [200, -200, 800, 350])] });
    assert.match(warnings, /Door 1 cannot open fully, because furniture is in the way/);
    // A door passes under what ends above its head.
    const free = ["rug", "round-rug", "ceiling-light", "chandelier", "air-conditioner", "ceiling-fan", "water-heater"];
    for (const kind of FURNITURE_KINDS) assert.equal(blocksDoors(item("x", kind, [0, 0, 1, 1])), !free.includes(kind), kind);
    assert.equal(DOOR_HEAD_MM, HEIGHTS_MM.doorHead);
  });

  test("someone inside sees the real materials, also after a change, and the warning is back when they leave", () => {
    const plan: Plan = { ...empty, items: [item("a", "bed", [0, 0, 1600, 2000]), item("b", "mirror", [200, 100, 600, 40]), item("c", "plant", [100, 100, 500, 500]), item("d", "sofa", [5000, 0, 2000, 900])] };
    const model = new BuildingModel(), looks = () => [...model.building?.items ?? []].map(({ parts }) => parts.map(({ mesh }) => mesh.material.name).join()), real = () => [...model.building?.items ?? []].map(({ parts }) => parts.map(({ part }) => part).join());
    /** What is drawn, which is a copy of the items. */
    const drawn = () => Array.from(model.furnishings.meshes[0]?.geometry.getAttribute("finish")?.array ?? []);
    model.update(plan);
    const red = looks(), painted = drawn();
    assert.ok(["a", "b", "c"].every((_, i) => /^warning(,warning)*$/.test(red[i] ?? "")));
    assert.equal(model.enter(true), true);
    assert.deepEqual(looks(), real());
    assert.notDeepEqual(drawn(), painted);
    // Undo during a walk moves something, changes a finish or builds the home anew.
    model.update({ ...plan, revision: 1, items: plan.items.map(each => each.id === "a" ? { ...each, footprint: [50, 0, 1600, 2000] as const } : each) });
    assert.deepEqual(looks(), real());
    const blue = { ...plan, revision: 2, items: plan.items.map(each => each.id === "a" ? { ...each, fabric: "blue" as const } : each) };
    model.update(blue);
    assert.ok(looks()[0]?.includes("blue") && !looks().join().includes("warning"));
    model.update({ ...blue, revision: 3, items: blue.items.slice(0, 3) });
    assert.ok(!looks().join().includes("warning"));
    assert.equal(model.enter(false), true);
    assert.deepEqual(looks(), red.slice(0, 3));
    model.enter(true);
    assert.ok(looks()[0]?.includes("blue"), "the chosen finish and not an earlier one");
    model.dispose();
  });

  test("a warning names things as the list does, tells each pair once and starts with the selection", () => {
    const plan: Plan = { ...empty, items: [item("a", "bed", [0, 0, 1600, 2000]), item("b", "nightstand", [1500, 0, 450, 400]), item("c", "bed", [5000, 0, 1600, 2000]), item("d", "bed", [100, 0, 1600, 2000])] };
    const view = analyze(plan), warnings = (selected: string) => draw(plan, view, view, selected).warnings.map(({ id, text }) => [id, text]);
    assert.deepEqual(warnings("d"), [["d", "Bed 3 overlaps Bed 1 and Nightstand"], ["a", "Bed 1 overlaps Nightstand"]]);
    assert.deepEqual(warnings(""), [["a", "Bed 1 overlaps Nightstand and Bed 3"], ["b", "Nightstand overlaps Bed 3"]]);
    assert.ok(caption(plan, "d").startsWith("Bed 3 ·"));
  });

  test("what hangs is drawn last, whatever the order of the items", () => {
    const plan: Plan = { ...empty, items: [item("cabinet", "wall-cabinet", [0, 0, 800, 350]), item("counter", "sink-counter", [0, 0, 1600, 600])] };
    const view = analyze(plan), lines = draw(plan, view, view, "").lines.join("");
    assert.ok(lines.indexOf('data-id="counter"') < lines.indexOf('data-id="cabinet"'));
  });

  test("a cabinet leaves and returns with the lowered wall it hangs on, and never while it warns", () => {
    const room: Plan = { ...willowPlan, items: [] }, low = 500, full = 2700;
    const shown = (items: Item[], heights: readonly [number, number, number, number]) => {
      const model = new BuildingModel();
      model.update({ ...room, items });
      model.lower(heights);
      const object = model.building?.group.children.find(child => child.userData.id === "cabinet");
      assert.ok(object);
      object.updateMatrixWorld(true);
      const [x, y, w, d] = furnitureBounds(items.at(-1) as Item);
      const [hit] = new Raycaster(new Vector3((x + w / 2) / 1000, 5, (y + d / 2) / 1000), new Vector3(0, -1, 0)).intersectObject(object);
      const layers = new Set(object.children.map(child => child.layers.test(new Layers())));
      assert.equal(layers.size, 1);
      assert.deepEqual([...layers], [hit !== undefined], "what is not drawn is not picked");
      model.dispose();
      return hit !== undefined;
    };
    const cabinet = (footprint: Box, rotation: 0 | 90 | 180 | 270): Item => ({ ...item("cabinet", "wall-cabinet", footprint), rotation });
    const south = [full, full, low, full] as const, west = [full, full, full, low] as const;
    const onWest = cabinet([-225, 6025, 800, 350], 270);
    assert.deepEqual([shown([onWest], [full, full, full, full]), shown([onWest], west), shown([onWest], south)], [true, false, true]);
    // In the corner, its back decides.
    const corner = cabinet([0, 7250, 800, 350], 180);
    assert.deepEqual([shown([corner], west), shown([corner], south)], [true, false]);
    // Never turned to the wall, it still goes with the only wall it touches.
    assert.equal(shown([cabinet([1000, 7250, 800, 350], 0)], south), false);
    assert.equal(shown([cabinet([2000, 4250, 800, 350], 180)], south), true, "on an inner wall");
    assert.equal(shown([cabinet([1000, 7300, 800, 350], 180)], south), true, "in the wall, with a warning");
    assert.equal(shown([item("fridge", "fridge", [1000, 6950, 600, 650]), cabinet([1000, 7250, 800, 350], 180)], south), true, "in a fridge, with a warning");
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
      const view = analyze(plan), { lines: parts, warnings } = draw(plan, view, view, id), lines = parts.join("");
      assert.deepEqual(warnings, []);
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
