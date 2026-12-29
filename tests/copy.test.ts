import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { banyanPlan } from "../fixtures/banyan.ts";
import { willowPlan } from "../fixtures/willow.ts";
import { duplicateFurniture } from "../packages/plan/copy.ts";
import { analyze, applyEdit } from "../packages/plan/engine.ts";
import { furnitureBounds, furnitureClashes, furnitureCollides, furnitureForm, furnitureObstacleBoxes, hangs, overlap } from "../packages/plan/furniture.ts";
import { contains } from "../packages/plan/geometry.ts";
import type { Item, Plan } from "../packages/plan/model.ts";

const find = (plan: Plan, id: string) => plan.items.find(item => item.id === id) as Item;
const copyOf = (plan: Plan, item: Item) => duplicateFurniture(plan, item, "item-copy", analyze(plan));
const collides = (plan: Plan, item: Item) => {
  const view = analyze(plan);
  return furnitureCollides(plan, item, furnitureObstacleBoxes(plan, [...view.solids.values()].flat(), view.cuts));
};
const centre = (item: Item) => { const [x, y, w, h] = furnitureBounds(item); return { x: Math.round(x + w / 2), y: Math.round(y + h / 2) }; };
/** A room of 4 by 3 metres inside its walls, with these items. */
const room = (...items: Item[]): Plan => ({
  revision: 0, level: { id: "ground", elevation: 0 }, openings: [], rooms: [], items, furnished: true,
  walls: [["n", 0, 0, 4100, 0], ["e", 4100, 0, 4100, 3100], ["s", 4100, 3100, 0, 3100], ["w", 0, 3100, 0, 0]].map(([id, x, y, u, v]) => ({
    id: String(id), start: { x: Number(x), y: Number(y) }, end: { x: Number(u), y: Number(v) }, thickness: 100 })),
});
const chest = (x: number, y: number, more: Partial<Item> = {}): Item => ({ id: "chest", kind: "chest-of-drawers", footprint: [x, y, 1000, 500], ...more });

describe("duplicating furniture", () => {
  test("a copy keeps what it is and how it looks, and is unlocked", () => {
    const item = chest(300, 300, { rotation: 90, wood: "walnut", locked: true }), copy = copyOf(room(item), item);
    assert.deepEqual({ ...copy, footprint: copy.footprint.slice(2) }, { id: "item-copy", kind: "chest-of-drawers", rotation: 90, wood: "walnut", footprint: [1000, 500] });
  });

  test("it stands right beside the original, at its side first", () => {
    const item = chest(300, 300);
    assert.deepEqual(copyOf(room(item), item).footprint, [1300, 300, 1000, 500]);
    // Turned to face left, its side is above or below it.
    const turned = chest(1500, 1000, { rotation: 90 }), [x, y, w, h] = furnitureBounds(turned);
    assert.deepEqual(furnitureBounds(copyOf(room(turned), turned)), [x, y + h, w, h]);
  });

  test("it takes the other side when the first one is taken, by a thing or by a wall", () => {
    const item = chest(1600, 300), other: Item = { id: "other", kind: "plant", footprint: [2700, 300, 400, 400] };
    assert.deepEqual(copyOf(room(item, other), item).footprint, [600, 300, 1000, 500]);
    const cornered = chest(3000, 300);
    assert.deepEqual(copyOf(room(cornered), cornered).footprint, [2000, 300, 1000, 500]);
  });

  test("it keeps out of the way of a door", () => {
    const item = chest(1200, 100), plan = room(item);
    assert.deepEqual(copyOf(plan, item).footprint, [2200, 100, 1000, 500]);
    // This door opens into the room, over the place on the right.
    const door = { id: "door", kind: "door", host: "n", offset: 2400, width: 900, swing: "positive" } as const;
    assert.deepEqual(copyOf({ ...plan, openings: [door] }, item).footprint, [200, 100, 1000, 500]);
  });

  test("with no free place it goes right next to the original, where it overlaps", () => {
    const items = [0, 1, 2].flatMap(i => [0, 1].map((j): Item => ({ id: `bed-${i}-${j}`, kind: "bed", footprint: [100 + i * 1300, 100 + j * 1450, 1300, 1450] }))), plan = room(...items);
    const [item] = items as [Item], copy = copyOf(plan, item);
    assert.deepEqual(copy.footprint, [1400, 100, 1300, 1450]);
    assert.ok(collides(plan, copy));
  });

  test("with something on every side of it, it goes to the nearest free floor of the room", () => {
    // Beds on both sides and one below, and only the corner at the bottom right is empty.
    const item = chest(1500, 100), bed = (id: string, x: number, y: number, w: number, h: number): Item => ({ id, kind: "bed", footprint: [x, y, w, h] });
    const plan = room(item, bed("a", 50, 50, 1450, 2950), bed("b", 2500, 50, 1550, 1500), bed("c", 1500, 600, 1000, 2400)), copy = copyOf(plan, item);
    assert.ok(!collides(plan, copy));
    assert.deepEqual(copy.footprint, [2500, 1600, 1000, 500]);
  });

  test("a wall cabinet stays on its wall", () => {
    const plan = willowPlan, cabinet = plan.items.find(hangs);
    assert.ok(cabinet);
    const [x, y] = furnitureBounds(cabinet), [cx, cy] = furnitureBounds(copyOf(plan, cabinet));
    assert.ok((cabinet.rotation ?? 0) % 180 ? cx === x && cy !== y : cy === y && cx !== x);
  });

  test("a piece from an early project stays the same thing under another ID", () => {
    const { furnished: _, ...plan } = willowPlan, early: Item = { id: "item-5", footprint: find(willowPlan, "item-5").footprint };
    const copy = copyOf({ ...plan, items: [early] }, early), was = furnitureForm(early), is = furnitureForm(copy);
    assert.deepEqual([is.kind, is.rotation, is.footprint.slice(2)], [was.kind, was.rotation, was.footprint.slice(2)]);
  });

  for (const [name, plan] of [["Willow", willowPlan], ["Banyan", banyanPlan]] as const) test(`every copy in ${name} is a valid plan, in the room of its original, and clear or right beside it`, () => {
    const view = analyze(plan);
    for (const item of plan.items) {
      const copy = copyOf(plan, item), next = applyEdit(plan, { type: "createItem", item: copy }, plan.revision);
      assert.equal(next.items.length, plan.items.length + 1);
      const face = view.faces.find(({ outline }) => contains(outline, centre(item)));
      if (collides(plan, copy)) {
        const [x, y, w, h] = furnitureBounds(item), [cx, cy] = furnitureBounds(copy);
        assert.ok(Math.abs(Math.abs(cx - x) - w) < 1 && cy === y || Math.abs(Math.abs(cy - y) - h) < 1 && cx === x, `${item.id} touches`);
      } else {
        assert.ok(face && contains(face.outline, centre(copy)), `${item.id} stays in its room`);
        assert.ok(!furnitureClashes(next, copy).length);
      }
      // Only a rug may lie partly on its original, when the room has no more space.
      assert.ok(item.kind === "rug" || !overlap(furnitureBounds(item), furnitureBounds(copy)), `${item.id} has its copy beside it`);
    }
  });
});
