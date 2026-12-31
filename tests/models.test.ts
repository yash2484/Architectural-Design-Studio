import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { type BufferGeometry, Group, type Material, Mesh, Raycaster, Vector3 } from "three";
import { earlierWillow, willowPlan } from "../fixtures/willow.ts";
import { applyEdit } from "../packages/plan/engine.ts";
import { CEILING_MM, FAN_BLADES, FURNITURE_KINDS, furnitureBounds, furnitureHeights, hangs, hangsFromCeiling, liesFlat } from "../packages/plan/furniture.ts";
import type { FurnitureKind, Item, Plan } from "../packages/plan/model.ts";
import { BuildingModel } from "../studio/scene/building.ts";
import { createFinishes } from "../studio/scene/finishes.ts";
import { furnitureModel } from "../studio/scene/models/index.ts";

const KINDS: readonly (FurnitureKind | undefined)[] = [...FURNITURE_KINDS, undefined];
// The inspector accepts any whole size above zero. 300 and 6000 mm are the practical extremes.
const SIZES = [1, 120, 300, 450, 700, 760, 900, 1100, 2300, 3350, 6000, 12000];
const ROTATIONS = [0, 90, 180, 270] as const;

const triangles = (geometry: BufferGeometry) => (geometry.getIndex()?.count ?? 0) / 3;
const count = (parts: ReturnType<typeof furnitureModel>) => parts.reduce((sum, { geometry }) => sum + triangles(geometry), 0);
/** An empty home, so nothing overlaps the item under test. */
const alone = (item: Item): Plan => ({ ...willowPlan, walls: [], openings: [], rooms: [], items: [item] });

function show(plan: Plan) {
  const model = new BuildingModel();
  model.update(plan);
  model.root.updateMatrixWorld(true);
  return model;
}

function meshes(model: BuildingModel, id: string) {
  const object = model.building?.group.children.find(child => child.userData.id === id);
  assert.ok(object instanceof Group, `${id} has a model`);
  return object.children.map(child => {
    assert.ok(child instanceof Mesh);
    return child as Mesh<BufferGeometry, Material>;
  });
}

const points = (mesh: Mesh<BufferGeometry, Material>) => {
  const position = mesh.geometry.getAttribute("position");
  return Array.from({ length: position.count }, (_, i) => new Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld));
};

describe("furniture models", () => {
  test("stay inside the footprint, off the floor, whole and within budget at every size", () => {
    const finishes = createFinishes(), tallest = new Map<FurnitureKind, number>();
    for (const kind of KINDS) for (const w of SIZES) for (const d of SIZES) {
      const label = `${kind} ${w}x${d}`, parts = furnitureModel(kind, w, d);
      assert.ok(parts.length > 0 && parts.length <= 6, `${label}: ${parts.length} parts`);
      assert.equal(new Set(parts.map(part => part.finish)).size, parts.length, `${label}: one part per finish`);
      assert.ok(count(parts) <= 3000, `${label}: ${count(parts)} triangles`);
      for (const { finish, geometry } of parts) {
        assert.ok(finish in finishes && finish !== "warning", `${label}: ${finish}`);
        assert.ok(triangles(geometry) > 0, `${label}: ${finish} is empty`);
        const { min, max } = geometry.boundingBox ?? assert.fail(`${label}: no bounds`);
        // Math.min and Math.max pass NaN through, so finite bounds mean finite positions.
        assert.ok([...min.toArray(), ...max.toArray()].every(Number.isFinite), `${label}: ${finish} is finite`);
        assert.ok(min.x >= -w / 2000 && max.x <= w / 2000 && min.z >= -d / 2000 && max.z <= d / 2000, `${label}: ${finish} leaves the footprint`);
        // A wardrobe is the tallest that stands, at 2.1 m, well under the walls. Only what hangs is higher, up to the ceiling.
        const up = kind !== undefined && hangs({ id: "", kind, footprint: [0, 0, w, d] });
        assert.ok(min.y > 0 && max.y < (up ? CEILING_MM / 1000 : 2.15), `${label}: ${finish} height`);
      }
      if (!kind) continue;
      // The fit rules rely on these heights, so no size may pass them.
      const [low, high] = furnitureHeights({ id: "", kind, footprint: [0, 0, w, d] }), at = tallest.get(kind) ?? 0;
      const bottom = Math.min(...parts.map(part => part.geometry.boundingBox?.min.y ?? NaN)) * 1000, top = Math.max(...parts.map(part => part.geometry.boundingBox?.max.y ?? NaN)) * 1000;
      assert.ok(bottom > low && bottom < low + 2 && top < high + 0.01, `${label}: ${bottom} to ${top} against ${low} to ${high}`);
      tallest.set(kind, Math.max(at, top));
    }
    for (const kind of FURNITURE_KINDS) assert.ok((tallest.get(kind) ?? 0) > furnitureHeights({ id: "", kind, footprint: [0, 0, 1, 1] })[1] - 15, `${kind} really reaches ${tallest.get(kind)}`);
  });

  test("have finite positions and unit normals that agree with their faces", () => {
    const a = new Vector3(), b = new Vector3(), c = new Vector3(), n = new Vector3();
    for (const kind of KINDS) for (const [w, d] of [[300, 300], [900, 2000], [2000, 900], [6000, 1000]] as const)
      for (const { finish, geometry } of furnitureModel(kind, w, d)) {
        const position = geometry.getAttribute("position"), normal = geometry.getAttribute("normal"), index = geometry.getIndex();
        assert.ok(index && position.count === normal.count);
        assert.ok(position.array.every(Number.isFinite) && normal.array.every(Number.isFinite), `${kind} ${finish}`);
        for (let i = 0; i < normal.count; i++) assert.ok(Math.abs(n.fromBufferAttribute(normal, i).length() - 1) < 1e-4, `${kind} ${finish}: unit normal`);
        for (let i = 0; i < index.count; i += 3) {
          const [p, q, r] = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
          a.fromBufferAttribute(position, p); b.fromBufferAttribute(position, q); c.fromBufferAttribute(position, r);
          const facing = b.sub(a).cross(c.sub(a));
          if (facing.length() < 1e-9) continue;
          facing.normalize();
          const shade = new Vector3();
          for (const corner of [p, q, r]) shade.add(n.fromBufferAttribute(normal, corner));
          assert.ok(facing.dot(shade) > 0, `${kind} ${w}x${d} ${finish}: triangle ${i / 3} is inside out`);
        }
      }
  });

  test("have real heights and repeat parts instead of stretching them", () => {
    const top = (kind: FurnitureKind, w: number, d: number, finish?: string) => Math.max(...furnitureModel(kind, w, d)
      .filter(part => !finish || part.finish === finish).map(({ geometry }) => geometry.boundingBox?.max.y ?? Number.NaN)) * 1000;
    const near = (actual: number, expected: number, label: string) => assert.ok(Math.abs(actual - expected) <= 15, `${label}: ${actual}`);
    for (const [w, d] of [[900, 700], [1400, 2000], [3000, 1000]] as const) {
      near(top("bed", w, d, "linen"), 564, "covers over a 550 mm mattress");
      near(top("dining-table", w, d), 740, "dining table");
      near(top("desk", w, d), 730, "desk");
      near(top("sofa", w, d), 800, "sofa back");
      near(top("coffee-table", w, d), 400, "coffee table");
      near(top("island", w, d), 895, "island");
      for (const kind of ["counter", "sink-counter", "hob-counter"] as const) near(top(kind, w, d, "sage"), 865, `cupboards under the 895 mm worktop of a ${kind}`);
      near(top("bathtub", w, d, "ceramic"), 580, "bathtub rim");
      near(top("dining-chair", w, d), 810, "chair back");
      near(top("bar-stool", w, d), 686, "stool under a 895 mm worktop");
      near(top("wardrobe", w, d), 2120, "wardrobe");
      near(top("fridge", w, d), 1850, "fridge");
      near(top("toilet", w, d, "sheet"), 426, "toilet seat");
      near(top("rug", w, d), 12, "rug");
    }
    assert.ok(top("bed", 1600, 2000) > 1000, "the headboard is taller than the mattress");
    for (const [kind, w, d] of [["sofa", 2180, 900], ["island", 1700, 750], ["bed", 900, 2000], ["counter", 2000, 600], ["dining-table", 1800, 900], ["wardrobe", 1500, 600], ["bookshelf", 900, 330], ["tv-unit", 1800, 420], ["chest-of-drawers", 1000, 480]] as const)
      assert.ok(count(furnitureModel(kind, w * 2.5, d)) > count(furnitureModel(kind, w, d)), `${kind} gains parts with width`);
    // A leg keeps its thickness: the walnut on a table reaches equally far in from its corner posts.
    const foot = (w: number) => {
      const legs = furnitureModel("dining-table", w, 1000).find(part => part.finish === "walnut")?.geometry.getAttribute("position");
      assert.ok(legs);
      const xs = Array.from({ length: legs.count }, (_, i) => i).filter(i => legs.getY(i) < 0.01).map(i => legs.getX(i));
      const outer = Math.min(...xs);
      return Math.max(...xs.filter(x => x < outer + 0.2)) - outer;
    };
    assert.ok(Math.abs(foot(1600) - foot(6000)) < 1e-6);
  });

  test("face the way their plan symbols face, at every rotation", () => {
    // Where the plan symbol draws the named feature, in local plan axes with Y down the drawing.
    const features: readonly [label: string, item: Omit<Item, "id">, finish: string | undefined, from: number, to: number, x: number, y: number][] = [
      ["headboard at the top", { kind: "bed", footprint: [0, 0, 1600, 2000] }, undefined, 0.8, 2, 0, -1],
      ["sofa back at the bottom", { kind: "sofa", footprint: [0, 0, 2180, 900] }, undefined, 0.7, 2, 0, 1],
      ["bath tap at the left", { kind: "bathtub", footprint: [0, 0, 2200, 950] }, "steel", 0.6, 2, -1, 0],
      ["vanity tap at the right", { kind: "vanity", footprint: [0, 0, 700, 1200] }, "steel", 0.97, 2, 1, 0],
      ["vanity handles at the left", { kind: "vanity", footprint: [0, 0, 700, 1200] }, "steel", 0.78, 0.83, -1, 0],
      ["desk drawers at the bottom", { kind: "desk", footprint: [0, 0, 1400, 700] }, "steel", 0, 0.7, 0, 1],
      ["sink tap at the top", { kind: "sink-counter", footprint: [0, 0, 2300, 600] }, "steel", 0.97, 2, 0, -1],
      ["sink cupboards at the bottom", { kind: "sink-counter", footprint: [0, 0, 2300, 600] }, "steel", 0.78, 0.83, 0, 1],
      ["oven at the bottom", { kind: "hob-counter", footprint: [0, 0, 3350, 600] }, "graphite", 0, 0.8, 0, 1],
      ["hob left of the middle", { kind: "hob-counter", footprint: [0, 0, 3350, 600] }, "graphite", 0.88, 2, -1, 0],
      ["counter handles at the bottom", { kind: "counter", footprint: [0, 0, 1200, 600] }, "steel", 0, 2, 0, 1],
      ["nightstand drawers at the bottom", { kind: "nightstand", footprint: [0, 0, 450, 400] }, "walnut", 0.2, 2, 0, 1],
      ["wardrobe doors at the bottom", { kind: "wardrobe", footprint: [0, 0, 1500, 600] }, "painted", 0, 3, 0, 1],
      ["drawers at the bottom", { kind: "chest-of-drawers", footprint: [0, 0, 1000, 480] }, "painted", 0, 3, 0, 1],
      ["armchair back at the bottom", { kind: "armchair", footprint: [0, 0, 820, 770] }, "linen", 0.7, 2, 0, 1],
      ["TV cupboards at the bottom", { kind: "tv-unit", footprint: [0, 0, 1800, 420] }, "painted", 0, 2, 0, 1],
      ["open side of the bookshelf at the bottom", { kind: "bookshelf", footprint: [0, 0, 1000, 330] }, "clay", 0, 3, 0, 1],
      ["bench cushion at the left", { kind: "bench", footprint: [0, 0, 1200, 340] }, "sage", 0, 2, -1, 0],
      ["console plant at the right", { kind: "console", footprint: [0, 0, 1100, 330] }, "leaf", 0, 2, 1, 0],
      ["chair back at the bottom", { kind: "dining-chair", footprint: [0, 0, 420, 500] }, undefined, 0.6, 2, 0, 1],
      ["office chair back at the bottom", { kind: "office-chair", footprint: [0, 0, 690, 660] }, "sage", 0.7, 2, 0, 1],
      ["fridge handles at the bottom", { kind: "fridge", footprint: [0, 0, 600, 650] }, "graphite", 0, 2, 0, 1],
      ["shower riser at the top", { kind: "shower", footprint: [0, 0, 900, 900] }, "steel", 2.001, 3, 0, -1],
      ["wall cabinet doors at the bottom", { kind: "wall-cabinet", footprint: [0, 0, 800, 350] }, "steel", 1, 3, 0, 1],
      ["tall cabinet doors at the bottom", { kind: "tall-cabinet", footprint: [0, 0, 600, 600] }, "steel", 0, 3, 0, 1],
      ["washing machine door at the bottom", { kind: "washing-machine", footprint: [0, 0, 600, 600] }, "graphite", 0.3, 0.6, 0, 1],
      ["air conditioner display at the bottom", { kind: "air-conditioner", footprint: [0, 0, 900, 220] }, "steel", 2.25, 3, 0, 1],
      ["TV frame at the bottom", { kind: "tv", footprint: [0, 0, 1230, 60] }, "steel", 0.8, 0.915, 0, 1],
      ["water heater lamp at the bottom", { kind: "water-heater", footprint: [0, 0, 400, 400] }, "clay", 2, 3, 0, 1],
      ["cistern at the top", { kind: "toilet", footprint: [0, 0, 400, 680] }, "ceramic", 0.6, 2, 0, -1],
    ];
    // The rest sit near the edge they are named for. These only lean towards it.
    const OFF_EDGE = new Set(["hob left of the middle", "shower riser at the top", "open side of the bookshelf at the bottom"]);
    for (const [label, item, finish, from, to, x, y] of features) for (const rotation of ROTATIONS) {
      const model = show(alone({ ...item, id: "item", rotation }));
      try {
        const [, , w, d] = item.footprint, centre = new Vector3(w / 2000, 0, d / 2000), found = new Vector3();
        const feature = meshes(model, "item").filter(mesh => !finish || mesh.material.name === finish).flatMap(points).filter(p => p.y > from && p.y < to);
        assert.ok(feature.length > 0, `${label}: exists`);
        for (const point of feature) found.add(point.sub(centre));
        found.divideScalar(feature.length);
        // A clockwise quarter turn on the drawing takes right to down, and down to left.
        let [dx, dy] = [x, y];
        for (let turn = 0; turn < rotation; turn += 90) [dx, dy] = [-dy, dx];
        const reach = (x ? w : d) / 2000;
        assert.ok(found.x * dx + found.z * dy > reach * 0.15, `${label} turned ${rotation}: ${found.toArray()}`);
        if (!OFF_EDGE.has(label)) assert.ok(found.x * dx + found.z * dy > reach * 0.4, `${label} turned ${rotation}: near the edge`);
      } finally { model.dispose(); }
    }
  });

  test("a ceiling fan has three pitched blades that reach its circle, on the same lines as in the plan", () => {
    const blades = furnitureModel("ceiling-fan", 1200, 1200).find(part => part.finish === "oak")?.geometry ?? assert.fail(), position = blades.getAttribute("position");
    const all = Array.from({ length: position.count }, (_, i) => new Vector3().fromBufferAttribute(position, i).multiplyScalar(1000));
    assert.ok(all.every(({ x, z }) => Math.hypot(x, z) < 600));
    const tips = all.filter(({ x, z }) => Math.hypot(x, z) > 595), blade = (p: Vector3) => FAN_BLADES.findIndex(angle => Math.cos(Math.atan2(p.z, p.x) - angle * Math.PI / 180) > 0.9);
    assert.deepEqual([...new Set(tips.map(blade))].toSorted(), [0, 1, 2]);
    // One long edge of each blade is higher than the other, on the same side of all three.
    for (const [i, angle] of FAN_BLADES.entries()) {
      const c = Math.cos(angle * Math.PI / 180), s = Math.sin(angle * Math.PI / 180), own = all.filter(p => blade(p) === i), side = (sign: number) => own.filter(({ x, z }) => sign * (c * z - s * x) > 50).map(({ y }) => y);
      assert.ok(Math.max(...side(1)) < Math.min(...side(-1)), `blade ${i}`);
    }
  });

  test("closed blades are the right way out", () => {
    const { geometry } = furnitureModel("ceiling-fan", 1200, 1200).find(part => part.finish === "oak") ?? assert.fail(), position = geometry.getAttribute("position"), index = geometry.getIndex() ?? assert.fail();
    let volume = 0;
    for (let i = 0; i < index.count; i += 3) {
      const [a, b, c] = [0, 1, 2].map(k => new Vector3().fromBufferAttribute(position, index.getX(i + k)).sub(new Vector3(0, 2.45, 0))) as [Vector3, Vector3, Vector3];
      volume += a.dot(b.cross(c)) / 6;
    }
    // Three blades of about 440 by 120 by 7 mm.
    assert.ok(volume > 0.0008 && volume < 0.0016, `${volume}`);
  });

  test("a TV keeps the shape of a screen, and hangs as low whatever its size", () => {
    for (const w of [700, 1000, 1230]) {
      const box = furnitureModel("tv", w, 60).map(({ geometry }) => geometry.boundingBox ?? assert.fail()), low = Math.min(...box.map(({ min }) => min.y)), high = Math.max(...box.map(({ max }) => max.y));
      assert.ok(Math.abs(low - 0.901) < 0.002 && Math.abs(w / 1000 / (high - low) - 16 / 9) < 0.03, `${w}: ${w / 1000 / (high - low)}`);
    }
  });

  test("leave out sinks, hobs and appliances a counter has no room for", () => {
    const names = (w: number, d: number) => furnitureModel("hob-counter", w, d).map(part => part.finish);
    const tap = (kind: FurnitureKind, w: number, d: number) => furnitureModel(kind, w, d).some(({ finish, geometry }) => finish === "steel" && (geometry.boundingBox?.max.y ?? 0) > 1);
    assert.ok(names(3350, 600).includes("graphite") && !names(500, 400).includes("graphite"));
    assert.ok(tap("sink-counter", 1600, 600) && !tap("sink-counter", 500, 400));
    // What a counter is never depends on its shape.
    for (const [w, d] of [[1200, 600], [600, 1200], [600, 2300], [3350, 600]] as const) {
      assert.ok(!furnitureModel("counter", w, d).some(part => part.finish === "graphite") && !tap("counter", w, d), `a plain counter at ${w}x${d}`);
      if (w >= 700) assert.ok(tap("sink-counter", w, d) && names(w, d).includes("graphite"), `fitted counters at ${w}x${d}`);
    }
  });
});

describe("furniture models in the building", () => {
  test("stay inside the world footprint for every kind and rotation", () => {
    for (const kind of KINDS) for (const rotation of ROTATIONS) for (const [w, d] of [[300, 700], [2100, 901]] as const) {
      const item: Item = { id: "item", footprint: [1000.5, -500, w, d], rotation, ...(kind ? { kind } : {}) };
      const model = show(alone(item));
      try {
        const [x, y, across, deep] = furnitureBounds(item);
        for (const point of meshes(model, "item").flatMap(points)) {
          assert.ok(point.x * 1000 >= x && point.x * 1000 <= x + across && point.z * 1000 >= y && point.z * 1000 <= y + deep, `${kind} ${rotation}`);
        }
      } finally { model.dispose(); }
    }
  });

  test("the furnished Willow fits the scene budget and its items share models, materials and identity", () => {
    const model = show(willowPlan);
    try {
      const all = willowPlan.items.map(item => meshes(model, item.id));
      assert.ok(all.flat().reduce((sum, mesh) => sum + triangles(mesh.geometry), 0) < 80_000);
      const chairs = willowPlan.items.flatMap((item, i) => item.kind === "dining-chair" ? [all[i]?.map(mesh => mesh.geometry)] : []);
      assert.equal(chairs.length, 6);
      for (const chair of chairs) assert.deepEqual(chair, chairs[0], "chairs of one size share geometry whichever way they face");
      // Both beds have one size, so they share geometry.
      assert.deepEqual(all[0]?.map(mesh => mesh.geometry), all[1]?.map(mesh => mesh.geometry));
      const byName = new Map<string, Material>();
      for (const [i, item] of willowPlan.items.entries()) for (const mesh of all[i] ?? []) {
        assert.equal(byName.get(mesh.material.name) ?? mesh.material, mesh.material, `${mesh.material.name} exists once`);
        byName.set(mesh.material.name, mesh.material);
        assert.deepEqual(mesh.userData, { kind: "furniture", id: item.id });
        assert.deepEqual(model.pick({ object: mesh, faceIndex: 0 }), { kind: "furniture", id: item.id });
        // A rug is too thin to cast a shadow.
          assert.ok(mesh.castShadow === !liesFlat(item) && mesh.receiveShadow);
      }
      // A ray from above the middle of each item meets that item first. Furniture covers the middle of a rug, so a rug is met near its corner.
      // What hangs from the ceiling is only there while it is chosen.
      for (const item of willowPlan.items) {
        model.choose(hangsFromCeiling(item) ? item.id : "");
        // The light over a mirror is a little narrower than the mirror, so that is met beside it.
        const [x, y, w, d] = furnitureBounds(item), at = item.kind === "mirror" ? 0.03 : liesFlat(item) ? item.kind === "round-rug" ? 0.18 : 0.02 : 0.5;
        const [hit] = new Raycaster(new Vector3((x + w * at) / 1000, 4, (y + d * (liesFlat(item) ? 1 - at : at)) / 1000), new Vector3(0, -1, 0)).intersectObject(model.root, true);
        assert.ok(hit);
        assert.deepEqual(model.pick(hit), { kind: "furniture", id: item.id });
      }
    } finally { model.dispose(); }
  });

  test("an old project without kinds shows the models its plan symbols show", () => {
    const old: Plan = { ...earlierWillow, items: earlierWillow.items.map(({ id, footprint }) => ({ id, footprint })) };
    const [before, after] = [show(earlierWillow), show(old)];
    try {
      for (const { id } of old.items)
        assert.deepEqual(meshes(after, id).map(mesh => triangles(mesh.geometry)), meshes(before, id).map(mesh => triangles(mesh.geometry)), id);
    } finally { before.dispose(); after.dispose(); }
  });

  test("repeated updates and disposal leave no geometry or material behind", () => {
    const model = new BuildingModel(), alive = new Set<BufferGeometry | Material>(), twice: unknown[] = [], seen = new Set<unknown>();
    const track = () => model.root.traverse(object => {
      if (!(object instanceof Mesh)) return;
      for (const resource of [object.geometry, object.material] as (BufferGeometry | Material)[]) {
        if (seen.has(resource)) continue;
        seen.add(resource);
        alive.add(resource);
        resource.addEventListener("dispose", () => { if (!alive.delete(resource)) twice.push(resource); });
      }
    });
    let plan = willowPlan, steady = 0;
    for (let i = 0; i < 25; i++) {
      model.update(plan);
      track();
      if (i === 1) steady = alive.size;
      // The sofa moves between clear floor and the table, so its warning comes and goes.
      plan = applyEdit(plan, { type: "moveItem", id: "item-8", x: 8190, y: i % 2 ? 6500 : 6000 }, plan.revision);
    }
    assert.ok(alive.size <= steady + 1, `${alive.size} resources after 25 updates, ${steady} after two`);
    model.dispose();
    assert.equal(alive.size, 0);
    assert.deepEqual(twice, []);
  });
});
