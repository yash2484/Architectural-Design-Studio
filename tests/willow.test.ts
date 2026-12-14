import assert from "node:assert/strict";
import { test } from "node:test";
import { willow } from "../fixtures/willow.ts";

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
