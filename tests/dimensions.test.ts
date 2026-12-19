import assert from "node:assert/strict";
import { test } from "node:test";
import { clearSizeEdits, DimensionError, type DimensionErrorCode, wallLengthEdits } from "../packages/plan/dimensions.ts";
import { analyze, applyEdit, type Edit, previewProposal } from "../packages/plan/engine.ts";
import type { Plan, Wall } from "../packages/plan/model.ts";
import { willowPlan } from "../fixtures/willow.ts";

function run(id: string, x: number, y: number, u: number, v: number, thickness = 100): Wall {
  return { id, start: { x, y }, end: { x: u, y: v }, thickness };
}

const preview = (plan: Plan, edits: readonly Edit[]) => previewProposal(plan, edits, plan.revision);
const lock = (plan: Plan, id: string) => applyEdit(plan, { type: "lock", id, locked: true }, plan.revision);

function wallOf(plan: Plan, id: string) {
  const wall = plan.walls.find(w => w.id === id);
  if (!wall) throw new Error(`Missing wall ${id}`);
  return wall;
}
const lengthOf = (plan: Plan, id: string) => {
  const { start, end } = wallOf(plan, id);
  return Math.abs(end.x - start.x) + Math.abs(end.y - start.y);
};

function clear(view: ReturnType<typeof analyze>, id: string) {
  const face = view.faces.find(f => f.room?.id === id);
  if (!face) throw new Error(`Missing room ${id}`);
  const xs = face.outline.map(p => p.x), ys = face.outline.map(p => p.y);
  return { left: Math.min(...xs), top: Math.min(...ys), x: Math.max(...xs) - Math.min(...xs), y: Math.max(...ys) - Math.min(...ys) };
}

function refuses(fn: () => unknown, code: DimensionErrorCode, message: RegExp) {
  assert.throws(fn, (error: unknown) => {
    assert.ok(error instanceof DimensionError, `expected a DimensionError, got ${String(error)}`);
    assert.equal(error.code, code);
    assert.match(error.message, message);
    return true;
  });
}

// Draw every wall the other way round. Openings keep their world position, so offsets
// are measured from the new start.
function reversed(plan: Plan): Plan {
  return {
    ...plan,
    walls: plan.walls.map(w => ({ ...w, start: w.end, end: w.start })),
    openings: plan.openings.map(o => ({ ...o, offset: lengthOf(plan, o.host) - o.offset - o.width })),
  };
}
const backwards = reversed(willowPlan);

// Willow with the hall's top wall drawn as two collinear walls meeting at the partition.
const splitHall: Plan = {
  ...willowPlan,
  walls: willowPlan.walls.flatMap(w => w.id !== "hall-top" ? [w] :
    [run("hall-top-a", -100, 3450, 3850, 3450), run("hall-top-b", 3850, 3450, 11300, 3450)]),
  openings: willowPlan.openings.map(o => o.host !== "hall-top" ? o :
    o.id === "door-1" ? { ...o, host: "hall-top-a" } : { ...o, host: "hall-top-b", offset: o.offset - 3950 }),
};

const shell: Plan = {
  revision: 0,
  level: { id: "ground", elevation: 0 },
  walls: [run("n", 0, 0, 6000, 0), run("s", 0, 4000, 6000, 4000), run("w", 0, 0, 0, 4000), run("e", 6000, 0, 6000, 4000)],
  openings: [],
  rooms: [{ id: "study", name: "Study", anchor: { x: 800, y: 500 } }],
  items: [],
};
// An unfinished wall from the west wall, ending free inside the study.
const fin: Plan = { ...shell, walls: [...shell.walls, run("fin", 0, 2000, 1500, 2000)] };

test("fixtures stay equivalent when drawn the other way round or with a split hall wall", () => {
  assert.deepEqual([...analyze(backwards).cuts], [...analyze(willowPlan).cuts]);
  assert.deepEqual(analyze(splitHall).faces.map(f => f.areaMm2), analyze(willowPlan).faces.map(f => f.areaMm2));
  assert.deepEqual(clear(analyze(willowPlan), "bedroom-1"), { left: 0, top: 0, x: 3800, y: 3400 });
});

test("a Willow wall length moves the cross wall at its moving end and carries the walls ending there", () => {
  const edits = wallLengthEdits(willowPlan, "partition", 3350, "start");
  assert.deepEqual(edits, [{ type: "moveWall", id: "hall-top", delta: -200 }]);
  const { plan, view } = preview(willowPlan, edits);
  assert.equal(lengthOf(plan, "partition"), 3350);
  assert.deepEqual(wallOf(plan, "partition").start, wallOf(willowPlan, "partition").start);
  // The bath wall ends on the same boundary, so it shortens with it.
  assert.equal(lengthOf(plan, "bath-wall"), 3350);
  assert.equal(clear(view, "bedroom-1").y, 3200);
  assert.equal(clear(view, "hall").y, 1300);
  assert.deepEqual(plan.openings, willowPlan.openings);

  const width = wallLengthEdits(willowPlan, "hall-top", 11000, "start");
  assert.deepEqual(width, [{ type: "moveWall", id: "east", delta: -400 }]);
  const narrower = preview(willowPlan, width);
  assert.equal(lengthOf(narrower.plan, "hall-top"), 11000);
  assert.equal(clear(narrower.view, "hall").x, 10800);
  assert.deepEqual(wallLengthEdits(willowPlan, "partition", 3550, "end"), []);
});

test("the fixed end follows each wall's stored direction", () => {
  assert.deepEqual(wallLengthEdits(backwards, "partition", 3350, "end"), wallLengthEdits(willowPlan, "partition", 3350, "start"));
  assert.deepEqual(wallLengthEdits(backwards, "partition", 3750, "start"), wallLengthEdits(willowPlan, "partition", 3750, "end"));
  assert.deepEqual(wallLengthEdits(backwards, "hall-top", 11000, "end"), [{ type: "moveWall", id: "east", delta: -400 }]);
  const flipped = preview(backwards, wallLengthEdits(backwards, "partition", 3350, "end"));
  assert.equal(lengthOf(flipped.plan, "partition"), 3350);
  assert.deepEqual(wallOf(flipped.plan, "partition").end, wallOf(backwards, "partition").end);
});

test("the engine still refuses boundary moves that sweep openings, and the helpers never remap them", () => {
  const deeper = wallLengthEdits(willowPlan, "partition", 3750, "start");
  assert.deepEqual(deeper, [{ type: "moveWall", id: "hall-top", delta: 200 }]);
  assert.throws(() => preview(willowPlan, deeper), /crosses an opening on west/);
  // Moving the north facade carries the start of the west wall, and its entry door with it.
  const taller = wallLengthEdits(willowPlan, "partition", 3750, "end");
  assert.deepEqual(taller, [{ type: "moveWall", id: "north", delta: -200 }]);
  assert.throws(() => preview(willowPlan, taller), /crosses an opening on west/);
  // Drawn east to west, the hall wall's doors ride with its moving start into the bath wall.
  assert.throws(() => preview(backwards, [{ type: "moveWall", id: "east", delta: -400 }]), /crosses an opening on hall-top/);
  const narrow = clearSizeEdits(willowPlan, "bedroom-1", "x", 3400, "min");
  assert.deepEqual(narrow, [{ type: "moveWall", id: "partition", delta: -400 }]);
  assert.throws(() => preview(willowPlan, narrow), /crosses an opening on hall-top/);
});

test("Willow clear sizes move the single wall forming the free side, in either drawing direction", () => {
  const cases = [
    ["bedroom-1", "x", 3600, "min", { type: "moveWall", id: "partition", delta: -200 }],
    ["bedroom-1", "x", 3600, "max", { type: "moveWall", id: "west", delta: 200 }],
    ["hall", "y", 1300, "min", { type: "moveWall", id: "hall-bottom", delta: 200 }],
    ["hall", "y", 1300, "max", { type: "moveWall", id: "hall-top", delta: -200 }],
    ["bath", "x", 3000, "max", { type: "moveWall", id: "bath-wall", delta: 100 }],
    ["living", "y", 3100, "min", { type: "moveWall", id: "south", delta: 200 }],
  ] as const;
  for (const [room, axis, size, fixed, edit] of cases) {
    for (const plan of [willowPlan, backwards]) {
      const edits = clearSizeEdits(plan, room, axis, size, fixed);
      assert.deepEqual(edits, [edit], `${room} ${axis} ${fixed}`);
      if (plan === backwards && room === "living") {
        // Drawn upward, the west wall starts on the south wall and carries its entry door.
        assert.throws(() => preview(plan, edits), /crosses an opening on west/);
        continue;
      }
      const before = clear(analyze(plan), room), after = clear(preview(plan, edits).view, room);
      assert.equal(after[axis], size);
      const fixedFace = axis === "x" ? "left" : "top";
      if (fixed === "min") assert.equal(after[fixedFace], before[fixedFace]);
      else assert.equal(after[fixedFace] + after[axis], before[fixedFace] + before[axis]);
    }
  }
  const { view } = preview(willowPlan, clearSizeEdits(willowPlan, "bedroom-1", "x", 3600, "min"));
  assert.equal(clear(view, "bedroom-2").x, 4300);
  assert.deepEqual(clearSizeEdits(willowPlan, "bath", "x", 3100, "min"), []);
  refuses(() => clearSizeEdits(willowPlan, "bedroom-1", "y", 2700, "min"), "conflict", /bottom side of Bedroom 1 would pass its label point at y = 2820/);
});

test("locks are refused up front where the helper can see them and left to the engine elsewhere", () => {
  const partition = lock(willowPlan, "partition");
  refuses(() => wallLengthEdits(partition, "partition", 3350, "start"), "locked", /Wall partition is locked/);
  refuses(() => clearSizeEdits(partition, "bedroom-1", "x", 3600, "min"), "locked", /Wall partition is locked. Unlock it to change the clear width of Bedroom 1/);

  const hallTop = lock(willowPlan, "hall-top");
  refuses(() => wallLengthEdits(hallTop, "partition", 3350, "start"), "locked", /Wall hall-top is locked. Unlock it to change the length of partition at its end/);
  const moved = preview(hallTop, clearSizeEdits(hallTop, "bedroom-1", "x", 3600, "min"));
  assert.deepEqual(wallOf(moved.plan, "hall-top"), wallOf(hallTop, "hall-top"));

  const bathWall = lock(willowPlan, "bath-wall");
  refuses(() => wallLengthEdits(bathWall, "partition", 3350, "start"), "locked", /Wall bath-wall is locked and joins hall-top/);
  refuses(() => clearSizeEdits(bathWall, "bedroom-1", "y", 3200, "min"), "locked", /Wall bath-wall is locked and joins hall-top/);

  const bedroom = lock(willowPlan, "bedroom-1");
  refuses(() => clearSizeEdits(bedroom, "bedroom-1", "y", 3200, "min"), "locked", /Bedroom 1 is locked/);
  const edits = wallLengthEdits(bedroom, "partition", 3350, "start");
  assert.ok(edits.every(e => e.type === "moveWall"));
  assert.throws(() => preview(bedroom, edits), /Changed locked element bedroom-1/);

  const door = lock(willowPlan, "door-1");
  assert.equal(clear(preview(door, clearSizeEdits(door, "bedroom-1", "x", 3600, "min")).view, "bedroom-1").x, 3600);
});

test("connected runs move only as single walls", () => {
  refuses(() => wallLengthEdits(splitHall, "partition", 3350, "start"), "ambiguous", /meets cross walls hall-top-a, hall-top-b/);
  refuses(() => wallLengthEdits(splitHall, "bath-wall", 3350, "start"), "ambiguous", /hall-top-b continues straight into hall-top-a/);
  refuses(() => clearSizeEdits(splitHall, "hall", "y", 1300, "max"), "ambiguous", /top side of Entry is formed by walls hall-top-a, hall-top-b/);
  refuses(() => clearSizeEdits(splitHall, "bedroom-1", "y", 3200, "min"), "ambiguous", /hall-top-a continues straight into hall-top-b/);
  // The unaffected side still works.
  assert.deepEqual(clearSizeEdits(splitHall, "hall", "y", 1300, "min"), [{ type: "moveWall", id: "hall-bottom", delta: 200 }]);

  const straight: Plan = { ...shell, walls: [run("n1", 0, 0, 3000, 0), run("n2", 3000, 0, 6000, 0), ...shell.walls.slice(1)] };
  refuses(() => wallLengthEdits(straight, "n1", 2500, "start"), "ambiguous", /end of wall n1 continues straight into n2 with no cross wall/);

  // Through a cross junction the continuation shares the moved boundary.
  const crossing: Plan = {
    ...shell, rooms: [],
    walls: [...shell.walls, run("split", 3000, 0, 3000, 4000), run("row-a", 0, 2000, 3000, 2000), run("row-b", 3000, 2000, 6000, 2000)],
  };
  const edits = wallLengthEdits(crossing, "row-a", 3500, "start");
  assert.deepEqual(edits, [{ type: "moveWall", id: "split", delta: 500 }]);
  const { plan } = preview(crossing, edits);
  assert.equal(lengthOf(plan, "row-a"), 3500);
  assert.equal(lengthOf(plan, "row-b"), 2500);
});

test("a free end rebuilds the same wall when its junctions and openings allow it", () => {
  const longer = wallLengthEdits(fin, "fin", 2000, "start");
  assert.deepEqual(longer, [{ type: "deleteWall", id: "fin" }, { type: "createWall", wall: run("fin", 0, 2000, 2000, 2000) }]);
  const { plan } = preview(fin, longer);
  assert.equal(plan.walls.length, fin.walls.length);
  assert.equal(lengthOf(plan, "fin"), 2000);
  assert.equal(lengthOf(preview(fin, wallLengthEdits(fin, "fin", 1000, "start")).plan, "fin"), 1000);
  // Fixing the free end moves the wall the other end stands on instead.
  assert.deepEqual(wallLengthEdits(fin, "fin", 2000, "end"), [{ type: "moveWall", id: "w", delta: -500 }]);
  const backward: Plan = { ...shell, walls: [...shell.walls, run("fin", 1500, 2000, 0, 2000)] };
  const start = wallLengthEdits(backward, "fin", 2000, "end");
  assert.deepEqual(start, [{ type: "deleteWall", id: "fin" }, { type: "createWall", wall: run("fin", 2000, 2000, 0, 2000) }]);
  preview(backward, start);

  const hatch: Plan = { ...fin, openings: [{ id: "hatch", host: "fin", kind: "passage", offset: 300, width: 600 }] };
  refuses(() => wallLengthEdits(hatch, "fin", 2000, "start"), "scope", /openings hatch would need explicit remapping/);

  const divided: Plan = { ...fin, walls: [...fin.walls, run("split", 3000, 0, 3000, 4000)] };
  for (const length of [2990, 3000, 3500]) {
    refuses(() => wallLengthEdits(divided, "fin", length, "start"), "conflict", new RegExp(`At ${length} mm, wall fin would reach wall split`));
  }
  const tee: Plan = { ...fin, walls: [...fin.walls, run("tee", 1000, 2000, 1000, 3000)] };
  for (const length of [800, 1000, 1040]) {
    refuses(() => wallLengthEdits(tee, "fin", length, "start"), "conflict", /fin would cut back past wall tee/);
  }
  assert.equal(lengthOf(preview(tee, wallLengthEdits(tee, "fin", 1200, "start")).plan, "fin"), 1200);

  refuses(() => wallLengthEdits(lock(fin, "fin"), "fin", 2000, "start"), "locked", /Wall fin is locked/);
  const study = lock(fin, "study");
  assert.throws(() => preview(study, wallLengthEdits(study, "fin", 2000, "start")), /Changed locked element study/);
});

test("inputs and shapes outside the supported scope are refused with the reason", () => {
  refuses(() => wallLengthEdits(willowPlan, "pergola", 3000, "start"), "unknown", /no wall pergola/);
  refuses(() => clearSizeEdits(willowPlan, "garage", "x", 3000, "min"), "unknown", /no named room garage/);
  for (const length of [0, -100, 12.5, Number.NaN, Number.POSITIVE_INFINITY]) {
    refuses(() => wallLengthEdits(willowPlan, "partition", length, "start"), "invalid", /whole number of millimetres above zero/);
  }
  for (const size of [0, -1, Number.NaN]) {
    refuses(() => clearSizeEdits(willowPlan, "bath", "x", size, "min"), "invalid", /above zero/);
  }
  refuses(() => wallLengthEdits(willowPlan, "partition", 3000, "middle" as "start"), "invalid", /start or end/);
  refuses(() => clearSizeEdits(willowPlan, "bath", "z" as "x", 3000, "min"), "invalid", /x or y/);
  refuses(() => clearSizeEdits(willowPlan, "bath", "x", 3000, "centre" as "min"), "invalid", /min or max/);
  refuses(() => clearSizeEdits(fin, "study", "x", 5000, "min"), "scope", /Study is not rectangular \(8 corners\)/);

  // An odd wall puts one face on the half-millimetre grid.
  const odd: Plan = { ...shell, walls: shell.walls.map(w => w.id === "w" ? { ...w, thickness: 101 } : w) };
  assert.equal(clear(analyze(odd), "study").x, 5899.5);
  refuses(() => clearSizeEdits(odd, "study", "x", 5000, "min"), "invalid", /clear width of 5899.5 mm .* Try 5000.5 mm/);
  const edits = clearSizeEdits(odd, "study", "x", 5000.5, "min");
  assert.deepEqual(edits, [{ type: "moveWall", id: "e", delta: -899 }]);
  assert.equal(clear(preview(odd, edits).view, "study").x, 5000.5);
});
