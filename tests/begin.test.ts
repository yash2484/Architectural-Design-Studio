import assert from "node:assert/strict";
import { test } from "node:test";
import { analyze, applyProposal } from "../packages/plan/engine.ts";
import { firstRoom, metres } from "../studio/projects/begin.ts";
import { startFrom } from "../studio/projects/starts.ts";

const ids = () => { let i = 0; return (kind: string) => `${kind}-${++i}`; };

test("metres can have a point, a comma or a unit, and nothing else", () => {
  for (const [text, mm] of [["4", 4000], ["4.5", 4500], ["4,25", 4250], [" 3.075 m ", 3075], ["", undefined], ["4.5.1", undefined], ["-4", undefined], ["4500 mm", undefined], ["1e3", undefined]] as const) assert.equal(metres(text), mm, text);
});

test("a first room has exactly the clear size that was asked for, four walls around it and a name", () => {
  const blank = startFrom("blank").plan, found = firstRoom("4.5", "3,2", " Study ", ids());
  assert.ok("edits" in found);
  const plan = applyProposal(blank, found.edits, blank.revision), { faces } = analyze(plan);
  assert.equal(plan.revision, blank.revision + 1, "one step to undo");
  assert.equal(faces.length, 1);
  assert.equal(faces[0]?.areaMm2, 4500 * 3200);
  assert.equal(faces[0]?.room?.name, "Study");
  assert.ok(plan.walls.every(wall => wall.thickness === 200));
});

test("a number that cannot be a room says what to enter and draws nothing", () => {
  assert.deepEqual(firstRoom("", "4", "", ids()), { field: "width", problem: "Enter the width in metres, for example 4.5." });
  assert.deepEqual(firstRoom("4", "450", "", ids()), { field: "depth", problem: "The depth has to be between 1 and 30 m." });
  assert.ok("problem" in firstRoom("0.9", "4", "", ids()));
});
