import { BufferAttribute, BufferGeometry, Color, type Group, type Material, Mesh, MeshStandardMaterial, type Texture, Vector4 } from "three";
import { CLOTH, FEEL, type Finish, type Finishes, PALETTE, RUG, SKY_SHINE } from "./finishes.ts";
import { type Halo, type Rug, rugShade } from "./floors.ts";
import { leafMaterial } from "./leaves.ts";
import { feelUniforms, reliefShader } from "./relief.ts";
import { GRAIN_MEAN } from "./textures.ts";

/** What the furniture needs to know about one item in the scene. */
export interface Shown {
  /** Where the item stands, with one mesh per part. They answer rays and carry the material, but are not drawn. */
  readonly object: Group;
  readonly parts: readonly { readonly mesh: Mesh<BufferGeometry, Material>; /** Its finish in the model, before any choice or warning. */ readonly part: Finish }[];
  /** Its sage and clay are cloth, not paint. */
  readonly upholstered?: boolean;
  readonly rug?: Rug;
  readonly halo?: Halo;
  /** It lies so close to a wall that its shadow is not worth drawing. Its parts can change their geometry for one with as many vertices. */
  readonly onWall?: boolean;
}

type Shine = keyof typeof PALETTE;
export const NAMES = Object.keys(PALETTE) as Shine[];
const INDEX = new Map<string, number>(NAMES.map((name, i) => [name, i]));
/** How strongly the grain shows on each wood. Paint hides nearly all of it. */
export const GRAIN: Partial<Record<Finish, number>> = { oak: 1, walnut: 1.25, black: 0.4 };

/** Added to the number of a finish where it is cloth, or a rug. */
const AS_CLOTH = 0.5, AS_RUG = 0.25, PAINT_OR_CLOTH = new Set(["sage", "clay"]);
const FEELS = [...NAMES.map(name => FEEL[name]), CLOTH, RUG].map(feelUniforms);
/** Tells each vertex what its finish feels like. The last two are cloth and rugs of any colour. */
export const feelUniform = { uFeels: { value: FEELS.map(([feel]) => feel) }, uFines: { value: FEELS.map(([, fine]) => fine) } };
export const feelVertex = /* glsl */`
uniform vec4 uFeels[${FEELS.length}];
uniform vec3 uFines[${FEELS.length}];
int feelOf(float finish) { float use = fract(finish); return use > 0.4 ? ${NAMES.length} : use > 0.2 ? ${NAMES.length + 1} : int(finish); }`;

/**
 * One material for every solid finish, which each vertex names. It has the colours and roughness of the finishes, the
 * grain of wood, and less light from the sky near the floor and underneath, where other things are in its way.
 * The height is read inside each triangle (`centroid`). At the middle of a pixel, a face a few millimetres high would
 * already count as standing high above the rug it belongs to.
 */
function furnitureMaterial({ grain, relief }: { readonly grain: Texture; readonly relief: Texture }, finishes: Finishes, floor: { value: number }) {
  const { polygonOffset, polygonOffsetFactor, polygonOffsetUnits } = finishes.oak;
  const material = new MeshStandardMaterial({ name: "furniture", polygonOffset, polygonOffsetFactor, polygonOffsetUnits });
  const looks = NAMES.map(name => {
    const { roughness, metalness = 0, emissiveIntensity = 0 } = PALETTE[name] as { roughness: number; metalness?: number; emissiveIntensity?: number };
    return new Vector4(roughness, metalness, GRAIN[name] ?? 0, emissiveIntensity);
  });
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, {
      grain: { value: grain }, floorHeight: floor, tints: { value: NAMES.map(name => new Color(PALETTE[name].color)) }, looks: { value: looks }, glow: { value: new Color(PALETTE.shade.emissive) },
      grainSize: { value: grain.repeat }, uRelief: { value: relief }, ...feelUniform,
    });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>
        attribute float finish;
        uniform vec3 tints[${NAMES.length}];
        uniform vec4 looks[${NAMES.length}];
        uniform vec2 grainSize;
        uniform float floorHeight;
        varying vec3 vTint;
        varying vec4 vLook;
        varying vec2 vPlank;
        varying vec2 vPattern;
        varying vec3 vPlace, vLevel;
        flat varying vec4 vFeel;
        flat varying vec3 vFine;
        ${feelVertex}
        centroid varying vec2 vReach;`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        vTint = tints[int(finish)];
        vLook = looks[int(finish)];
        vPlank = uv * grainSize;
        vPattern = uv;
        vPlace = position;
        vLevel = normal;
        vFeel = uFeels[feelOf(finish)];
        vFine = uFines[feelOf(finish)];
        vReach = vec2(position.y - floorHeight, normal.y);`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
        uniform sampler2D grain;
        uniform vec3 glow;
        varying vec3 vTint;
        varying vec4 vLook;
        varying vec2 vPlank;
        varying vec2 vPattern;
        varying vec3 vPlace, vLevel;
        flat varying vec4 vFeel;
        flat varying vec3 vFine;
        centroid varying vec2 vReach;
        ${reliefShader}`)
      .replace("#include <map_fragment>", `Touch felt = touch(vFeel, vFine, vPattern, vPlace, normalize(vLevel), WHOLE);
        diffuseColor.rgb *= felt.open;
        diffuseColor.rgb *= vTint * mix(1.0, texture2D(grain, vPlank).r / ${GRAIN_MEAN.toFixed(3)}, vLook.z);`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = clamp(vLook.x + felt.rough * 0.5, 0.05, 1.0);")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = vLook.y;")
      .replace("#include <normal_fragment_maps>", "normal = normalize((viewMatrix * vec4(felt.facing, 0.0)).xyz);")
      .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance += glow * vLook.w;")
      .replace("#include <aomap_fragment>", `// Rugs are too thin to be in the shade of themselves.
        float low = (1.0 - smoothstep(0.0, 0.55, vReach.x)) * smoothstep(0.012, 0.03, vReach.x);
        reflectedLight.indirectDiffuse *= (1.0 - 0.34 * low * low * (1.0 - max(vReach.y, 0.0))) * (1.0 - 0.3 * max(-vReach.y, 0.0));
        ${SKY_SHINE}`);
  };
  return material;
}

/** Where one part lies in the shared buffers. */
interface Run { readonly geometry: BufferGeometry; readonly layer: number; readonly vertex: number; readonly vertices: number; readonly index: number; readonly indices: number }
interface Placement { runs: readonly Run[]; x: number; y: number; z: number; turn: number; hidden: boolean; finishes: string }

/** Solid things and leaves throw a shadow. Rugs, glass and what lies on a wall do not. */
const SOLID = 0, FLAT = 1, GLASS = 2, LEAVES = 3, LAYERS = [SOLID, FLAT, GLASS, LEAVES] as const;
/** The warning colour covers glass too. Leaves keep their outline in it. */
const layerOf = ({ rug, onWall }: Shown, { mesh: { material }, part }: Shown["parts"][number]) => part === "leaf" ? LEAVES : material.name === "glass" ? GLASS : rug || onWall ? FLAT : SOLID;
const size = (geometry: BufferGeometry) => geometry.getAttribute("position").count;
/** Whether a part can be written where another one was. */
const fits = (run: Run | undefined, geometry: BufferGeometry, onWall = false) => run?.geometry === geometry || onWall && run?.vertices === size(geometry) && run.indices === geometry.getIndex()?.count;

/**
 * Draws all furniture in a few calls, however many items there are. Each item still has its own meshes in the building,
 * which rays meet. Here their triangles are copied into shared buffers. A moved or recoloured item rewrites its own part
 * of them, and only another set of models lays them out again.
 */
export class Furnishings {
  /** Solid furniture, rugs, glass, leaves and the shade on rugs. */
  readonly meshes: readonly Mesh[];
  readonly #material: MeshStandardMaterial;
  /** Drawing the texture takes a while, so there is none before the first plant. */
  #leaves: Material | undefined;
  readonly #floor = { value: 0 };
  readonly #shade: Mesh;
  #placements: Placement[] = [];
  #shadeKey = "";

  constructor(finishes: Finishes, patterns: { readonly grain: Texture; readonly relief: Texture }, shade: Material) {
    this.#material = furnitureMaterial(patterns, finishes, this.#floor);
    this.#shade = new Mesh(new BufferGeometry(), shade);
    const drawn = LAYERS.map(layer => {
      const mesh = new Mesh(new BufferGeometry(), layer === GLASS ? finishes.glass : this.#material);
      mesh.castShadow = layer === SOLID || layer === LEAVES;
      mesh.receiveShadow = true;
      return mesh;
    });
    this.meshes = [...drawn, this.#shade];
    ["furniture", "rugs", "furniture-glass", "leaves", "rug-shade"].forEach((name, i) => {
      const mesh = this.meshes[i] as Mesh;
      mesh.name = name;
      mesh.visible = mesh.matrixAutoUpdate = false;
      // The buffers hold the whole home, which is in view as good as always.
      mesh.frustumCulled = false;
      mesh.raycast = () => {};
    });
  }

  get materials(): readonly Material[] { return this.#leaves ? [this.#material, this.#leaves] : [this.#material]; }

  /** Draws these items and nothing else. Only what differs from the last time is written. */
  show(items: readonly Shown[], elevationMm: number) {
    this.#floor.value = elevationMm / 1000;
    const same = items.length === this.#placements.length && items.every((item, i) => {
      const { runs } = this.#placements[i] as Placement;
      return runs.length === item.parts.length && item.parts.every((part, k) => fits(runs[k], part.mesh.geometry, item.onWall) && runs[k]?.layer === layerOf(item, part));
    });
    if (!same) this.#layOut(items);
    items.forEach((item, i) => { this.#write(item, this.#placements[i] as Placement); });
    this.#shadeRugs(items, elevationMm);
  }

  #layOut(items: readonly Shown[]) {
    const indices = LAYERS.map(() => 0);
    let vertices = 0;
    this.#placements = items.map(item => ({
      x: NaN, y: NaN, z: NaN, turn: NaN, hidden: true, finishes: "",
      runs: item.parts.map(part => {
        const layer = layerOf(item, part), { geometry } = part.mesh, count = size(geometry), length = geometry.getIndex()?.count ?? 0;
        const run: Run = { geometry, layer, vertex: vertices, vertices: count, index: indices[layer] as number, indices: length };
        vertices += count;
        indices[layer] = run.index + length;
        return run;
      }),
    }));
    const position = new BufferAttribute(new Float32Array(vertices * 3), 3), normal = new BufferAttribute(new Float32Array(vertices * 3), 3);
    const uv = new BufferAttribute(new Float32Array(vertices * 2), 2), finish = new BufferAttribute(new Float32Array(vertices), 1);
    for (const { runs } of this.#placements) for (const { geometry, vertex } of runs) uv.array.set(geometry.getAttribute("uv").array, vertex * 2);
    if (indices[LEAVES]) (this.meshes[LEAVES] as Mesh).material = this.#leaves ??= leafMaterial(INDEX.get("warning") as number);
    for (const layer of LAYERS) {
      const mesh = this.meshes[layer] as Mesh, length = indices[layer] as number;
      mesh.geometry.dispose();
      mesh.geometry = new BufferGeometry().setAttribute("position", position).setAttribute("normal", normal).setAttribute("uv", uv).setAttribute("finish", finish)
        .setIndex(new BufferAttribute(new Uint32Array(length), 1));
      mesh.visible = length > 0;
    }
  }

  #write({ object, parts, upholstered, rug }: Shown, placed: Placement) {
    const { position: { x, y, z }, rotation: { y: turn } } = object, hidden = !parts[0]?.mesh.layers.isEnabled(0);
    const finishes = parts.map(({ mesh }) => mesh.material.name).join(), first = placed.runs[0], other = parts.some(({ mesh }, i) => placed.runs[i]?.geometry !== mesh.geometry);
    if (!first) return;
    if (other) placed.runs = placed.runs.map((run, i) => ({ ...run, geometry: parts[i]?.mesh.geometry ?? run.geometry }));
    const vertices = placed.runs.reduce((sum, run) => sum + run.vertices, 0);
    const attribute = (name: string) => {
      const found = (this.meshes[SOLID] as Mesh).geometry.getAttribute(name) as BufferAttribute;
      found.addUpdateRange(first.vertex * found.itemSize, vertices * found.itemSize);
      found.needsUpdate = true;
      return found.array;
    };
    if (other || x !== placed.x || y !== placed.y || z !== placed.z || turn !== placed.turn) {
      const cos = Math.cos(turn), sin = Math.sin(turn), position = attribute("position"), normal = attribute("normal");
      for (const { geometry, vertex, vertices: count } of placed.runs) {
        const from = geometry.getAttribute("position").array, facing = geometry.getAttribute("normal").array;
        for (let i = 0, to = vertex * 3; i < count * 3; i += 3, to += 3) {
          const px = from[i] as number, pz = from[i + 2] as number, nx = facing[i] as number, nz = facing[i + 2] as number;
          position[to] = px * cos + pz * sin + x;
          position[to + 1] = (from[i + 1] as number) + y;
          position[to + 2] = pz * cos - px * sin + z;
          normal[to] = nx * cos + nz * sin;
          normal[to + 1] = facing[i + 1] as number;
          normal[to + 2] = nz * cos - nx * sin;
        }
      }
      Object.assign(placed, { x, y, z, turn });
    }
    if (other) { const uv = attribute("uv"); for (const { geometry, vertex } of placed.runs) uv.set(geometry.getAttribute("uv").array, vertex * 2); }
    if (finishes !== placed.finishes) {
      const finish = attribute("finish");
      placed.runs.forEach(({ vertex, vertices: count }, i) => {
        const name = parts[i]?.mesh.material.name ?? "", use = name === "warning" ? 0 : rug ? AS_RUG : upholstered && PAINT_OR_CLOTH.has(name) ? AS_CLOTH : 0;
        finish.fill((INDEX.get(name) ?? 0) + use, vertex, vertex + count);
      });
      placed.finishes = finishes;
    }
    if (other || hidden !== placed.hidden) {
      // A hidden item keeps its place, but its triangles all shrink to one point.
      for (const { geometry, layer, vertex, index, indices } of placed.runs) {
        const target = (this.meshes[layer] as Mesh).geometry.getIndex() as BufferAttribute, source = geometry.getIndex()?.array ?? [];
        for (let i = 0; i < indices; i++) target.array[index + i] = hidden ? 0 : (source[i] as number) + vertex;
        target.addUpdateRange(index, indices);
        target.needsUpdate = true;
      }
      placed.hidden = hidden;
    }
  }

  /** The triangles of some items, by the name of the mesh that draws them. `keep` gets the place of an item in the list that is shown. */
  only(keep: (item: number) => boolean): ReadonlyMap<string, Uint32Array> {
    const kept = this.#placements.filter((_, i) => keep(i)).flatMap(({ runs }) => runs);
    return new Map(LAYERS.map(layer => {
      const { name, geometry } = this.meshes[layer] as Mesh, own = kept.filter(run => run.layer === layer), all = geometry.getIndex()?.array, found = new Uint32Array(own.reduce((sum, { indices }) => sum + indices, 0));
      let at = 0;
      if (all) for (const { index, indices } of own) {
        found.set(all.subarray(index, index + indices), at);
        at += indices;
      }
      return [name, found];
    }));
  }

  #shadeRugs(items: readonly Shown[], elevationMm: number) {
    const rugs = items.flatMap(({ rug }) => rug ?? []), halos = rugs.length ? items.flatMap(({ halo }) => halo ?? []) : [];
    const key = JSON.stringify([rugs, halos, elevationMm]);
    if (key === this.#shadeKey) return;
    this.#shadeKey = key;
    const geometry = rugShade(rugs, halos, elevationMm);
    this.#shade.geometry.dispose();
    this.#shade.geometry = geometry ?? new BufferGeometry();
    this.#shade.visible = geometry !== undefined;
  }

  dispose() {
    for (const { geometry } of this.meshes) geometry.dispose();
    this.#placements = [];
  }
}
