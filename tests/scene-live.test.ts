// A live edit keeps most of the building. Whatever it keeps has to match a building made from scratch.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, test } from "node:test";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { type BufferGeometry, type Material, Mesh } from "three";
import { banyanPlan } from "../fixtures/banyan.ts";
import { willowPlan } from "../fixtures/willow.ts";
import { applyEdit, type Edit, previewProposal } from "../packages/plan/engine.ts";
import { FINISHES } from "../packages/plan/finishes.ts";
import type { Plan } from "../packages/plan/model.ts";
import { BuildingModel, FULL, type Piece } from "../studio/scene/building.ts";
import type { Heights } from "../studio/scene/solids.ts";
import { built, meshes } from "./building.ts";

const HOMES = [["Willow", willowPlan], ["Banyan", banyanPlan]] as const;
const ATTRIBUTES = ["position", "normal", "uv", "color", "finish"];
const LOWERED: Heights = [2700, 500, 500, 2700];

/** The same numbers every time. */
function numbers(seed: number) {
  let state = seed;
  return (below: number) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor(state / 2 ** 32 * below);
  };
}
/** A short name for exactly these numbers. */
const digest = (values: ArrayLike<number> | undefined) => values?.length ? `${values.length} ${createHash("sha1").update(new Float64Array(values)).digest("base64")}` : "";
const byName = (a: Mesh, b: Mesh) => a.name < b.name ? -1 : 1;

/** Everything rays meet and everything that is drawn, exactly. Only what the meshes are sorted and skipped by can differ, because it still reaches as low as walls once were. */
function everything(model: BuildingModel) {
  const building = built(model), place = new Map(building.pieces.map((piece, i) => [piece, i] as const)), known = new Map<object, string>();
  // Many meshes share their vertices.
  const once = (values: ArrayLike<number> | undefined) => {
    const name = values && known.get(values) || digest(values);
    if (values) known.set(values, name);
    return name;
  };
  const geometry = (mesh: Mesh) => ({
    name: mesh.name, visible: mesh.visible, index: digest(mesh.geometry.getIndex()?.array),
    ...Object.fromEntries(ATTRIBUTES.map(name => [name, once(mesh.geometry.getAttribute(name)?.array)])),
  });
  const walls = meshes(building).sort(byName);
  return {
    pieces: JSON.stringify(building.pieces), bounds: building.bounds, walls: walls.map(geometry), furniture: model.furnishings.meshes.map(geometry),
    owners: walls.map(mesh => digest(new Float64Array((mesh.geometry.getIndex()?.count ?? 0) / 3).map((_, faceIndex) => place.get(building.pick({ object: mesh, faceIndex }) as Piece) ?? -1))),
  };
}

/** The vertices that a mesh draws, triangle by triangle. */
function corners(mesh: Mesh<BufferGeometry>, name: string) {
  const { start, count } = mesh.geometry.drawRange, index = mesh.geometry.getIndex(), attribute = mesh.geometry.getAttribute(name);
  if (!index || !attribute) return "";
  const { array, itemSize } = attribute, end = Math.min(index.count, start + count);
  const values = new Float64Array(Math.max(0, end - start) * itemSize);
  for (let i = 0; i < values.length; i++) values[i] = array[(index.array[start + Math.floor(i / itemSize)] as number) * itemSize + i % itemSize] as number;
  return digest(values);
}
const drawnBy = (model: BuildingModel) => model.shell.group.children.filter((child): child is Mesh<BufferGeometry> => child instanceof Mesh && child.visible);

/** The graphics buffers draw exactly the building. */
function expectDrawn(model: BuildingModel, label: string) {
  const look = (mesh: Mesh<BufferGeometry>) => [mesh.name, (mesh.material as Material).uuid, mesh.castShadow, mesh.receiveShadow, mesh.geometry.boundingSphere?.radius, ...ATTRIBUTES.map(name => corners(mesh, name))];
  assert.deepEqual(drawnBy(model).sort(byName).map(look), meshes(built(model)).sort(byName).map(look), label);
}

/** Emptied before each use, so nothing is left to build on. It only keeps its textures, which take most of the time to make. */
const fresh = new BuildingModel();
function expectFresh(model: BuildingModel, plan: Plan, heights: Heights, label: string) {
  fresh.dispose();
  assert.equal(fresh.building, undefined);
  fresh.lower(heights);
  fresh.update(plan);
  assert.deepEqual(everything(model), everything(fresh), label);
  expectDrawn(model, label);
}

/** Some edit of any kind. Many are refused, as they are in the app. */
function someEdit(plan: Plan, pick: (below: number) => number): Edit | undefined {
  const any = <T>(list: readonly T[]) => list[pick(list.length)], wall = any(plan.walls), opening = any(plan.openings), room = any(plan.rooms), item = any(plan.items), id = `new-${plan.revision}`;
  if (!wall || !opening || !room || !item) return undefined;
  const step = (10 + pick(40) * 10) * (pick(2) ? 1 : -1);
  return any<Edit>([
    { type: "moveWall", id: wall.id, delta: step }, { type: "moveWall", id: wall.id, delta: step }, { type: "moveWall", id: wall.id, delta: step }, { type: "moveWall", id: wall.id, delta: step },
    { type: "setThickness", id: wall.id, thickness: 80 + pick(12) * 10 }, { type: "deleteWall", id: wall.id },
    { type: "resizeOpening", id: opening.id, offset: Math.max(0, opening.offset + step), width: Math.max(300, opening.width + (pick(5) - 2) * 50) }, { type: "deleteOpening", id: opening.id },
    { type: "setDoorSwing", id: opening.id, hinge: pick(2) ? "min" : "max", swing: pick(2) ? "negative" : "positive" },
    { type: "createOpening", opening: { id, host: wall.id, kind: (["door", "window", "passage"] as const)[pick(3)] ?? "door", offset: 200 + pick(30) * 100, width: 700 + pick(8) * 100 } },
    { type: "createWall", wall: { id, start: { x: room.anchor.x + step * 2, y: 0 }, end: { x: room.anchor.x + step * 2, y: 3000 + pick(30) * 100 }, thickness: 100 } },
    { type: "setFinish", id: room.id, use: "floor", name: any(Object.keys(FINISHES.floor)) ?? "" }, { type: "setFinish", id: room.id, use: "walls", name: any(Object.keys(FINISHES.walls)) ?? "" },
    { type: "renameRoom", id: room.id, name: `Room ${plan.revision}` }, { type: "unassignRoom", id: room.id },
    { type: "moveItem", id: item.id, x: item.footprint[0] + step, y: item.footprint[1] - step }, { type: "rotateItem", id: item.id }, { type: "deleteItem", id: item.id },
  ]);
}

describe("a live edit gives the same building as making it from scratch", () => {
  for (const [name, home] of HOMES) for (const seed of [1, 2]) test(`${name}, random edits, undo and lowered walls, ${seed}`, () => {
    const pick = numbers(seed * 7919), model = new BuildingModel(), kinds = new Map<string, number>();
    let plan: Plan = home, heights = FULL;
    const past = [plan];
    model.update(plan);
    for (let done = 0, tried = 0; done < 30 && tried < 2000; tried++) {
      const edit = someEdit(plan, pick);
      let next: Plan, view: ReturnType<typeof previewProposal>["view"] | undefined;
      if (pick(8) === 0) next = past[pick(past.length)] as Plan;
      else if (!edit) next = home;
      else try { ({ plan: next, view } = previewProposal(plan, [edit], plan.revision)); }
      catch { continue; }
      if (pick(6) === 0) {
        heights = pick(2) ? FULL : [500 + pick(2) * 2200, 500 + pick(2) * 2200, 500 + pick(23) * 100, 500];
        model.lower(heights);
      }
      model.update(next, view);
      const label = `${++done}: ${view ? JSON.stringify(edit) : "another revision"} at ${heights}`;
      expectFresh(model, next, heights, label);
      kinds.set(view ? edit?.type ?? "" : "undo", (kinds.get(view ? edit?.type ?? "" : "undo") ?? 0) + 1);
      plan = next;
      past.push(plan);
    }
    assert.ok(kinds.size > 7, `enough kinds of edits went through: ${[...kinds].join(" ")}`);
    model.dispose();
  });

  for (const [name, home, ids] of [["Willow", willowPlan, ["partition"]], ["Banyan", banyanPlan, ["hall-east", "living-dining", "facade-east", "bedroom-2-south", "dining-kitchen"]]] as const)
    test(`${name}, a wall that is dragged there and back`, () => {
      for (const id of ids) {
        const model = new BuildingModel();
        model.lower(LOWERED);
        model.update(home);
        for (const delta of [10, 250, 0]) {
          const next = delta ? applyEdit(home, { type: "moveWall", id, delta }, home.revision) : home;
          model.update(next);
          expectFresh(model, next, LOWERED, `${id} by ${delta}`);
        }
        model.dispose();
      }
    });

  test("another elevation moves everything", () => {
    const model = new BuildingModel(), raised = { ...willowPlan, revision: 1, level: { ...willowPlan.level, elevation: 3000 } };
    model.update(willowPlan);
    model.update(raised);
    expectFresh(model, raised, FULL, "raised");
    model.dispose();
  });
});

describe("the graphics buffers of the building", () => {
  test("stay when a wall moves, and are freed once at the end", () => {
    const model = new BuildingModel(), freed = new Map<BufferGeometry, number>();
    const buffers = () => new Set(drawnBy(model).flatMap(({ geometry }) => [...Object.values(geometry.attributes), geometry.getIndex()]));
    model.update(banyanPlan);
    for (const { geometry } of drawnBy(model)) {
      freed.set(geometry, 0);
      geometry.addEventListener("dispose", () => freed.set(geometry, (freed.get(geometry) ?? 0) + 1));
    }
    const before = buffers();
    for (let delta = 10; delta <= 250; delta += 20) model.update(applyEdit(banyanPlan, { type: "moveWall", id: "hall-east", delta }, 0));
    assert.deepEqual([...buffers()].filter(buffer => !before.has(buffer)), []);
    assert.deepEqual(new Set(freed.values()), new Set([0]));
    model.dispose();
    assert.deepEqual(new Set(freed.values()), new Set([1]));
  });

  test("of the walls are not written again when only furniture moves", () => {
    const model = new BuildingModel(), item = willowPlan.items.find(({ id }) => id === "item-8");
    assert.ok(item);
    model.update(willowPlan);
    const versions = () => Object.fromEntries(drawnBy(model).map(({ name, geometry }) => [name, (geometry.getAttribute("position") as unknown as { version: number }).version]));
    const before = versions();
    model.update(applyEdit(willowPlan, { type: "moveItem", id: item.id, x: item.footprint[0] - 300, y: item.footprint[1] }, 0));
    const { contact, ...walls } = versions(), { contact: shade, ...earlier } = before;
    assert.deepEqual(walls, earlier);
    assert.ok((contact as number) > (shade as number), "the shading around it is");
    model.dispose();
  });

  test("grow when a much larger home is opened, and show nothing of it afterwards", () => {
    const model = new BuildingModel();
    for (const plan of [willowPlan, banyanPlan, { ...willowPlan, walls: [], openings: [], rooms: [], items: [] }, willowPlan]) {
      model.update(plan);
      expectDrawn(model, `${plan.walls.length} walls`);
    }
    model.dispose();
  });
});

test("a building that was replaced leaves memory, although its successors keep most of what it drew", async () => {
  setFlagsFromString("--expose-gc");
  const collect = runInNewContext("gc") as () => void, model = new BuildingModel(), replaced: WeakRef<object>[] = [];
  let plan: Plan = banyanPlan;
  model.update(plan);
  // Each edit makes other sections anew, so without care every revision would live on in some section.
  for (const { id } of banyanPlan.openings) {
    const { offset, width } = plan.openings.find(opening => opening.id === id) as Plan["openings"][number];
    replaced.push(new WeakRef(built(model)));
    plan = applyEdit(plan, { type: "resizeOpening", id, offset, width: width - 50 }, plan.revision);
    model.update(plan);
  }
  for (let i = 0; i < 4; i++) {
    collect();
    await new Promise(done => setTimeout(done, 20));
  }
  const alive = replaced.filter(building => building.deref()).length;
  assert.ok(replaced.length > 25 && alive <= 3, `${alive} of ${replaced.length} are still in memory`);
  model.dispose();
});
