import assert from "node:assert/strict";
import { test } from "node:test";
import { pushOf } from "../studio/joystick.ts";

test("a thumb at rest does nothing, and the push grows to the rim and no further", () => {
  assert.deepEqual(pushOf(0.1, 0.05), { forward: 0, right: 0 });
  assert.ok(pushOf(0, -0.13).forward < 0.02, "it begins gently");
  assert.ok(Math.abs(pushOf(0, -1).forward - 1) < 1e-9 && pushOf(1, 0).right > 0.999);
  const { forward, right } = pushOf(3, 4);
  assert.ok(Math.abs(Math.hypot(forward, right) - 1) < 1e-9 && forward < 0 && right > 0 && Math.abs(right / -forward - 0.75) < 1e-9);
});
