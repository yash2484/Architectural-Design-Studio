import {
  Color, CustomBlending, type Material, type MaterialParameters, MeshBasicMaterial, type MeshBasicMaterialParameters,
  MeshPhysicalMaterial, MeshStandardMaterial, MinEquation, type Texture,
} from "three";
import type { FloorFinish, WallFinish } from "../../packages/plan/finishes.ts";
import { boardsTexture, carpetTexture, DARK_TILES, stoneTexture, tileTexture, WALNUT_BOARDS, wallTileTexture, wallToneTexture } from "./textures.ts";

/** Every material in the 3D view, by name. Colours are deeper versions of the plan palette in `furnishings.ts`. */
const PALETTE = {
  oak: { color: 0xcdb999, roughness: 0.62 },
  walnut: { color: 0x94745a, roughness: 0.58 },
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
  leaf: { color: 0x7f966f, roughness: 0.85 },
  /** A lampshade with its light on. */
  shade: { color: 0xfff3dd, roughness: 0.95, emissive: 0xffd9a3, emissiveIntensity: 0.32 },
  warning: { color: 0xa22e18, roughness: 0.82 },
  charcoal: { color: 0x5c6265, roughness: 0.95 },
  blue: { color: 0x9fb3c6, roughness: 0.95 },
  /** Black paint. It stays lighter than the dark gaps between doors. */
  black: { color: 0x47494a, roughness: 0.6 },
  "dark-stone": { color: 0x6b7072, roughness: 0.38 },
} as const;

export type Finish = keyof typeof PALETTE | "glass";
export type Finishes = Readonly<Record<Finish, Material>>;

/** One set per scene. The caller owns it and disposes each material with the scene. `shared` applies to every finish. */
export function createFinishes(shared: MaterialParameters = {}): Finishes {
  const solid = {} as Record<keyof typeof PALETTE, Material>;
  for (const name of Object.keys(PALETTE) as (keyof typeof PALETTE)[])
    solid[name] = new MeshStandardMaterial({ name, ...PALETTE[name], ...shared });
  return {
    ...solid,
    glass: new MeshPhysicalMaterial({
      name: "glass", color: 0xdfe9ea, roughness: 0.05, transparent: true, opacity: 0.28, depthWrite: false, ...shared,
    }),
  };
}

/** Behind and below the building. The ground has no colour of its own, so there is no horizon. */
export const BACKGROUND = new Color(0xe5e3de);

/** Finishes of the building itself. They keep plain depth, unlike the finishes of items. */
export type WallSurface = "plaster" | `wall-${Exclude<WallFinish, "white">}`;
export const wallSurface = (finish: WallFinish): WallSurface => finish === "white" ? "plaster" : `wall-${finish}`;
/** Painted walls, by colour. Tile is the only wall with a pattern. */
const PAINT = { plaster: 0xfaf9f6, "wall-warm-white": 0xf3e7d0, "wall-sage": 0xbac6b1, "wall-clay": 0xdcb8a2, "wall-grey": 0xc6cacd } as const;
export const isPaint = (surface: Surface) => Object.hasOwn(PAINT, surface);
export const isWall = (surface: Surface) => surface === "wall-tile" || isPaint(surface);
export type Surface = FloorFinish | WallSurface | "cut" | "trim" | "joinery" | "door" | "handle" | "glazing" | "contact" | "ground";
export type Surfaces = Readonly<Record<Surface, Material>>;

const FLOOR = {
  boards: [boardsTexture, 0.62], tile: [tileTexture, 0.4], "walnut-boards": [() => boardsTexture(WALNUT_BOARDS), 0.6], "dark-tile": [() => tileTexture(DARK_TILES), 0.45],
  stone: [stoneTexture, 0.55], carpet: [carpetTexture, 1],
} as const satisfies Record<FloorFinish, readonly [texture: () => Texture, roughness: number]>;
export const isFloor = (surface: Surface): surface is FloorFinish => Object.hasOwn(FLOOR, surface);

/**
 * One set per scene, owned by the caller, who disposes it as a whole. Cut wall tops reuse the plan's graphite so both views read alike.
 * Every variant of a material compiles its own shader when 3D first opens, so surfaces share three: plain, textured and shaded.
 * The patterns a home rarely has are drawn when it first shows them.
 */
export function createSurfaces(): { readonly surfaces: Surfaces; readonly made: ReadonlySet<Material> } {
  const made = new Set<Material>(), keep = <T extends Material>(material: T) => { made.add(material); return material; };
  const solid = (name: Surface, color: number, roughness: number) => keep(new MeshStandardMaterial({ name, color, roughness }));
  const textured = (name: Surface, map: Texture, roughness: number, color = 0xffffff) => {
    const material = keep(new MeshStandardMaterial({ name, map, roughness, color }));
    material.addEventListener("dispose", () => map.dispose());
    return material;
  };
  const shaded = (name: Surface, more: MeshBasicMaterialParameters = {}) =>
    keep(new MeshBasicMaterial({ name, vertexColors: true, toneMapped: false, transparent: true, depthWrite: false, ...more }));
  const paint = (name: keyof typeof PAINT) => textured(name, wallToneTexture(), 0.95, PAINT[name]);
  const floor = (name: FloorFinish) => textured(name, FLOOR[name][0](), FLOOR[name][1]);
  const later = new Map<Surface, Material>(), lazy = (name: Surface, make: () => Material) => {
    const material = later.get(name) ?? make();
    later.set(name, material);
    return material;
  };
  return {
    made,
    surfaces: {
      plaster: paint("plaster"),
      cut: solid("cut", 0x363b3e, 0.85),
      trim: solid("trim", 0xfdfcfa, 0.6),
      joinery: solid("joinery", 0xc3ad8a, 0.6),
      door: solid("door", 0xcab492, 0.6),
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
      get "wall-tile"() { return lazy("wall-tile", () => textured("wall-tile", wallTileTexture(), 0.35)); },
    },
  };
}
