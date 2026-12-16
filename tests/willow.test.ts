import assert from "node:assert/strict";
import { test } from "node:test";
import { willow, willowPlan } from "../fixtures/willow.ts";
import { analyze, applyEdit } from "../packages/plan/engine.ts";
import { measurePartition } from "../packages/plan/partition.ts";
import { bedrooms } from "../fixtures/bedrooms.ts";

test("all supported offsets agree with the original rectangular measurement oracle", () => {
  for (let mm = -200; mm <= 300; mm++) {
    const expected = measurePartition(bedrooms,mm);
    const actual = willow(mm);
    assert.deepEqual(actual.areasMm2,expected.areasMm2);
    assert.equal(actual.bedOverlapMm,expected.bedOverlapMm);
    assert.equal(actual.doorShortfallMm,expected.doorShortfallMm);
    assert.equal(actual.lines.length,150);
  }
});

test("Willow House retains five named spaces and its envelope across a move", () => {
  const moved = applyEdit(willowPlan, {type:"moveWall", id:"partition", delta:200},0);
  const result = analyze(moved);
  assert.equal(result.faces.length,5);
  assert.equal(result.grossAreaMm2,92800000);
  assert.equal(result.netAreaMm2,26860000+3100*3400+11200*(1100+2900));
  assert.equal(result.faces.find(f=>f.room?.id==="bedroom-1")?.areaMm2,13600000);
  assert.deepEqual(willow(200).areasMm2,[13600000,13260000]);
  assert.equal(willow(-200).doorShortfallMm,50);
  assert.equal(willow(300).bedOverlapMm,50);
});

test("solid wall area, thresholds and clear floors account for the whole envelope", () => {
  for (const offset of [-200,0,125,300]) {
    const {view,walls} = willow(offset);
    const boxes = [...walls,...view.cuts.values()];
    let occupied = 0;
    for (const [i,[x,y,w,h]] of boxes.entries()) {
      occupied += w*h;
      for (const [u,v,s,t] of boxes.slice(0,i)) {
        assert.ok(x+w<=u || u+s<=x || y+h<=v || v+t<=y, `Overlap at ${x},${y} and ${u},${v}`);
      }
    }
    assert.equal(occupied+view.netAreaMm2,view.grossAreaMm2);
  }
});

test("CAD wall faces follow the bedroom partition and preserve the door gap", () => {
  const { lines } = willow(125);
  const walls = lines.filter((line) => line.layer === "WALLS");
  for (const x of [3925, 4025]) {
    assert.ok(walls.some((l) => l.x1 === x && l.x2 === x && Math.abs(l.y2 - l.y1) === 3400));
  }
  assert.ok(walls.some((l) => l.x2 === 2600 && l.y2 === 4200));
  assert.ok(walls.some((l) => l.x1 === 3500 && l.y1 === 4200));
  assert.ok(!walls.some((l) => l.y1 === 4200 && l.y2 === 4200 && Math.min(l.x1,l.x2) < 3500 && Math.max(l.x1,l.x2) > 2600));
});
