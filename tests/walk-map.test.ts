import assert from "node:assert/strict";
import { test } from "node:test";
import { banyanPlan } from "../fixtures/banyan.ts";
import { willowPlan } from "../fixtures/willow.ts";
import { analyze } from "../packages/plan/engine.ts";
import type { Plan, Point } from "../packages/plan/model.ts";
import { roomId } from "../packages/plan/walk.ts";
import { frameOf, mapMarkup, markerAt, pointAt } from "../studio/walk-map.ts";
import { wall } from "./grids.ts";

/** One room of 8 by 4 m whose walls of 200 mm have their upper left corner far from 0, 0. */
const LEFT = -3000, TOP = 12_000;
const away: Plan = {
  revision: 0, level: { id: "ground", elevation: 0 }, openings: [], rooms: [], items: [], furnished: true,
  walls: [wall("n", LEFT, TOP, LEFT + 8000, TOP), wall("e", LEFT + 8000, TOP, LEFT + 8000, TOP + 4000), wall("s", LEFT, TOP + 4000, LEFT + 8000, TOP + 4000), wall("w", LEFT, TOP, LEFT, TOP + 4000)],
};
/** What a transform does with the middle of the marker, as shares of the map, and the way it points. */
const read = (transform: string) => {
  const [, x, y, angle] = /^translate\((-?[\d.]+)%,(-?[\d.]+)%\) rotate\((-?[\d.]+)rad\)$/.exec(transform) ?? assert.fail(transform);
  return { x: Number(x) / 100, y: Number(y) / 100, angle: Number(angle) };
};
const close = (one: number, other: number, about = "") => assert.ok(Math.abs(one - other) < 1e-3, `${about} ${one} and ${other}`);

test("the small plan holds the whole home with its walls, wherever it starts", () => {
  assert.deepEqual(frameOf(analyze(away)), { left: LEFT - 100, top: TOP - 100, width: 8200, height: 4200 });
  assert.equal(frameOf(analyze({ ...away, walls: [] })), undefined, "no home");
});

test("the marker stands where the visitor does and points where they look, in a home that does not start at 0, 0", () => {
  const frame = frameOf(analyze(away)) ?? assert.fail();
  for (const [x, y, across, down] of [[LEFT - 100, TOP - 100, 0, 0], [LEFT + 4000, TOP + 2000, 0.5, 0.5], [LEFT + 8100, TOP + 4100, 1, 1], [LEFT + 1950, TOP + 950, 0.25, 0.25]] as const)
    for (const yaw of [0, Math.PI / 2, -2.5, 7]) {
      const marker = read(markerAt(frame, { x, y }, yaw));
      close(marker.x, across, "across");
      close(marker.y, down, "down");
      close(marker.angle, yaw, "angle");
    }
});

test("someone outside the home shows at the edge of the small plan", () => {
  const frame = frameOf(analyze(away)) ?? assert.fail(), { x, y } = read(markerAt(frame, { x: LEFT - 2500, y: TOP + 2000 }, 0));
  assert.deepEqual([x, y], [0, 0.5]);
  assert.deepEqual(((p: Point) => { const at = read(markerAt(frame, p, 0)); return [at.x, at.y]; })({ x: LEFT + 20_000, y: TOP + 20_000 }), [1, 1]);
});

test("a click on the small plan means the place where the marker then stands", () => {
  for (const plan of [away, willowPlan, banyanPlan]) {
    const frame = frameOf(analyze(plan)) ?? assert.fail();
    for (const [across, down] of [[0, 0], [0.3, 0.8], [1, 0.5]] as const) {
      const marker = read(markerAt(frame, pointAt(frame, across, down), 0));
      close(marker.x, across);
      close(marker.y, down);
    }
  }
});

test("the small plan shows every room, wall and piece of furniture, and no names or measurements", () => {
  for (const plan of [willowPlan, banyanPlan, away]) {
    const view = analyze(plan), markup = mapMarkup(plan, view);
    const rooms = [...markup.matchAll(/data-room="([^"]+)"/g)].map(([, id]) => id);
    assert.deepEqual(rooms, view.faces.map(roomId), "an unnamed room too");
    assert.equal(markup.match(/class="item"/g)?.length ?? 0, plan.items.length);
    assert.ok(!/<text|data-id|id="/.test(markup));
  }
});
