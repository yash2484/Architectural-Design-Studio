import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import { Mesh } from "three";
import { earlierWillow, willowPlan } from "../fixtures/willow.ts";
import { activate, backup, begin, fork, importCopy, type Project, record, restore, travel } from "../packages/document/history.ts";
import { analyze, applyEdit } from "../packages/plan/engine.ts";
import { furnitureForm, furnitureKind } from "../packages/plan/furniture.ts";
import type { Item, Plan } from "../packages/plan/model.ts";
import { draw } from "../studio/plan/drawing.ts";
import { BuildingModel } from "../studio/scene/building.ts";

const saved: unknown = JSON.parse(readFileSync(new URL("../fixtures/earlier-project.json", import.meta.url), "utf8"));
const clear = (doc: Project) => doc.plan.items.reduce((next, { id }) => record(next, applyEdit(next.plan, { type: "deleteItem", id }, next.plan.revision)), doc);
const reopen = (doc: Project) => restore(JSON.parse(backup(doc).text));

/** Everything a person can do to a project between opening it and looking at it again. */
function lives(plan: Plan): Project[] {
  const doc = begin("Home", plan), emptied = clear(doc);
  const copy = fork(emptied, "Copy");
  return [doc, emptied, travel(emptied, -1), travel(travel(emptied, -1), 1), copy, activate(copy, 0), reopen(emptied), reopen(copy),
    importCopy(begin("Other", earlierWillow), JSON.parse(backup(emptied).text)), importCopy(begin("Other", willowPlan), JSON.parse(backup(emptied).text))];
}

describe("Willow before and after the full catalog", () => {
  test("the mark that hides the fixed illustrations stays with the plan whatever happens to its furniture", () => {
    for (const doc of lives(willowPlan)) assert.equal(doc.plan.furnished, true);
    for (const doc of lives(earlierWillow)) assert.ok(!("furnished" in doc.plan));
    for (const doc of lives((saved as Project).plan)) assert.ok(!("furnished" in doc.plan));
  });

  test("alternatives of both sorts keep their own mark in one project", () => {
    const both = importCopy(begin("New", willowPlan), saved);
    assert.equal(both.plan.furnished, undefined);
    assert.equal(activate(both, 0).plan.furnished, true);
    assert.equal(activate(reopen(both), 1).plan.furnished, undefined);
  });

  test("a project saved by the earlier build opens with every step as it was", () => {
    const doc = restore(structuredClone(saved));
    assert.deepEqual(doc, saved);
    assert.equal(doc.plan.items.length, 11);
    const view = analyze(doc.plan), { floors, warnings } = draw(doc.plan, view, view, "");
    // Both counters are bare tops under the illustrations, below everything else.
    assert.equal(floors.join("").split("furniture-art").length - 1, 2);
    assert.match(warnings[0]?.text ?? "", /^Door 2 cannot open fully, because furniture is in the way$/);
    assert.ok(!warnings.some(({ text }) => text.includes("overlaps")));
  });

  test("the two earlier counters keep their sink and hob, whatever their size, turn or stored kind", () => {
    const parts = (plan: Plan, id: string) => {
      const model = new BuildingModel();
      model.update(plan);
      const found = new Map<string, { top: number; x: number; z: number }>();
      model.building?.group.children.find(child => child.userData.id === id)?.traverse(object => {
        if (!(object instanceof Mesh)) return;
        const box = object.geometry.boundingBox.clone().applyMatrix4(object.matrixWorld);
        found.set(object.material.name, { top: box.max.y, x: (box.min.x + box.max.x) / 2, z: (box.min.z + box.max.z) / 2 });
      });
      model.dispose();
      return found;
    };
    for (const kind of [undefined, "counter"] as const) for (const [w, h] of [[600, 2300], [2300, 600], [1000, 1000], [3350, 600]] as const) for (const rotation of [0, 90, 180, 270] as const) {
      const items = ["item-4", "item-5"].map((id, i): Item => ({ id, footprint: [i * 9000, 0, w, h], rotation, ...(kind ? { kind } : {}) }));
      const plan: Plan = { ...earlierWillow, walls: [], openings: [], rooms: [], items }, label = `${kind} ${w}x${h} turned ${rotation}`;
      assert.deepEqual(items.map(furnitureKind), ["sink-counter", "hob-counter"], label);
      assert.ok((parts(plan, "item-4").get("steel")?.top ?? 0) > 1 && !parts(plan, "item-4").has("graphite"), `${label}: tap`);
      assert.ok(parts(plan, "item-5").has("graphite") && (parts(plan, "item-5").get("steel")?.top ?? 2) < 1, `${label}: hob`);
      const [sink, hob] = items.map(item => furnitureForm(item).rotation);
      assert.deepEqual([sink, hob], [(rotation + 270) % 360, (rotation + 180) % 360], `${label}: direction`);
    }
  });

  test("only those two items are read that way", () => {
    for (const id of ["item-3", "item-04", "item-40", "item-44444444"]) assert.equal(furnitureKind({ id, kind: "counter", footprint: [0, 0, 1200, 600] }), "counter");
    assert.equal(furnitureKind({ id: "item-4", kind: "sofa", footprint: [0, 0, 1200, 600] }), "sofa");
    assert.equal(furnitureKind({ id: "toString", footprint: [0, 0, 1200, 600] }), undefined);
  });

  test("the new Willow keeps the IDs and places of the ten earlier items", () => {
    for (const { id, footprint } of earlierWillow.items) {
      const now = willowPlan.items.find(item => item.id === id);
      assert.ok(now);
      // The run along the west wall is now a fridge and a shorter sink counter.
      if (id !== "item-4") assert.deepEqual(now.footprint, footprint, id);
    }
    assert.ok(willowPlan.items.every(item => item.kind !== undefined));
  });
});
