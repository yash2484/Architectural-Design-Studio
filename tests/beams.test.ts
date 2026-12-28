// Sunbeams in the walk: each one is the air between a window and the floor that the sun reaches through it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vector3, Vector4 } from "three";
import { banyanPlan } from "../fixtures/banyan.ts";
import { willowPlan } from "../fixtures/willow.ts";
import { BEAMS, type Beam, beamsOf, nearest } from "../studio/scene/beams.ts";
import { LOW_SUN } from "../studio/scene/inside.ts";
import { type Enclosure, type Gap, sunAt } from "../studio/scene/roomlight.ts";
import { enclosures } from "../studio/scene/roommap.ts";
import { load } from "./building.ts";

const FLOOR = 0.3;
const roomsOf = (plan: typeof willowPlan) => { const { shown } = load(plan); assert.ok(shown); return enclosures(shown.plan, shown.view); };
/** Whether a place is in a beam, by the four numbers the shader compares. */
function within({ wall, low, high }: Beam, x: number, y: number, z: number, sun = LOW_SUN) {
  const [beside, away, sunBeside, sunAway] = wall.x ? [x, z, sun.x, sun.z] : [z, x, sun.z, sun.x], reach = (wall.y - away) / sunAway;
  const place = [beside + sunBeside * reach, y + sun.y * reach, beside, away];
  return place.every((value, i) => value > low.getComponent(i) && value < high.getComponent(i));
}
const room = (gap: Partial<Gap>): Enclosure => ({
  id: "room", outline: [{ x: 0, y: 0 }, { x: 5000, y: 0 }, { x: 5000, y: 4000 }, { x: 0, y: 4000 }], floor: [0.5, 0.5, 0.5], walls: [0.8, 0.8, 0.8],
  gaps: [{ along: true, lo: 1, hi: 3, at: 4, into: -1, sill: 0.9, head: 2.1, deep: 0.2, beyond: undefined, ...gap }],
});

for (const [name, plan] of [["Willow", willowPlan], ["Banyan", banyanPlan]] as const) test(`beams meet the floor of ${name} where the sun does`, () => {
  let sunny = 0;
  for (const one of roomsOf(plan)) {
    const beams = beamsOf([one], FLOOR, LOW_SUN), xs = one.outline.map(({ x }) => x / 1000), zs = one.outline.map(({ y }) => y / 1000);
    const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
    for (let x = x0 + 0.031; x < x1; x += 0.0973) for (let z = z0 + 0.037; z < z1; z += 0.0931) {
      const lit = sunAt(x, z, one.gaps, LOW_SUN);
      assert.equal(beams.some(beam => within(beam, x, FLOOR, z)), lit, `${one.id} ${x} ${z}`);
      if (lit) sunny++;
    }
  }
  assert.ok(sunny > 100, `${sunny} sunny places`);
});

test("a beam begins at its window, sinks with the way into the room and ends at the walls", () => {
  const [beam] = beamsOf([room({})], 0, LOW_SUN) as [Beam];
  const deep = (y: number) => { let far = 0; for (let z = 3.99; z > 0; z -= 0.01) if ([1.2, 1.6, 2, 2.4, 2.8, 3.2, 3.6].some(x => within(beam, x, y, z))) far = 4 - z; return far; };
  assert.ok(within(beam, 2, 1.5, 3.99));
  assert.ok(!within(beam, 2, 1.5, 4.01), "not in the wall");
  assert.ok(!within(beam, 2, 2.3, 3.9) && !within(beam, 2, 0.5, 3.99), "not above or below the window");
  assert.ok(deep(0) > deep(0.8) && deep(0.8) > deep(1.6) && deep(1.6) > 0);
  assert.ok(![5.01, 6].some(x => within(beam, x, 0.4, 3)), "not in the next room");
});

test("only openings to the outside on the sunny side have a beam", () => {
  assert.equal(beamsOf([room({})], 0, LOW_SUN).length, 1);
  assert.equal(beamsOf([room({ beyond: 1 })], 0, LOW_SUN).length, 0);
  assert.equal(beamsOf([room({ at: 0, into: 1 })], 0, LOW_SUN).length, 0);
  assert.equal(beamsOf([room({ hi: 1.1, deep: 0.4 })], 0, LOW_SUN).length, 0, "too narrow for the depth of its wall");
});

test("the nearest beams are drawn when a home has more than fit", () => {
  const rooms = Array.from({ length: BEAMS + 4 }, (_, i) => room({ lo: 10 * i, hi: 10 * i + 2 })), beams = beamsOf(rooms, 0, LOW_SUN), into = Array.from({ length: 3 * BEAMS }, () => new Vector4());
  const at = () => Array.from({ length: BEAMS }, (_, i) => Math.floor((into[3 * i + 1] as Vector4).x / 10)).sort((a, b) => a - b);
  assert.equal(nearest(beams, new Vector3(0, 1.6, 2), into), BEAMS);
  assert.deepEqual(at(), [0, 1, 2, 3, 4, 5]);
  assert.equal(nearest(beams, new Vector3(100, 1.6, 2), into), BEAMS);
  assert.deepEqual(at(), [4, 5, 6, 7, 8, 9]);
  assert.equal(nearest(beams.slice(0, 2), new Vector3(), into), 2);
  assert.equal(nearest([], new Vector3(), into), 0);
});
