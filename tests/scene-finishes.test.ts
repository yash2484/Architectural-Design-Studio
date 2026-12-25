import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { type BufferGeometry, Group, type Material, Mesh, Raycaster, Vector3 } from "three";
import { willowPlan } from "../fixtures/willow.ts";
import { analyze, applyEdit, type Edit } from "../packages/plan/engine.ts";
import { FINISHES, type FinishUse, ITEM_USES, itemFinishNames, presentFinishes, type WallFinish } from "../packages/plan/finishes.ts";
import { FURNITURE_KINDS } from "../packages/plan/furniture.ts";
import type { Item, Opening, Plan, Wall } from "../packages/plan/model.ts";
import { FULL } from "../studio/scene/building.ts";
import { wallSurface } from "../studio/scene/finishes.ts";
import type { Heights } from "../studio/scene/solids.ts";
import { WALL_TILE_MM } from "../studio/scene/textures.ts";
import { built, fighting, load, meshes, pair, triangles, wall } from "./building.ts";

const edit = (plan: Plan, change: Edit) => applyEdit(plan, change, plan.revision);
const finish = (plan: Plan, id: string, use: FinishUse, name: string) => edit(plan, { type: "setFinish", id, use, name });
const paint = (plan: Plan, walls: Record<string, WallFinish>) => Object.entries(walls).reduce((next, [id, name]) => finish(next, id, "walls", name), plan);

type Model = ReturnType<typeof load>;
/** The surface a ray meets first, and what it belongs to. Millimetres, with the height second. */
function look(model: Model, from: readonly [number, number, number], to: readonly [number, number, number]) {
  const origin = new Vector3(...from).divideScalar(1000), way = new Vector3(...to).normalize();
  const [hit] = new Raycaster(origin, way).intersectObject(model.root, true);
  return hit ? `${hit.object.name} ${model.pick(hit)?.kind}` : "nothing";
}
const [NORTH, SOUTH, EAST, WEST, UP] = [[0, 0, -1], [0, 0, 1], [1, 0, 0], [-1, 0, 0], [0, 1, 0]] as const;
/** Willow without furniture, so nothing stands in front of a wall. */
const bare: Plan = { ...willowPlan, items: [] };
const LOW: Heights = [500, 500, 500, 500];

describe("wall finishes", () => {
  const home = paint(bare, { "bedroom-1": "sage", "bedroom-2": "clay", bath: "tile" }), model = load(home);

  test("each side of a wall takes the finish of the room that looks at it", () => {
    assert.equal(look(model, [3000, 1200, 2000], EAST), "wall-sage wall");
    assert.equal(look(model, [4500, 1200, 2000], WEST), "wall-clay wall");
    assert.equal(look(model, [7000, 1200, 2000], EAST), "wall-clay wall");
    assert.equal(look(model, [9000, 1200, 1000], WEST), "wall-tile wall");
    // The hall has no finish, so its side of the same walls stays white, like every outside face.
    assert.equal(look(model, [1000, 1200, 4000], NORTH), "plaster wall");
    assert.equal(look(model, [3300, 1200, -900], SOUTH), "plaster wall");
    assert.equal(look(model, [-900, 1200, 1000], EAST), "plaster wall");
  });

  test("a wall that runs along several rooms changes exactly where another wall meets it", () => {
    for (const [x, surface] of [[10, "wall-sage"], [3790, "wall-sage"], [3910, "wall-clay"], [7990, "wall-clay"], [8110, "wall-tile"], [11190, "wall-tile"]] as const) {
      assert.equal(look(model, [x, 2400, 3000], SOUTH), `${surface} wall`, `hall-top at ${x}`);
      if (x < 700 || x > 10300) assert.equal(look(model, [x, 2400, 600], NORTH), `${surface} wall`, `north at ${x}`);
    }
  });

  test("a step in the facade and a wall end past a corner stay white outside", () => {
    // The facade gets thinner halfway, and the south wall runs 50 mm past the outside of the east wall.
    const walls: Wall[] = [wall("a", 0, 0, 3000, 0, 200), wall("b", 3000, 0, 6000, 0, 100), wall("e", 6000, 0, 6000, 4000, 200), wall("s", 6150, 4000, 0, 4000, 200), wall("w", 0, 4000, 0, 0, 200)];
    const turned = walls.map(({ start, end, ...rest }) => ({ ...rest, start: { x: start.y, y: start.x }, end: { x: end.y, y: end.x } }));
    for (const upright of [false, true]) {
      const plan: Plan = { revision: 0, level: { id: "l", elevation: 0 }, items: [], openings: [], walls: upright ? turned : walls, rooms: [{ id: "one", name: "One", anchor: { x: 2000, y: 2000 } }] };
      const step = load(paint(plan, { one: "clay" })), see = (x: number, z: number, way: "back" | "on") =>
        look(step, upright ? [z, 1200, x] : [x, 1200, z], way === "back" ? (upright ? NORTH : WEST) : (upright ? EAST : SOUTH));
      assert.deepEqual([-95, -55].map(z => see(3500, z, "back")), ["plaster wall", "plaster wall"], `the step outside, turned: ${upright}`);
      assert.deepEqual([55, 95].map(z => see(3500, z, "back")), ["wall-clay wall", "wall-clay wall"], `the step inside, turned: ${upright}`);
      assert.deepEqual([6105, 6145].map(x => see(x, 3000, "on")), ["plaster wall", "plaster wall"], `the wall end, turned: ${upright}`);
      for (const heights of [FULL, LOW] as Heights[]) {
        step.lower(heights);
        assert.deepEqual(fighting(triangles(built(step))), [], `${heights}, turned: ${upright}`);
      }
      step.dispose();
    }
  });

  test("strips above and below openings, and the sides of a window recess, follow their room", () => {
    // Above the door between bedroom 1 and the hall.
    assert.equal(look(model, [3000, 2400, 3000], SOUTH), "wall-sage lintel");
    assert.equal(look(model, [3000, 2400, 4000], NORTH), "plaster lintel");
    // North-1 spans 700 to 2700. Its frame stands in the outer part of the wall.
    assert.equal(look(model, [1700, 400, 1000], NORTH), "wall-sage sill");
    assert.equal(look(model, [1700, 400, -900], SOUTH), "plaster sill");
    assert.equal(look(model, [1700, 1500, -20], WEST), "wall-sage wall");
    assert.equal(look(model, [1700, 1500, -20], EAST), "wall-sage wall");
    assert.equal(look(model, [1700, 1500, -20], UP), "wall-sage lintel");
    assert.equal(look(model, [1700, 1500, -195], WEST), "plaster wall");
    assert.equal(look(model, [1700, 1500, -195], UP), "plaster lintel");
  });

  test("a window between two rooms shows each its own side", () => {
    for (const horizontal of [true, false]) {
      const base = pair(horizontal, { kind: "window", offset: 1500, width: 900 }, 200);
      const plan = paint({ ...base, rooms: [{ id: "a", name: "A", anchor: { x: 1000, y: 1000 } }, { id: "b", name: "B", anchor: horizontal ? { x: 1000, y: 5000 } : { x: 5000, y: 1000 } }] }, { a: "grey", b: "warm-white" });
      const both = load(plan), at = (across: number): [number, number, number] => horizontal ? [1950, 1500, across] : [across, 1500, 1950];
      const along = horizontal ? WEST : NORTH;
      assert.deepEqual([look(both, at(2905), along), look(both, at(3095), along)], ["wall-grey wall", "wall-warm-white wall"], String(horizontal));
      assert.deepEqual([look(both, at(2905), UP), look(both, at(3095), UP)], ["wall-grey lintel", "wall-warm-white lintel"], String(horizontal));
      both.dispose();
    }
  });

  test("the end of a wall inside a room and both sides of it belong to that room", () => {
    const plan = finish({ ...bare, walls: [...bare.walls, wall("stub", 9000, 4650, 9000, 6000)] } as Plan, "living", "walls", "clay"), stub = load(plan);
    assert.equal(look(stub, [9000, 1200, 7000], NORTH), "wall-clay wall");
    assert.equal(look(stub, [8000, 1200, 5500], EAST), "wall-clay wall");
    assert.equal(look(stub, [10000, 1200, 5500], WEST), "wall-clay wall");
    stub.dispose();
  });

  test("tops, skirting, frames, doors and thresholds keep their finish", () => {
    const names = (m: Model, kind: string) => [...new Set(triangles(built(m)).filter(t => t.piece.kind === kind).map(t => t.surface))].toSorted();
    const plain = load(bare);
    for (const kind of ["skirting", "frame", "door", "handle", "threshold", "glass"]) assert.deepEqual(names(model, kind), names(plain, kind), kind);
    assert.ok(names(model, "wall").includes("cut"));
    plain.dispose();
  });

  test("an unnamed space stays white and has its boards", () => {
    const { bath: _, ...rest } = Object.fromEntries(bare.rooms.map(r => [r.id, r])), plan = load({ ...home, rooms: Object.values(rest) });
    assert.equal(look(plan, [9000, 1200, 1000], WEST), "plaster wall");
    plan.dispose();
  });

  test("lowered walls keep their finish, cut where they were, and share no plane", () => {
    const every = Object.keys(FINISHES.walls) as WallFinish[];
    for (let turn = 0; turn < 2; turn++) {
      const mixed = load(paint(bare, Object.fromEntries(bare.rooms.map(({ id }, i) => [id, every[(i + turn) % every.length] as WallFinish]))));
      for (const heights of [FULL, LOW, [2700, 1700, 1000, 500]] as Heights[]) {
        mixed.lower(heights);
        assert.deepEqual(fighting(triangles(built(mixed))), [], String(heights));
      }
      mixed.dispose();
    }
    model.lower(LOW);
    assert.equal(look(model, [500, 400, 1000], WEST), "wall-sage wall");
    assert.equal(look(model, [500, 600, 1000], WEST), "nothing");
    model.lower(FULL);
  });
});

describe("walls the engine returns as two thinner boxes", () => {
  const named = (walls: Wall[], anchors: Record<string, readonly [number, number]>, openings: Opening[] = []): Plan => ({
    revision: 0, level: { id: "level", elevation: 0 }, items: [], walls, openings, rooms: Object.entries(anchors).map(([id, [x, y]]) => ({ id, name: id, anchor: { x, y } })),
  });
  const wing = named([wall("n", 0, 0, 10000, 0, 200), wall("e", 10000, 0, 10000, 4000, 200), wall("s", 10000, 4000, 5000, 4000, 200), wall("i", 5000, 4000, 5000, 8000, 200),
    wall("b", 5000, 8000, 0, 8000, 200), wall("w", 0, 8000, 0, 0, 200), wall("t", 0, 4000, 5000, 4000), wall("u", 5000, 0, 5000, 4000)], { one: [2000, 2000], two: [7000, 2000], three: [2000, 6000] },
  [{ id: "gap", host: "u", kind: "window", offset: 1500, width: 900 }, { id: "way", host: "u", kind: "passage", offset: 2700, width: 800 }]);
  const added: Plan = { ...bare, walls: [...bare.walls, wall("a", 11300, 4650, 13300, 4650), wall("b", 13300, 4650, 13300, 7700), wall("c", 13300, 7700, 11300, 7700)],
    rooms: [...bare.rooms, { id: "annex", name: "Annex", anchor: { x: 12300, y: 6000 } }] };
  const homes = [
    ["the L-shaped home", paint(wing, { one: "sage", two: "clay", three: "grey" })],
    ["Willow with a room added", paint(added, { "bedroom-1": "sage", "bedroom-2": "warm-white", bath: "tile", living: "grey", annex: "clay" })],
  ] as const;

  test("each room keeps its own colour on both sides", () => {
    const [first, second] = homes.map(([, plan]) => load(plan)) as [Model, Model];
    assert.deepEqual([look(first, [4000, 1200, 1000], EAST), look(first, [6000, 1200, 1000], WEST)], ["wall-sage wall", "wall-clay wall"]);
    assert.deepEqual([look(first, [4000, 400, 2000], EAST), look(first, [6000, 400, 2000], WEST)], ["wall-sage sill", "wall-clay sill"]);
    assert.deepEqual([look(first, [4000, 1200, 6000], EAST), look(first, [6000, 1200, 6000], WEST)], ["wall-grey wall", "plaster wall"]);
    assert.deepEqual([look(second, [10000, 1200, 5000], EAST), look(second, [12300, 1200, 5000], WEST)], ["wall-grey wall", "wall-clay wall"]);
    first.dispose();
    second.dispose();
  });

  test("both sides of the recess between two rooms follow their room", () => {
    const model = load(homes[0][1]);
    for (const way of [NORTH, SOUTH]) {
      assert.deepEqual([look(model, [4955, 1500, 1900], way), look(model, [5045, 1500, 1900], way)], ["wall-sage wall", "wall-clay wall"], String(way));
    }
    model.dispose();
  });

  test("no face is wider than its box, none share a plane, and none between two coloured rooms is white", () => {
    for (const [label, plan] of homes) {
      const model = load(plan), { solids } = analyze(plan);
      for (const heights of [FULL, LOW, [2700, 1700, 1000, 500]] as Heights[]) {
        model.lower(heights);
        const all = triangles(built(model));
        assert.deepEqual(fighting(all), [], `${label} at ${heights}`);
        for (const { piece, surface, corners } of all) {
          if (piece.kind !== "wall" || surface === "cut") continue;
          const inside = solids.get(piece.id)?.some(([x, y, w, d]) => corners.every(p => p.x > x - 0.1 && p.x < x + w + 0.1 && p.z > y - 0.1 && p.z < y + d + 0.1));
          assert.ok(inside, `${label}: ${surface} ${piece.id} ${corners.map(p => p.toArray().map(Math.round))}`);
          if (piece.id === "u") assert.notEqual(surface, "plaster", `${label}: ${corners.map(p => p.toArray().map(Math.round))}`);
        }
      }
      model.dispose();
    }
  });

  test("where the wall outside comes down, the end of what stays up shows each room its colour", () => {
    const model = load(homes[1][1]);
    model.lower(LOW);
    // The wall between the living room and the annex ends above the outside wall in the south.
    assert.deepEqual([11225, 11275, 11325, 11375].map(x => look(model, [x, 1500, 9000], NORTH)), ["wall-grey wall", "wall-grey wall", "wall-clay wall", "wall-clay wall"]);
    model.dispose();
  });
});

describe("bathroom tile on walls", () => {
  /** Every tiled vertex with its UV in metres: along the wall, and up from the floor. */
  const check = (model: Model) => {
    const mesh = meshes(built(model)).find(({ name }) => name === "wall-tile");
    assert.ok(mesh);
    const [position, normal, uv] = ["position", "normal", "uv"].map(name => mesh.geometry.getAttribute(name));
    assert.ok(position && normal && uv);
    const index = mesh.geometry.getIndex(), corner = (i: number) => new Vector3().fromBufferAttribute(position, i);
    assert.ok(index);
    // What a lowered wall cuts away collapses to nothing and is not drawn.
    const drawn = new Set(Array.from({ length: index.count / 3 }, (_, t) => [0, 1, 2].map(k => index.getX(t * 3 + k))).filter(([a, b, c]) =>
      corner(b as number).sub(corner(a as number)).cross(corner(c as number).sub(corner(a as number))).length() > 1e-9).flat());
    assert.ok(drawn.size > 20);
    for (const i of drawn) {
      const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
      const expected = normal.getY(i) ? [x, z] : normal.getX(i) ? [z, y] : [x, y];
      assert.ok(Math.abs(uv.getX(i) - (expected[0] as number)) < 1e-6 && Math.abs(uv.getY(i) - (expected[1] as number)) < 1e-6, `${i}: ${uv.getX(i)} ${uv.getY(i)} at ${expected}`);
    }
  };

  test("is laid out in real millimetres from the plan origin, also when walls move or come down", () => {
    const plan = paint(bare, { bath: "tile" }), model = load(plan);
    check(model);
    model.update(edit(plan, { type: "moveWall", id: "bath-wall", delta: 130 }));
    check(model);
    for (const heights of [LOW, FULL, [2700, 830, 2700, 2700]] as Heights[]) {
      model.lower(heights);
      check(model);
    }
    // A row of tiles ends where a lowered wall does, so none is cut.
    assert.equal(500 % WALL_TILE_MM.height, 0);
    model.dispose();
  });
});

describe("furniture finishes in 3D", () => {
  const parts = (model: Model, id: string) => {
    const object = model.building?.group.children.find(child => child.userData.id === id);
    assert.ok(object instanceof Group);
    return object.children as Mesh<BufferGeometry, Material>[];
  };
  const names = (model: Model, id: string) => parts(model, id).map(mesh => mesh.material.name);
  const alone = (item: Item): Plan => ({ ...willowPlan, walls: [], openings: [], rooms: [], items: [item] });

  test("each choice recolours the parts of its use, and the present name changes nothing", () => {
    for (const kind of FURNITURE_KINDS) {
      const item: Item = { id: "a", kind, footprint: [0, 0, 1600, 900] }, model = load(alone(item)), before = names(model, "a"), present = presentFinishes(kind);
      for (const use of ITEM_USES) {
        const looks = new Set<string>();
        for (const name of itemFinishNames(kind, use)) {
          model.update(alone({ ...item, [use]: name }));
          const after = names(model, "a");
          assert.equal(after.join() === before.join(), name === present[use], `${kind} ${use} ${name}`);
          looks.add(after.join());
        }
        assert.equal(looks.size, itemFinishNames(kind, use).length, `${kind} ${use}`);
      }
      model.dispose();
    }
  });

  test("cushions and throws never disappear into the fabric around them", () => {
    for (const [kind, fabric] of [["bed", "sage"], ["armchair", "clay"], ["round-rug", "clay"]] as const) {
      const model = load(alone({ id: "a", kind, footprint: [0, 0, 1600, 1600], fabric })), found = names(model, "a");
      assert.ok(found.includes(fabric) && found.includes("linen"), `${kind}: ${found}`);
      model.dispose();
    }
  });

  test("an overlapping object stays red whatever its finish, and shows the finish once it is clear", () => {
    const plan = finish(finish(willowPlan, "item-8", "fabric", "blue"), "item-8", "fabric", "charcoal");
    const model = load(edit(plan, { type: "moveItem", id: "item-8", x: 8190, y: 7000 }));
    assert.deepEqual([...new Set(names(model, "item-8"))], ["warning"]);
    model.update(edit(edit(plan, { type: "moveItem", id: "item-8", x: 8190, y: 7000 }), { type: "setFinish", id: "item-8", use: "fabric", name: "clay" }));
    assert.deepEqual([...new Set(names(model, "item-8"))], ["warning"]);
    model.update(plan);
    assert.ok(names(model, "item-8").includes("charcoal"));
    model.dispose();
  });
});

describe("updates", () => {
  const furniture = (model: Model) => new Map(built(model).group.children.filter(child => child instanceof Group).map(child => [child.userData.id as string, child]));
  const geometry = (model: Model, name: string) => meshes(built(model)).find(mesh => mesh.name === name)?.geometry;

  test("changing a colour builds no furniture and only the walls and floors that carry finishes", () => {
    const model = load(willowPlan), objects = furniture(model), [trim, walls] = [geometry(model, "trim"), geometry(model, "plaster")];
    const recoloured = finish(willowPlan, "item-8", "fabric", "blue");
    model.update(recoloured);
    assert.deepEqual([geometry(model, "trim"), geometry(model, "plaster")], [trim, walls]);
    assert.deepEqual([...furniture(model).values()], [...objects.values()]);
    model.update(finish(recoloured, "living", "walls", "sage"));
    assert.equal(geometry(model, "trim"), trim);
    assert.ok(geometry(model, "wall-sage"));
    assert.deepEqual([...furniture(model).values()], [...objects.values()]);
    assert.equal(built(model).revision, 2);
    model.dispose();
  });

  test("moving one object or a wall keeps every other object", () => {
    const model = load(willowPlan), objects = furniture(model), moved = edit(willowPlan, { type: "moveItem", id: "item-9", x: 8900, y: 5150 });
    model.update(moved);
    const changed = () => [...furniture(model)].filter(([id, object]) => objects.get(id) !== object).map(([id]) => id);
    assert.deepEqual(changed(), ["item-9"]);
    model.update(edit(moved, { type: "moveWall", id: "partition", delta: 20 }));
    assert.deepEqual(changed(), ["item-9"]);
    for (const { id } of willowPlan.items) for (const mesh of furniture(model).get(id)?.children ?? []) {
      assert.ok(mesh instanceof Mesh);
      assert.deepEqual(model.pick({ object: mesh, faceIndex: 0 }), { kind: "furniture", id });
    }
    model.dispose();
  });

  test("a change by any route ends in the same scene as building it afresh", () => {
    const describeScene = (model: Model) => built(model).group.children.flatMap(child => child instanceof Mesh
      ? [`${child.name} ${child.geometry.getIndex()?.count} ${child.castShadow} ${Array.from(child.geometry.getAttribute("position").array).join()}`]
      : child.children.map(part => `${child.userData.id} ${(part as Mesh<BufferGeometry, Material>).material.name} ${(part as Mesh).castShadow} ${part.layers.mask} ${child.position.toArray()} ${child.rotation.y}`)).toSorted();
    const model = load(willowPlan);
    model.lower([2700, 500, 500, 2700]);
    let plan = willowPlan;
    const steps: Edit[] = [
      { type: "setFinish", id: "bath", use: "walls", name: "tile" }, { type: "setFinish", id: "item-6", use: "wood", name: "black" }, { type: "moveWall", id: "partition", delta: -40 },
      { type: "renameRoom", id: "hall", name: "Laundry" }, { type: "setFinish", id: "living", use: "floor", name: "carpet" }, { type: "moveItem", id: "item-8", x: 8190, y: 7000 },
      { type: "setFinish", id: "item-8", use: "fabric", name: "sage" }, { type: "rotateItem", id: "item-10" }, { type: "deleteItem", id: "item-2" }, { type: "setFinish", id: "bath", use: "walls", name: "white" },
    ];
    for (const step of steps) {
      plan = edit(plan, step);
      model.update(plan);
      const fresh = load(plan);
      fresh.lower([2700, 500, 500, 2700]);
      assert.deepEqual(describeScene(model), describeScene(fresh), JSON.stringify(step));
      fresh.dispose();
    }
    model.dispose();
  });

  test("fifty finish changes leave nothing behind, and disposal frees every resource once", () => {
    const model = load(willowPlan), alive = new Set<unknown>(), seen = new Set<unknown>(), twice: unknown[] = [];
    const track = () => model.root.traverse(object => {
      if (!(object instanceof Mesh)) return;
      const material = object.material as Material & { map?: { addEventListener(type: "dispose", done: () => void): void } | null };
      for (const resource of [object.geometry as BufferGeometry, material, material.map]) {
        if (!resource || seen.has(resource)) continue;
        seen.add(resource); alive.add(resource);
        (resource as BufferGeometry).addEventListener("dispose", () => { if (!alive.delete(resource)) twice.push(resource); });
      }
    });
    const floors = Object.keys(FINISHES.floor), walls = Object.keys(FINISHES.walls), fabrics = Object.keys(FINISHES.fabric);
    let plan = willowPlan;
    const counts: number[] = [];
    for (let i = 0; i < 50; i++) {
      const [id, use, names] = ([["living", "floor", floors], ["bath", "walls", walls], ["item-8", "fabric", fabrics]] as const)[i % 3] as readonly [string, FinishUse, string[]];
      plan = finish(plan, id, use, names[Math.floor(i / 3) % names.length] as string);
      model.update(plan);
      track();
      counts.push(alive.size);
    }
    // Every finish exists once. After each was seen, the total only follows how many meshes the plan needs.
    assert.ok(Math.max(...counts.slice(30)) <= Math.max(...counts.slice(18, 30)) + 2, counts.join());
    model.dispose();
    assert.equal(alive.size, 0);
    assert.deepEqual(twice, []);
  });

  test("another finish adds no vertex buffers, so a styled home updates as fast as a white one", () => {
    const buffers = (plan: Plan) => {
      const model = load(plan), found = new Set(meshes(built(model)).flatMap(({ geometry }) => Object.values(geometry.attributes)));
      model.dispose();
      return found.size;
    };
    const names = Object.keys(FINISHES.walls) as WallFinish[], floors = Object.keys(FINISHES.floor);
    const styled = bare.rooms.reduce((plan, { id }, i) => finish(finish(plan, id, "walls", names[i + 1] as string), id, "floor", floors[i + 1] as string), bare);
    assert.equal(buffers(styled), buffers(bare));
  });

  test("a refused plan leaves the scene as it was", () => {
    const model = load(willowPlan), before = built(model), count = before.group.children.length;
    assert.throws(() => model.update({ ...willowPlan, rooms: willowPlan.rooms.map(room => ({ ...room, floor: "lava" as never })) }), /unknown floor finish/);
    assert.equal(model.building, before);
    assert.equal(before.group.children.length, count);
    model.dispose();
  });

  test("wall surfaces have their own names", () => {
    assert.deepEqual((Object.keys(FINISHES.walls) as WallFinish[]).map(wallSurface), ["plaster", "wall-warm-white", "wall-sage", "wall-clay", "wall-grey", "wall-tile"]);
    assert.equal(analyze(willowPlan).faces.length, 5);
  });
});
