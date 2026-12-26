import assert from "node:assert/strict";
import { test } from "node:test";
import type { Point } from "../packages/plan/model.ts";
import { fieldOfView, Gait, inParts, PACE, Stroll, turnTo } from "../studio/scene/gait.ts";

const free = (from: Point, move: Point) => ({ x: from.x + move.x, y: from.y + move.y });
/** Walks for two seconds with a key held and one more without, and returns where that ends at this many pictures a second. */
function walked(rate: number, wish: Point, step = free) {
  const gait = new Gait();
  let at: Point = { x: 0, y: 0 };
  for (let i = 0; i < 3 * rate; i++) inParts(1 / rate, part => { at = gait.advance(part, at, i < 2 * rate ? wish : { x: 0, y: 0 }, step); return true; });
  assert.equal(gait.moving, false, "it comes to rest");
  return at;
}

test("a walk covers the same way at any number of pictures a second, at about 1.4 m per second", () => {
  const ways = [2, 5, 24, 60, 144].map(rate => walked(rate, { x: 1, y: 0 }).x);
  for (const way of ways) assert.ok(Math.abs(way - 2 * PACE) < 30, `${way} mm in 2 s`);
  assert.ok(Math.max(...ways) - Math.min(...ways) < 5, `${ways}`);
  assert.equal(PACE, 1400);
});

test("a walk starts and stops gently, and stops at once against a wall", () => {
  const gait = new Gait(), speeds: number[] = [];
  let at: Point = { x: 0, y: 0 };
  for (let i = 0; i < 30; i++) { at = gait.advance(1 / 60, at, { x: 1, y: 0 }, free); speeds.push(gait.velocity.x); }
  assert.ok((speeds[0] as number) < PACE * 0.2);
  assert.ok(speeds.every((speed, i) => i === 0 || speed > (speeds[i - 1] as number)));
  gait.advance(1 / 60, at, { x: 0, y: 0 }, free);
  assert.ok(gait.velocity.x > PACE * 0.7, "no sudden stop");
  gait.advance(1 / 60, at, { x: Math.SQRT1_2, y: Math.SQRT1_2 }, from => ({ x: from.x, y: from.y + 5 }));
  assert.equal(gait.velocity.x, 0);
});

test("a route is walked to its end at the usual pace, with a gentle start and stop, at any number of pictures a second", () => {
  const path = [{ x: 0, y: 0 }, { x: 3000, y: 0 }, { x: 3000, y: 4000 }];
  const times = [3, 30, 120].map(rate => {
    const stroll = new Stroll(path);
    let steps = 0, last = stroll.ahead();
    while (!stroll.done && steps < 100 * rate) {
      inParts(1 / rate, part => { stroll.advance(part); return !stroll.done; });
      const at = stroll.ahead();
      assert.ok(Math.hypot(at.x - last.x, at.y - last.y) <= PACE / rate + 1);
      last = at;
      steps++;
    }
    assert.deepEqual(stroll.ahead(), path[2]);
    return steps / rate;
  });
  for (const time of times) assert.ok(time > 5 && time < 6, `${time} s for 7 m`);
  assert.equal(new Stroll(path).length, 7000);
  const none = new Stroll([{ x: 1, y: 2 }, { x: 1, y: 2 }]);
  assert.ok(none.done);
  assert.deepEqual(none.ahead(500), { x: 1, y: 2 });
});

test("the view turns the short way round", () => {
  assert.ok(Math.abs(turnTo(3, -3) - (2 * Math.PI - 6)) < 1e-9);
  assert.ok(Math.abs(turnTo(0.2, 0.1) + 0.1) < 1e-9);
});

test("a room looks natural in a phone held upright, a square picture and a wide screen", () => {
  const across = (aspect: number) => 2 * Math.atan(Math.tan(fieldOfView(aspect) * Math.PI / 360) * aspect) * 180 / Math.PI;
  for (const aspect of [1.1, 1.4, 1.78]) assert.ok(Math.abs(across(aspect) - 80) < 10, `${aspect}: ${across(aspect)}`);
  for (const aspect of [0.4, 0.46, 0.7, 1, 1.5, 2.4, 3.5]) assert.ok(fieldOfView(aspect) >= 50 && fieldOfView(aspect) <= 76, `${aspect}`);
  // The corners of the near plane stay well inside half a body, so no wall is ever cut open.
  for (const aspect of [0.4, 1, 1.78, 2.4, 3.5]) {
    const up = Math.tan(fieldOfView(aspect) * Math.PI / 360);
    assert.ok(50 * Math.hypot(1, up, up * aspect) < 225 - 60, `${aspect}`);
  }
});
