import assert from "node:assert/strict";
import { test } from "node:test";
import { willowPlan } from "../fixtures/willow.ts";
import { activate, begin, fork, putBack, record, remove, rename, restore, travel } from "../packages/document/history.ts";
import { applyEdit } from "../packages/plan/engine.ts";
import { copyName } from "../studio/projects/starts.ts";

const names = (doc: ReturnType<typeof begin>) => doc.branches.map(({ name }) => name);
const locked = (doc: ReturnType<typeof begin>) => record(doc, applyEdit(doc.plan, { type: "lock", id: "partition", locked: true }, doc.plan.revision));
const three = () => fork(locked(fork(begin("Home", willowPlan), "Garden")), "Loft");

test("the open plan gets another name and keeps its history", () => {
  const doc = activate(three(), 1), renamed = rename(doc, "  Yard ");
  assert.deepEqual(names(renamed), ["Home", "Yard", "Loft"]);
  assert.equal(renamed.active, 1);
  assert.equal(renamed.branches[1]?.steps, doc.branches[1]?.steps);
  assert.deepEqual({ ...renamed.plan, revision: 0 }, { ...doc.plan, revision: 0 });
  assert.deepEqual(names(rename(renamed, "Yard")), ["Home", "Yard", "Loft"], "its own name is not taken");
  assert.throws(() => rename(doc, "Home"), /already has this name/);
  for (const name of ["", "   ", "x".repeat(61)]) assert.throws(() => rename(doc, name), /1 to 60 characters/);
  assert.doesNotThrow(() => restore(JSON.parse(JSON.stringify(renamed))));
});

test("a deleted plan leaves the others as they were and opens a neighbour", () => {
  const doc = three();
  for (const [open, left, next] of [[0, ["Garden", "Loft"], 0], [1, ["Home", "Loft"], 1], [2, ["Home", "Garden"], 1]] as const) {
    const less = remove(activate(doc, open));
    assert.deepEqual(names(less), left);
    assert.equal(less.active, next);
    assert.ok(less.plan.revision > doc.plan.revision, "a save after it is a new one");
    assert.doesNotThrow(() => restore(JSON.parse(JSON.stringify(less))));
  }
  assert.throws(() => remove(begin("Home", willowPlan)), /only plan/);
});

test("a deleted plan comes back at its place with its undo steps, also after other work", () => {
  const doc = activate(three(), 1), gone = doc.branches[1];
  assert.ok(gone);
  const back = putBack(locked(activate(remove(doc), 0)), gone, 1);
  assert.deepEqual(names(back), ["Home", "Garden", "Loft"]);
  assert.equal(back.active, 1);
  assert.equal(back.branches[0]?.steps.length, 2, "work done meanwhile stays");
  assert.equal(travel(back, -1).plan.walls.find(({ id }) => id === "partition")?.locked, undefined);
  // Its name can have been given away, and the plans after it can be gone too.
  const taken = putBack(rename(activate(remove(doc), 1), "Garden"), gone, 9);
  assert.deepEqual(names(taken), ["Home", "Garden", "Garden (2)"]);
  assert.doesNotThrow(() => restore(JSON.parse(JSON.stringify(taken))));
});

test("a copy gets a free name of a length that is allowed", () => {
  assert.equal(copyName("Willow House", ["Willow House"]), "Willow House copy");
  assert.equal(copyName("Willow House", ["Willow House", "Willow House copy"]), "Willow House copy 2");
  assert.equal(copyName("Willow House copy", ["Willow House copy"]), "Willow House copy 2");
  const long = "x".repeat(60), made = copyName(long, [long]);
  assert.ok(made.length <= 60 && made.endsWith(" copy"), made);
});
