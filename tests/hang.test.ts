import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { banyanPlan } from "../fixtures/banyan.ts";
import { willowPlan } from "../fixtures/willow.ts";
import { analyze } from "../packages/plan/engine.ts";
import { FURNITURE_KINDS, furnitureBounds, furnitureHitsWall, furnitureObstacleBoxes, resizeFurniture } from "../packages/plan/furniture.ts";
import { contains } from "../packages/plan/geometry.ts";
import type { FurnitureKind, Item, Plan } from "../packages/plan/model.ts";
import { centres, hang, hangAgain, hangOnNext, hangsOnWall, isHung } from "../studio/plan/hang.ts";

const state = (plan: Plan) => ({ plan, view: analyze(plan) });
const make = (kind: FurnitureKind, w: number, d: number, rotation: 0 | 90 | 180 | 270 = 0): Item => ({ id: "new", kind, footprint: [0, 0, w, d], rotation });
const mirror = make("mirror", 700, 40), cabinet = make("wall-cabinet", 800, 350);
/** Willow without its mirror. Its bathroom runs from 8250 to 11300 mm across, and the vanity stands at the right wall. */
const bare = state({ ...willowPlan, items: willowPlan.items.filter(({ kind }) => kind !== "mirror" && kind !== "mirror-light") });
const vanity = furnitureBounds(bare.plan.items.find(({ kind }) => kind === "vanity") ?? assert.fail());
const found = (item: Item | undefined) => item ?? assert.fail("no wall");

test("mirrors, wall lights, wall cabinets, TVs, air conditioners and water heaters hang on walls, and nothing else does", () => {
  assert.deepEqual(FURNITURE_KINDS.filter(kind => hangsOnWall(make(kind, 500, 100))).sort(), ["air-conditioner", "mirror", "mirror-light", "tv", "wall-cabinet", "wall-light", "water-heater"]);
});

describe("a new mirror", () => {
  test("hangs flat on the wall behind the washbasin, turned to the room and over its middle", () => {
    const right = vanity[0] + vanity[2], centre = vanity[1] + vanity[3] / 2;
    // On the basin, in the wall, and a little off the middle.
    for (const point of [{ x: vanity[0] + 200, y: centre }, { x: right + 40, y: centre + 90 }, { x: right - 20, y: centre - 140 }]) {
      const hung = found(hang(mirror, point, bare, { catches: 150 })), [x, y, w, h] = furnitureBounds(hung);
      assert.equal(hung.rotation, 90);
      assert.deepEqual([x + w, y + h / 2, w, h], [right, centre, 40, 700]);
    }
  });
  test("stays where it is put when nothing is near", () => {
    const [, y, , h] = furnitureBounds(found(hang(mirror, { x: 600, y: 1700 }, bare, { catches: 150 })));
    assert.equal(y + h / 2, 1700);
  });
  test("has no place where every wall is too short", () => {
    assert.equal(hang(make("mirror", 20000, 40), { x: 9800, y: 1500 }, bare), undefined);
  });
  test("comes to the inside when the pointer is just outside the home, and not from far away", () => {
    const hung = found(hang(mirror, { x: 11480, y: 2200 }, bare)), [x, y] = furnitureBounds(hung);
    assert.ok(bare.view.faces.some(({ outline }) => contains(outline, { x: Math.round(x), y: Math.round(y) })));
    assert.equal(hang(mirror, { x: 13000, y: 2200 }, bare), undefined);
  });
});

test("a TV and a water heater go to the middle of what is below them, and an air conditioner stays where it is put", () => {
  const [, y, , h] = vanity, centre = y + h / 2, point = { x: vanity[0] + 200, y: centre + 60 };
  for (const [item, along] of [[make("tv", 1000, 60), centre], [make("water-heater", 400, 400), centre], [make("air-conditioner", 900, 220), centre + 60]] as const) {
    const [, top, , long] = furnitureBounds(found(hang(item, point, bare, { catches: centres(item) ? 150 : 0 })));
    assert.equal(top + long / 2, along, item.kind);
  }
});

test("from any spot of any room it hangs in that room, on solid wall and clear of windows", () => {
  for (const home of [willowPlan, banyanPlan]) {
    const all = state(home), walls = [...all.view.solids.values()].flat(), solid = furnitureObstacleBoxes(home, walls, all.view.cuts);
    let count = 0;
    for (const { outline } of all.view.faces) {
      const xs = outline.map(({ x }) => x), ys = outline.map(({ y }) => y);
      for (let x = Math.min(...xs) + 130; x < Math.max(...xs); x += 410) for (let y = Math.min(...ys) + 130; y < Math.max(...ys); y += 410) {
        if (!contains(outline, { x, y })) continue;
        for (const item of [mirror, cabinet, make("wall-light", 160, 141), make("air-conditioner", 900, 220), make("tv", 1230, 60), make("water-heater", 400, 400)]) {
          const hung = hang(item, { x, y }, all, { catches: 150 });
          if (!hung) continue;
          const [u, v, w, h] = furnitureBounds(hung), label = `${item.kind} from ${x}, ${y}`;
          assert.ok(!furnitureHitsWall(hung, solid), `${label} is out of the walls`);
          assert.ok(isHung(hung, all), `${label} has its back on a wall`);
          assert.ok(contains(outline, { x: Math.round(u + w / 2), y: Math.round(v + h / 2) }), `${label} is in its room`);
          // Behind both of its ends there is wall, not a door or a window.
          const back = hung.rotation === 0 ? [u, v - 1, w, 1] : hung.rotation === 90 ? [u + w, v, 1, h] : hung.rotation === 180 ? [u, v + h, w, 1] : [u - 1, v, 1, h];
          const [bx = 0, by = 0, bw = 0, bh = 0] = back, covered = walls.reduce((sum, [a, b, c, d]) => sum + Math.max(0, Math.min(bx + bw, a + c) - Math.max(bx, a)) * Math.max(0, Math.min(by + bh, b + d) - Math.max(by, b)), 0);
          assert.ok(covered >= bw * bh - 0.01, `${label} has wall behind all of it`);
          count++;
        }
      }
    }
    assert.ok(count > 200, `${count}`);
  }
});

describe("what hangs", () => {
  const hung = found(hang(mirror, { x: 11200, y: 2200 }, bare));
  test("slides along its wall with the steps of the drag, and changes to a wall that the pointer comes near", () => {
    const [x, y, , h] = furnitureBounds(hung), slid = found(hang(hung, { x: 11000, y: y + h / 2 + 300 }, bare, { centre: { x: x - 200, y: y + h / 2 + 250 } }));
    assert.deepEqual(furnitureBounds(slid), [x, y + 250, 40, 700]);
    const top = found(hang(hung, { x: 9800, y: 200 }, bare, { centre: { x: 9000, y: 900 } }));
    assert.equal(top.rotation, 0);
  });
  test("goes round the walls of its room with each turn", () => {
    const next = found(hangOnNext(hung, bare));
    assert.equal(next.rotation, 180);
    assert.ok(isHung(next, bare));
  });
  test("keeps its back on the wall when its size changes", () => {
    const deeper = found(hangAgain(resizeFurniture(hung, 60, 900), hung, bare)), [x, , w, h] = furnitureBounds(deeper), [u, , a] = furnitureBounds(hung);
    assert.deepEqual([x + w, w, h], [u + a, 60, 900]);
  });
  test("stays on its own wall when it gets too wide for it", () => {
    const wall = (id: string, x: number, y: number, u: number, v: number) => ({ id, start: { x, y }, end: { x: u, y: v }, thickness: 200 });
    // The room has a notch, whose short wall is turned the same way as the long one 2 m further up.
    const notch = state({
      revision: 0, level: { id: "l", elevation: 0 }, openings: [], rooms: [], items: [],
      walls: [wall("top", 1500, 0, 6000, 0), wall("right", 6000, 0, 6000, 5000), wall("low", 6000, 5000, 0, 5000), wall("left", 0, 5000, 0, 2000), wall("short", 0, 2000, 1500, 2000), wall("in", 1500, 2000, 1500, 0)],
    });
    const on = found(hang(mirror, { x: 850, y: 2300 }, notch)), [, y, , h] = furnitureBounds(on);
    assert.equal(y, 2100);
    const wide = found(hangAgain(resizeFurniture(on, 1200, h), on, notch));
    assert.deepEqual([wide.rotation, furnitureBounds(wide)[1], furnitureBounds(wide)[2]], [0, 2100, 1200]);
    assert.equal(hangAgain(resizeFurniture(on, 1600, h), on, notch), undefined);
  });
  test("never leaves its stretch of wall, however long a step is", () => {
    for (const home of [willowPlan, banyanPlan]) {
      const all = state(home), walls = [...all.view.solids.values()].flat(), solid = furnitureObstacleBoxes(home, walls, all.view.cuts), roomOf = (item: Item) => {
        const [x, y, w, h] = furnitureBounds(item);
        return all.view.faces.findIndex(({ outline }) => contains(outline, { x: Math.round(x + w / 2), y: Math.round(y + h / 2) }));
      };
      for (const [room, { outline }] of all.view.faces.entries()) for (const item of [mirror, make("wall-light", 160, 141), make("wall-light", 40, 141)]) for (const { x, y } of outline) for (const [dx, dy] of [[200, 200], [-200, 200], [200, -200], [-200, -200]] as const) {
        const start = contains(outline, { x: x + dx, y: y + dy }) ? hang(item, { x: x + dx, y: y + dy }, all) : undefined;
        if (!start) continue;
        for (const step of [-1000, -100, -10, 10, 100, 1000]) {
          let now = start;
          for (let i = 0; i < 40; i++) {
            const [u, v, w, h] = now.footprint, moved: Item = { ...now, footprint: (now.rotation ?? 0) % 180 ? [u, v + step, w, h] : [u + step, v, w, h] };
            now = found(hangAgain(moved, now, all));
            assert.ok(roomOf(now) === room && isHung(now, all) && now.rotation === start.rotation && !furnitureHitsWall(now, solid), `${item.kind} ${step} mm at a time from ${start.footprint} came to ${now.footprint}`);
          }
        }
      }
    }
  });
  test("is told from what was put down freely", () => {
    const [x, y, w, d] = hung.footprint;
    assert.ok(isHung(hung, bare));
    assert.ok(!isHung({ ...hung, footprint: [x - 50, y, w, d] }, bare));
    assert.ok(!isHung({ ...hung, rotation: 0 }, bare));
  });
});

test("the mirrors, lights and cabinets of both homes already hang on their walls", () => {
  for (const home of [willowPlan, banyanPlan]) {
    const all = state(home);
    assert.deepEqual(home.items.filter(item => hangsOnWall(item) && !isHung(item, all)).map(({ id, kind }) => `${id} ${kind}`), []);
  }
});

test("nothing hangs through an opening that begins right at a corner", () => {
  const wall = (id: string, x: number, y: number, u: number, v: number, thickness = 200) => ({ id, start: { x, y }, end: { x: u, y: v }, thickness });
  for (const kind of ["passage", "door", "window"] as const) {
    const all = state({
      revision: 0, level: { id: "l", elevation: 0 }, rooms: [], items: [],
      walls: [wall("top", 0, 0, 8000, 0), wall("right", 8000, 0, 8000, 4000), wall("low", 8000, 4000, 0, 4000), wall("left", 0, 4000, 0, 0), wall("middle", 4000, 0, 4000, 4000, 100)],
      openings: [{ id: "o", host: "middle", kind, offset: 100, width: 900 }],
    });
    const [cx, cy, cw, ch] = all.view.cuts.get("o") ?? assert.fail();
    assert.equal(cy, 100, "it touches the outer wall");
    for (let x = 3000; x <= 5000; x += 50) for (const item of [mirror, cabinet, make("wall-light", 160, 141)]) {
      const [u, v, w, h] = furnitureBounds(found(hang(item, { x, y: 150 }, all, { catches: 150 })));
      assert.ok(u + w <= cx || u >= cx + cw || v + h <= cy || v >= cy + ch, `${item.kind} from ${x} covers the ${kind}`);
    }
  }
});
