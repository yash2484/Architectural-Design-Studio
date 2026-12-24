import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { Box3, type BufferGeometry, Mesh, Raycaster, Vector3 } from "three";
import { willowPlan } from "../fixtures/willow.ts";
import { doorGeometry } from "../packages/plan/door.ts";
import { analyze, applyEdit } from "../packages/plan/engine.ts";
import { floorFinish } from "../packages/plan/finishes.ts";
import type { Box, Opening, Plan, Wall } from "../packages/plan/model.ts";
import { draw } from "../studio/plan/drawing.ts";
import { type Building, BuildingModel, FULL, HEIGHTS_MM, type Piece } from "../studio/scene/building.ts";
import { Cutaway } from "../studio/scene/cutaway.ts";
import { Edges } from "../studio/scene/edges.ts";
import { createSurfaces } from "../studio/scene/finishes.ts";
import type { Heights } from "../studio/scene/solids.ts";
import { boardsTexture, tileTexture } from "../studio/scene/textures.ts";

const EPSILON = 1e-5;
/** Meshes that only darken what is below them. They write no depth, so they may overlap. */
const SHADES = new Set(["contact", "ground"]);

function load(plan: Plan) {
  const model = new BuildingModel();
  model.update(plan);
  return model;
}
const built = (model: BuildingModel): Building => {
  assert.ok(model.building);
  return model.building;
};
const meshes = (building: Building) =>
  building.group.children.filter((child): child is Mesh<BufferGeometry> => child instanceof Mesh);

const wall = (id: string, x: number, y: number, u: number, v: number, thickness = 100): Wall => ({ id, start: { x, y }, end: { x: u, y: v }, thickness });
/** Two rooms side by side or stacked, with one opening in the wall between them. */
function pair(horizontal: boolean, opening: Omit<Opening, "id" | "host">, thickness = 100): Plan {
  const [w, d] = horizontal ? [4000, 6000] : [6000, 4000];
  return {
    revision: 0, level: { id: "l", elevation: 0 }, rooms: [], items: [],
    walls: [wall("n", 0, 0, w, 0, 200), wall("e", w, 0, w, d, 200), wall("s", w, d, 0, d, 200), wall("w", 0, d, 0, 0, 200),
      horizontal ? wall("mid", 0, 3000, 4000, 3000, thickness) : wall("mid", 3000, 0, 3000, 4000, thickness)],
    openings: [{ id: "gap", host: "mid", ...opening }],
  };
}

interface Triangle { readonly piece: Piece; readonly surface: string; readonly corners: readonly Vector3[] }
function triangles(building: Building): Triangle[] {
  return meshes(building).flatMap(mesh => {
    const index = mesh.geometry.getIndex(), position = mesh.geometry.getAttribute("position");
    assert.ok(index && position);
    if (mesh.name === "ground") return [];
    return Array.from({ length: index.count / 3 }, (_, i) => {
      const piece = building.pick({ object: mesh, faceIndex: i });
      assert.ok(piece, `${mesh.name} ${i} resolves`);
      return { piece, surface: mesh.name, corners: [0, 1, 2].map(k => new Vector3().fromBufferAttribute(position, index.getX(i * 3 + k)).multiplyScalar(1000)) };
    });
  });
}
/** Bounds in millimetres of the parts of one kind. */
function bounds(all: readonly Triangle[], kind: Piece["kind"], id: string, surface?: string) {
  const box = new Box3();
  for (const t of all) if (t.piece.kind === kind && t.piece.id === id && (!surface || t.surface === surface)) box.setFromPoints([...t.corners, ...(box.isEmpty() ? [] : [box.min.clone(), box.max.clone()])]);
  assert.ok(!box.isEmpty(), `${kind} of ${id}`);
  return box;
}
const inside = (inner: Box3, outer: Box3) => outer.clone().expandByScalar(0.01).containsBox(inner);
const slab = ([x, y, w, d]: Box, from: number, to: number, grow = 0) => new Box3(new Vector3(x - grow, from, y - grow), new Vector3(x + w + grow, to, y + d + grow));

/** Flat axis-aligned triangles that share a plane, a direction and some area. */
function fighting(all: readonly Triangle[]) {
  const planes = new Map<string, { t: Triangle; box: Box3 }[]>(), clashes: string[] = [];
  for (const t of all) {
    if (SHADES.has(t.surface)) continue;
    const [a, b, c] = t.corners as [Vector3, Vector3, Vector3], normal = b.clone().sub(a).cross(c.clone().sub(a));
    if (normal.length() < 1) continue;
    const axis = normal.normalize().toArray().findIndex(v => Math.abs(v) > 0.999);
    if (axis < 0) continue;
    const key = `${axis} ${Math.sign(normal.getComponent(axis))} ${Math.round(a.getComponent(axis) * 100)}`, plane = planes.get(key) ?? [];
    planes.set(key, plane);
    const box = new Box3().setFromPoints([a, b, c]);
    for (const other of plane) {
      if (other.t.piece === t.piece) continue;
      const size = other.box.clone().intersect(box).getSize(new Vector3()).toArray();
      if (size.every((v, i) => i === axis || v > 0.02)) clashes.push(`${key}: ${other.t.piece.kind} ${other.t.piece.id} / ${t.piece.kind} ${t.piece.id}`);
    }
    plane.push({ t, box });
  }
  return [...new Set(clashes)];
}

const DOORS = [true, false].flatMap(horizontal => (["min", "max"] as const).flatMap(hinge => (["negative", "positive"] as const).map(swing => ({ horizontal, hinge, swing }))));

describe("floor finishes", () => {
  test("the plan and the 3D view lay the same floor, also after a room is renamed", () => {
    const names = ["Bath", "Study", "Laundry", "Bedroom"];
    for (const name of names) {
      const plan = { ...willowPlan, rooms: willowPlan.rooms.map(room => room.id === "bath" ? { ...room, name } : room) };
      const view = analyze(plan), svg = draw(plan, view, view, "").floors.join("");
      const drawn = view.faces.map((_, i) => new RegExp(`data-face="${i}"[^>]*fill="url\\(#art-(tile|oak)\\)"`).exec(svg)?.[1] === "tile" ? "tile" : "boards");
      const all = triangles(built(load(plan)));
      const built3d = view.faces.map((face, i) => all.find(t => t.piece.kind === "floor" && t.piece.id === (face.room?.id ?? `face:${i}`) && !SHADES.has(t.surface))?.surface);
      assert.deepEqual(drawn, built3d, name);
      assert.equal(drawn.includes("tile"), name === "Bath" || name === "Laundry", name);
    }
  });

  test("wet rooms get tile by name and everything else, named or not, gets boards", () => {
    for (const name of ["Bath", "Bathroom 2", "Master bath", "WC", "Laundry", "Shower room", "En-suite", "Ensuite", "utility"]) assert.equal(floorFinish({ name }), "tile", name);
    for (const name of ["Living", "Bedroom 1", "Bathurst study", "Entry", "Kitchen", "Watch room"]) assert.equal(floorFinish({ name }), "boards", name);
    assert.equal(floorFinish(undefined), "boards");
    const all = triangles(built(load(willowPlan))), floor = (id: string) => new Set(all.filter(t => t.piece.kind === "floor" && t.piece.id === id && !SHADES.has(t.surface)).map(t => t.surface));
    assert.deepEqual(willowPlan.rooms.map(({ id }) => [...floor(id)]), [["boards"], ["boards"], ["tile"], ["boards"], ["boards"]]);
  });

  test("boards are 150 to 180 mm wide and tiles about 300 mm, and both patterns repeat whole", () => {
    const boards = boardsTexture(), tile = tileTexture(), seams = (texture: typeof boards) => {
      const { data, width, height } = texture.image as { data: Uint8Array; width: number; height: number };
      const column = Array.from({ length: height }, (_, y) => data[(y * width + width / 2 + 3) * 4 + 2] as number), dark = Math.min(...column);
      return { count: column.filter((v, y) => v < dark + 12 && !((column[y - 1] ?? 255) < dark + 12)).length, span: 1000 / texture.repeat.y };
    };
    const [board, square] = [boards, tile].map(texture => { const { count, span } = seams(texture); return span / count; }) as [number, number];
    assert.ok(board >= 150 && board <= 180, `${board} mm boards`);
    assert.ok(Math.abs(square - 300) < 1, `${square} mm tiles`);
    boards.dispose();
    tile.dispose();
  });

  test("the pattern stays fixed to the building when a wall moves", () => {
    const model = load(willowPlan);
    const check = () => {
      for (const mesh of meshes(built(model))) {
        if (mesh.name !== "boards" && mesh.name !== "tile") continue;
        const position = mesh.geometry.getAttribute("position"), uv = mesh.geometry.getAttribute("uv");
        for (let i = 0; i < position.count; i++) assert.deepEqual([uv.getX(i), uv.getY(i)], [position.getX(i), position.getZ(i)]);
      }
    };
    check();
    model.update(applyEdit(willowPlan, { type: "moveWall", id: "partition", delta: 130 }, 0));
    check();
    model.dispose();
  });
});

describe("openings", () => {
  test("a door leaf fills the box the plan keeps clear, with its handle near the free edge", () => {
    for (const { horizontal, hinge, swing } of DOORS) {
      const label = `${horizontal ? "horizontal" : "vertical"} ${hinge} ${swing}`;
      const plan = pair(horizontal, { kind: "door", offset: 1500, width: 900, hinge, swing }), all = triangles(built(load(plan)));
      const cut = analyze(plan).cuts.get("gap") as Box, { leaf, tip, pivot } = doorGeometry(plan.openings[0] as Opening, cut, horizontal);
      const door = bounds(all, "door", "gap"), expected = slab(leaf, 8, HEIGHTS_MM.doorHead - 5);
      // It starts 13 mm from the wall to clear the casing, and reaches every other side of its box.
      const short = expected.getSize(new Vector3()).sub(door.getSize(new Vector3())).toArray().map(value => Math.round(value) + 0);
      assert.ok(inside(door, expected), `${label}: leaf`);
      assert.deepEqual(short, horizontal ? [0, 0, 13] : [13, 0, 0], `${label}: leaf`);
      const reach = horizontal ? [door.min.z, door.max.z] : [door.min.x, door.max.x], end = horizontal ? tip.y : tip.x;
      assert.ok(reach.some(value => Math.abs(value - end) < 0.01), `${label}: free edge`);
      const handle = bounds(all, "handle", "gap").getCenter(new Vector3());
      const to = (p: { x: number; y: number }) => Math.hypot(handle.x - p.x, handle.z - p.y);
      assert.ok(to(tip) < 120 && to(pivot) > 750, `${label}: handle ${to(tip)} from the free edge`);
      assert.ok(handle.y > 900 && handle.y < 1100, label);
      // Both faces have one.
      const grips = bounds(all, "handle", "gap"), across = horizontal ? grips.max.x - grips.min.x : grips.max.z - grips.min.z;
      assert.ok(across > 34 + 60, label);
      assert.deepEqual(fighting(all), [], label);
    }
  });

  test("linings, frames and glass stay in their opening, whatever its width", () => {
    for (const horizontal of [true, false]) for (const kind of ["door", "passage", "window"] as const) for (const width of [1, 60, 200, 900, 2700]) for (const thickness of [40, 100, 300]) {
      const label = `${kind} ${width} in ${thickness} ${horizontal}`, plan = pair(horizontal, { kind, offset: 400, width }, thickness);
      const all = triangles(built(load(plan))), cut = analyze(plan).cuts.get("gap") as Box;
      const frame = bounds(all, "frame", "gap");
      if (kind === "window") {
        const hole = slab(cut, HEIGHTS_MM.windowSill, HEIGHTS_MM.windowHead);
        assert.ok(inside(frame, hole), `${label}: frame`);
        assert.ok(inside(bounds(all, "glass", "gap"), hole), `${label}: glass`);
        // The board reaches 30 mm into each room and ends level with the sill the plan reports.
        const board = bounds(all, "sill", "gap");
        assert.equal(Math.round(board.max.y), HEIGHTS_MM.windowSill, label);
        assert.ok(inside(board, slab(cut, -HEIGHTS_MM.slab, HEIGHTS_MM.windowSill, 30)), `${label}: sill`);
      } else {
        assert.ok(inside(frame, slab(cut, 0, HEIGHTS_MM.doorHead + 55, 55)), `${label}: frame`);
        assert.ok(!all.some(t => t.piece.kind === "glass"), label);
        // Clear all the way through, at the middle and close to the lining.
        const [x, y, w, d] = cut, ray = (along: number, height: number) => {
          const from = horizontal ? new Vector3(x + along, height, y - 45) : new Vector3(x - 45, height, y + along);
          return new Raycaster(from.divideScalar(1000), horizontal ? new Vector3(0, 0, 1) : new Vector3(1, 0, 0), 0, ((horizontal ? d : w) + 90) / 1000);
        };
        const model = load(plan);
        for (const along of width > 60 ? [20, width / 2, width - 20] : [width / 2]) for (const height of [20, 1300, 2080])
          assert.equal(ray(along, height).intersectObject(model.root, true).filter(hit => model.pick(hit)?.kind !== "door").length, 0, `${label}: clear at ${along}, ${height}`);
      }
      assert.deepEqual(fighting(all), [], label);
    }
  });

  test("wide windows get a mullion and narrow ones do not", () => {
    const panes = (width: number) => triangles(built(load(pair(true, { kind: "window", offset: 400, width })))).filter(t => t.piece.kind === "glass").length / 8;
    assert.deepEqual([600, 1000, 1500, 2700].map(panes), [1, 1, 2, 3]);
  });
});

describe("skirting", () => {
  const all = triangles(built(load(willowPlan))), view = analyze(willowPlan);
  const runs = all.filter(t => t.piece.kind === "skirting");

  test("stands on the room side of its wall and nowhere across a door or passage", () => {
    for (const { piece } of runs) assert.ok(willowPlan.walls.some(({ id }) => id === piece.id));
    for (const opening of willowPlan.openings) {
      const [x, y, w, d] = view.cuts.get(opening.id) as Box, horizontal = w > d;
      const span = new Box3(new Vector3(horizontal ? x + 1 : x - 20, 0, horizontal ? y - 20 : y + 1), new Vector3(horizontal ? x + w - 1 : x + w + 20, 100, horizontal ? y + d + 20 : y + d - 1));
      const crossing = runs.some(t => new Box3().setFromPoints([...t.corners]).intersectsBox(span));
      assert.equal(crossing, opening.kind === "window", `${opening.id}: skirting runs under windows only`);
    }
    // Nothing sticks out of the building.
    const box = new Box3();
    for (const t of runs) for (const corner of t.corners) box.expandByPoint(corner);
    assert.deepEqual([box.min.x, box.min.z, box.max.x, box.max.z].map(Math.round), [0, 0, 11200, 7600]);
  });

  test("follows every room edge up to its corners and casings", () => {
    // Bedroom 1: four walls, less the door and its casing.
    const area = runs.filter(t => t.piece.id === "partition").map(t => t.corners).filter(c => c.every(p => Math.abs(p.x - 3787) < 0.1));
    const z = area.flat().map(p => p.z);
    assert.deepEqual([Math.min(...z), Math.max(...z)].map(Math.round), [13, 3387]);
    const beside = runs.filter(t => t.piece.id === "hall-top").flatMap(t => t.corners).filter(p => p.z < 3400 && p.x < 2600).map(p => p.x);
    assert.equal(Math.round(Math.max(...beside)), 2545);
  });

  test("turns outside corners without a gap or an overlap", () => {
    // An L-shaped room around a block in its lower right corner.
    const plan: Plan = { revision: 0, level: { id: "l", elevation: 0 }, rooms: [], items: [], openings: [], walls: [
      wall("a", 0, 0, 5000, 0), wall("b", 5000, 0, 5000, 2000), wall("c", 5000, 2000, 3000, 2000), wall("d", 3000, 2000, 3000, 5000), wall("e", 3000, 5000, 0, 5000), wall("f", 0, 5000, 0, 0)] };
    const all = triangles(built(load(plan)));
    assert.deepEqual(fighting(all), []);
    const foot = all.filter(t => t.piece.kind === "skirting"), at = (x: number, z: number) => foot.some(t => new Box3().setFromPoints([...t.corners]).expandByScalar(0.1).containsPoint(new Vector3(x, 80, z)));
    assert.ok(at(2945, 1945), "the outside corner is filled");
    assert.ok(at(60, 60), "an inside corner is filled");
  });
});

describe("the whole building", () => {
  test("no two parts share a plane, at full height or with outside walls lowered", () => {
    const model = load(willowPlan), low = 500;
    for (const heights of [FULL, [low, low, low, low], [HEIGHTS_MM.wall, 1700, 1000, 500]] as Heights[]) {
      model.lower(heights);
      assert.deepEqual(fighting(triangles(built(model))), [], String(heights));
    }
    model.dispose();
  });

  test("every triangle resolves to its wall, opening, room or item, and glass and frames to their opening", () => {
    const openings = new Set(willowPlan.openings.map(({ id }) => id)), building = built(load(willowPlan));
    const kinds = new Map<string, Set<string>>();
    for (const { piece } of triangles(building)) kinds.set(piece.kind, (kinds.get(piece.kind) ?? new Set()).add(piece.id));
    for (const kind of ["frame", "glass", "sill", "lintel", "door", "handle", "threshold"]) {
      const ids = kinds.get(kind);
      assert.ok(ids?.size && [...ids].every(id => openings.has(id)), kind);
    }
    assert.equal(kinds.get("frame")?.size, openings.size);
    // The shade on the ground belongs to nothing, and a ray passes it.
    const ground = meshes(building).find(mesh => mesh.name === "ground");
    assert.ok(ground);
    assert.deepEqual(new Raycaster(new Vector3(-0.5, 4, 3), new Vector3(0, -1, 0)).intersectObject(ground), []);
  });

  test("contact shading stays inside the rooms, just above the floor and below every model", () => {
    // A second home has a cupboard only 200 mm deep, less than the shade of a wall reaches.
    const narrow: Plan = { ...pair(true, { kind: "window", offset: 1000, width: 900 }), walls: [...pair(true, { kind: "window", offset: 0, width: 1 }).walls, wall("shallow", 0, 3300, 4000, 3300)] };
    for (const plan of [willowPlan, narrow]) {
      const shade = triangles(built(load(plan))).filter(t => t.surface === "contact"), { faces } = analyze(plan);
      assert.ok(shade.length > 100 || plan === narrow);
      for (const { piece, corners } of shade) {
        const room = faces.find((face, i) => (face.room?.id ?? `face:${i}`) === piece.id)?.outline;
        assert.ok(room);
        const [xs, ys] = [room.map(p => p.x), room.map(p => p.y)];
        for (const p of corners) assert.ok(p.y > 0 && p.y < 1.25 && p.x >= Math.min(...xs) - 0.01 && p.x <= Math.max(...xs) + 0.01 && p.z >= Math.min(...ys) - 0.01 && p.z <= Math.max(...ys) + 0.01);
        const [a, b, c] = corners as [Vector3, Vector3, Vector3];
        assert.ok(b.clone().sub(a).cross(c.clone().sub(a)).y > -EPSILON, "faces up");
      }
    }
  });

  test("an empty plan and an unfinished one still build", () => {
    const empty: Plan = { revision: 0, level: { id: "l", elevation: 0 }, walls: [], openings: [], rooms: [], items: [] };
    assert.equal(built(load(empty)).group.children.length, 0);
    const lone = load({ ...empty, walls: [wall("a", 0, 0, 3000, 0)], openings: [{ id: "o", host: "a", kind: "window", offset: 500, width: 900 }, { id: "p", host: "a", kind: "door", offset: 1800, width: 800 }] });
    assert.deepEqual(fighting(triangles(built(lone))), []);
  });

  test("repeated updates dispose every geometry they replace and nothing else", () => {
    const model = load(willowPlan), live = new Set<BufferGeometry>(), seen = new Set<BufferGeometry>();
    let materials = 0;
    const track = () => model.root.traverse(child => {
      if (!(child instanceof Mesh) || seen.has(child.geometry)) return;
      seen.add(child.geometry);
      live.add(child.geometry);
      child.geometry.addEventListener("dispose", () => live.delete(child.geometry));
      child.material.addEventListener("dispose", () => materials++);
    });
    track();
    const start = live.size;
    for (let i = 0; i < 50; i++) {
      model.update(applyEdit(willowPlan, { type: "moveWall", id: "partition", delta: i % 2 ? 40 : -40 }, 0));
      if (i % 5 === 0) model.lower([500, 2700, i % 2 ? 500 : 2700, 2700]);
      track();
      assert.equal(live.size, start);
    }
    assert.equal(materials, 0);
    model.dispose();
    assert.equal(live.size, 0);
  });

  test("floor and wall textures go with their materials", () => {
    const surfaces = createSurfaces();
    let gone = 0;
    for (const name of ["boards", "tile", "plaster"] as const) (surfaces[name] as unknown as { map: { addEventListener(type: "dispose", done: () => void): void } }).map.addEventListener("dispose", () => gone++);
    for (const material of Object.values(surfaces)) material.dispose();
    assert.equal(gone, 3);
  });
});

describe("lowered outside walls", () => {
  const down = (model: BuildingModel, x: number, z: number) => {
    const [hit] = new Raycaster(new Vector3(x, 5, z), new Vector3(0, -1, 0)).intersectObject(model.root, true);
    return hit && { ...model.pick(hit), y: Math.round(hit.point.y * 1000) };
  };

  test("only the walls on that side come down, and the plan entity stays the same", () => {
    const model = load(willowPlan), bounds = built(model).bounds.clone();
    model.lower([2700, 2700, 500, 2700]);
    assert.deepEqual(down(model, 2, 7.7), { kind: "wall", id: "south", y: 500 });
    assert.deepEqual(down(model, 9, 7.7), { kind: "sill", id: "south-2", y: 500 });
    assert.deepEqual(down(model, 2, -0.15), { kind: "lintel", id: "north-1", y: 2700 });
    assert.deepEqual(down(model, 11.3, 3), { kind: "wall", id: "east", y: 2700 });
    assert.deepEqual(down(model, 6, 4.65), { kind: "lintel", id: "living-entry", y: 2700 }, "walls between rooms keep their height");
    assert.deepEqual(built(model).bounds, bounds, "the reported size does not change");
    model.dispose();
  });

  test("a ray meets what is drawn: the sofa behind a lowered window, the glass once it is back up", () => {
    const model = load(willowPlan), origin = new Vector3(9.2, 1.9, 9), sofa = new Vector3(9.2, 0.55, 7);
    const met = () => {
      const [hit] = new Raycaster(origin, sofa.clone().sub(origin).normalize()).intersectObject(model.root, true);
      return hit && model.pick(hit);
    };
    const id = met()?.id;
    assert.equal(id, "south-2");
    model.lower([2700, 2700, 500, 2700]);
    assert.deepEqual(met(), { kind: "furniture", id: "item-8" });
    // A later revision keeps the walls down.
    model.update(applyEdit(willowPlan, { type: "moveWall", id: "partition", delta: 100 }, 0));
    assert.deepEqual(met(), { kind: "furniture", id: "item-8" });
    model.lower(FULL);
    assert.equal(met()?.id, "south-2");
    model.dispose();
  });

  test("raising the walls restores every vertex", () => {
    const model = load(willowPlan), snapshot = () => meshes(built(model)).map(mesh => Array.from((mesh.geometry.getAttribute("position") as { array: ArrayLike<number> }).array));
    const before = snapshot();
    model.lower([500, 700, 900, 1100]);
    assert.notDeepEqual(snapshot(), before);
    model.lower(FULL);
    assert.deepEqual(snapshot(), before);
    model.dispose();
  });

  test("a lowered entry keeps a gap in the wall, with its leaf and lining cut at the same height", () => {
    const model = load(willowPlan);
    model.lower([2700, 2700, 2700, 500]);
    const all = triangles(built(model)).filter(t => t.piece.id === "entry");
    // What starts above the cut shrinks to a point, so only triangles with some area count.
    const drawn = all.filter(({ corners: [a, b, c] }) => a && b && c && b.clone().sub(a).cross(c.clone().sub(a)).length() > 1);
    assert.equal(Math.round(Math.max(...drawn.flatMap(t => t.corners.map(p => p.y)))), 500);
    assert.deepEqual([...new Set(drawn.map(t => t.piece.kind))].toSorted(), ["door", "frame", "threshold"]);
    assert.equal(down(model, -0.1, 4)?.kind, "threshold");
    assert.deepEqual(down(model, 0.5, 3.55), { kind: "door", id: "entry", y: 500 });
    model.dispose();
  });

  /** Heights of the drawn walls along a line, every 20 mm, with all sides lowered. Openings count through what is above their sill. */
  const profile = (plan: Plan, horizontal: boolean, at: number, from: number, to: number) => {
    const model = load(plan);
    model.lower([500, 500, 500, 500]);
    const heights = Array.from({ length: Math.floor((to - from) / 20) }, (_, i) => {
      const u = (from + 10 + i * 20) / 1000;
      return horizontal ? down(model, u, at / 1000)?.y : down(model, at / 1000, u)?.y;
    });
    model.dispose();
    return [...new Set(heights)];
  };
  const box = (w: number, d: number): Wall[] => [wall("n", 0, 0, w, 0, 200), wall("e", w, 0, w, d, 200), wall("s", w, d, 0, d, 200), wall("w", 0, d, 0, 0, 200)];
  const bare = (walls: Wall[], openings: Opening[] = []): Plan => ({ revision: 0, level: { id: "l", elevation: 0 }, rooms: [], items: [], walls, openings });

  test("an outside wall comes down in one piece where walls of another thickness end at its corner", () => {
    const added = { ...willowPlan, items: [], walls: [...willowPlan.walls, wall("a", 11300, 4650, 13300, 4650), wall("b", 13300, 4650, 13300, 7700), wall("c", 13300, 7700, 11300, 7700)] };
    for (const at of [11210, 11290, 11310, 11390]) {
      assert.deepEqual(profile(added, false, at, 100, 4500), [500], `beside the bath and hall at ${at}`);
      assert.deepEqual(profile(added, false, at, 4800, 7500), [2700], `between two rooms at ${at}`);
    }
    // An L-shape of thick walls with a thin wall in line with its inner corner.
    const wing = bare([wall("n", 0, 0, 10000, 0, 200), wall("e", 10000, 0, 10000, 4000, 200), wall("s", 10000, 4000, 5000, 4000, 200), wall("i", 5000, 4000, 5000, 8000, 200), wall("b", 5000, 8000, 0, 8000, 200), wall("w", 0, 8000, 0, 0, 200), wall("t", 0, 4000, 5000, 4000), wall("u", 5000, 0, 5000, 4000)]);
    for (const at of [3910, 4090]) assert.deepEqual(profile(wing, true, at, 5200, 9800), [500], `the wing at ${at}`);
    for (const at of [4910, 5090]) assert.deepEqual(profile(wing, false, at, 4200, 7800), [500], `the other wing at ${at}`);
  });

  test("a free-standing wall outside keeps nothing up behind it", () => {
    for (const x of [1000, 3900, 4000, 4100, 7000]) for (const thickness of [100, 300])
      assert.deepEqual(profile(bare([...box(8000, 5000), wall("garden", x, 5000, x, 8000, thickness)]), true, 5000, 0, 8000), [500], `${x}, ${thickness}`);
  });

  test("no post stays up beside an opening at a corner or against an inside wall", () => {
    const window = (id: string, host: string, offset: number, width: number): Opening => ({ id, host, kind: "window", offset, width });
    const split = [...box(8000, 5000), wall("mid", 4000, 0, 4000, 5000)];
    for (const [label, walls, openings] of [
      ["at both outside corners", box(8000, 5000), [window("o", "n", 100, 7800)]],
      ["near an inside wall", split, [window("o", "n", 100, 3750), window("p", "n", 4150, 900)]],
      ["against an inside wall", split, [window("o", "n", 1000, 2950), window("p", "n", 4050, 3000)]],
    ] as const) assert.deepEqual(profile(bare([...walls], [...openings]), true, 0, 0, 8000), [500], label);
  });

  test("in homes of aligned rooms with mixed wall thickness, exactly the walls beside the open air come down", () => {
    let seed = 7, homes = 0, samples = 0;
    const random = () => {
      seed = seed * 48271 % 2147483647;
      return seed / 2147483647;
    };
    const pick = <T>(of: readonly T[]) => of[Math.floor(random() * of.length)] as T;
    for (let k = 0; k < 45; k++) {
      const xs = [0, 2400, 5000, 8200], ys = [0, 2600, 4800, 7900], cells = xs.slice(1).map(() => ys.slice(1).map(() => random() < 0.6));
      const built = (i: number, j: number) => cells[i]?.[j] ?? false;
      // An empty cell with rooms on all four sides is a room as well.
      if (cells[1] && built(0, 1) && built(2, 1) && built(1, 0) && built(1, 2)) cells[1][1] = true;
      const walls: Wall[] = [], openings: Opening[] = [], checks: { x: number; y: number; high: number }[] = [], inside = new Set<string>();
      for (const horizontal of [true, false]) for (let line = 0; line < 4; line++) for (let cell = 0; cell < 3; cell++) {
        const [one, two] = horizontal ? [built(cell, line - 1), built(cell, line)] : [built(line - 1, cell), built(line, cell)];
        if (!one && !two) continue;
        const [at, lo, hi] = (horizontal ? [ys[line], xs[cell], xs[cell + 1]] : [xs[line], ys[cell], ys[cell + 1]]) as [number, number, number];
        const id = `${horizontal ? "h" : "v"}${line}${cell}`, high = one && two ? 2700 : 500, node = (c: number) => horizontal ? `${c} ${line}` : `${line} ${c}`;
        walls.push(horizontal ? wall(id, lo, at, hi, at, pick([100, 200, 300])) : wall(id, at, lo, at, hi, pick([100, 200, 300])));
        if (high === 2700) inside.add(node(cell)).add(node(cell + 1));
        else if (random() < 0.4) openings.push({ id: `o${id}`, host: id, kind: "window", offset: pick([150, 200, 400]), width: pick([900, 1400]) });
        for (let u = lo + 170; u < hi - 170; u += 370) checks.push(horizontal ? { x: u, y: at, high } : { x: at, y: u, high });
      }
      // Around a joint without any inside wall, nothing stays up either.
      xs.forEach((x, i) => { ys.forEach((y, j) => {
        if (!inside.has(`${i} ${j}`)) for (const dx of [-90, 0, 90]) for (const dy of [-90, 0, 90]) checks.push({ x: x + dx, y: y + dy, high: 500 });
      }); });
      const plan = bare(walls, openings), model = new BuildingModel();
      try { analyze(plan); } catch { continue; }
      model.update(plan);
      model.lower([500, 500, 500, 500]);
      for (const { x, y, high } of checks) {
        const hit = down(model, x / 1000, y / 1000);
        if (hit?.kind === "wall" || hit?.kind === "sill" || hit?.kind === "lintel") {
          if (hit.y !== high) assert.fail(`home ${k} at ${x}, ${y} is ${hit.y} instead of ${high}: ${JSON.stringify(cells)}`);
          samples++;
        }
      }
      homes++;
      model.dispose();
    }
    assert.ok(homes > 20 && samples > 3000, `${homes} homes, ${samples} samples`);
  });

  test("a wall that is outside for part of its length splits there", () => {
    // A long wall along the top of one room that runs on between two others.
    const plan: Plan = { revision: 0, level: { id: "l", elevation: 0 }, rooms: [], items: [], openings: [], walls: [
      wall("top", 0, 0, 8000, 0), wall("left", 0, 0, 0, 3000), wall("right", 8000, -3000, 8000, 3000), wall("base", 0, 3000, 8000, 3000),
      wall("mid", 4000, -3000, 4000, 3000), wall("roof", 4000, -3000, 8000, -3000)] };
    const view = analyze(plan), edges = new Edges(plan, view);
    const parts = (view.solids.get("top") ?? []).flatMap(box => edges.outside(box, true));
    assert.deepEqual([...new Set(parts.map(part => part.side))], [0, undefined]);
    const model = load(plan);
    model.lower([500, 500, 500, 500]);
    assert.deepEqual([down(model, 2, 0)?.y, down(model, 6, 0)?.y, down(model, 6, -3)?.y], [500, 2700, 500]);
    model.dispose();
  });

  test("walls between rooms keep their height along their whole length, also where other walls meet them", () => {
    // The same home, then with a thick wall that ends against the hall from the south.
    const more = { ...willowPlan, walls: [...willowPlan.walls, wall("extra", 2500, 4650, 2500, 7700, 200)] };
    for (const [label, plan] of [["willow", willowPlan], ["one wall more", more]] as const) {
      const model = load(plan), { solids } = analyze(plan);
      model.lower([500, 500, 500, 500]);
      let samples = 0;
      for (const { id } of plan.walls.filter(({ id }) => !["north", "east", "south", "west"].includes(id))) for (const [x, y, w, d] of solids.get(id) ?? []) {
        const along = w > d, length = along ? w : d;
        for (let u = 10; u < length; u += 20) for (const side of [0.1, 0.9]) {
          const hit = down(model, (along ? x + u : x + w * side) / 1000, (along ? y + d * side : y + u) / 1000);
          assert.equal(hit?.y, 2700, `${label}: ${id} at ${u} of ${length}`);
          samples++;
        }
      }
      assert.ok(samples > 500, `${samples} samples`);
      model.dispose();
    }
  });

  test("an outside wall comes down in one piece where a wall between rooms meets it, and stays up where it turns inwards", () => {
    const model = load(willowPlan), { solids } = analyze(willowPlan);
    model.lower([500, 500, 500, 500]);
    for (const [id, horizontal] of [["north", true], ["south", true], ["east", false], ["west", false]] as const) for (const [x, y, w, d] of solids.get(id) ?? []) {
      for (let u = 10; u < (horizontal ? w : d); u += 20)
        assert.equal(down(model, (horizontal ? x + u : x + w / 2) / 1000, (horizontal ? y + d / 2 : y + u) / 1000)?.y, 500, `${id} at ${u}`);
    }
    model.dispose();
  });

  test("a door hinged in a corner shares no plane with the wall beside it", () => {
    for (const { horizontal, hinge, swing } of DOORS) {
      const plan = pair(horizontal, { kind: "door", offset: hinge === "min" ? 100 : 3000, width: 900, hinge, swing });
      const model = load(plan);
      for (const heights of [FULL, [500, 500, 500, 500]] as const) {
        model.lower(heights);
        // Skirting that ends behind the lining touches it out of sight, so only the leaf counts here.
        assert.deepEqual(fighting(triangles(built(model))).filter(clash => clash.includes("door gap")), [], `${horizontal ? "across" : "along"} ${hinge} ${swing} ${heights[0]}`);
      }
      model.dispose();
    }
  });

  test("walls follow the viewer in one smooth move and hold still near the switching angle", () => {
    const cutaway = new Cutaway(2700, 500), from = (degrees: number, tilt = 0.6) => {
      const angle = degrees * Math.PI / 180;
      return { x: Math.sin(angle) * tilt, z: Math.cos(angle) * tilt };
    };
    assert.equal(cutaway.look(from(0), 0, true), true);
    assert.deepEqual([cutaway.heights, cutaway.moving], [[2700, 2700, 500, 2700], false]);
    assert.equal(cutaway.look(from(0), 16), false, "nothing changes while the view holds");
    // Once around in small steps: each side goes down once and comes up once.
    const turns = [0, 0, 0, 0], last = [0, 0, 0, 0];
    let before = cutaway.heights, now = 1000;
    const later = (ms: number) => { now += ms; return now; };
    for (let degrees = 0; degrees <= 360; degrees += 1) {
      cutaway.look(from(degrees), later(16));
      cutaway.heights.forEach((height, side) => {
        const way = Math.sign(height - (before[side] as number));
        assert.ok(Math.abs(height - (before[side] as number)) <= 201, "no jump");
        if (way && way !== last[side]) { turns[side] = (turns[side] as number) + 1; last[side] = way; }
      });
      before = cutaway.heights;
    }
    assert.deepEqual(turns, [2, 2, 2, 2]);
    while (cutaway.moving) cutaway.look(from(360), later(16));
    assert.deepEqual(cutaway.heights, [2700, 2700, 500, 2700]);
    // Shaking around either threshold moves a wall at most once.
    let moves = 0;
    for (let i = 0; i < 40; i++) if (cutaway.look({ x: 0.24 + (i % 2 ? 0.03 : -0.03), z: 0.6 }, later(500), true)) moves++;
    assert.equal(moves, 1);
    // Straight above, every wall stands.
    cutaway.look({ x: 0, z: 0 }, now, true);
    assert.deepEqual(cutaway.heights, FULL);
  });
});
