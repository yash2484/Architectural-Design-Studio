import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { banyanPlan } from "../fixtures/banyan.ts";
import { willowPlan } from "../fixtures/willow.ts";
import { analyze } from "../packages/plan/engine.ts";
import { type Chain, chains } from "../packages/plan/measures.ts";
import type { Opening, Plan, Wall } from "../packages/plan/model.ts";

const wall = (id: string, x: number, y: number, u: number, v: number, thickness = 200): Wall => ({ id, start: { x, y }, end: { x: u, y: v }, thickness });
const plan = (walls: Wall[], openings: Opening[] = []): Plan => ({ revision: 0, level: { id: "l", elevation: 0 }, walls, openings, rooms: [], items: [] });
const of = (home: Plan) => chains(home, analyze(home));
const find = (all: readonly Chain[], side: Chain["side"], kind: Chain["kind"]) => all.find(chain => chain.side === side && chain.kind === kind);
const lengths = (chain?: Chain) => chain?.stretches.map(({ from, to, wall }) => `${to - from}${wall ? "w" : ""}`).join(" ");

describe("measurements around a home", () => {
  const box = [wall("n", 0, 0, 8000, 0), wall("e", 8000, 0, 8000, 5000), wall("s", 8000, 5000, 0, 5000), wall("w", 0, 5000, 0, 0)];
  test("an empty plan has none", () => assert.deepEqual(of(plan([])), []));
  test("a room is measured outside and between its walls, once for each direction", () => {
    const all = of(plan(box));
    assert.equal(lengths(find(all, "top", "overall")), "8200");
    assert.equal(lengths(find(all, "top", "rooms")), "200w 7800 200w");
    assert.equal(lengths(find(all, "left", "rooms")), "200w 4800 200w");
    assert.deepEqual(all.filter(({ side }) => side === "bottom" || side === "right"), []);
  });
  test("a wall between two rooms is measured on the sides where it ends", () => {
    const all = of(plan([...box, wall("m", 3000, 0, 3000, 5000, 100)]));
    assert.equal(lengths(find(all, "top", "rooms")), "200w 2850 100w 4850 200w");
    assert.equal(lengths(find(all, "left", "rooms")), "200w 4800 200w");
  });
  test("rooms that differ from one side to the other are measured on both", () => {
    const all = of(plan([...box, wall("across", 0, 2500, 8000, 2500, 100), wall("low", 5000, 2500, 5000, 5000, 100)]));
    assert.equal(lengths(find(all, "top", "rooms")), "200w 7800 200w");
    assert.equal(lengths(find(all, "bottom", "rooms")), "200w 4850 100w 2850 200w");
  });
  test("doors and windows are measured from the outer corners, on their own side only", () => {
    const all = of(plan([...box, wall("m", 3000, 0, 3000, 5000, 100)], [
      { id: "a", host: "n", kind: "window", offset: 1000, width: 1200 }, { id: "b", host: "n", kind: "door", offset: 5000, width: 900 },
      { id: "c", host: "s", kind: "passage", offset: 1000, width: 1000 }, { id: "inner", host: "m", kind: "door", offset: 1000, width: 800 },
    ]));
    assert.equal(lengths(find(all, "top", "openings")), "1100 1200 2800 900 2200");
    assert.equal(lengths(find(all, "bottom", "openings")), "6100 1000 1100");
    assert.equal(find(all, "left", "openings"), undefined);
    assert.equal(find(all, "right", "openings"), undefined);
    assert.equal(lengths(find(all, "top", "rooms")), "200w 2850 100w 4850 200w", "an opening does not break a room");
  });
  test("an L shape is measured over its notch", () => {
    const all = of(plan([wall("a", 0, 0, 8000, 0), wall("b", 8000, 0, 8000, 3000), wall("c", 8000, 3000, 4000, 3000), wall("d", 4000, 3000, 4000, 6000), wall("e", 4000, 6000, 0, 6000), wall("f", 0, 6000, 0, 0)],
      [{ id: "o", host: "c", kind: "window", offset: 1000, width: 1000 }]));
    assert.equal(lengths(find(all, "top", "rooms")), "200w 7800 200w");
    assert.equal(lengths(find(all, "bottom", "openings")), "6100 1000 1100", "a window in the notch can be seen from below");
    assert.equal(lengths(find(all, "bottom", "overall")), undefined, "the total is told once");
  });
});

test("each row begins and ends at the outside of the home and leaves nothing out", () => {
  for (const home of [willowPlan, banyanPlan]) {
    const all = of(home);
    for (const side of ["top", "left", "bottom", "right"] as const) for (const { kind, stretches } of all.filter(chain => chain.side === side)) {
      const total = find(all, side === "top" || side === "bottom" ? "top" : "left", "overall")?.stretches[0] ?? assert.fail();
      assert.equal(stretches[0]?.from, total.from, `${side} ${kind}`);
      assert.equal(stretches.at(-1)?.to, total.to, `${side} ${kind}`);
      // Only the thickness of a wall, never a room taken for one.
      if (kind === "rooms") assert.ok(stretches.every(one => !one.wall || one.to - one.from <= 350), `${side} ${lengths({ side, kind, stretches })}`);
      stretches.forEach((one, i) => { assert.ok(one.to > one.from); if (i) assert.equal(one.from, stretches[i - 1]?.to); });
    }
  }
  assert.equal(lengths(find(of(willowPlan), "top", "overall")), "11600");
});
