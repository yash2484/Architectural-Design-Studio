import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { FAN_BLADES } from "../packages/plan/furniture.ts";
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

  test("a hob stands in the middle in both views or to the side in both", () => {
    const middle = (values: readonly number[]) => (Math.min(...values) + Math.max(...values)) / 2;
    for (const w of [560, 600, 699, 700, 701, 702, 702.5, 703, 760, 900, 1600, 3350]) {
      const rings = [...furnitureSymbol("hob-counter", w, 600).matchAll(/cx="([\d.]+)"/g)].map(([, x]) => Number(x));
      const burners = furnitureModel("hob-counter", w, 600).find(part => part.finish === "graphite")?.geometry.boundingBox;
      assert.ok(rings.length && burners);
      const plan = middle(rings) - w / 2, built = (burners.min.x + burners.max.x) * 500;
      assert.ok(Math.abs(plan - built) < 2, `${w} mm: ${plan} mm from the middle in the plan, ${built} mm in 3D`);
    }
  });

  test("no symbol of a counter has a side below zero", () => {
    for (const kind of ["counter", "sink-counter", "hob-counter"] as const) for (const w of WIDTHS) for (const h of [1, 40, 100, 111, 300, 600])
      assert.doesNotMatch(furnitureSymbol(kind, w, h), /(?:width|height)="-/, `${kind} of ${w} by ${h} mm`);
  });

  test("a fan has its blades on the same lines as in 3D, inside the circle that they sweep", () => {
    const art = furnitureSymbol("ceiling-fan", 1200, 1200);
    assert.deepEqual([...art.matchAll(/translate\(600 600\) rotate\((-?\d+)\)/g)].map(([, angle]) => Number(angle)), FAN_BLADES);
    assert.match(art, /<circle cx="600" cy="600" r="592"/);
  });

  test("appliances have no side below zero at any size", () => {
    for (const kind of ["air-conditioner", "ceiling-fan", "tv", "water-heater"] as const) for (const w of WIDTHS) for (const h of [1, 40, 60, 220, 400, 1200])
      assert.doesNotMatch(furnitureSymbol(kind, w, h), /(?:width|height|r)="-|NaN/, `${kind} of ${w} by ${h} mm`);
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
