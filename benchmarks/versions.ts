// Projects with several plans, for the journeys that compare them.
import { banyanPlan } from "../fixtures/banyan.ts";
import { willowPlan } from "../fixtures/willow.ts";
import { backup, begin, fork, type Project } from "../packages/document/history.ts";
import { suggest } from "../packages/layout/index.ts";
import { applyProposal } from "../packages/plan/engine.ts";
import type { Item, Plan } from "../packages/plan/model.ts";

const shift = (plan: Plan, kind: Item["kind"], n: number, x: number, y: number) => {
  const item = plan.items.filter(one => one.kind === kind)[n];
  if (!item) throw new Error(`No ${kind} ${n}`);
  return { type: "moveItem" as const, id: item.id, x: item.footprint[0] + x, y: item.footprint[1] + y };
};
/** Willow after an afternoon of work: a wall, a door, a window, a name, floors and furniture. */
export const changed: Plan = (() => {
  const window = willowPlan.openings.find(({ kind, host }) => kind === "window" && host === "south");
  if (!window) throw new Error("Willow has lost its windows");
  return applyProposal(willowPlan, [
    shift(willowPlan, "plant", 1, -300, 0),
    { type: "moveWall", id: "partition", delta: -150 },
    { type: "renameRoom", id: "bedroom-2", name: "Study" }, { type: "setFinish", id: "living", use: "floor", name: "walnut-boards" },
    { type: "deleteOpening", id: window.id }, shift(willowPlan, "sofa", 0, -400, -100),
    { type: "createItem", item: { id: "desk-new", kind: "desk", footprint: [4000, 2700, 1400, 700] } },
    { type: "createItem", item: { id: "chair-new", kind: "office-chair", footprint: [5450, 2800, 690, 560] } },
  ], willowPlan.revision);
})();
const blank: Plan = { revision: 0, level: { id: "ground", elevation: 0 }, walls: [], openings: [], rooms: [], items: [] };
function layout(): Plan {
  const found = suggest({ version: 1, width: 11400, depth: 7800, bedrooms: 2, bathrooms: 1, kitchen: "open", entry: "west" });
  const plan = found.kind === "options" ? found.options[0]?.plan : undefined;
  if (!plan) throw new Error("No layout");
  return plan;
}
/** The plans by name. The last one of the project is open. */
const PLANS = { Willow: willowPlan, "Willow, changed": changed, "Bedroom wing": layout(), Banyan: banyanPlan, Blank: blank, "Willow again": willowPlan } as const;
export type Named = keyof typeof PLANS;
export function project(...names: readonly Named[]): string {
  let doc: Project | undefined;
  for (const name of names) doc = doc ? fork(doc, name, PLANS[name]) : begin(name, PLANS[name]);
  if (!doc) throw new Error("No plan");
  return backup(doc).text;
}
