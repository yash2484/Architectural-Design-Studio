import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { type BufferAttribute, type BufferGeometry, type Material, Mesh, Raycaster, Scene, Sphere, Vector3 } from "three";
import { willowPlan } from "../fixtures/willow.ts";
import { analyze, applyEdit, type Edit } from "../packages/plan/engine.ts";
import type { Plan } from "../packages/plan/model.ts";
import { cornered } from "../studio/scene/building.ts";
import { GROUND_LINE, PALETTE } from "../studio/scene/finishes.ts";
import { Ground, groundReach } from "../studio/scene/ground.ts";
import { furnitureModel } from "../studio/scene/models/index.ts";
import { CORNER_M, GRAIN_MEAN, grainTexture } from "../studio/scene/textures.ts";
import { built, load, meshes } from "./building.ts";

type Model = ReturnType<typeof load>;
const NAMES = Object.keys(PALETTE), edit = (plan: Plan, change: Edit) => applyEdit(plan, change, plan.revision);
const drawnBy = (model: Model, name: string) => model.furnishings.meshes.find(mesh => mesh.name === name) as Mesh<BufferGeometry, Material>;
const LAYERS = ["furniture", "rugs", "furniture-glass", "leaves"] as const;
/** The leaves in the model of an item, if it has any. */
const furnitureLeaves = (model: Model, id: string) => built(model).items.find(({ object }) => object.userData.id === id)?.parts.find(({ part }) => part === "leaf")?.mesh.geometry;
/** How many triangles of a finish the shared buffers draw. */
function drawn(model: Model, name?: string): number {
  return LAYERS.reduce((sum, layer) => {
    const { geometry, visible } = drawnBy(model, layer), index = geometry.getIndex(), finish = geometry.getAttribute("finish");
    if (!visible || !index) return sum;
    let count = 0;
    for (let i = 0; i < index.count; i += 3) if (index.getX(i) !== index.getX(i + 1) && (!name || NAMES[Math.trunc(finish.getX(index.getX(i)))] === name)) count++;
    return sum + count;
  }, 0);
}
/** Compares the shared buffers with the meshes that rays meet, which each item has for itself. Both follow the order of the plan. */
function compare(model: Model, label: string) {
  const next = new Map<string, number>();
  let vertex = 0, worst = 0, wrong = 0;
  for (const object of built(model).group.children) for (const child of object.children) {
    const mesh = child as Mesh<BufferGeometry, Material>, index = mesh.geometry.getIndex(), from = mesh.geometry.getAttribute("position"), facing = mesh.geometry.getAttribute("normal");
    assert.ok(index);
    const kind = willowPlan.items.find(({ id }) => id === object.userData.id)?.kind;
    // Leaves are cut out of a texture, so they have a layer of their own, also in the colour of a warning.
    const leaves = mesh.geometry === furnitureLeaves(model, object.userData.id);
    const layer = leaves ? "leaves" : mesh.material.name === "glass" ? "furniture-glass" : kind === "rug" || kind === "round-rug" ? "rugs" : "furniture";
    const { geometry } = drawnBy(model, layer), target = geometry.getIndex(), start = next.get(layer) ?? 0, position = geometry.getAttribute("position"), normal = geometry.getAttribute("normal"), finish = geometry.getAttribute("finish");
    assert.ok(target);
    mesh.updateWorldMatrix(true, false);
    const shown = mesh.layers.isEnabled(0), a = new Vector3(), b = new Vector3();
    for (let i = 0; i < index.count; i++) if (target.getX(start + i) !== (shown ? index.getX(i) + vertex : 0)) wrong++;
    for (let i = 0; i < from.count; i++) {
      worst = Math.max(worst, a.fromBufferAttribute(from, i).applyMatrix4(mesh.matrixWorld).distanceTo(b.fromBufferAttribute(position, vertex + i)),
        a.fromBufferAttribute(facing, i).transformDirection(mesh.matrixWorld).distanceTo(b.fromBufferAttribute(normal, vertex + i)));
      if (layer !== "furniture-glass" && NAMES[Math.trunc(finish.getX(vertex + i))] !== mesh.material.name) wrong++;
    }
    next.set(layer, start + index.count);
    vertex += from.count;
  }
  assert.ok(vertex > 20000 && worst < 1e-4, `${label}: ${worst} m apart`);
  assert.equal(wrong, 0, label);
  for (const layer of LAYERS) if (drawnBy(model, layer).visible) assert.equal(drawnBy(model, layer).geometry.getIndex()?.count, next.get(layer), `${label}: ${layer}`);
}

describe("furniture drawn together", () => {
  test("shows exactly what rays meet, through every kind of change", () => {
    const model = load(willowPlan);
    let plan = willowPlan;
    const check = (label: string) => compare(model, label);
    check("at first");
    const steps: Edit[] = [
      { type: "moveItem", id: "item-9", x: 8900, y: 5150 }, { type: "rotateItem", id: "item-10" }, { type: "setFinish", id: "item-8", use: "fabric", name: "blue" }, { type: "moveItem", id: "item-8", x: 8190, y: 7000 },
      { type: "moveWall", id: "partition", delta: 60 }, { type: "deleteItem", id: "item-2" }, { type: "moveItem", id: "item-8", x: 8190, y: 6500 },
    ];
    for (const step of steps) {
      plan = edit(plan, step);
      model.update(plan);
      check(JSON.stringify(step));
    }
    const before = drawn(model);
    model.lower([2700, 500, 500, 500]);
    check("with walls lowered");
    assert.ok(drawn(model) < before, "the wall cabinet goes with its wall");
    model.lower([2700, 2700, 2700, 2700]);
    assert.equal(drawn(model), before);
    model.dispose();
  });

  test("a warning paints every part of an item, and only of that item", () => {
    const model = load(willowPlan), warned = () => drawn(model, "warning");
    assert.equal(warned(), 0);
    model.update(edit(willowPlan, { type: "moveItem", id: "item-8", x: 8190, y: 7000 }));
    const sofa = willowPlan.items.find(({ id }) => id === "item-8");
    assert.ok(sofa);
    const [, , w, d] = sofa.footprint, size = furnitureModel("sofa", w, d).reduce((sum, { geometry }) => sum + (geometry.getIndex()?.count ?? 0) / 3, 0);
    assert.equal(warned(), size);
    model.dispose();
  });

  test("warnings between items stay while a wall moves, and a wall that reaches an item warns too", () => {
    const warned = (model: Model) => built(model).group.children.filter(child => !(child instanceof Mesh) && (child.children[0] as Mesh<BufferGeometry, Material>).material.name === "warning").map(({ userData }) => userData.id).toSorted();
    const clash = edit(willowPlan, { type: "moveItem", id: "item-9", x: 8300, y: 6000 }), model = load(clash);
    assert.deepEqual(warned(model), ["item-8", "item-9"]);
    for (const delta of [20, 700, 20]) {
      const moved = edit(clash, { type: "moveWall", id: "partition", delta }), fresh = load(moved);
      model.update(moved);
      assert.deepEqual(warned(model), warned(fresh));
      assert.equal(warned(model).length > 2, delta === 700);
      fresh.dispose();
    }
    model.update({ ...willowPlan, revision: 9 });
    assert.deepEqual(warned(model), []);
    model.dispose();
  });

  test("moving a wall writes nothing, and moving an item writes only its own vertices", () => {
    const model = load(willowPlan), { geometry } = drawnBy(model, "furniture"), position = geometry.getAttribute("position") as BufferAttribute;
    position.clearUpdateRanges();
    const { version } = position, moved = edit(willowPlan, { type: "moveWall", id: "partition", delta: 60 });
    model.update(moved);
    assert.equal(drawnBy(model, "furniture").geometry, geometry);
    assert.equal(position.version, version);
    model.update(edit(moved, { type: "moveItem", id: "item-9", x: 8900, y: 5150 }));
    assert.equal(drawnBy(model, "furniture").geometry, geometry);
    const table = willowPlan.items.find(({ id }) => id === "item-9"), written = position.updateRanges.reduce((sum, { count }) => sum + count, 0) / 3;
    assert.ok(table);
    assert.equal(written, furnitureModel("coffee-table", table.footprint[2], table.footprint[3]).reduce((sum, part) => sum + part.geometry.getAttribute("position").count, 0));
    model.dispose();
  });

  test("takes a few draw calls however many items there are, and hides the meshes of each item from drawing", () => {
    const row: Plan = { revision: 0, level: { id: "l", elevation: 0 }, walls: [], openings: [], rooms: [], items: Array.from({ length: 90 }, (_, i) => ({ id: `i${i}`, kind: i % 3 ? "dining-chair" : "shower", footprint: [i * 1000, 0, 900, 900] })) };
    for (const plan of [willowPlan, row]) {
      const model = load(plan);
      assert.ok(model.furnishings.meshes.filter(({ visible }) => visible).length <= 4);
      assert.ok(built(model).group.children.every(child => child instanceof Mesh || !child.visible));
      model.dispose();
    }
  });

  test("none of it answers rays, so a click reaches the item itself", () => {
    const model = load(willowPlan), scene = new Scene().add(...model.furnishings.meshes);
    assert.deepEqual(new Raycaster(new Vector3(9.4, 5, 5.7), new Vector3(0, -1, 0)).intersectObject(scene, true), []);
    model.dispose();
  });

  test("another set of items frees the buffers of the last one, and disposal frees the rest", () => {
    const model = load(willowPlan), alive = new Set<BufferGeometry>(), seen = new Set<BufferGeometry>(), track = () => {
      for (const { geometry, visible } of model.furnishings.meshes) if (visible && !seen.has(geometry)) {
        seen.add(geometry);
        alive.add(geometry);
        geometry.addEventListener("dispose", () => alive.delete(geometry));
      }
    };
    track();
    const count = alive.size;
    let plan = willowPlan;
    for (const id of ["item-2", "item-3", "item-9"]) {
      plan = edit(plan, { type: "deleteItem", id });
      model.update(plan);
      track();
      assert.equal(alive.size, count);
    }
    model.update({ ...plan, items: [], revision: plan.revision + 1 });
    assert.ok(model.furnishings.meshes.every(({ visible }) => !visible));
    model.dispose();
    assert.equal(alive.size, 0);
  });

  test("the shade on a rug lies just above its pattern and never beyond its edge", () => {
    const model = load(willowPlan), rugs = willowPlan.items.filter(({ kind }) => kind === "rug" || kind === "round-rug").map(({ footprint: [x, y, w, d], kind }) => ({ x: x + w / 2, y: y + d / 2, w, d, kind }));
    const position = drawnBy(model, "rug-shade").geometry.getAttribute("position");
    assert.ok(position.count > 50);
    for (let i = 0; i < position.count; i++) {
      const [x, y, z] = [position.getX(i) * 1000, position.getY(i) * 1000, position.getZ(i) * 1000];
      assert.ok(y > 12.3 && y < 25, String(y));
      assert.ok(rugs.some(rug => rug.kind === "round-rug" ? Math.hypot((x - rug.x) / rug.w, (z - rug.y) / rug.d) < 0.5001 : Math.abs(x - rug.x) < rug.w / 2 + 0.01 && Math.abs(z - rug.y) < rug.d / 2 + 0.01), `${x} ${z}`);
    }
    for (const kind of ["rug", "round-rug"] as const) for (const part of furnitureModel(kind, 2400, 1700)) assert.ok((part.geometry.boundingBox?.max.y ?? 1) < 0.0126, kind);
    model.dispose();
  });
});

describe("shade in the corners of a room", () => {
  const reach = CORNER_M * 1000, edge = (lo: number, hi: number, corners: [number, number]) => ({ lo, hi, edge: { face: 0, into: 1 as const, lo, hi, corners } });

  test("falls off from each inner corner and leaves the middle clear", () => {
    assert.deepEqual(cornered([{ lo: 0, hi: 5000, finish: "plaster" }], [edge(0, 5000, [1, 1])]),
      [{ lo: 0, hi: 2500, finish: "plaster", clear: [0, 2500 / reach] }, { lo: 2500, hi: 5000, finish: "plaster", clear: [2500 / reach, 0] }]);
    assert.deepEqual(cornered([{ lo: 0, hi: 5000, finish: "wall-sage" }], [edge(0, 5000, [1, -1])]), [{ lo: 0, hi: 5000, finish: "wall-sage", clear: [0, 5000 / reach] }]);
  });

  test("leaves whatever has no inner corner in reach as one face", () => {
    const plain = { lo: 2000, hi: 3000, finish: "plaster" } as const;
    assert.deepEqual(cornered([plain], [edge(0, 5000, [1, 1])]), [plain]);
    assert.deepEqual(cornered([plain], []), [plain]);
    assert.deepEqual(cornered([plain], [edge(2000, 3000, [-1, 0])]), [plain]);
    const tiled = { lo: 0, hi: 5000, finish: "wall-tile" } as const;
    assert.deepEqual(cornered([tiled], [edge(0, 5000, [1, 1])]), [tiled]);
  });

  test("parts always cover the stretch without gaps", () => {
    for (const [lo, hi] of [[0, 400], [300, 1500], [100, 4900], [4000, 5000], [-100, 5100]] as const) for (const corners of [[1, 1], [1, 0], [-1, 1]] as [number, number][]) {
      const parts = cornered([{ lo, hi, finish: "plaster" }], [edge(0, 5000, corners)]);
      assert.deepEqual([parts[0]?.lo, parts.at(-1)?.hi], [lo, hi]);
      parts.slice(1).forEach((part, i) => { assert.equal(part.lo, parts[i]?.hi); });
      assert.ok(parts.every(part => part.hi > part.lo && (part.clear ?? [0]).every(value => value >= 0)));
    }
  });

  test("in Willow, painted walls are dark where two of them meet inside a room and clear outside", () => {
    const model = load({ ...willowPlan, items: [] }), mesh = meshes(built(model)).find(({ name }) => name === "plaster");
    assert.ok(mesh);
    const position = mesh.geometry.getAttribute("position"), uv = mesh.geometry.getAttribute("uv"), corners = analyze(willowPlan).faces.flatMap(({ outline }) => outline);
    // Other surfaces share these buffers, so only what the index names is a painted wall.
    const painted = new Set(mesh.geometry.getIndex()?.array ?? []);
    let dark = 0;
    for (const i of painted) {
      const [x, z] = [position.getX(i) * 1000, position.getZ(i) * 1000], clear = uv.getX(i);
      if (clear < 1e-6) {
        dark++;
        assert.ok(corners.some(p => Math.hypot(p.x - x, p.y - z) < 0.01), `${x} ${z}`);
      }
      if (x < -199 || x > 11399 || z < -199 || z > 7799) assert.equal(clear, 1);
    }
    assert.ok(dark >= corners.length * 2);
    model.dispose();
  });
});

test("the grain keeps the average colour of a wood", () => {
  const { data } = grainTexture().image as { data: Uint8Array };
  let sum = 0;
  for (let i = 0; i < data.length; i += 4) sum += (((data[i] as number) / 255 + 0.055) / 1.055) ** 2.4;
  assert.ok(Math.abs(sum / (data.length / 4) - GRAIN_MEAN) < 0.01, String(sum / (data.length / 4)));
});

describe("the ground", () => {
  test("lies under a home of any size and place, reaches far past it and never answers a click", () => {
    const ground = new Ground(GROUND_LINE);
    for (const [x, z, radius] of [[5.6, 3.8, 7], [-120, 900, 0.5], [0, 0, 60]] as const) {
      ground.place(new Sphere(new Vector3(x, 1.2, z), radius), -0.15);
      ground.mesh.updateMatrixWorld(true);
      ground.mesh.geometry.computeBoundingSphere();
      const covered = ground.mesh.geometry.boundingSphere?.clone().applyMatrix4(ground.mesh.matrixWorld);
      assert.ok(covered && covered.center.distanceTo(new Vector3(x, -0.15, z)) < 1e-6 && Math.abs(covered.radius - groundReach(radius)) < 1e-3);
      assert.ok(covered.radius > radius * 5 && covered.radius > 20);
      assert.deepEqual(new Raycaster(new Vector3(x, 5, z), new Vector3(0, -1, 0)).intersectObject(ground.mesh), []);
    }
    ground.dispose();
  });
});
