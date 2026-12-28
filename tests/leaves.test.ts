// Leaves are thin cards that a texture cuts out. What is cut away must stay away in every size, shadow and colour.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { type BufferGeometry, type DataTexture, DoubleSide, type Mesh, type MeshBasicMaterial, type MeshStandardMaterial, Raycaster, Vector3, type WebGLRenderer } from "three";
import { banyanPlan } from "../fixtures/banyan.ts";
import { willowPlan } from "../fixtures/willow.ts";
import { applyEdit } from "../packages/plan/engine.ts";
import type { Plan } from "../packages/plan/model.ts";
import { FULL } from "../studio/scene/building.ts";
import { PALETTE } from "../studio/scene/finishes.ts";
import { Inside } from "../studio/scene/inside.ts";
import { cardOf, LEAVES, leafTexture } from "../studio/scene/leaves.ts";
import { furnitureModel } from "../studio/scene/models/index.ts";
import { built, load } from "./building.ts";

type Model = ReturnType<typeof load>;
interface Level { readonly data: Uint8Array; readonly width: number; readonly height: number }
const texture = leafTexture(), levels = texture.mipmaps as unknown as Level[], base = levels[0] as Level;
const alpha = ({ data, width }: Level, x: number, y: number) => data[(y * width + x) * 4 + 3] as number;
/** How much of its place in the texture a leaf covers. */
const share = (level: Level, { x, y, w, h }: { x: number; y: number; w: number; h: number }) => {
  const small = base.width / level.width, [wide, high] = [w / small, h / small];
  let count = 0;
  for (let row = 0; row < high; row++) for (let column = 0; column < wide; column++) if (alpha(level, x / small + column, y / small + row) > 127) count++;
  return count / wide / high;
};
const leavesOf = (kind: "plant" | "console", w: number, d: number) => { const found = furnitureModel(kind, w, d).find(({ finish }) => finish === "leaf"); assert.ok(found); return found.geometry; };
const drawn = (model: Model) => { const found = model.furnishings.meshes.filter(({ name }) => name === "leaves"); assert.equal(found.length, 1); return found[0] as Mesh<BufferGeometry, MeshStandardMaterial>; };
const count = (geometry: BufferGeometry) => (geometry.getIndex()?.count ?? 0) / 3;
const SIZES = [[300, 300], [460, 460], [600, 600], [720, 720], [900, 400], [6000, 1000]] as const;

describe("the texture of leaves", () => {
  test("shows as much of each leaf from far away as from near by", () => {
    assert.equal(base.width, 512);
    assert.ok(levels.length >= 6);
    for (const [name, place] of Object.entries(LEAVES)) for (const [i, level] of levels.entries()) {
      const near = share(base, place), far = share(level, place);
      assert.ok(near > 0.25 && near < 0.75, `${name} covers ${near}`);
      // In the smallest levels one texel is a large step.
      assert.ok(Math.abs(far - near) < 0.02 + 0.5 * (4 ** i) / place.w / place.h, `${name} covers ${far} at level ${i} and ${near} at the first`);
    }
  });

  test("cuts slits and holes into the big leaf only", () => {
    // How often a row changes between leaf and gap.
    const edges = ({ x, y, w, h }: (typeof LEAVES)["split" | "young"]) => {
      let most = 0;
      for (let row = y; row < y + h; row++) {
        let changes = 0;
        for (let column = x + 1; column < x + w; column++) if (alpha(base, column, row) > 127 !== alpha(base, column - 1, row) > 127) changes++;
        most = Math.max(most, changes);
      }
      return most;
    };
    assert.ok(edges(LEAVES.split) >= 6);
    // The heart has one notch, where its stalk is.
    assert.ok(edges(LEAVES.young) <= 4);
  });

  test("never lets a leaf touch the edge of its place, where a neighbour begins", () => {
    for (const { x, y, w, h } of Object.values(LEAVES)) for (let i = 0; i < h; i++) assert.ok(alpha(base, x, y + i) === 0 && alpha(base, x + w - 1, y + i) === 0);
  });

  test("fits on its cards without losing a tip", () => {
    for (const [leaf, rows] of [["split", [0, 0.17, 0.4, 0.62, 0.82, 1]], ["pointed", [0, 0.2, 0.45, 0.7, 1]]] as const) {
      const { x, y, w, h } = LEAVES[leaf], reach = cardOf(leaf, rows);
      for (let row = 0; row < h; row++) for (let column = 0; column < w; column++) if (alpha(base, x + column, y + row) > 127) {
        const along = Math.min(1, Math.max(0, (row + 0.5 - 4) / (h - 8))), i = Math.max(1, rows.findIndex(at => at >= along)), t = (along - (rows[i - 1] as number)) / ((rows[i] as number) - (rows[i - 1] as number));
        const wide = (reach[i - 1] as number) * (1 - t) + (reach[i] as number) * t;
        assert.ok(Math.abs(column + 0.5 - w / 2) / (h - 8) < wide, `${leaf} at ${column}, ${row}`);
      }
    }
  });

  test("is the same every time", () => assert.deepEqual((leafTexture() as DataTexture).mipmaps, texture.mipmaps));
});

describe("plants", () => {
  test("have few triangles, and the same ones every time", () => {
    for (const [w, d] of SIZES) {
      const parts = furnitureModel("plant", w, d), all = parts.reduce((sum, { geometry }) => sum + count(geometry), 0);
      assert.ok(all <= 900, `${w}x${d}: ${all} triangles`);
      const [one, other] = [leavesOf("plant", w, d), leavesOf("plant", w, d)];
      for (const name of ["position", "normal", "uv"]) assert.deepEqual(one.getAttribute(name).array, other.getAttribute(name).array);
    }
    const table = furnitureModel("console", 1100, 330), small = count(leavesOf("console", 1100, 330)) + count(table.find(({ finish }) => finish === "soil")?.geometry as BufferGeometry);
    // The clay is the pot and the dish on the other side, so the pot has less than all of it.
    assert.ok(small <= 200, `${small} triangles without the pot`);
  });

  test("fill their footprint and stay rooted in the earth", () => {
    for (const [w, d] of SIZES) {
      const { min, max } = leavesOf("plant", w, d).boundingBox ?? assert.fail(), size = max.clone().sub(min), earth = furnitureModel("plant", w, d).find(({ finish }) => finish === "soil")?.geometry.boundingBox;
      assert.ok(Math.abs(size.x * 1000 - w) < 5 && Math.abs(size.z * 1000 - d) < 5, `${w}x${d}: ${size.toArray()}`);
      assert.ok(earth && min.y < earth.max.y && min.y > earth.min.y - 0.1);
    }
  });

  test("have cards that leave little empty space around a leaf", () => {
    for (const [geometry, least] of [[leavesOf("plant", 720, 720), 0.8], [leavesOf("plant", 460, 460), 0.78], [leavesOf("console", 1100, 330), 0.72]] as const) {
      const uv = geometry.getAttribute("uv"), index = geometry.getIndex(), position = geometry.getAttribute("position"), [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
      assert.ok(index);
      let area = 0, leaf = 0;
      for (let i = 0; i < index.count; i += 3) {
        const [p, q, r] = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
        a.fromBufferAttribute(position, p); b.fromBufferAttribute(position, q); c.fromBufferAttribute(position, r);
        const size = b.sub(a).cross(c.sub(a)).length(), n = 12;
        let hit = 0, all = 0;
        for (let j = 0; j <= n; j++) for (let k = 0; j + k <= n; k++) {
          const at = (axis: "getX" | "getY") => (uv[axis](p) * j + uv[axis](q) * k + uv[axis](r) * (n - j - k)) / n;
          all++;
          if (alpha(base, Math.floor((at("getX") % 1) * base.width), Math.floor((at("getY") % 1) * base.height)) > 127) hit++;
        }
        area += size; leaf += size * hit / all;
      }
      assert.ok(leaf / area > least, `${leaf / area} of the cards is leaf`);
    }
  });

  test("have stalks and leaves that face outwards and up", () => {
    const geometry = leavesOf("plant", 720, 720), normal = geometry.getAttribute("normal"), uv = geometry.getAttribute("uv");
    let up = 0, all = 0;
    for (let i = 0; i < normal.count; i++) if (uv.getX(i) % 1 < 0.5) { all++; if (normal.getY(i) > 0) up++; }
    assert.ok(up / all > 0.85, `${up} of ${all}`);
  });
});

describe("plants in a home", () => {
  test("all leaves are one call from outside, and a home without a plant has no texture for them", () => {
    for (const plan of [willowPlan, banyanPlan]) {
      const model = load(plan), items = built(model).items.flatMap(({ parts }) => parts.filter(({ part }) => part === "leaf"));
      assert.ok(items.length >= 4);
      assert.equal(count(drawn(model).geometry), items.reduce((sum, { mesh }) => sum + count(mesh.geometry), 0));
      model.dispose();
    }
    const bare = load({ ...willowPlan, items: willowPlan.items.filter(({ kind }) => kind !== "plant" && kind !== "console") });
    assert.ok(!drawn(bare).visible && !bare.materials.some(({ name }) => name === "leaves"));
    // The first plant brings it, and it goes with the model.
    bare.update({ ...willowPlan, revision: 5 });
    const { material: { map } } = drawn(bare);
    let gone = 0;
    map?.addEventListener("dispose", () => gone++);
    assert.ok(drawn(bare).visible && bare.materials.includes(drawn(bare).material));
    bare.dispose();
    assert.equal(gone, 1);
  });

  test("the warning keeps the outline of the leaves and turns them red", () => {
    const plant = willowPlan.items.findLast(({ kind }) => kind === "plant"), model = load(willowPlan);
    assert.ok(plant);
    const before = drawn(model).geometry, names = Object.keys(PALETTE), of = (name: string) => [...drawn(model).geometry.getAttribute("finish").array].filter((_, i) => vertices.has(i)).filter(value => names[value] === name).length;
    const vertices = new Set(drawn(model).geometry.getIndex()?.array);
    assert.equal(of("warning"), 0);
    model.update(applyEdit(willowPlan, { type: "moveItem", id: plant.id, x: 9800, y: 6800 }, willowPlan.revision));
    assert.equal(drawn(model).geometry, before, "nothing is laid out again");
    assert.equal(of("warning"), leavesOf("plant", plant.footprint[2], plant.footprint[3]).getAttribute("position").count);
    model.dispose();
  });

  test("a ray from below meets a leaf too", () => {
    const plan: Plan = { ...willowPlan, walls: [], openings: [], rooms: [], items: [{ id: "p", kind: "plant", footprint: [0, 0, 720, 720] }] }, model = load(plan);
    let met = 0;
    for (let x = 0.03; x < 0.72; x += 0.06) for (const z of [0.1, 0.6]) if (new Raycaster(new Vector3(x, 0.05, z), new Vector3(0, 1, 0)).intersectObject(model.root, true).some(hit => (hit.object as Mesh<BufferGeometry, MeshStandardMaterial>).material.name === "leaf")) met++;
    assert.ok(met > 5, String(met));
    model.dispose();
  });

  test("the sun shines through the slits, outside and in a walk", () => {
    const model = load(willowPlan), leaves = drawn(model), { map, alphaTest, side } = leaves.material;
    // From these three.js makes the shadow of the sun outside.
    assert.ok(leaves.castShadow && map && alphaTest === 0.5 && side === DoubleSide);
    const inside = new Inside(), stages: Mesh<BufferGeometry, MeshBasicMaterial>[][] = [];
    const renderer = { getRenderTarget: () => null, setRenderTarget() {}, render: (scene: { children: Mesh<BufferGeometry, MeshBasicMaterial>[]; overrideMaterial: unknown }) => { assert.equal(scene.overrideMaterial, null); stages.push([...scene.children]); } } as unknown as WebGLRenderer;
    model.lower(FULL);
    inside.show(model);
    while (inside.prepare(renderer));
    const casters = stages[0] ?? [], cut = casters.filter(({ material }) => material.map);
    assert.deepEqual(cut.map(({ name }) => name), ["leaves"]);
    assert.ok(cut[0]?.material.map === map && cut[0].material.alphaTest === 0.5 && cut[0].geometry === leaves.geometry);
    for (const { material, name } of casters) assert.equal(material.colorWrite, false, name);
    // One call for all leaves in the picture as well.
    assert.equal(inside.group.children.filter(({ name }) => name === "leaves").length, 1);
    let freed = 0;
    cut[0].material.addEventListener("dispose", () => freed++);
    map.addEventListener("dispose", () => assert.fail("the texture belongs to the model"));
    inside.dispose();
    assert.equal(freed, 1);
  });
});
