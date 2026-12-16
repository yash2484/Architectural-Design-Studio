import assert from "node:assert/strict";
import { test } from "node:test";
import { wallBands } from "../packages/plan/bands.ts";
import type { Plan } from "../packages/plan/model.ts";

const plan: Plan = {
  level: { id: "ground", elevation: 0 },
  revision: 0,
  rooms: [],
  items: [],
  walls: [
    { id: "a", start: { x: 0, y: 0 }, end: { x: 0, y: 3000 }, thickness: 101 },
    { id: "b", start: { x: 0, y: 0 }, end: { x: 2000, y: 0 }, thickness: 200 },
  ],
  openings: [{ id: "door", host: "a", kind: "door", offset: 150, width: 900 }],
};

test("odd wall thickness and unequal corner joins keep exact half-millimetre faces", () => {
  const { solids, cuts } = wallBands(plan);
  assert.deepEqual(cuts.get("door"), [-50.5, 150, 101, 900]);
  assert.deepEqual(solids.get("a"), [[-50.5, 100, 101, 50], [-50.5, 1050, 101, 1950]]);
  assert.deepEqual(solids.get("b"), [[-50.5, -100, 2050.5, 200]]);
});

test("the corner does not change when both runs reverse direction", () => {
  const reversed = wallBands({
    ...plan,
    walls: plan.walls.map(w => ({ ...w, start: w.end, end: w.start })),
    openings: plan.openings.map(o => ({ ...o, offset: 1950 })),
  });
  assert.deepEqual(reversed, wallBands(plan));
});

test("two collinear runs at a T do not extend beyond the through wall", () => {
  const result = wallBands({
    ...plan,
    walls:[...plan.walls, {id:"c",start:{x:0,y:0},end:{x:-2000,y:0},thickness:200}],
  });
  assert.deepEqual(result.solids.get("b"),[[0,-100,2000,200]]);
  assert.deepEqual(result.solids.get("c"),[[-2000,-100,2000,200]]);
});

test("the T stem ends flush against a vertical through wall even when drawn in two runs", () => {
  const result = wallBands({
    ...plan,
    walls:[...plan.walls, {id:"c",start:{x:0,y:-2000},end:{x:0,y:0},thickness:101}],
  });
  assert.deepEqual(result.solids.get("b"),[[50.5,-100,1949.5,200]]);
  assert.deepEqual(result.solids.get("c"),[[ -50.5,-2000,101,2000]]);
});

test("a crossing has one owner even when both runs pass through the junction", () => {
  const result = wallBands({
    ...plan,
    openings: [],
    walls: [
      {id:"v",start:{x:0,y:-1000},end:{x:0,y:1000},thickness:100},
      {id:"h",start:{x:-1000,y:0},end:{x:1000,y:0},thickness:200},
    ],
  });
  const area = [...result.solids.values()].flat().reduce((a,b)=>a+b[2]*b[3],0);
  assert.equal(area,2000*100+2000*200-100*200);
});
