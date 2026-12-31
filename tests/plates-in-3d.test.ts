// Switches and sockets in the 3D view: their models, their place on the walls, what a click reaches, and the lamps that switches turn off.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, test } from "node:test";
import { type BufferGeometry, DataUtils, type Mesh, PerspectiveCamera, Raycaster, type ShaderMaterial, type Texture, Vector3, type WebGLRenderer } from "three";
import { banyanPlan } from "../fixtures/banyan.ts";
import { willowPlan } from "../fixtures/willow.ts";
import { suggestPlates, WISHES } from "../packages/layout/sockets.ts";
import { analyze, applyProposal } from "../packages/plan/engine.ts";
import type { Module, Plan, Plate } from "../packages/plan/model.ts";
import { MODULE_KINDS, plateFace, plateSpot } from "../packages/plan/plates.ts";
import { walkable } from "../packages/plan/walk.ts";
import { type BuildingModel, FULL } from "../studio/scene/building.ts";
import { lightsOf } from "../studio/scene/glow.ts";
import { Inside } from "../studio/scene/inside.ts";
import { shapeOf } from "../studio/scene/marks.ts";
import { PLATE_DEPTH, plateModel } from "../studio/scene/models/plates.ts";
import { Pointing } from "../studio/scene/pointing.ts";
import { Switches } from "../studio/scene/switches.ts";
import { Walk } from "../studio/scene/walk.ts";
import { built, load, pair } from "./building.ts";

const wired = (plan: Plan): Plan => { let i = 0; return applyProposal(plan, suggestPlates(plan, WISHES, kind => `${kind}-new-${++i}`), plan.revision); };
const willow = wired(willowPlan), banyan = wired(banyanPlan), HOMES = [["Willow", willow], ["Banyan", banyan]] as const;
const count = (geometry: BufferGeometry) => (geometry.getIndex()?.count ?? 0) / 3;
const platesOf = ({ plates = [] }: Plan) => plates;
const each = <T>(items: readonly T[]) => { const [first] = items; assert.ok(first !== undefined); return first; };
const plate = (id: string, more: Partial<Plate> = {}): Plate => ({ id, host: "mid", side: "positive", offset: 1000, height: 1200, modules: [{ kind: "switch", runs: ["one"] }, { kind: "socket" }], ...more });
const lamp = (id: string, x: number) => ({ id, kind: "ceiling-light" as const, footprint: [x, 1800, 400, 400] as const });
/** Two rooms with a lamp each. Both sides of the wall between them have a switch for the first lamp. */
const rooms = (plates: readonly Plate[]): Plan => ({ ...pair(false, { kind: "passage", offset: 2500, width: 900 }), items: [lamp("one", 1300), lamp("two", 4300)], plates });
const two = rooms([plate("a"), plate("b", { side: "negative", modules: [{ kind: "switch", runs: ["one"] }, { kind: "switch" }] })]);
const using = (plan: Plan, run: (model: BuildingModel) => void) => { const model = load(plan); try { run(model); } finally { model.dispose(); } };
const drawn = (model: BuildingModel) => model.furnishings.meshes.map(({ geometry }) => geometry);
/** What is drawn, triangle by triangle, whatever order the vertices lie in. A short name for each list keeps a failure readable. */
const picture = (model: BuildingModel) => model.furnishings.meshes.map(mesh => {
  const { index, attributes } = mesh.geometry;
  return [mesh.name, ...["position", "normal", "finish"].map(name => {
    const values = attributes[name];
    if (!values || !index) return "";
    return createHash("sha1").update(Float32Array.from({ length: index.count * values.itemSize }, (_, i) => values.array[(index.array[Math.floor(i / values.itemSize)] as number) * values.itemSize + i % values.itemSize] as number)).digest("base64");
  })].join(" ");
});

describe("the model of a plate", () => {
  const uses = MODULE_KINDS.map((kind): Module => ({ kind })), sets: readonly (readonly Module[])[] = [...uses.map(use => [use]), uses.slice(0, 4), [...uses, { kind: "switch" }, { kind: "switch" }]];
  test("lies on its wall, no larger than its front and slim but for a knob", () => {
    for (const modules of sets) for (const on of [true, false]) {
      const { width, height } = plateFace({ modules });
      for (const { geometry } of plateModel(modules, modules.map(() => on))) {
        const { min, max } = geometry.boundingBox ?? assert.fail();
        assert.ok(min.x * 1000 >= -width / 2 - 0.01 && max.x * 1000 <= width / 2 + 0.01 && min.y * 1000 >= -height / 2 - 0.01 && max.y * 1000 <= height / 2 + 0.01);
        assert.ok(min.z >= 0 && max.z * 1000 <= (modules.some(({ kind }) => kind === "fan") ? 20 : PLATE_DEPTH + 0.5), `${modules.map(({ kind }) => kind)} is ${max.z * 1000} deep`);
        assert.ok([...geometry.getAttribute("position").array, ...geometry.getAttribute("normal").array].every(Number.isFinite));
      }
    }
  });
  test("shows its front, with every face the way round that its light has it", () => {
    for (const modules of sets) for (const { geometry } of plateModel(modules, [])) {
      const { index, attributes: { position, normal } } = geometry;
      assert.ok(index && position && normal);
      for (let i = 0; i < index.count; i += 3) {
        const [a, b, c] = [0, 1, 2].map(k => new Vector3().fromBufferAttribute(position, index.getX(i + k))) as [Vector3, Vector3, Vector3], facing = b.sub(a).cross(c.sub(a));
        assert.ok(facing.z > -1e-9, "nothing faces the wall");
        assert.ok(facing.dot(new Vector3().fromBufferAttribute(normal, index.getX(i))) > 0);
      }
    }
  });
  test("a pressed switch tilts and keeps its vertices", () => {
    const [on, off] = [true, false].map(state => plateModel([{ kind: "switch" }], [state])) as [ReturnType<typeof plateModel>, ReturnType<typeof plateModel>];
    /** How far the upper half of the rocker stands out, next to the lower one. */
    const tilt = (parts: typeof on) => {
      const at = each(parts).geometry.getAttribute("position").array;
      let up = 0, down = 0;
      for (let i = 0; i < at.length; i += 3) { const y = at[i + 1] as number, z = at[i + 2] as number; if (y > 0) up = Math.max(up, z); else down = Math.max(down, z); }
      return up - down;
    };
    assert.ok(tilt(on) > 0.002 && tilt(off) < -0.002);
    assert.deepEqual(on.map(({ finish, geometry }) => [finish, geometry.getAttribute("position").count, count(geometry)]), off.map(({ finish, geometry }) => [finish, geometry.getAttribute("position").count, count(geometry)]));
  });
  test("is cheap, and equal plates share one", () => {
    for (const [name, plan] of HOMES) using(plan, model => {
      const { plates } = built(model), size = plates.reduce((sum, { parts }) => sum + parts.reduce((all, { mesh }) => all + count(mesh.geometry), 0), 0);
      assert.equal(plates.length, platesOf(plan).length);
      assert.ok(size / plates.length < 260, `${name} has ${Math.round(size / plates.length)} triangles a plate`);
      const known = new Map<string, unknown>();
      for (const { plate: { modules }, parts } of plates) {
        const key = modules.map(({ kind }) => kind).join(), geometry = parts.map(({ mesh }) => mesh.geometry);
        if (known.has(key)) assert.deepEqual(geometry, known.get(key)); else known.set(key, geometry);
      }
      assert.ok(known.size < plates.length);
    });
  });
});

describe("plates on their walls", () => {
  test("a ray from the room meets each one at its height, and finds the use it aims at", () => {
    for (const [, plan] of HOMES) using(plan, model => {
      for (const plate of platesOf(plan)) {
        const { x, y, nx, ny } = plateSpot(plan, plate);
        for (const { index, x: aside, y: up } of plateFace(plate).cells) {
          // To the right for someone who faces the wall.
          const from = new Vector3((x + nx * 60 + ny * aside) / 1000, (plate.height + up) / 1000, (y + ny * 60 - nx * aside) / 1000);
          // A plate can be behind a television on purpose.
          const [hit] = new Raycaster(from, new Vector3(-nx, 0, -ny)).intersectObjects(built(model).plates.map(({ object }) => object), true);
          assert.ok(hit);
          assert.deepEqual(model.pick(hit), { kind: "plate", id: plate.id, module: index });
        }
      }
    });
  });
  test("are drawn with the furniture, without a shadow, and leave a home without any as it was", () => {
    using(willow, model => using(willowPlan, bare => {
      const visible = (one: BuildingModel) => one.furnishings.meshes.filter(mesh => mesh.visible).map(({ name }) => name);
      assert.deepEqual(visible(model), visible(bare));
      const [solid, flat] = model.furnishings.meshes.map(({ geometry }) => count(geometry)), [bareSolid, bareFlat] = bare.furnishings.meshes.map(({ geometry }) => count(geometry));
      assert.ok((flat as number) > (bareFlat as number));
      assert.equal(model.furnishings.meshes[1]?.castShadow, false);
      // The suggestions bring an air conditioner and such, so only the plates themselves can be told apart.
      assert.equal(solid, count(drawn(model)[0] as BufferGeometry));
      assert.ok((bareSolid as number) > 0);
    }));
    using(two, model => using({ ...two, plates: [] }, bare => assert.deepEqual(drawn(model)[0]?.getIndex()?.array, drawn(bare)[0]?.getIndex()?.array)));
  });
  test("a moved, changed, added or removed one is drawn as if the home was opened with it", () => {
    const steps: [string, Plan][] = [
      ["moved", rooms([plate("a", { offset: 1600 }), each(platesOf(two).slice(1))])], ["higher", rooms([plate("a", { height: 300 })])], ["other side", rooms([plate("a", { side: "negative" })])],
      ["another use", rooms([plate("a", { modules: [{ kind: "power" }] })])], ["added", two], ["none", { ...two, plates: undefined } as unknown as Plan], ["back", two],
    ];
    using(two, model => {
      const building = built(model), furniture = building.items.map(({ object }) => object);
      for (const [name, plan] of steps) {
        assert.equal(model.update(plan), true, name);
        assert.ok(built(model) === building, `${name}: walls and furniture stay`);
        assert.ok(building.items.every(({ object }, i) => object === furniture[i]));
        using(plan, fresh => assert.deepEqual(picture(model), picture(fresh), name));
        assert.equal(building.plates.length, platesOf(plan).length);
        assert.equal(building.group.children.filter(({ userData }) => userData.kind === "plate").length, platesOf(plan).length);
      }
      // What a switch runs does not show on it.
      assert.equal(model.update(rooms(platesOf(two).map(each => ({ ...each, modules: each.modules.map(({ kind }) => ({ kind })) })))), false);
      assert.equal(model.press("a", 0), false);
      assert.deepEqual([...model.switches.off], [], "the switch no longer runs the lamp");
    });
  });
  test("they go with a wall that moves", () => using(two, model => {
    const walls = two.walls.map(wall => wall.id === "mid" ? { ...wall, start: { x: 3300, y: 0 }, end: { x: 3300, y: 4000 } } : wall);
    model.update({ ...two, walls });
    assert.equal(built(model).plates[0]?.object.position.x, plateSpot({ walls }, plate("a")).x / 1000);
  }));
  test("one on a lowered wall goes with it once the wall is lower than its top", () => using(rooms([plate("high", { host: "s", side: "negative" }), plate("low", { host: "s", side: "negative", offset: 2000, height: 300 }), plate("a")]), model => {
    const inside = plateSpot(two, plate("high", { host: "s", side: "negative" }));
    assert.equal(inside.ny, -1, "it looks into the room");
    const hidden = () => ["high", "low", "a"].map(id => built(model).stand(id)?.hidden);
    assert.deepEqual(hidden(), [false, false, false]);
    model.lower([2700, 2700, 500, 2700]);
    assert.deepEqual(hidden(), [true, false, false]);
    model.lower([500, 500, 2700, 500]);
    assert.deepEqual(hidden(), [false, false, false]);
  }));
  test("a selected one has the outline of its own size around it", () => using(two, model => {
    const shape = shapeOf(built(model), "a"), { width, height } = plateFace(plate("a"));
    assert.ok(shape);
    const ups = shape.lines.filter((_, i) => i % 3 === 1), across = shape.lines.filter((_, i) => i % 3 === 2);
    assert.ok(Math.abs(Math.max(...ups) - (1200 + height / 2) / 1000) < 0.01);
    assert.ok(Math.abs(Math.max(...across) - Math.min(...across) - width / 1000) < 0.02);
  }));
});

describe("a pointer on a plate", () => {
  /** Someone two metres in front of the first plate, with a picture of 800 by 600. */
  const look = (model: BuildingModel, plan = two) => {
    const { x, y, nx, ny } = plateSpot(plan, each(platesOf(plan))), camera = new PerspectiveCamera(50, 800 / 600, 0.05, 50);
    camera.position.set(x / 1000 + nx * 2, 1.2, y / 1000 + ny * 2);
    camera.lookAt(x / 1000, 1.2, y / 1000);
    camera.updateMatrixWorld();
    const pointing = new Pointing({ getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }) as DOMRect }, camera, model), half = plateFace(each(platesOf(plan))).width / 2000 / 2 / Math.tan(25 * Math.PI / 180) * 300;
    return { pointing, edge: 400 + half, left: 400 - half };
  };
  test("reaches it from a few pixels beside it, and from no further", () => using(two, model => {
    const { pointing, edge, left } = look(model), at = (x: number, touch = false) => pointing.meet(x, 300, touch)?.plate?.piece;
    assert.deepEqual(at(400 - 12), { kind: "plate", id: "a", module: 0 });
    assert.deepEqual(at(left - 3), { kind: "plate", id: "a", module: 0 });
    assert.deepEqual(at(edge + 3), { kind: "plate", id: "a", module: 1 });
    assert.equal(at(edge + 6), undefined);
    assert.deepEqual(at(edge + 6, true), { kind: "plate", id: "a", module: 1 }, "a finger is wider");
    assert.equal(at(edge + 14, true), undefined);
    assert.equal(pointing.meet(edge + 3, 300, false)?.piece?.kind, "wall", "what is really there is told as well");
  }));
  test("takes nothing from furniture beside it, and sees none behind something", () => {
    // Its side is one millimetre beside the plate.
    const { width } = plateFace(plate("a")), beside: Plan = { ...two, items: [...two.items, { id: "tall", kind: "wardrobe", footprint: [3050, 1000 + width / 2 + 1, 600, 900] }] };
    using(beside, model => {
      const { pointing, edge, left } = look(model), right = pointing.meet(edge + 4, 300, false), other = pointing.meet(left - 4, 300, false);
      assert.deepEqual([right, other].map(met => met?.piece?.id === "tall" ? met.plate?.piece.id ?? "own" : "wall").sort(), ["own", "wall"]);
    });
    const before: Plan = { ...two, items: [...two.items, { id: "tall", kind: "wardrobe", footprint: [3060, 500, 600, 1000] }] };
    using(before, model => assert.equal(look(model).pointing.meet(400, 300, false)?.plate?.piece.id, undefined));
    // Bare wall under the pointer, and the plate within its reach but behind a narrow thing.
    const narrow: Plan = { ...two, items: [...two.items, { id: "tall", kind: "wardrobe", footprint: [3050, 955, 600, 90] }] };
    using(narrow, model => { const met = look(model).pointing.meet(422.5, 300, false); assert.deepEqual([met?.piece?.kind, met?.plate?.piece.id], ["wall", undefined]); });
  });
});

describe("switches", () => {
  test("everything is on at first, and either of two switches flips their lamp", () => {
    const switches = new Switches();
    assert.deepEqual([switches.isOn(two, "a", 0), switches.isOn(two, "b", 0)], [true, true]);
    assert.equal(switches.press(two, "a", 0), false);
    assert.deepEqual([...switches.off], ["one"]);
    assert.deepEqual([switches.position({ id: "a" }, 0), switches.position({ id: "b" }, 0)], [false, true], "each rocker shows its own position");
    assert.equal(switches.isOn(two, "b", 0), false);
    assert.equal(switches.press(two, "b", 0), true);
    assert.deepEqual([...switches.off], []);
    assert.deepEqual([switches.position({ id: "a" }, 0), switches.position({ id: "b" }, 0)], [false, false]);
  });
  test("one that runs nothing to see only moves itself, and sockets do not answer", () => {
    const switches = new Switches(), heated: Plan = { ...two, items: [...two.items, { id: "heater", kind: "water-heater", footprint: [100, 100, 450, 450] }], plates: [plate("h", { modules: [{ kind: "switch", runs: ["heater"] }, { kind: "socket" }] })] };
    assert.equal(switches.press(two, "b", 1), false);
    assert.equal(switches.press(heated, "h", 0), false);
    assert.deepEqual([...switches.off], []);
    assert.equal(switches.isOn(heated, "h", 0), false);
    assert.equal(switches.press(heated, "h", 0), true);
    assert.deepEqual([...switches.off], []);
    for (const [id, i] of [["a", 1], ["a", 9], ["gone", 0]] as const) assert.deepEqual([switches.press(two, id, i), switches.isOn(two, id, i)], [undefined, undefined]);
  });
  test("several lamps go together, and a fan control turns its fan", () => {
    const switches = new Switches(), many: Plan = { ...two, items: [...two.items, { id: "fan", kind: "ceiling-fan", footprint: [1000, 1000, 1200, 1200] }], plates: [plate("all", { modules: [{ kind: "switch", runs: ["one", "two"] }, { kind: "fan", runs: ["fan"] }] }), plate("b", { offset: 1500 })] };
    switches.press(many, "b", 0);
    assert.equal(switches.isOn(many, "all", 0), true, "one of them is still on");
    assert.equal(switches.press(many, "all", 0), false);
    assert.deepEqual([...switches.off].sort(), ["one", "two"]);
    assert.equal(switches.press(many, "all", 0), true);
    assert.equal(switches.press(many, "all", 1), false);
    assert.deepEqual([...switches.off], ["fan"]);
  });
  test("outlast edits, also of what they are about", () => using(two, model => {
    model.press("a", 0);
    const shade = () => built(model).items.find(({ item }) => item.id === "one")?.parts.find(({ part }) => part === "shade")?.mesh.material.name;
    assert.equal(shade(), "unlit");
    model.update({ ...two, items: two.items.map(item => item.id === "one" ? { ...item, footprint: [1200, 1700, 400, 400] as const } : item) });
    assert.equal(shade(), "unlit", "a moved lamp stays off");
    // The lamp goes, then its plate.
    const [, other] = two.items, bare: Plan = { ...two, items: other ? [other] : [], plates: [plate("a", { modules: [{ kind: "switch" }] })] };
    model.update(bare);
    assert.equal(model.isOn("a", 0), false, "the switch stays where it was");
    model.update({ ...bare, plates: [] });
    assert.equal(model.press("a", 0), undefined);
    model.update(two);
    assert.deepEqual([shade(), model.isOn("b", 0)], ["unlit", false], "as it was after an undo");
    assert.equal(model.press("b", 0), true);
    assert.equal(shade(), "shade");
  }));
  test("draw a pressed rocker in place, as a home opened that way would", () => using(two, model => {
    const before = drawn(model);
    model.press("a", 0);
    assert.ok(drawn(model).every((geometry, i) => geometry === before[i]), "nothing is laid out again");
    // Here the plates come back to switches that were pressed already.
    using(two, fresh => {
      fresh.press("a", 0);
      fresh.update({ ...two, plates: [] });
      fresh.update(two);
      assert.deepEqual(picture(model), picture(fresh));
    });
    const pressed = picture(model);
    model.press("a", 0);
    assert.notDeepEqual(picture(model), pressed);
    using(two, fresh => assert.deepEqual(picture(model), picture(fresh)));
  }));
});

describe("a walk", () => {
  /** Someone in the second room who looks at the first plate, with a window that draws at once. */
  const enter = (model: BuildingModel) => {
    const heard: string[] = [], frames: (() => void)[] = [], pass = () => { for (const work of frames.splice(0)) work(); };
    const win = Object.assign(new EventTarget(), { Element: class {}, performance: { now: () => 0 }, requestAnimationFrame: (work: () => void) => frames.push(work), cancelAnimationFrame() {} });
    const canvas = Object.assign(new EventTarget(), {
      ownerDocument: Object.assign(new EventTarget(), { defaultView: win }), style: { cursor: "" }, clientHeight: 600, classList: { add() {}, remove() {}, toggle() {} },
      getAttribute: () => null, setAttribute() {}, setPointerCapture() {}, matches: () => false, getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
    });
    const camera = new PerspectiveCamera(50, 800 / 600), walk: Walk = new Walk(canvas as unknown as HTMLCanvasElement, camera, model, {
      draw() {}, request() {}, reach: () => 100, still: () => false, mark: at => { heard.push(at ? "floor" : "no floor"); },
      press: (plate, module) => { const on = model.press(plate, module); if (on !== undefined) walk.switched(plate, module, on); },
    });
    const { x, y } = plateSpot(two, plate("a"));
    walk.start(walkable(two, analyze(two)), { at: { x: x + 1500, y }, towards: { x, y } }, 0, {
      room() {}, way: end => { heard.push(`way ${end}`); }, stands() {}, aims() {}, points: at => { heard.push(at ? `${at.plate} ${at.module} ${at.on}` : "nothing"); }, switched: (id, module, on) => { heard.push(`pressed ${id} ${module} ${on}`); },
    });
    const send = (type: string, spot: Vector3, pointerType: string) => {
      camera.updateMatrixWorld();
      const at = spot.clone().project(camera);
      canvas.dispatchEvent(Object.assign(new Event(type), { pointerId: 1, isPrimary: true, button: 0, pointerType, clientX: (at.x + 1) * 400, clientY: (1 - at.y) * 300 }));
      pass();
      return heard.splice(0);
    };
    /** The middle of a use of the plate. */
    const use = (index: number) => { const { x: aside = 0 } = plateFace(plate("a")).cells[index] ?? {}; return new Vector3(x / 1000, 1.2, (y - aside) / 1000); };
    return { canvas, use, at: new Vector3(x / 1000, 1.2, y / 1000), move: (spot: Vector3) => send("pointermove", spot, "mouse"), click: (spot: Vector3, type = "mouse") => [...send("pointerdown", spot, type), ...send("pointerup", spot, type)], leave: () => send("pointerleave", new Vector3(), "mouse"), idle: () => !frames.length };
  };
  test("names a switch under the mouse, and a click presses it instead of walking", () => using(two, model => {
    model.enter(true);
    const { canvas, use, move, click, leave, idle } = enter(model);
    assert.deepEqual(move(use(0)), ["a 0 true", "no floor"]);
    assert.equal(canvas.style.cursor, "pointer");
    const pressed = click(use(0));
    assert.ok(pressed.includes("pressed a 0 false") && pressed.includes("a 0 false"), pressed.join());
    assert.equal(canvas.style.cursor, "pointer", "the pointer still rests on it");
    assert.ok(leave().includes("nothing"));
    assert.equal(canvas.style.cursor, "grab");
    assert.ok(click(use(0), "touch").includes("pressed a 0 true"));
    assert.ok(idle(), "nobody walks");
  }));
  test("a click on a socket does nothing, and one on the wall beside it still walks", () => using(two, model => {
    model.enter(true);
    const { use, at, click, move, idle } = enter(model);
    assert.ok(!move(use(1)).includes("a 1 true"));
    assert.deepEqual(click(use(1)).filter(what => /way|pressed/.test(what)), []);
    assert.ok(idle());
    assert.deepEqual(click(at.clone().setY(1.8)).filter(what => /way|pressed/.test(what)).length, 1);
    assert.ok(!idle(), "someone walks");
  }));
});

describe("the light of switched lamps", () => {
  const card = { getRenderTarget: () => null, setRenderTarget() {}, render() {} } as unknown as WebGLRenderer;
  const light = (inside: Inside) => {
    const { material } = (inside.group.children as Mesh<BufferGeometry, ShaderMaterial>[]).find(({ name }) => name === "backdrop") ?? assert.fail(), { value } = material.uniforms.uLight ?? assert.fail();
    return Array.from((value as Texture<{ data: Uint16Array }>).image.data, DataUtils.fromHalfFloat);
  }, sum = (values: readonly number[]) => values.reduce((all, value) => all + value, 0);
  const walk = (plan: Plan, run: (model: BuildingModel, inside: Inside) => void) => using(plan, model => {
    const inside = new Inside();
    model.enter(true);
    model.lower(FULL);
    inside.evening = true;
    inside.show(model);
    while (inside.prepare(card));
    try { run(model, inside); } finally { inside.dispose(); }
  });
  test("a lamp that is off gives none", () => using(two, model => {
    const { items } = built(model), all = lightsOf(items);
    assert.equal(all.length, 2);
    assert.deepEqual(lightsOf(items, new Set(["one"])), all.slice(1));
    assert.deepEqual(lightsOf(items, new Set(["gone"])), all);
  }));
  test("comes in one step, darkens the room and goes back to exactly what it was", () => walk(two, (model, inside) => {
    const before = light(inside);
    model.press("a", 0);
    inside.relight(model);
    const dark = light(inside);
    assert.equal(inside.prepare(card), false, "nothing is left for a later picture");
    assert.deepEqual(light(inside), dark);
    assert.ok(sum(dark) < sum(before) * 0.8 && Math.min(...dark) >= 0);
    // An edit of the plan does not turn it on again, and neither does coming back in the evening.
    inside.show(model);
    while (inside.prepare(card));
    assert.deepEqual(light(inside), dark);
    inside.leave();
    inside.show(model);
    while (inside.prepare(card));
    assert.deepEqual(light(inside), dark);
    model.press("b", 0);
    inside.relight(model);
    assert.deepEqual(light(inside), before);
  }));
  test("fewer lamps never make a home brighter", () => walk(willow, (model, inside) => {
    let before = sum(light(inside));
    const lamps = platesOf(willow).flatMap(({ id, modules }) => modules.flatMap(({ kind, runs }, i) => kind === "switch" && runs ? [[id, i] as const] : []));
    assert.ok(lamps.length > 5);
    for (const [id, i] of lamps) {
      if (!model.isOn(id, i)) continue;
      model.press(id, i);
      inside.relight(model);
      const now = sum(light(inside));
      assert.ok(now <= before * 1.001, `${id} ${i}: ${before} to ${now}`);
      before = now;
    }
  }));
  test("by day only the lamp looks different", () => walk(two, (model, inside) => {
    inside.evening = false;
    inside.show(model);
    while (inside.prepare(card));
    const before = light(inside);
    model.press("a", 0);
    inside.relight(model);
    assert.equal(inside.prepare(card), false);
    assert.deepEqual(light(inside), before);
    assert.equal(built(model).items[0]?.parts.some(({ mesh }) => mesh.material.name === "unlit"), true);
  }));
});
