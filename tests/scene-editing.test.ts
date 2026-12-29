import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { Box3, type BufferGeometry, type Mesh, PerspectiveCamera, Raycaster, Vector3 } from "three";
import { banyanPlan } from "../fixtures/banyan.ts";
import { willowPlan } from "../fixtures/willow.ts";
import { applyEdit } from "../packages/plan/engine.ts";
import { hangs, hangsFromCeiling } from "../packages/plan/furniture.ts";
import type { Item, Plan } from "../packages/plan/model.ts";
import { furnitureCatalog } from "../studio/furnishings.ts";
import { onPlane, screenStep } from "../studio/scene/aim.ts";
import { BuildingModel } from "../studio/scene/building.ts";
import { frameEveryTurn, sameOutline } from "../studio/scene/framing.ts";
import { ghostShape, shapeOf } from "../studio/scene/marks.ts";

const load = (plan: Plan) => { const model = new BuildingModel(); model.update(plan); assert.ok(model.building); return { model, building: model.building }; };

describe("aiming at the floor", () => {
  test("a ray from above meets the plane at the height where an item was grabbed", () => {
    const down = new Vector3(3, -4, 0).normalize();
    const at = onPlane({ x: 1, y: 4.5, z: 2 }, down, 0.5, 100);
    assert.ok(at && Math.abs(at.x - 4) < 1e-9 && Math.abs(at.z - 2) < 1e-9);
  });
  test("a ray to the sky, along the horizon or to a far away floor meets nothing", () => {
    const eye = { x: 0, y: 2, z: 0 };
    assert.equal(onPlane(eye, { x: 0.8, y: 0.6, z: 0 }, 0, 100), undefined);
    assert.equal(onPlane(eye, { x: 1, y: 0, z: 0 }, 0, 100), undefined);
    assert.equal(onPlane(eye, new Vector3(1, -0.001, 0).normalize(), 0, 100), undefined);
  });
  test("from below, a ray upwards meets a plane above the eye", () => {
    assert.ok(onPlane({ x: 0, y: 1, z: 0 }, { x: 0.6, y: 0.8, z: 0 }, 1.8, 100));
  });
});

describe("arrow keys as seen on screen", () => {
  const KEYS = ["ArrowUp", "ArrowRight", "ArrowDown", "ArrowLeft"];
  const steps = (degrees: number) => KEYS.map(key => screenStep({ x: Math.cos(degrees * Math.PI / 180), z: Math.sin(degrees * Math.PI / 180) }, key)?.join());
  test("from the south they match the plan, and a turned view turns them along", () => {
    assert.deepEqual(steps(0), ["0,-1", "1,0", "0,1", "-1,0"]);
    assert.deepEqual(steps(90), ["1,0", "0,1", "-1,0", "0,-1"]);
    assert.deepEqual(steps(180), ["0,1", "-1,0", "0,-1", "1,0"]);
    assert.deepEqual(steps(30), steps(0));
    assert.deepEqual(steps(60), steps(90));
  });
  test("at every turn the four keys go four ways", () => {
    for (let turn = 0; turn < 360; turn += 5) assert.equal(new Set(steps(turn)).size, 4, `${turn} degrees`);
  });
  test("other keys mean nothing", () => assert.equal(screenStep({ x: 1, z: 0 }, "Enter"), undefined));
});

describe("framing a home", () => {
  const tilt = 0.51, up = Math.tan(35 * Math.PI / 360);
  /** The farthest any corner of a box reaches at any turn, where 1 is the edge of the picture. */
  function reach(width: number, depth: number, height: number, aspect: number, distance?: number) {
    const framing = frameEveryTurn({ radius: Math.hypot(width, depth) / 2, rise: height / 2 }, tilt, { across: up * aspect, up });
    const camera = new PerspectiveCamera(35, aspect, 0.05, 500), far = distance ?? framing.distance;
    let most = 0;
    for (let turn = 0; turn < 360; turn += 2) {
      camera.position.setFromSphericalCoords(far, tilt, turn * Math.PI / 180);
      camera.lookAt(0, 0, 0);
      camera.setViewOffset(aspect, 1, 0, framing.shift / up / 2, aspect, 1);
      camera.updateMatrixWorld();
      for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) {
        const at = new Vector3(x * width / 2, y * height / 2, z * depth / 2).project(camera);
        most = Math.max(most, Math.abs(at.x), Math.abs(at.y));
      }
    }
    return most;
  }
  for (const [name, width, depth, aspect] of [["Willow", 11.6, 8, 1.34], ["Banyan at 1280 by 800", 23.8, 17, 1.3], ["a long home", 40, 6, 1.34], ["a narrow window", 11.6, 8, 0.5], ["a wide window", 11.6, 8, 3]] as const)
    test(`${name} stays in the picture at every turn, and no closer view would do`, () => {
      const most = reach(width, depth, 2.85, aspect);
      assert.ok(most <= 1.0001 && most > 0.985, `reaches ${most}`);
    });
  test("a home with about the same outline shares its camera", () => {
    const home = { left: 0, top: 0, width: 11200, height: 7600 };
    assert.ok(sameOutline(home, { ...home, width: 11700 }));
    assert.ok(!sameOutline(home, { ...home, width: 15000 }));
    assert.ok(!sameOutline(home, { ...home, left: 6000 }));
    assert.ok(!sameOutline(home, { left: 0, top: 0, width: 23000, height: 16000 }));
  });
});

describe("picking what is drawn", () => {
  test("the top of a lowered wall answers a ray, and the space above it does not", () => {
    const { model } = load(willowPlan), eye = new Vector3(9, 20, 16);
    const first = (x: number, y: number, z: number) => {
      const hit = new Raycaster(eye, new Vector3(x, y, z).sub(eye).normalize()).intersectObject(model.root, true)[0];
      return hit && model.pick(hit)?.id;
    };
    assert.equal(first(2, 2, 7.7), "south");
    model.lower([2700, 500, 500, 2700]);
    assert.equal(first(2, 0.45, 7.7), "south");
    assert.equal(first(2, 2, 7.7), "item-5");
    model.lower([2700, 2700, 2700, 2700]);
    assert.equal(first(2, 2, 7.7), "south");
    model.dispose();
  });
});

describe("marking an element", () => {
  const size = (lines: readonly number[]) => new Box3().setFromArray([...lines]).getSize(new Vector3()).toArray().map(value => Math.round(value * 1000));
  test("furniture gets a box over its outline, in its place", () => {
    const { model, building } = load(willowPlan), shape = shapeOf(building, "item-8"), [x, y, w, d] = (willowPlan.items.find(({ id }) => id === "item-8") as Item).footprint;
    assert.ok(shape);
    const [width, height, depth] = size(shape.lines) as [number, number, number];
    assert.deepEqual([width, depth], [w, d]);
    assert.ok(height > 500 && height <= 800);
    assert.deepEqual([shape.at[0], shape.at[2]].map(value => Math.round(value * 1000)), [x + w / 2, y + d / 2]);
    model.dispose();
  });
  test("every piece of the catalogue shows the same outline before it is placed as after", () => {
    const items: Item[] = furnitureCatalog().map(({ kind, width, height }, i) => ({ id: `piece-${i}`, kind, footprint: [(i % 7) * 4000, 20000 + Math.floor(i / 7) * 4000, width, height], rotation: i % 2 ? 90 : 0 }));
    const { model, building } = load({ ...willowPlan, items });
    for (const item of items) {
      const ghost = ghostShape(item, 0), placed = shapeOf(building, item.id) ?? assert.fail(item.kind);
      assert.deepEqual(ghost.at.map(value => Math.round(value * 1e4)), placed.at.map(value => Math.round(value * 1e4)), item.kind);
      const [w, h, d] = size(ghost.lines) as [number, number, number], [u, v, e] = size(placed.lines) as [number, number, number];
      assert.deepEqual([w, d], [u, e], item.kind);
      // The plan knows the most a kind reaches. A plant and the screen on a TV unit grow with their size and stay a little below that.
      if (!hangsFromCeiling(item)) assert.ok(h >= v && h - v < 230, `${item.kind}: ${h} and ${v}`);
    }
    model.dispose();
  });
  test("a lowered wall is marked as low as it is drawn, and what hung on it by its outline on the floor", () => {
    const { model, building } = load(willowPlan), hung = willowPlan.items.filter(hangs);
    assert.equal(size(shapeOf(building, "south")?.lines ?? [])[1], 2850);
    model.lower([500, 500, 500, 500]);
    assert.equal(size(shapeOf(building, "south")?.lines ?? [])[1], 650);
    assert.ok(hung.some(({ id }) => size(shapeOf(building, id)?.lines ?? [])[1] === 0));
    model.dispose();
  });
  test("every element of both homes can be marked, and an unknown one cannot", () => {
    for (const plan of [willowPlan, banyanPlan]) {
      const { model, building } = load(plan);
      for (const { id } of [...plan.walls, ...plan.openings, ...plan.rooms, ...plan.items]) assert.ok(shapeOf(building, id)?.lines.length, id);
      assert.equal(shapeOf(building, "nothing"), undefined);
      model.dispose();
    }
  });
});

/** Everything that can be seen or hit, with numbers as they reach the graphics card. */
function picture(model: BuildingModel) {
  const { building } = model;
  assert.ok(building);
  const values = (geometry: BufferGeometry) => ["position", "normal", "uv", "color", "finish"].map(name => geometry.getAttribute(name)?.array).concat(geometry.getIndex()?.array ?? []).map(array => array ? [...array].map(value => Math.round(value * 1e4) / 1e4) : []);
  const drawn = [...building.group.children.filter(child => "isMesh" in child), ...model.furnishings.meshes] as Mesh[];
  return { bounds: building.bounds, meshes: Object.fromEntries(drawn.map(mesh => [mesh.name, mesh.visible ? values(mesh.geometry) : []])) };
}

describe("moving furniture without building the walls again", () => {
  for (const [name, plan, id] of [["Willow", willowPlan, "item-8"], ["Banyan", banyanPlan, banyanPlan.items.find(({ kind }) => kind === "sofa")?.id ?? ""]] as const)
    test(`${name} looks the same as when it is built afresh`, () => {
      const { model, building } = load(plan), item = plan.items.find(other => other.id === id) as Item, [x, y] = item.footprint;
      // Willow's cabinets hang on the west wall, so they have to stay hidden with it.
      model.lower([2700, 500, 500, 500]);
      let moved = plan;
      for (const [dx, dy] of [[-300, 0], [-2600, -400], [100, 50]] as const) moved = applyEdit(moved, { type: "moveItem", id, x: x + dx, y: y + dy }, moved.revision);
      moved = applyEdit(moved, { type: "rotateItem", id }, moved.revision);
      model.update(moved);
      assert.equal(model.building, building, "the walls stayed");
      const fresh = new BuildingModel();
      fresh.lower([2700, 500, 500, 500]);
      fresh.update(moved);
      assert.deepEqual(picture(model), picture(fresh));
      const [cx, cy] = [x + 100 + item.footprint[2] / 2, y + 50 + item.footprint[3] / 2], ray = new Raycaster(new Vector3(cx / 1000, 10, cy / 1000), new Vector3(0, -1, 0));
      const hit = ray.intersectObject(model.root, true)[0];
      assert.equal(hit && model.pick(hit)?.id, id);
      model.dispose();
      fresh.dispose();
    });
});
