import assert from "node:assert/strict";
import { test } from "node:test";
import { banyanPlan } from "../fixtures/banyan.ts";
import { analyze } from "../packages/plan/engine.ts";
import { freeName, STARTS, startFrom } from "../studio/projects/starts.ts";

test("a new plan starts blank, from Willow or from Banyan, with a name that is still free", () => {
  assert.deepEqual(STARTS.map((start) => start.name), ["Blank plan", "Willow House", "Banyan Apartment"]);
  for (const start of STARTS) assert.doesNotThrow(() => analyze(start.plan), start.name);
  // The first screen tells the size of each home, so it has to stay true.
  for (const { plan, size } of STARTS) assert.equal(size, plan.walls.length ? `${Math.round(analyze(plan).netAreaMm2 / 1e6)} m²` : "");
  assert.equal(startFrom("blank").plan.walls.length, 0);
  assert.equal(startFrom("banyan").plan, banyanPlan);
  assert.equal(startFrom(undefined).id, "blank");
  assert.equal(freeName("Willow House", []), "Willow House");
  assert.equal(freeName("Willow House", ["Willow House", "Willow House 2"]), "Willow House 3");
});
