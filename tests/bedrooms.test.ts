import assert from "node:assert/strict";
import { test } from "node:test";
import { bedrooms } from "../fixtures/bedrooms.ts";
import { measurePartition } from "../packages/plan/partition.ts";

test("moving the wall transfers usable area and preserves its thickness", () => {
  const original = measurePartition(bedrooms, 0);
  const moved = measurePartition(bedrooms, 300);
  assert.deepEqual(original.areasMm2, [12920000, 13940000]);
  assert.deepEqual(moved.areasMm2, [13940000, 12920000]);
  assert.equal(moved.bedOverlapMm, 50);
  assert.equal(moved.rightStartMm, 4200);
  assert.deepEqual(measurePartition(bedrooms, 0), original);
});

test("the bed can touch the wall and the door can use its exact reserve", () => {
  assert.equal(measurePartition(bedrooms, 250).bedOverlapMm, 0);
  assert.equal(measurePartition(bedrooms, 251).bedOverlapMm, 1);
  assert.equal(measurePartition(bedrooms, -150).doorShortfallMm, 0);
  assert.equal(measurePartition(bedrooms, -200).doorShortfallMm, 50);
});

test("rejects broken dimensions and moves that remove a room", () => {
  for (const move of [-3800, 4100, NaN, 0.5]) {
    assert.throws(() => measurePartition(bedrooms, move), RangeError);
  }
  assert.throws(() => measurePartition({ ...bedrooms, depthMm: -1 }, 0), RangeError);
});
