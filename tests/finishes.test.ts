import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import { willowPlan } from "../fixtures/willow.ts";
import { activate, backup, begin, fork, importCopy, type Project, record, restore, travel } from "../packages/document/history.ts";
import { analyze, applyEdit, applyProposal, type Edit } from "../packages/plan/engine.ts";
import { FINISHES, type FinishUse, floorFinish, ITEM_USES, itemFinishNames, presentFinishes, wallFinish } from "../packages/plan/finishes.ts";
import { FURNITURE_KINDS } from "../packages/plan/furniture.ts";
import type { Item, Plan } from "../packages/plan/model.ts";
import { furnitureArtDefinitions } from "../studio/furnishings.ts";
import { draw } from "../studio/plan/drawing.ts";

const saved = JSON.parse(readFileSync(new URL("../fixtures/earlier-project.json", import.meta.url), "utf8")) as Project;
const edit = (plan: Plan, change: Edit) => applyEdit(plan, change, plan.revision);
const finish = (plan: Plan, id: string, use: Extract<Edit, { type: "setFinish" }>["use"], name: string) => edit(plan, { type: "setFinish", id, use, name });
const room = (plan: Plan, id: string) => plan.rooms.find(r => r.id === id);
const item = (plan: Plan, id: string) => plan.items.find(i => i.id === id);
const only = (one: Item): Plan => ({ ...willowPlan, walls: [], openings: [], rooms: [], items: [one] });

const styled = [
  ["bedroom-1", "floor", "carpet"], ["bedroom-1", "walls", "sage"], ["bath", "walls", "tile"], ["living", "floor", "walnut-boards"],
  ["item-8", "fabric", "charcoal"], ["item-0", "wood", "walnut"], ["item-6", "worktop", "dark-stone"], ["item-6", "wood", "white"],
] as const;
const restyled = styled.reduce((plan, [id, use, name]) => finish(plan, id, use, name), willowPlan);
const choices = (plan: Plan) => styled.map(([id, use]) => ((room(plan, id) ?? item(plan, id)) as Record<string, unknown> | undefined)?.[use]);

describe("finishes in the plan", () => {
  test("every name can be chosen where it applies, and reads back by name", () => {
    for (const use of ["floor", "walls"] as const) for (const name of Object.keys(FINISHES[use])) {
      const next = finish(willowPlan, "hall", use, name);
      assert.equal(room(next, "hall")?.[use], name);
      assert.equal(use === "floor" ? floorFinish(room(next, "hall")) : wallFinish(room(next, "hall")), name);
    }
    for (const kind of FURNITURE_KINDS) for (const use of ITEM_USES) for (const name of itemFinishNames(kind, use))
      assert.equal(item(finish(only({ id: "a", kind, footprint: [0, 0, 900, 900] }), "a", use, name), "a")?.[use], name);
  });

  test("the approved list is on offer, and each kind also keeps the look it has today", () => {
    assert.deepEqual(Object.keys(FINISHES.floor), ["boards", "walnut-boards", "stone", "carpet", "tile", "dark-tile"]);
    assert.deepEqual(Object.keys(FINISHES.walls), ["white", "warm-white", "sage", "clay", "grey", "tile"]);
    for (const kind of FURNITURE_KINDS) for (const use of ITEM_USES) {
      const names = itemFinishNames(kind, use), present = presentFinishes(kind)[use];
      if (!present) { assert.deepEqual(names, []); continue; }
      assert.ok(names.includes(present), `${kind} ${use}`);
      assert.ok({ fabric: ["linen", "sage", "clay", "charcoal", "blue"], wood: ["oak", "walnut", "white", "black"], worktop: ["stone", "oak", "dark-stone"] }[use].every(name => names.includes(name)));
    }
    assert.equal(itemFinishNames("counter", "wood")[0], "sage");
    assert.ok(!itemFinishNames("bed", "wood").includes("sage"));
    assert.deepEqual(itemFinishNames(undefined, "wood"), []);
  });

  test("unknown names and uses a kind does not have are refused with a clear reason, in edits and in files", () => {
    const refuse = (change: () => unknown, reason: RegExp) => assert.throws(change, reason);
    refuse(() => finish(willowPlan, "hall", "floor", "lava"), /Room hall has an unknown floor finish: “lava”/);
    refuse(() => finish(willowPlan, "hall", "walls", "constructor"), /unknown wall finish/);
    refuse(() => finish(willowPlan, "hall", "fabric", "linen"), /A room has no fabric finish/);
    refuse(() => finish(willowPlan, "item-8", "floor", "carpet"), /Furniture has no floor finish/);
    // Another field of an item is no finish, also when its value would be valid there.
    refuse(() => finish(willowPlan, "item-8", "kind" as FinishUse, "bed"), /Furniture has no kind finish/);
    refuse(() => finish(willowPlan, "item-8", "worktop", "oak"), /sofa has no worktop/);
    refuse(() => finish(willowPlan, "item-8", "fabric", "tweed"), /unknown fabric finish: “tweed”/);
    refuse(() => finish(willowPlan, "item-0", "wood", "sage"), /unknown wood finish/);
    refuse(() => finish(willowPlan, "partition", "walls", "sage"), /Missing or locked furniture partition/);
    refuse(() => applyEdit(willowPlan, { type: "setFinish", id: "hall", use: "floor", name: "stone" }, 9), /Stale revision/);
    const file = (change: (plan: { rooms: Record<string, unknown>[]; items: Record<string, unknown>[] }) => void) => {
      const doc = JSON.parse(backup(begin("Home", restyled)).text);
      change(doc.plan); change(doc.branches[0].steps[0]);
      return () => importCopy(begin("Other", willowPlan), doc);
    };
    file(() => {})();
    for (const value of ["lava", null, 3, ["carpet"], "toString"]) {
      refuse(file(plan => { (plan.rooms[0] as Record<string, unknown>).floor = value; }), /unknown floor finish/);
      refuse(file(plan => { (plan.items[0] as Record<string, unknown>).fabric = value; }), /unknown fabric finish/);
    }
    refuse(file(plan => { (plan.items[2] as Record<string, unknown>).fabric = "linen"; }), /bathtub has no fabric/);
  });

  test("a locked room or item keeps its finishes, as it keeps its name and place", () => {
    for (const [id, use, name] of [["bedroom-1", "floor", "stone"], ["item-8", "fabric", "clay"]] as const) {
      const locked = edit(restyled, { type: "lock", id, locked: true });
      assert.throws(() => finish(locked, id, use, name), /locked/);
      assert.deepEqual(choices(locked), choices(restyled));
      assert.equal(choices(finish(edit(locked, { type: "lock", id, locked: false }), id, use, name)).includes(name), true);
    }
  });

  test("a chosen floor stays when the room is renamed, and without a choice the name decides", () => {
    const rename = (plan: Plan, name: string) => floorFinish(room(edit(plan, { type: "renameRoom", id: "bath", name }), "bath"));
    assert.deepEqual([rename(willowPlan, "Spa"), rename(willowPlan, "Laundry")], ["boards", "tile"]);
    const chosen = finish(willowPlan, "bath", "floor", "tile");
    assert.deepEqual([rename(chosen, "Spa"), rename(chosen, "Study")], ["tile", "tile"]);
  });

  test("finishes survive moving, resizing, turning and wall changes", () => {
    const edits: Edit[] = [
      { type: "moveItem", id: "item-8", x: 8000, y: 6400 }, { type: "resizeItem", id: "item-8", width: 1900, height: 880 }, { type: "rotateItem", id: "item-0" },
      { type: "moveWall", id: "partition", delta: 60 }, { type: "setThickness", id: "bath-wall", thickness: 140 }, { type: "renameRoom", id: "bath", name: "Wash" },
    ];
    assert.deepEqual(choices(edits.reduce(edit, restyled)), choices(restyled));
    assert.deepEqual(choices(applyProposal(restyled, edits, restyled.revision)), choices(restyled));
  });

  test("a choice is one step that undo, redo, duplicates, backup and import keep", () => {
    const start = begin("Home", willowPlan), one = record(start, finish(start.plan, "living", "floor", "stone"));
    assert.equal(room(travel(one, -1).plan, "living")?.floor, undefined);
    assert.equal(room(travel(travel(one, -1), 1).plan, "living")?.floor, "stone");
    const doc = begin("Home", restyled), copy = fork(doc, "Copy");
    for (const project of [copy, activate(copy, 0), restore(JSON.parse(backup(copy).text)), importCopy(begin("Other", willowPlan), JSON.parse(backup(doc).text))])
      assert.deepEqual(choices(project.plan), choices(restyled));
    const changed = record(copy, finish(copy.plan, "living", "floor", "carpet"));
    assert.equal(room(activate(changed, 0).plan, "living")?.floor, "walnut-boards", "a duplicate has its own finishes");
  });

  test("a project saved by an earlier build opens without a finish written to it, and can take one", () => {
    const doc = restore(structuredClone(saved)), keys = ["floor", "walls", ...ITEM_USES];
    for (const { steps } of doc.branches) for (const plan of steps) for (const entity of [...plan.rooms, ...plan.items]) assert.ok(keys.every(key => !(key in entity)));
    assert.deepEqual(doc, saved);
    // Its counters and unnamed kinds are what they look like.
    const next = finish(finish(doc.plan, "item-4", "worktop", "oak"), "item-5", "wood", "black");
    assert.equal(item(next, "item-4")?.worktop, "oak");
  });
});

describe("finishes in the drawing", () => {
  const defined = new Set([...furnitureArtDefinitions().matchAll(/id="([^"]+)"/g)].map(([, id]) => id));
  const drawing = (plan: Plan, selected = "") => { const view = analyze(plan); return draw(plan, view, view, selected); };
  const symbol = (one: Item) => drawing(only(one)).lines.find(part => part.includes("data-furniture")) ?? "";
  const missing = (markup: string) => [...markup.matchAll(/url\(#([^)]+)\)/g)].map(([, id]) => id).filter(id => !defined.has(id));

  test("each floor has its own pattern, also while its room is selected", () => {
    const seen = new Set<string>();
    for (const name of Object.keys(FINISHES.floor)) {
      const plan = finish(willowPlan, "living", "floor", name), at = analyze(plan).faces.findIndex(face => face.room?.id === "living");
      const fill = (selected: string) => new RegExp(`data-face="${at}"[^>]*fill="([^"]+)"`).exec(drawing(plan, selected).floors.join(""))?.[1] ?? "";
      assert.match(fill(""), /^url\(#art-/);
      assert.equal(fill("living"), fill(""));
      assert.deepEqual(missing(fill("")), []);
      seen.add(fill(""));
    }
    assert.equal(seen.size, 6);
  });

  test("a plan without choices is drawn as before, selected or not", () => {
    const { floors } = drawing(willowPlan, "living");
    assert.equal(floors.length, analyze(willowPlan).faces.length);
    assert.equal(floors.filter(part => part.includes('fill="#d9e8ff"')).length, 1);
  });

  test("symbols take each chosen colour, and an untouched item keeps its exact markup", () => {
    // Seen from above these look the same: the top is oak and the white is on the fronts.
    const alike = new Set(["chest-of-drawers", "tv-unit", "desk"].map(kind => `${kind} wood oak`));
    // The symbol only outlines the ring of a bar stool, so its usual walnut shows once someone chooses it.
    const drawnWhenChosen = "bar-stool wood walnut";
    for (const kind of FURNITURE_KINDS) for (const use of ITEM_USES) {
      const seen = new Set<string>(), one: Item = { id: "a", kind, footprint: [0, 0, 1200, 900] };
      for (const name of itemFinishNames(kind, use)) {
        const markup = symbol({ ...one, [use]: name });
        assert.deepEqual(missing(markup), [], `${kind} ${name}`);
        const choice = `${kind} ${use} ${name}`;
        assert.equal(markup === symbol(one), choice !== drawnWhenChosen && (name === presentFinishes(kind)[use] || alike.has(choice)), choice);
        seen.add(markup);
      }
      assert.ok(seen.size >= itemFinishNames(kind, use).length - 1, `${kind} ${use}`);
    }
    const before = drawing(willowPlan).lines, after = drawing(finish(willowPlan, "item-8", "fabric", "blue")).lines;
    assert.equal(before.length, after.length);
    assert.equal(before.filter((part, i) => part !== after[i]).length, 1);
  });

  test("every floor and line entry is one element", () => {
    const { floors, lines } = drawing(restyled, "living");
    for (const part of [...floors, ...lines]) {
      let depth = 0, roots = 0;
      for (const [tag, close, name, , self] of part.matchAll(/<(\/?)([a-z]+)([^>]*?)(\/?)>/gi)) {
        assert.ok(tag && name);
        if (close) depth--;
        else { if (depth === 0) roots++; if (!self) depth++; }
      }
      assert.deepEqual([depth, roots], [0, 1], part.slice(0, 80));
    }
  });

  test("the earlier counters show their worktop and fronts too", () => {
    const plan = finish(finish(saved.plan, "item-4", "worktop", "dark-stone"), "item-5", "wood", "walnut");
    const before = drawing(saved.plan), after = drawing(plan);
    assert.deepEqual(before.floors.map((part, i) => part !== after.floors[i]).filter(Boolean).length, 2);
    assert.deepEqual(missing(after.floors.join("")), []);
  });
});

