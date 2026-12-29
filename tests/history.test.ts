import assert from "node:assert/strict";
import { test } from "node:test";
import { willowPlan } from "../fixtures/willow.ts";
import { amend, begin, fork, record, takeBack, travel } from "../packages/document/history.ts";
import { applyEdit, applyProposal } from "../packages/plan/engine.ts";
import type { Plan } from "../packages/plan/model.ts";

const named = (plan: Plan, name: string) => applyEdit(plan, { type: "renameRoom", id: "bath", name }, plan.revision);
const bath = (plan: Plan) => plan.rooms.find(({ id }) => id === "bath")?.name;

test("a step that goes on stays one step, and one undo takes all of it back", () => {
  const start = begin("Home", willowPlan), first = record(start, named(start.plan, "One"));
  // The next push of the same key starts from the plan before the first one.
  const more = amend(first, applyProposal(start.plan, [{ type: "renameRoom", id: "bath", name: "Two" }], start.plan.revision));
  assert.equal(bath(more.plan), "Two");
  assert.ok(more.plan.revision > first.plan.revision, "an older proposal does not fit any more");
  assert.equal(more.branches[0]?.steps.length, 2);
  assert.equal(bath(travel(more, -1).plan), "Bath");
  assert.equal(bath(travel(travel(more, -1), 1).plan), "Two");
  // The order across alternatives, by which a backup leaves out steps, stays that of the first change.
  assert.equal(more.branches[0]?.steps[1]?.revision, first.branches[0]?.steps[1]?.revision);
});

test("a step that comes to nothing is gone, and cannot be redone", () => {
  const start = begin("Home", willowPlan), first = record(start, named(start.plan, "One")), back = takeBack(first);
  assert.equal(bath(back.plan), "Bath");
  assert.deepEqual([back.branches[0]?.steps.length, back.branches[0]?.cursor], [1, 0]);
  assert.throws(() => takeBack(back), "the first plan is no step");
  assert.throws(() => amend(back, named(back.plan, "Two")));
});

test("only the open plan changes", () => {
  const doc = fork(record(begin("Home", willowPlan), named(willowPlan, "One")), "Copy"), next = record(doc, named(doc.plan, "Two"));
  assert.equal(takeBack(next).branches[0], doc.branches[0]);
  assert.equal(bath(takeBack(next).plan), "One");
});
