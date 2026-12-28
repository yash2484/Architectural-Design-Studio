// The evening in a walk: lamps light the rooms they are in, reach through openings and never leave a room in the dark.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { type Mesh, type ShaderMaterial, type Texture, Vector3, Vector4, type WebGLRenderer } from "three";
import { banyanPlan } from "../fixtures/banyan.ts";
import { willowPlan } from "../fixtures/willow.ts";
import type { Item, Plan, Point } from "../packages/plan/model.ts";
import { FULL, HEIGHTS_MM } from "../studio/scene/building.ts";
import { glowing, GLOWS, lampsSeen, lightsOf } from "../studio/scene/glow.ts";
import { Inside, LOW_SUN } from "../studio/scene/inside.ts";
import { LAMPS, type Lit, type RoomLight, RoomLights } from "../studio/scene/roomlight.ts";
import { enclosures } from "../studio/scene/roommap.ts";
import { load } from "./building.ts";

const HIGH = HEIGHTS_MM.wall / 1000, BULB: Omit<Lit, "x" | "z"> = { y: 1.4, power: 0.7, spread: [1, 0.5, 0.8], radius: 0.15 };
const mean = ({ values }: RoomLight) => values.reduce((sum, value) => sum + value, 0) / values.length * 2;
const wall = (id: string, [ax, ay, bx, by]: readonly [number, number, number, number]) => ({ id, start: { x: ax, y: ay } as Point, end: { x: bx, y: by } as Point, thickness: 200 });
/** Two rooms side by side with an opening between them, 4 by 4 m each. */
const pair: Plan = {
  revision: 0, level: { id: "l", elevation: 0 }, rooms: [], items: [],
  walls: [wall("n", [0, 0, 8000, 0]), wall("e", [8000, 0, 8000, 4000]), wall("s", [8000, 4000, 0, 4000]), wall("w", [0, 4000, 0, 0]), wall("m", [4000, 0, 4000, 4000])],
  openings: [{ id: "o", host: "m", kind: "passage", offset: 1500, width: 1200 }, { id: "v", host: "w", kind: "window", offset: 1200, width: 1600 }],
};
function evening(plan: Plan, lamps: readonly Lit[]) {
  const model = load(plan);
  assert.ok(model.shown);
  const rooms = enclosures(plan, model.shown.view), lights = new RoomLights(), inside = (x: number, z: number) => rooms.findIndex(({ outline }) => { const xs = outline.map(p => p.x / 1000), zs = outline.map(p => p.y / 1000); return x > Math.min(...xs) && x < Math.max(...xs) && z > Math.min(...zs) && z < Math.max(...zs); });
  lights.plan(rooms, HIGH, LOW_SUN, rooms.map((_, i) => lamps.filter(({ x, z }) => inside(x, z) === i)));
  assert.equal(lights.work(), true);
  model.dispose();
  return { rooms, lights: lights.rooms, inside };
}

describe("the light of lamps", () => {
  test("a room without a lamp gets a soft light of its own, so it is never dark", () => {
    const { lights } = evening(pair, []);
    for (const light of lights) { assert.ok(mean(light) > 0.25 && mean(light) < 0.8, `${mean(light)}`); assert.deepEqual(light.lamps, []); }
  });

  test("a lamp lights its own room, and what comes through the opening is less", () => {
    const lamp = { ...BULB, x: 2, z: 2 }, { lights, inside, rooms } = evening(pair, [lamp]), own = inside(2, 2), next = inside(6, 2);
    assert.equal(lights[own]?.lamps?.length, 1);
    assert.equal(lights[next]?.lamps?.length, 0);
    const seen = lampsSeen(rooms, lights);
    assert.deepEqual(seen[own]?.map(({ gap }) => gap), [undefined]);
    assert.equal(seen[next]?.length, 1);
    assert.equal(seen[next]?.[0]?.gap?.beyond, own);
  });

  test("a lamp that would hardly show in the next room does not count there", () => {
    const { lights, rooms, inside } = evening(pair, [{ ...BULB, x: 2, z: 2 }, { ...BULB, power: 0.004, x: 0.3, z: 0.3 }]), own = inside(2, 2);
    assert.equal(lampsSeen(rooms, lights)[own]?.length, 2);
    assert.deepEqual(lampsSeen(rooms, lights)[inside(6, 2)]?.map(({ lamp }) => lamp.x), [2]);
  });

  test("the eye gets used to a weak lamp and to a strong one, but not all the way", () => {
    const seen = [0.2, 0.8, 3.2].map(power => { const { lights, inside } = evening(pair, [{ ...BULB, power, x: 2, z: 2 }]), light = lights[inside(2, 2)] as RoomLight; return { gain: (light.lamps?.[0]?.power ?? 0) / power, bright: light.lamps?.[0]?.power ?? 0 }; });
    assert.ok(seen.every(({ gain }, i) => !i || gain < (seen[i - 1]?.gain ?? 0)), JSON.stringify(seen));
    assert.ok(seen.every(({ bright }, i) => !i || bright > (seen[i - 1]?.bright ?? 0)), JSON.stringify(seen));
  });

  test("of many lamps in one room the strongest are drawn", () => {
    const { lights, inside, rooms } = evening(pair, Array.from({ length: LAMPS + 4 }, (_, i) => ({ ...BULB, power: 0.1 + i * 0.05, x: 1 + i * 0.2, z: 2 }))), light = lights[inside(2, 2)] as RoomLight;
    assert.equal(light.lamps?.length, LAMPS);
    assert.ok(Math.min(...(light.lamps ?? []).map(({ x }) => x)) > 1.7, "the weak ones are left out");
    assert.ok(lampsSeen(rooms, lights).every(seen => seen.length <= LAMPS));
  });

  for (const [name, plan] of [["Willow", willowPlan], ["Banyan", banyanPlan]] as const) test(`every room of ${name} is readable in the evening`, () => {
    const model = load(plan), lamps = lightsOf(model.building?.items ?? []);
    model.dispose();
    assert.ok(lamps.length > 1);
    for (const [i, light] of evening(plan, lamps).lights.entries()) {
      assert.ok(light.values.every(value => Number.isFinite(value) && value >= 0));
      assert.ok(mean(light) > 0.08 && mean(light) < 1.2, `room ${i} mean ${mean(light)}`);
    }
  });
});

describe("where lamps are", () => {
  const item = (kind: Item["kind"], rotation: Item["rotation"]) => ({ id: "i", kind, footprint: [0, 0, 500, 400], rotation }) as Item;
  test("a lamp follows the turn of the object it stands on", () => {
    const at = (degrees: 0 | 180) => lightsOf([{ item: item("nightstand", degrees), object: { position: { x: 3, y: 0, z: 2 }, rotation: { y: -degrees * Math.PI / 180 } } }])[0] as Lit;
    const [ahead, back] = [at(0), at(180)];
    assert.ok(Math.abs(ahead.x - 3) > 0.01);
    assert.ok(Math.abs(ahead.x + back.x - 6) < 1e-9 && Math.abs(ahead.z + back.z - 4) < 1e-9);
    assert.equal(ahead.y, back.y);
  });

  test("the glow is drawn around the lamps nearest to the visitor", () => {
    const { lights } = evening(pair, Array.from({ length: 6 }, (_, i) => [{ ...BULB, x: 0.5 + i * 0.5, z: 1 }, { ...BULB, x: 4.6 + i * 0.5, z: 1 }]).flat()), into = Array.from({ length: 2 * GLOWS }, () => new Vector4());
    assert.equal(glowing(lights, 0, new Vector3(7.5, 1.6, 1), into), GLOWS);
    const near = into.filter((_, i) => i % 2 === 0).map(({ x }) => x);
    assert.ok(Math.abs((near[0] as number) - 7.1) < 0.45 && Math.min(...near) > 2, `${near}`);
  });
});

describe("day and evening", () => {
  const card = () => { const drawn: number[] = []; return { drawn, renderer: { getRenderTarget: () => null, setRenderTarget() {}, render: () => { drawn.push(1); } } as unknown as WebGLRenderer }; };
  const looks = (inside: Inside) => (inside.group.children as Mesh<never, ShaderMaterial>[]).filter(({ visible, name }) => visible && !["contact", "rug-shade"].includes(name)).map(({ material }) => material);
  const light = (inside: Inside) => { const found = looks(inside).find(({ name }) => name === "backdrop")?.uniforms.uLight?.value as Texture<{ data: Uint16Array }> | undefined; assert.ok(found); return found.image.data; };

  test("each has its own light and looks, and the day comes back as it was", () => {
    const model = load(willowPlan), inside = new Inside(), { renderer, drawn } = card();
    model.lower(FULL);
    inside.show(model);
    while (inside.prepare(renderer));
    const day = looks(inside), before = light(inside).slice(), shadows = drawn.length;
    assert.ok(day.every(({ defines }) => !("EVENING" in (defines ?? {}))));
    inside.evening = true;
    inside.show(model);
    assert.equal(inside.prepare(renderer), false, "the first picture of the evening is complete");
    assert.ok(looks(inside).every(({ defines }) => "EVENING" in (defines ?? {})));
    assert.notDeepEqual(light(inside), before);
    assert.equal(drawn.length, shadows, "the sun is down");
    inside.evening = false;
    inside.show(model);
    while (inside.prepare(renderer));
    assert.deepEqual(looks(inside), day);
    assert.deepEqual(light(inside), before);
    inside.dispose();
    model.dispose();
  });

  test("getting the other one ready changes nothing that is seen", () => {
    const model = load(willowPlan), inside = new Inside(), { renderer } = card();
    model.lower(FULL);
    inside.show(model);
    while (inside.prepare(renderer));
    const before = looks(inside);
    let ready: ShaderMaterial[] = [];
    inside.ahead(model, true, () => { ready = looks(inside); });
    assert.ok(ready.length === before.length && ready.every((look, i) => look !== before[i]));
    assert.deepEqual(looks(inside), before);
    inside.evening = true;
    inside.show(model);
    assert.deepEqual(looks(inside), ready, "what was made ready is what gets used");
    inside.dispose();
    model.dispose();
  });
});
