import {
  Color, CustomBlending, DoubleSide, type Material, type MaterialParameters, MeshBasicMaterial, type MeshBasicMaterialParameters,
  MeshPhysicalMaterial, MeshStandardMaterial, MinEquation, type Texture,
} from "three";
import type { FloorFinish, WallFinish } from "../../packages/plan/finishes.ts";
import { type Feel, feelUniforms, reliefShader, reliefTexture, type Unfinished } from "./relief.ts";
import { boardsTexture, boardsRelief, tileRelief, wallTileRelief, flatRelief, carpetTexture, DARK_TILES, GRAIN_MEAN, grainTexture, stoneTexture, tileTexture, WALNUT_BOARDS, wallTileTexture, wallToneTexture } from "./textures.ts";

/** Every material in the 3D view, by name. Colours are deeper versions of the plan palette in `furnishings.ts`. */
export const PALETTE = {
  oak: { color: 0xcdb999, roughness: 0.48 },
  walnut: { color: 0x94745a, roughness: 0.45 },
  painted: { color: 0xf1ede4, roughness: 0.7 },
  linen: { color: 0xe9e4da, roughness: 0.95 },
  sheet: { color: 0xfaf8f3, roughness: 0.92 },
  sage: { color: 0xa4b09b, roughness: 0.95 },
  clay: { color: 0xcd9c80, roughness: 0.95 },
  ceramic: { color: 0xfbfaf7, roughness: 0.22 },
  stone: { color: 0xe7e4dc, roughness: 0.38 },
  // Metal needs something to reflect. The scene has no environment map, so a high metalness turns black.
  steel: { color: 0xc0c4c3, roughness: 0.35, metalness: 0.15 },
  graphite: { color: 0x33393b, roughness: 0.55 },
  /** The colours of a leaf are in `leaves.ts`. This is the tone of a plant as a whole. */
  leaf: { color: 0x7f966f, roughness: 0.85 },
  soil: { color: 0x75665a, roughness: 1 },
  /** A lampshade with its light on. */
  shade: { color: 0xfff3dd, roughness: 0.95, emissive: 0xffd9a3, emissiveIntensity: 0.32 },
  warning: { color: 0xa22e18, roughness: 0.82 },
  charcoal: { color: 0x5c6265, roughness: 0.95 },
  blue: { color: 0x9cacb9, roughness: 0.95 },
  /** Black paint. It stays lighter than the dark gaps between doors. */
  black: { color: 0x47494a, roughness: 0.6 },
  "dark-stone": { color: 0x6b7072, roughness: 0.38 },
  /** The glass of a mirror. In a walk the nearest mirrors show the room instead. */
  silver: { color: 0xc9d4d4, roughness: 0.08, metalness: 0.15 },
  /** A lampshade with its light off. */
  unlit: { color: 0xe6ddcc, roughness: 0.95 },
} as const;

const WOVEN: Feel = { relief: "weave", deep: 0.9, folds: 0.8, laid: true };
/** What the finishes feel like. Sage and clay are paint and pottery here, and become cloth where an object is upholstered. */
export const FEEL: Readonly<Record<keyof typeof PALETTE, Feel>> = {
  oak: { relief: "wood", deep: 0.8 }, walnut: { relief: "wood", deep: 1 }, black: { relief: "wood", deep: 0.6 },
  painted: { relief: "plaster", deep: 0.4 }, sage: { relief: "plaster", deep: 0.4 }, clay: { relief: "plaster", deep: 0.5 }, graphite: { relief: "plaster", deep: 0.4 },
  linen: WOVEN, charcoal: WOVEN, blue: WOVEN, sheet: { relief: "weave", deep: 0.35, fine: 2, folds: 1.3, laid: true }, shade: { relief: "weave", deep: 0.35, laid: true }, unlit: { relief: "weave", deep: 0.35, laid: true },
  ceramic: { relief: "stone", deep: 0 }, stone: { relief: "stone", deep: 0.55 }, "dark-stone": { relief: "stone", deep: 0.9 },
  steel: { relief: "brushed", deep: 1 }, silver: { relief: "stone", deep: 0 }, soil: { relief: "pile", deep: 0.9, laid: true }, leaf: { relief: "plaster", deep: 0 }, warning: { relief: "plaster", deep: 0 },
};
export const CLOTH = WOVEN;
/** Rugs are flat, and knotted instead of woven. */
export const RUG: Feel = { relief: "pile", deep: 0.7, fine: 1.4, laid: true };

export type Finish = keyof typeof PALETTE | "glass";
export type Finishes = Readonly<Record<Finish, Material>>;

/** One set per scene. The caller owns it and disposes each material with the scene. `shared` applies to every finish. */
export function createFinishes(shared: MaterialParameters = {}): Finishes {
  const solid = {} as Record<keyof typeof PALETTE, Material>;
  for (const name of Object.keys(PALETTE) as (keyof typeof PALETTE)[])
    solid[name] = new MeshStandardMaterial({ name, ...PALETTE[name], ...shared });
  // Rays meet both sides of a leaf, whatever its colour.
  solid.leaf.side = solid.warning.side = DoubleSide;
  return {
    ...solid,
    glass: new MeshPhysicalMaterial({
      name: "glass", color: 0xdfe9ea, roughness: 0.05, transparent: true, opacity: 0.28, depthWrite: false, ...shared,
    }),
  };
}

/** Behind the building. The ground fades into it, so there is no horizon. */
export const BACKGROUND = new Color(0xe5e3de);
/** The ground around the building, before it fades, and the lines on it. */
export const GROUND = new Color(0xe9e6df);
export const GROUND_LINE = new Color(0xb9b8ae);

/** Finishes of the building itself. They keep plain depth, unlike the finishes of items. */
export type WallSurface = "plaster" | `wall-${Exclude<WallFinish, "white">}`;
export const wallSurface = (finish: WallFinish): WallSurface => finish === "white" ? "plaster" : `wall-${finish}`;
/** Painted walls, by colour. Tile is the only wall with a pattern. */
const PAINT = { plaster: 0xfaf9f6, "wall-warm-white": 0xf3eadb, "wall-sage": 0xbac6b1, "wall-clay": 0xd8baa8, "wall-grey": 0xc6cacd } as const;
/** The colour of each finish as a whole, for the light it throws back into its room. */
export const WALL_TONE: Readonly<Record<WallFinish, number>> = { white: PAINT.plaster, "warm-white": PAINT["wall-warm-white"], sage: PAINT["wall-sage"], clay: PAINT["wall-clay"], grey: PAINT["wall-grey"], tile: 0xdfe7e5 };
export const FLOOR_TONE: Readonly<Record<FloorFinish, number>> = { boards: 0xddcfb9, "walnut-boards": 0x957257, stone: 0xbcb8ae, carpet: 0xb6a89e, tile: 0xd8ddd9, "dark-tile": 0x646b6e };
export const isPaint = (surface: Surface) => Object.hasOwn(PAINT, surface);
export const isWall = (surface: Surface) => surface === "wall-tile" || isPaint(surface);
export type Surface = FloorFinish | WallSurface | "cut" | "trim" | "joinery" | "door" | "handle" | "glazing" | "contact" | "ground";
export type Surfaces = Readonly<Record<Surface, Material>>;

/** Doors and frames, which show the same grain as furniture. */
export const isWood = (surface: Surface) => surface === "joinery" || surface === "door";

const PLANKS: Feel = { relief: "wood", deep: 0.65 }, GLAZE: Feel = { relief: "stone", deep: 0.35 };
const FLOOR: Readonly<Record<FloorFinish, readonly [texture: () => Texture, roughness: number, feel: Feel, own?: () => Unfinished]>> = {
  boards: [boardsTexture, 0.38, PLANKS, boardsRelief], "walnut-boards": [() => boardsTexture(WALNUT_BOARDS), 0.36, PLANKS, boardsRelief],
  tile: [tileTexture, 0.34, GLAZE, tileRelief], "dark-tile": [() => tileTexture(DARK_TILES), 0.38, GLAZE, tileRelief],
  stone: [stoneTexture, 0.4, { relief: "stone", deep: 1 }], carpet: [carpetTexture, 1, { relief: "pile", deep: 1 }],
};
export const isFloor = (surface: Surface): surface is FloorFinish => Object.hasOwn(FLOOR, surface);

/** A pale sky that polished things mirror from outside. There is no environment picture, and this costs next to nothing. */
export const SKY_SHINE = /* glsl */`{
  vec3 look = normalize(vViewPosition), way = reflect(-look, normal);
  float up = (vec4(way, 0.0) * viewMatrix).y, gloss = pow(1.0 - roughnessFactor, 1.5);
  reflectedLight.indirectSpecular += mix(vec3(0.5, 0.48, 0.45), vec3(1.0), smoothstep(-0.3, 0.9, up)) * gloss * (0.05 + 0.6 * pow(1.0 - max(0.0, dot(look, normal)), 4.0));
}`;

/**
 * One set per scene, owned by the caller, who disposes it as a whole. Cut wall tops reuse the plan's graphite so both views read alike.
 * Every variant of a material compiles its own shader when 3D first opens, so surfaces share four: plain, textured, shaped and shaded.
 * The patterns a home rarely has are drawn when it first shows them.
 */
export function createSurfaces(): { readonly surfaces: Surfaces; readonly made: ReadonlySet<Material>; readonly grain: Texture; readonly relief: Texture; /** Draws one more pattern, if any is left. Returns whether the picture needs drawing again. */ refine(): boolean } {
  const made = new Set<Material>(), keep = <T extends Material>(material: T) => { made.add(material); return material; };
  // A pale wall changes by so few steps from top to bottom that they would show as streaks.
  const dithering = true;
  const solid = (name: Surface, color: number, roughness: number) => keep(new MeshStandardMaterial({ name, color, roughness, dithering }));
  const textured = (name: Surface, map: Texture, roughness: number, color = 0xffffff) => {
    const material = keep(new MeshStandardMaterial({ name, map, roughness, color, dithering }));
    material.addEventListener("dispose", () => map.dispose());
    return material;
  };
  const shaded = (name: Surface, more: MeshBasicMaterialParameters = {}) =>
    keep(new MeshBasicMaterial({ name, vertexColors: true, toneMapped: false, transparent: true, depthWrite: false, ...more }));
  /** Patterns that are still level. */
  const waiting: (() => void)[] = [], begun = <T extends Texture>({ texture, jobs }: Unfinished<T>) => { waiting.push(...jobs); return texture; };
  const relief = begun(reliefTexture()), level = begun(flatRelief());
  /** Turns a textured material into one with a relief: its own joints, if it has any, and what it feels like between them. */
  const shaped = (material: MeshStandardMaterial, feel: Feel, own: Texture = level) => {
    const [uFeel, uFine] = feelUniforms(feel);
    material.userData = { relief: { uFeel: { value: uFeel }, uFine: { value: uFine }, uOwn: { value: own } } };
    if (own !== level) material.addEventListener("dispose", () => own.dispose());
    material.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, material.userData.relief, { uRelief: { value: relief } });
      shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vPattern;\nvarying vec3 vPlace, vLevel;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvPattern = uv;\nvPlace = position;\nvLevel = normal;");
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", `#include <common>
          varying vec2 vPattern;
          varying vec3 vPlace, vLevel;
          uniform sampler2D uOwn;
          uniform vec4 uFeel;
          uniform vec3 uFine;
          ${reliefShader}`)
        .replace("#include <map_fragment>", `#include <map_fragment>
          Touch felt = touch(uFeel, uFine, vPattern, vPlace, normalize(vLevel), texture2D(uOwn, vMapUv));
          diffuseColor.rgb *= felt.open;`)
        .replace("#include <roughnessmap_fragment>", "float roughnessFactor = clamp(roughness + felt.rough * 0.5, 0.05, 1.0);")
        .replace("#include <normal_fragment_maps>", "normal = normalize((viewMatrix * vec4(felt.facing, 0.0)).xyz);")
        .replace("#include <aomap_fragment>", SKY_SHINE);
    };
    material.customProgramCacheKey = () => "shaped";
    return material;
  };
  const paint = (name: keyof typeof PAINT) => textured(name, wallToneTexture(), 0.95, PAINT[name]);
  const floor = (name: FloorFinish) => { const [map, roughness, feel, own] = FLOOR[name]; return shaped(textured(name, map(), roughness), feel, own && begun(own())); };
  const later = new Map<Surface, Material>(), lazy = (name: Surface, make: () => Material) => {
    const material = later.get(name) ?? make();
    later.set(name, material);
    return material;
  };
  /** One grain for all of the wood, and one relief for everything. They go with the doors. */
  const grain = grainTexture();
  const wood = (name: Surface, color: number) => shaped(keep(new MeshStandardMaterial({ name, map: grain, roughness: 0.55, dithering, color: new Color(color).multiplyScalar(1 / GRAIN_MEAN) })), FEEL.oak);
  const door = wood("door", 0xcab492);
  door.addEventListener("dispose", () => { for (const texture of [grain, relief, level]) texture.dispose(); });
  return {
    made,
    grain,
    relief,
    refine() { const next = waiting.shift(); next?.(); return next !== undefined; },
    surfaces: {
      plaster: paint("plaster"),
      cut: solid("cut", 0x363b3e, 0.85),
      trim: solid("trim", 0xfdfcfa, 0.6),
      joinery: wood("joinery", 0xc3ad8a),
      door,
      handle: solid("handle", 0x4a4f50, 0.4),
      boards: floor("boards"),
      tile: floor("tile"),
      glazing: shaded("glazing"),
      contact: shaded("contact"),
      // Rooms side by side shade the same ground. The darkest wins, so their overlap does not show.
      ground: shaded("ground", { blending: CustomBlending, blendEquation: MinEquation }),
      get "walnut-boards"() { return lazy("walnut-boards", () => floor("walnut-boards")); },
      get "dark-tile"() { return lazy("dark-tile", () => floor("dark-tile")); },
      get stone() { return lazy("stone", () => floor("stone")); },
      get carpet() { return lazy("carpet", () => floor("carpet")); },
      get "wall-warm-white"() { return lazy("wall-warm-white", () => paint("wall-warm-white")); },
      get "wall-sage"() { return lazy("wall-sage", () => paint("wall-sage")); },
      get "wall-clay"() { return lazy("wall-clay", () => paint("wall-clay")); },
      get "wall-grey"() { return lazy("wall-grey", () => paint("wall-grey")); },
      get "wall-tile"() { return lazy("wall-tile", () => shaped(textured("wall-tile", wallTileTexture(), 0.22), GLAZE, begun(wallTileRelief()))); },
    },
  };
}
