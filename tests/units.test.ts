import assert from "node:assert/strict";
import { test } from "node:test";
import { feetAndInches, millimetres, metresSquared, squareFeet, typedLength } from "../packages/plan/units.ts";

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

test("feet and inches read as on a tape measure", () => {
  const cases: [number, string][] = [[0, '0"'], [25, '1"'], [102, '4"'], [114, '4 1/2"'], [13, '1/2"'], [305, `1' 0"`], [3048, `10' 0"`], [3500, `11' 5 13/16"`], [318, `1' 0 1/2"`], [-610, `-2' 0"`], [1, '1/16"'], [0.4, '0"'], [304.7, `1' 0"`]];
  for (const [mm, text] of cases) assert.equal(feetAndInches(mm), text, `${mm} mm`);
  assert.equal(squareFeet(9_290_304), 100);
});

test("what the studio shows in feet and inches means the same when it is typed again", () => {
  for (let mm = -400; mm < 12_000; mm++) {
    const text = feetAndInches(mm), back = typedLength(text);
    assert.ok(back !== undefined && Math.abs(back - mm) <= 1.3, `${mm} mm is ${text} and came back as ${back}`);
    assert.equal(feetAndInches(back), text);
  }
});

test("feet and inches can be typed in many ways", () => {
  const cases: [string, number][] = [[`11' 6"`, 3505], ["11'6", 3505], ["11 ft 6 in", 3505], ["11ft", 3353], ["11 feet 6 inches", 3505], [`11′ 6″`, 3505], ["11’ 6”", 3505], ["5.5'", 1676],
    ['4 1/2"', 114], ['4½"', 114], ['1/2"', 13], [`11' 4 1/2"`, 3467], [`11' 1/2"`, 3366], ["-2'", -610], ["−2'", -610], ["30 in", 762], ['30.5"', 775], ["3500 mm", 3500], ["3.5 m", 3500], ["350cm", 3500], ["0", 0], ["11'6''", 3505]];
  for (const [text, mm] of cases) assert.equal(typedLength(text), mm, text);
});

test("a length that could mean two things, or nothing, is not guessed", () => {
  for (const text of ["", " ", "12", "11 6", "4 1/2", "'", '"', "6\"11'", "11'' 6'", '1/0"', "abc", "1.2.3'", "12 km", "1e3 mm", '41/2 3"', "--2'", "9".repeat(41)]) assert.equal(typedLength(text), undefined, text);
});
