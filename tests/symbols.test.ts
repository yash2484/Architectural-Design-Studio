import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { FurnitureKind, Item } from "../packages/plan/model.ts";
import { furnitureSymbol } from "../studio/furnishings/catalog.ts";
import { dressSymbol } from "../studio/furnishings/dressing.ts";
import { Floats } from "../studio/scene/buffers.ts";
import { furnitureModel } from "../studio/scene/models/index.ts";

const WIDTHS = [1, 100, 300, 500, 557, 559, 560, 561, 562, 563, 600, 700, 1249, 1250, 1251, 1252, 1253, 1600, 3350];
/** How many triangles of a finish the 3D model has. */
const triangles = (kind: FurnitureKind, w: number, d: number, finish: string) =>
  furnitureModel(kind, w, d).filter(part => part.finish === finish).reduce((sum, { geometry }) => sum + (geometry.getIndex()?.count ?? 0) / 3, 0);

describe("plan symbols agree with their 3D models at any size", () => {
  test("a bed has as many pillows in both views", () => {
    const single = triangles("bed", 900, 2000, "sheet"), double = triangles("bed", 1600, 2000, "sheet");
    assert.notEqual(single, double);
    for (const w of WIDTHS.filter(width => width >= 900)) {
      const drawnAsDouble = furnitureSymbol("bed", w, 2000).includes(`scale(${w / 1600} 1)`);
      assert.equal(triangles("bed", w, 2000, "sheet"), drawnAsDouble ? double : single, `${w} mm`);
    }
  });

  test("a fitted counter shows its sink or hob in both views or in neither", () => {
    for (const kind of ["sink-counter", "hob-counter"] as const) for (const w of WIDTHS) {
      const drawn = furnitureSymbol(kind, w, 600) !== furnitureSymbol("counter", w, 600);
      // Only the sink, the hob and their appliances are steel. Handles come with every counter.
      const built = triangles(kind, w, 600, "steel") > triangles("counter", w, 600, "steel");
      assert.equal(drawn, built, `${kind} of ${w} mm`);
    }
  });

  test("no symbol of a counter has a side below zero", () => {
    for (const kind of ["counter", "sink-counter", "hob-counter"] as const) for (const w of WIDTHS) for (const h of [1, 40, 100, 111, 300, 600])
      assert.doesNotMatch(furnitureSymbol(kind, w, h), /(?:width|height)="-/, `${kind} of ${w} by ${h} mm`);
  });

  test("a bar stool in walnut shows walnut in the plan, and one without a choice looks as it did", () => {
    const stool: Item = { id: "stool", kind: "bar-stool", footprint: [0, 0, 400, 400] }, art = furnitureSymbol("bar-stool", 400, 400);
    assert.equal(dressSymbol(stool, art), art);
    assert.match(dressSymbol({ ...stool, wood: "oak" }, art), /art-grain\)/);
    assert.match(dressSymbol({ ...stool, wood: "walnut" }, art), /art-grain-walnut\)/);
  });
});

test("numbers added one at a time survive each growth of the list", () => {
  const list = new Floats(), count = 3072 * 4 + 5;
  for (let i = 1; i <= count; i++) list.one(i);
  assert.equal(list.length, count);
  assert.equal(list.values.findIndex((value, i) => value !== i + 1), -1);
});
