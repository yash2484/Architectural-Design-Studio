import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { Matrix4, PerspectiveCamera, Vector2, Vector3 } from "three";
import { banyanPlan } from "../fixtures/banyan.ts";
import { willowPlan } from "../fixtures/willow.ts";
import { analyze } from "../packages/plan/engine.ts";
import { furnitureBounds, furnitureClashes } from "../packages/plan/furniture.ts";
import type { Box, FurnitureKind, Item, Plan } from "../packages/plan/model.ts";
import { walkable } from "../packages/plan/walk.ts";
import { BuildingModel } from "../studio/scene/building.ts";
import { crosses, frameOf, type Glass, glasses, inSight, MIRRORS, reflect, reflected } from "../studio/scene/mirrors.ts";

const item = (id: string, kind: FurnitureKind, footprint: Box, rotation: 0 | 90 | 180 | 270 = 0): Item => ({ id, kind, footprint, rotation });
const plan = (...items: Item[]): Plan => ({ revision: 0, level: { id: "level", elevation: 0 }, walls: [], openings: [], rooms: [], items, furnished: true });
function glassOf(each: Plan): Glass[] {
  const model = new BuildingModel();
  model.update(each);
  try { return model.building ? glasses(model.building) : []; } finally { model.dispose(); }
}
const only = (each: Plan) => { const [glass, more] = glassOf(each); assert.ok(glass && !more); return glass; };
const near = (a: Vector3, x: number, y: number, z: number, off = 1e-6) => assert.ok(a.distanceTo(new Vector3(x, y, z)) < off, `${a.toArray()} for ${[x, y, z]}`);
function eye(from: Vector3, to: Vector3) {
  const camera = new PerspectiveCamera(60, 1.6, 0.05, 100);
  camera.position.copy(from);
  camera.lookAt(to);
  camera.updateMatrixWorld();
  return camera;
}

describe("a mirror", () => {
  test("hangs over a washbasin or a console and under its light, and is in the way of what is as high", () => {
    const over = (kind: FurnitureKind) => furnitureClashes(plan(item("a", kind, [0, 0, 900, 500]), item("m", "mirror", [0, 0, 700, 40])), item("m", "mirror", [0, 0, 700, 40])).length;
    for (const kind of ["vanity", "console", "mirror-light", "chest-of-drawers", "toilet", "rug", "chandelier", "air-conditioner", "water-heater"] as const) assert.equal(over(kind), 0, kind);
    for (const kind of ["wardrobe", "wall-cabinet", "tv-unit", "wall-light", "shower", "mirror", "tv"] as const) assert.equal(over(kind), 1, kind);
  });

  test("has glass that faces into the room, whichever way it is turned", () => {
    for (const [turn, x, z] of [[0, 0, 1], [90, -1, 0], [180, 0, -1], [270, 1, 0]] as const) {
      const { facing, middle, size, frame, ends } = only(plan(item("m", "mirror", [1000, 2000, 700, 40], turn)));
      near(facing, x, 0, z);
      // The glass is close to the front of its frame and never in front of it.
      const out = middle.clone().sub(new Vector3(1.35, middle.y, 2.02)).dot(facing);
      assert.ok(out > 0.008 && out < 0.02, `${out}`);
      assert.ok(middle.y > 1.4 && middle.y < 1.6 && size[0] > 0.6 && size[0] < 0.7 && size[1] > 0.78 && size[1] < 0.85);
      near(new Vector3(0.5, 0, 0).applyMatrix4(frame), (ends[1].x) / 1000, middle.y, ends[1].y / 1000, 1e-5);
    }
  });

  test("keeps its warning colour while it overlaps something", () => {
    assert.equal(glassOf(plan(item("m", "mirror", [0, 0, 700, 40]), item("w", "wardrobe", [0, 0, 900, 600]))).length, 0);
    assert.equal(glassOf(plan(item("m", "mirror", [0, 0, 700, 40]))).length, 1);
  });

  test("shows a place where a real one would, and nothing that is behind it", () => {
    const glass = only(plan(item("m", "mirror", [0, 0, 700, 40]))), camera = eye(new Vector3(0.6, 1.5, 1.6), glass.middle), twin = new PerspectiveCamera();
    reflect(twin, camera, glass);
    const at = (where: PerspectiveCamera, p: Vector3) => p.clone().applyMatrix4(where.matrixWorldInverse).applyMatrix4(where.projectionMatrix);
    // A point and its mirror image behind the glass share one place in the picture.
    for (const [x, y, z] of [[0.1, 1.2, 2.5], [-0.8, 1.7, 1], [0.3, 0.4, 3]] as const) {
      const image = new Vector3(x, y, 2 * glass.middle.z - z), real = at(camera, image), seen = at(twin, new Vector3(x, y, z));
      assert.ok(Math.hypot(real.x - seen.x, real.y - seen.y) < 1e-6);
      assert.ok(seen.z > -1 && seen.z < 1, `${seen.z}`);
    }
    // The wall that carries it is on the wrong side of the glass.
    assert.ok(at(twin, new Vector3(0.35, 1.5, glass.middle.z - 0.05)).z < -1);
    near(new Vector3().setFromMatrixPosition(twin.matrixWorld), 0.6, 1.5, 2 * glass.middle.z - 1.6);
    assert.ok(twin.matrixWorld.determinant() < 0 && twin.matrixWorld.clone().multiply(twin.matrixWorldInverse).elements.every((value, i) => Math.abs(value - (new Matrix4().elements[i] as number)) < 1e-9));
  });

  test("is only drawn from the front, in the picture and with no wall in between", () => {
    const [glass] = glassOf(plan(item("m", "mirror", [0, 0, 700, 40]))) as [Glass], front = new Vector3(0.35, 1.5, 2);
    const seen = (from: Vector3, to: Vector3, walls: Box[] = []) => inSight([glass], eye(from, to), walls).length;
    assert.equal(seen(front, glass.middle), 1);
    assert.equal(seen(front, new Vector3(0.35, 1.5, 5)), 0, "looking away");
    assert.equal(seen(new Vector3(0.35, 1.5, -2), glass.middle), 0, "from behind");
    assert.equal(seen(new Vector3(0.35, 1.5, 9), glass.middle), 0, "far away");
    assert.equal(seen(front, glass.middle, [[-2000, 1000, 4000, 100]]), 0, "behind a wall");
    assert.equal(seen(front, glass.middle, [[-2000, 1000, 2300, 100]]), 1, "partly behind a wall");
  });

  test("is drawn within its own part of the picture", () => {
    const glass = only(plan(item("m", "mirror", [0, 0, 700, 40]))), canvas = new Vector2(1600, 1000), straight = frameOf([glass], eye(new Vector3(0.35, glass.middle.y, 2), glass.middle), canvas);
    assert.ok(straight);
    const { x, y, z, w } = straight;
    // 2 m away, 1000 pixels are 2.29 m of the wall.
    assert.ok(Math.abs(x + z / 2 - 800) <= 1 && Math.abs(y + w / 2 - 500) <= 1 && Math.abs(z - glass.size[0] * 441) < 5 && Math.abs(w - glass.size[1] * 441) < 5, `${straight.toArray()}`);
    const cut = frameOf([glass], eye(new Vector3(0.35, 1.5, 0.3), new Vector3(0.35, 1.5, 0)), canvas);
    assert.ok(cut && cut.y === 0 && cut.w === 1000, "nearer than its height, it fills the picture");
    assert.equal(frameOf([glass], eye(new Vector3(0.1, 1.5, 0.1), new Vector3(5, 1.5, 0.1)), canvas), undefined, "beside the visitor");
  });

  test("shares one drawing with those beside it on its wall, and gives way to nearer walls when many are in the picture", () => {
    const row = [0, 1, 2, 3].map(i => item(`m${i}`, "mirror", [i * 900, 0, 700, 40])), camera = eye(new Vector3(0.3, 1.5, 4), new Vector3(1.6, 1.5, 0)), all = glassOf(plan(...row));
    assert.deepEqual(inSight(all, camera, []), [all], "all four, however many walls there may be");
    // Each on a wall of its own, one step further away than the one before.
    const steps = glassOf(plan(...row.map((each, i) => ({ ...each, footprint: [i * 900, -i * 300, 700, 40] as const }))));
    assert.equal(steps.length, 4);
    assert.deepEqual(inSight(steps, camera, []), steps.slice(0, MIRRORS).map(glass => [glass]));
    // One frame holds the whole row.
    const canvas = new Vector2(1600, 1000), whole = frameOf(all, camera, canvas) ?? assert.fail();
    for (const glass of all) {
      const { x, y, z, w } = frameOf([glass], camera, canvas) ?? assert.fail();
      assert.ok(x >= whole.x && y >= whole.y && x + z <= whole.x + whole.z && y + w <= whole.y + whole.w);
    }
  });
});

test("a mirror goes through the furniture before it and leaves out what a wall hides", () => {
  const glass = only(plan(item("m", "mirror", [0, 0, 700, 40]))), wall: Box = [-1000, 2000, 6000, 100], beside: Box = [-1000, 2000, 1500, 100];
  const boxes: Box[] = [[0, 1000, 500, 500], [0, 3000, 500, 500], [0, -900, 500, 500]];
  assert.deepEqual(reflected(glass, boxes, [wall]), [true, false, false]);
  assert.deepEqual(reflected(glass, boxes, [beside]), [true, true, false], "past the end of the wall");
  // In Banyan every mirror needs a part of the furniture, and all of what stands in its own room.
  const model = new BuildingModel();
  model.update(banyanPlan);
  const { view } = model.shown ?? assert.fail(), walls = [...view.solids.values()].flat(), whole = model.furnishings.only(() => true);
  const count = (lists: ReadonlyMap<string, Uint32Array>) => [...lists.values()].reduce((sum, { length }) => sum + length, 0);
  for (const each of glasses(model.building ?? assert.fail())) {
    const kept = reflected(each, banyanPlan.items.map(furnitureBounds), walls), part = count(model.furnishings.only(i => kept[i] === true));
    assert.ok(part > 0 && part < count(whole) * 0.6, `${part} of ${count(whole)}`);
  }
  const bath = glasses(model.building ?? assert.fail()).at(-2) as Glass, seen = reflected(bath, banyanPlan.items.map(furnitureBounds), walls);
  for (const [i, item] of banyanPlan.items.entries()) {
    const { kind } = item, [x, y] = furnitureBounds(item);
    if (x >= 13800 && x < 17500 && y >= 14100 && kind !== "mirror" && kind !== "mirror-light") assert.ok(seen[i], `${kind} in the master bath`);
  }
  model.dispose();
});

test("a line crosses a box only if it runs through its inside", () => {
  const box: Box = [10, 10, 10, 10];
  assert.ok(crosses({ x: 0, y: 15 }, { x: 30, y: 15 }, box) && crosses({ x: 15, y: 0 }, { x: 15, y: 30 }, box) && crosses({ x: 0, y: 0 }, { x: 30, y: 30 }, box));
  assert.ok(!crosses({ x: 0, y: 10 }, { x: 30, y: 10 }, box) && !crosses({ x: 0, y: 15 }, { x: 9, y: 15 }, box) && !crosses({ x: 0, y: 25 }, { x: 30, y: 21 }, box));
});

test("both homes have a mirror over every washbasin, and a walk that starts at one faces it", () => {
  for (const home of [willowPlan, banyanPlan]) {
    const all = home.items.filter(({ kind }) => kind === "mirror"), walk = walkable(home, analyze(home)), turns = { 0: [0, 1], 90: [-1, 0], 180: [0, -1], 270: [1, 0] } as const;
    assert.ok(all.length >= home.items.filter(({ kind }) => kind === "vanity").length);
    for (const { id, rotation = 0, footprint: [x, y, w, h] } of all) {
      const stand = walk.start(id), [u, v] = turns[rotation], ahead = stand ? (stand.at.x - x - w / 2) * u + (stand.at.y - y - h / 2) * v : 0;
      assert.ok(stand && !stand.instead && ahead > 650 && ahead < 1700, `${id}: ${ahead}`);
    }
  }
});
