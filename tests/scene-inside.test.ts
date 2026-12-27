// What someone standing in the home sees: a ceiling over every room, daylight that follows the plan, and nothing left behind on leaving.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { type BufferGeometry, type Material, type Mesh, type ShaderMaterial, type Texture, Vector3, type WebGLRenderer } from "three";
import { banyanPlan } from "../fixtures/banyan.ts";
import { willowPlan } from "../fixtures/willow.ts";
import { applyEdit, type Edit } from "../packages/plan/engine.ts";
import type { Plan, Point } from "../packages/plan/model.ts";
import { type BuildingModel, FULL, HEIGHTS_MM } from "../studio/scene/building.ts";
import { halves, Inside, LOW_SUN } from "../studio/scene/inside.ts";
import { type RoomLight, RoomLights, LEVELS, sunAt } from "../studio/scene/roomlight.ts";
import { ceilings, enclosures, roomMap } from "../studio/scene/roommap.ts";
import { load } from "./building.ts";

const HOMES = [["Willow", willowPlan], ["Banyan", banyanPlan]] as const, HIGH = HEIGHTS_MM.wall / 1000;
const seen = (model: BuildingModel) => { assert.ok(model.shown); return model.shown; };
const areaOf = (outline: readonly Point[]) => Math.abs(outline.reduce((sum, p, i) => { const q = outline[(i + 1) % outline.length] as Point; return sum + p.x * q.y - q.x * p.y; }, 0)) / 2;

/** Stands in for the graphics card. It notes what the sun's shadow was drawn from. */
function card() {
  const drawn: number[] = [];
  const renderer = { getRenderTarget: () => null, setRenderTarget() {}, render: (scene: { children: Mesh[] }) => { drawn.push(scene.children.filter(({ visible }) => visible).length); } };
  return { drawn, renderer: renderer as unknown as WebGLRenderer };
}
const parts = (inside: Inside) => inside.group.children as Mesh<BufferGeometry, ShaderMaterial>[];
const part = (inside: Inside, name: string) => { const found = parts(inside).find(mesh => mesh.name === name); assert.ok(found, name); return found; };
/** What the shaders look the light up in. */
const MADE = ["uRooms", "uWalls", "uTable", "uLight", "uClutter", "uSunShadow"] as const;
const texture = (inside: Inside, name: string) => part(inside, "backdrop").material.uniforms[name]?.value as Texture | null;
const texels = (inside: Inside) => ["uRooms", "uWalls", "uTable", "uLight", "uClutter"].map(name => { const { image } = texture(inside, name) as Texture<{ data: ArrayLike<number>; width: number; height: number; depth?: number }>; return [name, image.width, image.height, image.depth, Buffer.from((image.data as Uint8Array).buffer)] as const; });
const settle = (inside: Inside, renderer: WebGLRenderer) => { let frames = 1; while (inside.prepare(renderer)) assert.ok(frames++ < 200, "the light is ready at some point"); return frames; };

describe("the ceiling", () => {
  const areas = (geometry: BufferGeometry) => {
    const position = geometry.getAttribute("position"), index = geometry.getIndex(), [a, b, c] = [new Vector3(), new Vector3(), new Vector3()], all: Vector3[] = [];
    assert.ok(index);
    for (let i = 0; i < index.count; i += 3) {
      a.fromBufferAttribute(position, index.getX(i)); b.fromBufferAttribute(position, index.getX(i + 1)); c.fromBufferAttribute(position, index.getX(i + 2));
      all.push(b.clone().sub(a).cross(c.clone().sub(a)).multiplyScalar(0.5));
    }
    return all;
  };

  test("follows an L-shaped room, faces down and reaches into the walls around it", () => {
    const outline = [[0, 0], [5000, 0], [5000, 2000], [2000, 2000], [2000, 4000], [0, 4000]].map(([x, y]) => ({ x, y }) as Point), geometry = ceilings([outline], 2700);
    assert.ok(geometry);
    const sides = areas(geometry), grown = [[-20, -20], [5020, -20], [5020, 2020], [2020, 2020], [2020, 4020], [-20, 4020]].map(([x, y]) => ({ x, y }) as Point);
    assert.ok(sides.every(({ x, y, z }) => y < 0 && Math.abs(x) < 1e-9 && Math.abs(z) < 1e-9));
    assert.ok(Math.abs(sides.reduce((sum, { y }) => sum - y, 0) - areaOf(grown) / 1e6) < 1e-4);
    assert.deepEqual(new Set(geometry.getAttribute("position").array.filter((_, i) => i % 3 === 1)), new Set([Math.fround(2.7)]));
  });

  for (const [name, plan] of HOMES) test(`covers every room of ${name}`, () => {
    const model = load(plan), { view } = seen(model);
    for (const { outline } of view.faces) {
      const geometry = ceilings([outline], 2700);
      assert.ok(geometry);
      const all = areas(geometry), area = all.reduce((sum, { y }) => sum - y, 0) * 1e6, round = outline.reduce((sum, p, i) => { const q = outline[(i + 1) % outline.length] as Point; return sum + Math.abs(p.x - q.x) + Math.abs(p.y - q.y); }, 0);
      assert.ok(all.every(({ y }) => y < 0));
      // Four more outer corners than inner ones, whatever the shape.
      assert.ok(Math.abs(area - (areaOf(outline) + round * 20 + 4 * 400)) < 2000, `${area} for ${areaOf(outline)}`);
    }
    model.dispose();
  });

  test("an empty plan has none", () => assert.equal(ceilings([], 2700), undefined));
});

describe("which room a place belongs to", () => {
  for (const [name, plan] of HOMES) test(`both faces of every wall of ${name} take the light of their own room`, () => {
    const model = load(plan), { view } = seen(model), map = roomMap(view), room = (x: number, y: number) => map.rooms[Math.floor((y - map.y) / map.cell) * map.width + Math.floor((x - map.x) / map.cell)];
    let checked = 0;
    for (const [i, { outline }] of view.faces.entries()) for (const [k, p] of outline.entries()) {
      const q = outline[(k + 1) % outline.length] as Point, long = Math.abs(q.x - p.x) + Math.abs(q.y - p.y), ux = Math.sign(q.x - p.x), uy = Math.sign(q.y - p.y);
      // Outside is on the left-hand side of every edge. The shader looks 30 mm in front of a surface.
      for (let at = 200; at < long - 200; at += 100) for (const away of [-60, -30, 20]) {
        assert.equal(room(p.x + ux * at + uy * away, p.y + uy * at - ux * away), i + 1, `${name} room ${i} side ${k} at ${at}, ${away} mm into the wall`);
        checked++;
      }
    }
    assert.ok(checked > 500);
    assert.equal(room(map.x + 10, map.y + 10), 0);
    model.dispose();
  });
});

describe("daylight", () => {
  const VALUES = 4;
  /** Light that arrives at the nearest place of the grid from one side: 0 and 1 along X, 2 and 3 along Y, 4 and 5 along Z. */
  const at = ({ low, size, nx, nz, values }: RoomLight, x: number, y: number, z: number, side: number) => {
    const i = Math.round((x - low[0]) / size[0] * (nx - 1)), k = Math.round((z - low[1]) / size[1] * (nz - 1)), j = Math.round(y / HIGH * (LEVELS - 1));
    const to = (side >> 1) * nx * nz * LEVELS * VALUES + ((j * nz + k) * nx + i) * VALUES + (side & 1) * 2;
    return (values[to] as number) + (values[to + 1] as number);
  };
  const lightOf = (plan: Plan) => {
    const model = load(plan), { view } = seen(model), rooms = enclosures(plan, view), lights = new RoomLights();
    lights.plan(rooms, HIGH, LOW_SUN);
    assert.equal(lights.work(), true);
    model.dispose();
    return rooms.map((room, i) => ({ room, light: lights.rooms[i] as RoomLight, name: plan.rooms.find(({ id }) => id === room.id)?.name ?? "" }));
  };

  for (const [name, plan] of HOMES) test(`every room of ${name} is readable, without holes and without glare`, () => {
    let windowless = 0;
    for (const { room, light, name: label } of lightOf(plan)) {
      let mean = 0, least = Infinity, most = 0;
      for (let i = 0; i < light.values.length; i += 2) {
        const all = (light.values[i] as number) + (light.values[i + 1] as number);
        assert.ok(Number.isFinite(all));
        mean += all / light.values.length * 2; least = Math.min(least, all); most = Math.max(most, all);
      }
      if (!room.gaps.some(({ beyond }) => beyond === undefined)) windowless++;
      assert.ok(mean > 0.6 && mean < 0.8, `${label} mean ${mean}`);
      assert.ok(least > 0.15 && most <= 1.6, `${label} from ${least} to ${most}`);
    }
    assert.ok(name === "Willow" || windowless >= 4, `${windowless} rooms without a window`);
  });

  test("a wall gets darker with the distance from the window, and a corner is darker than the wall beside it", () => {
    const wide = (id: string, a: Point, b: Point) => ({ id, start: a, end: b, thickness: 200 }), [p, q, r, s] = [{ x: 0, y: 0 }, { x: 8000, y: 0 }, { x: 8000, y: 4000 }, { x: 0, y: 4000 }] as [Point, Point, Point, Point];
    const plan: Plan = { revision: 0, level: { id: "l", elevation: 0 }, rooms: [], items: [], walls: [wide("n", p, q), wide("e", q, r), wide("s", r, s), wide("w", s, p)], openings: [{ id: "o", host: "w", kind: "window", offset: 1200, width: 1600 }] };
    const [{ light } = assert.fail()] = lightOf(plan), row = [1.5, 3, 5, 7].map(x => at(light, x, 1.4, 0.1, 4));
    assert.deepEqual(row, [...row].sort((a, b) => b - a), `${row}`);
    assert.ok((row[0] as number) > 1.2 * (row[3] as number), `${row}`);
    assert.ok(at(light, 7.9, 1.4, 2, 1) > at(light, 7.9, 1.4, 3.9, 1));
  });

  test("the sun reaches the floor behind its window and nothing behind a wall", () => {
    const sun = LOW_SUN, gap = { along: true, lo: 1, hi: 3, at: 4, into: -1 as const, sill: 0.9, head: 2.1, deep: 0.2, beyond: undefined }, reach = (y: number) => y * sun.z / sun.y;
    const shift = (y: number) => y * sun.x / sun.y, lit = (y: number) => sunAt(2 - shift(y), 4 - reach(y) + 0.1, [gap], sun);
    assert.equal(lit(1.5), true);
    assert.equal(lit(0.4), false, "below the sill");
    assert.equal(lit(2.6), false, "above the window");
    assert.equal(sunAt(2, 3, [{ ...gap, beyond: 1 }], sun), false, "an opening to another room");
  });

  test("numbers for the graphics card", () => {
    assert.deepEqual([...halves(new Float32Array([0, 1, 0.5, 1.5, 2, 1e-9]))], [0, 0x3c00, 0x3800, 0x3e00, 0x4000, 0]);
  });
});

describe("standing in the home", () => {
  test("shows walls, floors, furniture and glass of the model, without its base", () => {
    const model = load(willowPlan), inside = new Inside(), { renderer, drawn } = card();
    model.lower(FULL);
    inside.show(model);
    assert.equal(settle(inside, renderer), 1, "the first picture is complete");
    assert.equal(drawn.length, 1);
    assert.ok((drawn[0] as number) > 4);
    const names = new Set(parts(inside).filter(({ visible }) => visible).map(({ name }) => name));
    for (const name of ["ceiling", "backdrop", "furniture", "boards", "glazing", "trim"]) assert.ok(names.has(name), name);
    assert.ok(!names.has("ground"));
    // Nothing of it is in the way of a click.
    for (const mesh of parts(inside)) { const hits: never[] = []; mesh.raycast({} as never, hits); assert.equal(hits.length, 0); }
    // The model still draws with its own materials.
    const own = new Set<Material>([...model.shell.group.children, ...model.furnishings.meshes].map(mesh => (mesh as Mesh).material as Material));
    for (const { material } of parts(inside)) assert.ok(!own.has(material), material.name);
    inside.dispose(); model.dispose();
  });

  for (const [name, plan] of HOMES) test(`follows changes to ${name} and ends up as if it was entered anew`, () => {
    const model = load(plan), inside = new Inside(), { renderer } = card();
    model.lower(FULL);
    inside.show(model);
    settle(inside, renderer);
    let now: Plan = plan, moved = 0;
    const change = (edit: Edit) => { const next = applyEdit(now, edit, now.revision); model.update(next); now = next; inside.show(model); };
    // Every wall that can move does, often faster than the light follows, so several rooms change at once.
    for (const { id } of plan.walls) for (const delta of [100, -50]) {
      try { change({ type: "moveWall", id, delta }); } catch { continue; }
      if (++moved % 3 === 0) inside.prepare(renderer);
    }
    assert.ok(moved > 4, `${moved} moves`);
    const window = plan.openings.find(({ kind }) => kind === "window"), item = plan.items[0], room = plan.rooms[0];
    assert.ok(window && item && room);
    change({ type: "deleteOpening", id: window.id });
    change({ type: "deleteItem", id: item.id });
    change({ type: "setFinish", id: room.id, use: "walls", name: "clay" } as Edit);
    settle(inside, renderer);
    const fresh = new Inside();
    fresh.show(model);
    settle(fresh, renderer);
    const [mine, other] = [texels(inside), texels(fresh)];
    mine.forEach(([label, w, h, d, bytes], i) => {
      const [, w2, h2, d2, bytes2] = other[i] as (typeof mine)[number];
      assert.deepEqual([w, h, d], [w2, h2, d2], label);
      assert.ok(bytes.equals(bytes2), label);
    });
    assert.deepEqual(part(inside, "ceiling").geometry.getAttribute("position").array, part(fresh, "ceiling").geometry.getAttribute("position").array);
    for (const mesh of parts(fresh)) if (mesh.visible && !["ceiling", "backdrop"].includes(mesh.name)) assert.ok(parts(inside).some(({ geometry, visible, material }) => visible && geometry === mesh.geometry && material.name === mesh.material.name), mesh.name);
    fresh.dispose(); inside.dispose(); model.dispose();
  });

  test("what one can see through is drawn in an order that does not depend on the furniture", () => {
    const inside = new Inside();
    inside.show(load(banyanPlan));
    const clear = parts(inside).filter(({ visible, material }) => visible && material.transparent).sort((a, b) => a.renderOrder - b.renderOrder);
    assert.deepEqual(clear.map(({ name }) => name), ["contact", "rug-shade", "glazing", "furniture-glass"]);
    assert.equal(new Set(clear.map(({ renderOrder }) => renderOrder)).size, clear.length);
    inside.dispose();
  });

  test("furniture that moves changes no light, only what stands in it", () => {
    const model = load(willowPlan), inside = new Inside(), { renderer } = card(), item = willowPlan.items[0];
    assert.ok(item);
    model.lower(FULL);
    inside.show(model);
    settle(inside, renderer);
    const data = (name: string) => (texture(inside, name)?.image as { data: unknown } | undefined)?.data, clutter = texture(inside, "uClutter"), [before, stood] = [data("uLight"), data("uClutter")];
    model.update(applyEdit(willowPlan, { type: "rotateItem", id: item.id }, willowPlan.revision));
    inside.show(model);
    settle(inside, renderer);
    assert.equal(data("uLight"), before);
    assert.notDeepEqual(data("uClutter"), stood);
    // Writing it a second time showed wrong shade in rooms that did not change, so it has to be another texture.
    assert.notEqual(texture(inside, "uClutter"), clutter);
    inside.dispose(); model.dispose();
  });

  /** Counts what lives on the graphics card, by the events that free it there. */
  function watch(inside: Inside, model: BuildingModel) {
    const live = new Set<object>(), freed: string[] = [], known = new WeakSet<object>();
    const add = (what: Texture | BufferGeometry | Material | null | undefined) => {
      if (!what) return;
      live.add(what);
      if (known.has(what)) return;
      known.add(what);
      (what as Texture).addEventListener("dispose", () => { live.delete(what); freed.push(String(what.name || what.type)); });
    };
    const shared = new Set<object>([model.grain, ...[...model.shell.group.children, ...model.furnishings.meshes].flatMap(mesh => [(mesh as Mesh).geometry, (mesh as Mesh<BufferGeometry, Material & { map?: Texture }>).material.map ?? model.grain])]);
    const look = () => {
      for (const name of MADE) add(texture(inside, name));
      for (const { geometry, material } of parts(inside)) for (const what of [geometry, material]) if (!shared.has(what)) add(what);
    };
    for (const what of shared) (what as Texture).addEventListener("dispose", () => assert.fail("frees something of the model"));
    return { live, freed, look };
  }

  test("going in and out twenty times leaves nothing behind", () => {
    const model = load(banyanPlan), inside = new Inside(), { renderer } = card(), { live, look } = watch(inside, model), counts: number[][] = [];
    model.lower(FULL);
    for (let i = 0; i < 20; i++) {
      inside.show(model);
      settle(inside, renderer);
      look();
      const during = live.size;
      inside.leave();
      counts.push([during, live.size, parts(inside).length]);
      for (const name of MADE) assert.equal(texture(inside, name), null, name);
      // Only the shaders stay, because they take longest to make.
      assert.ok([...live].every(what => (what as Material).isMaterial));
    }
    assert.ok((counts[0]?.[0] as number) > (counts[0]?.[1] as number));
    for (const count of counts) assert.deepEqual(count, counts[0]);
    inside.dispose();
    assert.equal(live.size, 0);
    assert.equal(inside.group.children.length, 0);
  });

  test("a lost graphics card takes everything with it, and it all comes back", () => {
    const model = load(willowPlan), inside = new Inside(), { renderer, drawn } = card(), { live, look } = watch(inside, model);
    model.lower(FULL);
    inside.show(model);
    settle(inside, renderer);
    look();
    const before = texels(inside), all = live.size;
    inside.lost();
    assert.equal(live.size, 0);
    inside.show(model);
    settle(inside, renderer);
    look();
    assert.equal(live.size, all);
    assert.equal(drawn.length, 2, "the sun is drawn again");
    texels(inside).forEach(([name, , , , bytes], i) => { assert.ok(bytes.equals(before[i]?.[4] as Buffer), name); });
    inside.dispose();
    inside.dispose();
    assert.equal(live.size, 0);
  });

  test("a plan without walls has no ceiling and still shows the horizon", () => {
    const model = load({ ...willowPlan, walls: [], openings: [], rooms: [], items: [] }), inside = new Inside(), { renderer } = card();
    inside.show(model);
    settle(inside, renderer);
    assert.equal(part(inside, "ceiling").visible, false);
    assert.equal(part(inside, "backdrop").visible, true);
    inside.dispose(); model.dispose();
  });
});
