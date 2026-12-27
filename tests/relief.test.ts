import assert from "node:assert/strict";
import { test } from "node:test";
import type { BufferGeometry, Material, Mesh } from "three";
import { willowPlan } from "../fixtures/willow.ts";
import { analyze } from "../packages/plan/engine.ts";
import type { Item } from "../packages/plan/model.ts";
import { BuildingModel } from "../studio/scene/building.ts";
import { createSurfaces, FEEL, PALETTE } from "../studio/scene/finishes.ts";
import { NAMES } from "../studio/scene/furnishings.ts";
import { feelUniforms, RELIEF_OPEN, RELIEF_SIZE, reliefTexture, RELIEFS } from "../studio/scene/relief.ts";
import { boardsRelief, boardsTexture, tileRelief, wallTileRelief } from "../studio/scene/textures.ts";

const bytes = ({ image }: { readonly image: unknown }) => (image as { readonly data: Uint8Array }).data;
const LAYER = RELIEF_SIZE * RELIEF_SIZE * 4;

test("a pattern changes nothing until it is drawn, and then neither tilts nor darkens a surface as a whole", () => {
  const { texture, jobs } = reliefTexture(), data = bytes(texture);
  assert.equal(jobs.length, RELIEFS.length);
  assert.ok(data.every((value, i) => value === (i % 4 === 3 ? 255 : 128)));
  for (const job of jobs) job();
  RELIEFS.forEach((name, layer) => {
    const sum = [0, 0, 0, 0];
    let shaped = 0;
    for (let i = layer * LAYER; i < (layer + 1) * LAYER; i += 4) {
      for (let k = 0; k < 4; k++) sum[k] = (sum[k] as number) + (data[i + k] as number);
      if (data[i] !== 128 || data[i + 1] !== 128) shaped++;
    }
    const [across, along, , open] = sum.map(value => value / LAYER * 4) as [number, number, number, number];
    // The slopes of something that repeats add up to nothing. A tenth of a step is what rounding leaves.
    assert.ok(Math.abs(across - 128) < 0.1 && Math.abs(along - 128) < 0.1, `${name} leans by ${across - 128}, ${along - 128}`);
    assert.ok(Math.abs(open / 255 - RELIEF_OPEN[name]) < 0.004, `${name} leaves ${open / 255} of the light`);
    assert.ok(shaped > LAYER / 4 / 20, `${name} has a shape`);
  });
  texture.dispose();
});

test("the same patterns are drawn every time", () => {
  const [one, other] = [reliefTexture(), reliefTexture()];
  for (const { jobs } of [one, other]) for (const job of jobs) job();
  assert.deepEqual(Buffer.from(bytes(one.texture)).compare(Buffer.from(bytes(other.texture))), 0);
});

test("joints are where the colours have them", () => {
  const { texture, jobs } = boardsRelief(), colours = bytes(boardsTexture()), size = 1024, bright = (i: number) => (colours[i * 4] as number) + (colours[i * 4 + 1] as number);
  for (const job of jobs) job();
  const shape = bytes(texture);
  let joints = 0;
  for (let i = 0; i < size * size; i++) if (shape[i * 4 + 3] !== 255) { joints++; assert.ok(bright(i) < 330, `a dark line at ${i % size}, ${Math.floor(i / size)}`); }
  assert.ok(joints >= 16 * size, String(joints));
  for (const relief of [tileRelief(), wallTileRelief()]) {
    for (const job of relief.jobs) job();
    // A joint is rough and a glaze is not.
    const rough = bytes(relief.texture).filter((_, i) => i % 4 === 2), grout = rough.filter(value => value > 200).length / rough.length;
    assert.ok(grout > 0.02 && grout < 0.12, String(grout));
  }
});

test("each kind of surface gets its patterns after the first picture, one at a time", () => {
  const { surfaces, made, refine, relief } = createSurfaces(), texels = bytes(relief), touched = () => RELIEFS.filter((_, i) => texels.subarray(i * LAYER, (i + 1) * LAYER).some((value, k) => k % 4 < 2 && value !== 128)).length;
  assert.equal(touched(), 0);
  refine();
  assert.equal(touched(), 1);
  let rounds = 1;
  while (refine()) assert.ok(++rounds < 30);
  assert.equal(touched(), RELIEFS.length);
  assert.equal(refine(), false);
  // A floor that a room gets later brings its own joints.
  void surfaces["walnut-boards"];
  assert.equal(refine(), true, "the joints need a picture, although no pattern is left after them");
  assert.equal(refine(), false);
  const own = surfaces["dark-tile"].userData.relief.uOwn.value;
  assert.ok(bytes(own).every(value => value === 128 || value === 255));
  assert.equal(refine(), true);
  assert.ok(bytes(own).some(value => value !== 128 && value !== 255));
  for (const material of made) material.dispose();
});

test("sage and clay are cloth on a chair and paint or pottery on a nightstand, and rugs have a pile", () => {
  const model = new BuildingModel(), item = (kind: string, id: string, more: Partial<Item> = {}): Item => ({ id, kind, label: id, footprint: [500 + 1500 * ["chair", "table", "rug"].indexOf(id), 500, 900, 700], ...more }) as Item;
  const plan = { ...willowPlan, items: [item("armchair", "chair", { fabric: "sage" }), item("nightstand", "table"), item("rug", "rug", { fabric: "sage" })] };
  model.update(plan, analyze(plan));
  const uses = (id: string) => {
    let vertex = 0;
    const found = new Map<string, number>();
    for (const { object, parts } of model.building?.items ?? []) for (const { mesh } of parts as readonly { readonly mesh: Mesh<BufferGeometry, Material> }[]) {
      const finish = (model.furnishings.meshes[0] as Mesh).geometry.getAttribute("finish").getX(vertex);
      if (object.userData.id === id) { assert.equal(NAMES[Math.trunc(finish)], mesh.material.name); found.set(mesh.material.name, finish % 1); }
      vertex += mesh.geometry.getAttribute("position").count;
    }
    return found;
  };
  assert.equal(uses("chair").get("sage"), 0.5);
  assert.equal(uses("chair").get("walnut") ?? 0, 0);
  for (const use of uses("rug").values()) assert.equal(use, 0.25);
  const table = uses("table");
  assert.ok(table.has("clay") || table.has("sage"));
  for (const use of table.values()) assert.equal(use, 0);
  model.dispose();
});

test("every finish has a feel, and what is laid flat does not run around corners", () => {
  for (const name of Object.keys(PALETTE) as (keyof typeof PALETTE)[]) {
    const [{ x, y, w }, { z }] = feelUniforms(FEEL[name]);
    assert.ok(Number.isInteger(x) && x >= 0 && x < RELIEFS.length && y >= 0 && w > 0.8, name);
    assert.equal(z, FEEL[name].laid ? 1 : 0);
  }
  for (const cloth of ["linen", "charcoal", "blue", "sheet"] as const) assert.ok(FEEL[cloth].laid);
});
