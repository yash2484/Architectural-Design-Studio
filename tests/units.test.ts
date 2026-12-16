import assert from "node:assert/strict";
import { test } from "node:test";
import { millimetres, metresSquared } from "../packages/plan/units.ts";

test("convert once at entry and round half millimetres away from zero", () => {
  assert.equal(millimetres("1.005", "m"),1005);
  assert.equal(millimetres("10", "ft"),3048);
  assert.equal(millimetres("-0.0005", "m"),-1);
  assert.equal(millimetres("2.5", "in"),64);
  assert.equal(millimetres("25.4", "mm"),25);
  assert.equal(metresSquared(12920000),12.92);
  for (const text of ["", "12mm", "100.0.0", "Infinity", "1e7"]) {
    assert.throws(()=>millimetres(text,"m"));
  }
});
