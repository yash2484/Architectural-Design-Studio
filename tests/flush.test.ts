import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { willowPlan } from "../fixtures/willow.ts";
import { analyze } from "../packages/plan/engine.ts";
import { furnitureBounds } from "../packages/plan/furniture.ts";
import { contains } from "../packages/plan/geometry.ts";
import type { Item, Point } from "../packages/plan/model.ts";
import { flush, type Sides } from "../studio/plan/flush.ts";

const { faces } = analyze(willowPlan), outline = (id: string) => faces.find(({ room }) => room?.id === id)?.outline ?? assert.fail(id);
/** Inside, Bedroom 1 goes from 100 to 3800 and from 100 to 3400. */
const bedroom = outline("bedroom-1"), sofa = (x: number, y: number, rotation: Item["rotation"] = 0): Item => ({ id: "sofa", kind: "sofa", footprint: [x, y, 2000, 900], rotation });
const box = (item: Item, room: readonly Point[] = bedroom, held?: Sides) => { const found = flush(item, room, held); return found && furnitureBounds(found.item); };
/** An L: 6 by 6 m without its bottom right quarter. */
const bent: Point[] = [{ x: 0, y: 0 }, { x: 6000, y: 0 }, { x: 6000, y: 3000 }, { x: 3000, y: 3000 }, { x: 3000, y: 6000 }, { x: 0, y: 6000 }];
const inside = (room: readonly Point[], [x, y, w, h]: readonly [number, number, number, number]) =>
  [x + .1, x + w / 2, x + w - .1].every(px => [y + .1, y + h / 2, y + h - .1].every(py => contains(room, { x: px, y: py })));

describe("furniture at a wall", () => {
  const { left, top, right, bottom } = { left: Math.min(...bedroom.map(p => p.x)), top: Math.min(...bedroom.map(p => p.y)), right: Math.max(...bedroom.map(p => p.x)), bottom: Math.max(...bedroom.map(p => p.y)) };
  test("a piece in the middle of a room stays where it is", () => {
    const item = sofa(left + 600, top + 700);
    assert.equal(flush(item, bedroom)?.item, item);
  });

  test("near a wall or partly in it, its side comes to lie on the face of that wall", () => {
    for (const off of [40, 0, -30, -400]) assert.deepEqual(box(sofa(left + 600, top + off)), [left + 600, top, 2000, 900], `${off}`);
    assert.deepEqual(box(sofa(right - 2030, top + 700)), [right - 2000, top + 700, 2000, 900]);
  });

  test("in a corner it goes to both walls", () => {
    assert.deepEqual(box(sofa(left - 300, bottom - 880)), [left, bottom - 900, 2000, 900]);
  });

  test("a turned piece keeps its turn and lies on the wall with the side that is there now", () => {
    const found = flush(sofa(left - 700, top + 1200, 90), bedroom);
    assert.equal(found?.item.rotation, 90);
    assert.deepEqual(furnitureBounds(found.item).slice(0, 1), [left]);
  });

  test("a wall holds what it has a little longer than it catches it, so a hand that trembles does not make it jump", () => {
    const caught = flush(sofa(left + 600, top + 45), bedroom) ?? assert.fail();
    assert.deepEqual([...caught.sides], ["top"]);
    assert.equal(box(sofa(left + 600, top + 70), bedroom, caught.sides)?.[1], top);
    assert.equal(box(sofa(left + 600, top + 70))?.[1], top + 70);
    assert.equal(box(sofa(left + 600, top + 95), bedroom, caught.sides)?.[1], top + 95);
  });

  test("a piece that is larger than the room finds no place", () => {
    assert.equal(flush({ id: "x", kind: "rug", footprint: [left, top, 9000, 900] }, bedroom), undefined);
  });

  test("around the inner corner of an L it goes to the nearer side, and is never left in a wall", () => {
    assert.deepEqual(box(sofa(1100, 3500), bent), [1000, 3500, 2000, 900]);
    assert.deepEqual(box(sofa(3500, 2300), bent), [3500, 2100, 2000, 900]);
    for (let x = -900; x < 5900; x += 130) for (let y = -400; y < 5900; y += 170) {
      if (!contains(bent, { x: x + 1000, y: y + 450 })) continue;
      const found = box(sofa(x, y), bent);
      assert.ok(found && inside(bent, found), `${x}, ${y}: ${found}`);
    }
  });
});
