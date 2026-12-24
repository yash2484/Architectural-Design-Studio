import {
  Color, CustomBlending, type Material, type MaterialParameters, MeshBasicMaterial, type MeshBasicMaterialParameters,
  MeshPhysicalMaterial, MeshStandardMaterial, MinEquation, type Texture,
} from "three";
import { boardsTexture, tileTexture, wallToneTexture } from "./textures.ts";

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

/** What a floor can be finished with. Step 3 of the 3D phase lets a room name one of these. */
export type FloorFinish = "boards" | "tile";
/** Finishes of the building itself. They keep plain depth, unlike the finishes of items. */
export type Surface = FloorFinish | "plaster" | "cut" | "trim" | "joinery" | "door" | "handle" | "glazing" | "contact" | "ground";
export type Surfaces = Readonly<Record<Surface, Material>>;

/**
 * One set per scene, owned by the caller like `createFinishes`. Cut wall tops reuse the plan's graphite so both views read alike.
 * Every variant of a material compiles its own shader when 3D first opens, so surfaces share three: plain, textured and shaded.
 */
export function createSurfaces(): Surfaces {
  const solid = (name: Surface, color: number, roughness: number) => new MeshStandardMaterial({ name, color, roughness });
  const textured = (name: Surface, map: Texture, roughness: number, color = 0xffffff) => {
    const material = new MeshStandardMaterial({ name, map, roughness, color });
    material.addEventListener("dispose", () => map.dispose());
    return material;
  };
  const shaded = (name: Surface, more: MeshBasicMaterialParameters = {}) =>
    new MeshBasicMaterial({ name, vertexColors: true, toneMapped: false, transparent: true, depthWrite: false, ...more });
  return {
    plaster: textured("plaster", wallToneTexture(), 0.95, 0xfaf9f6),
    cut: solid("cut", 0x363b3e, 0.85),
    trim: solid("trim", 0xfdfcfa, 0.6),
    joinery: solid("joinery", 0xc3ad8a, 0.6),
    door: solid("door", 0xcab492, 0.6),
    handle: solid("handle", 0x4a4f50, 0.4),
    boards: textured("boards", boardsTexture(), 0.62),
    tile: textured("tile", tileTexture(), 0.4),
    glazing: shaded("glazing"),
    contact: shaded("contact"),
    // Rooms side by side shade the same ground. The darkest wins, so their overlap does not show.
    ground: shaded("ground", { blending: CustomBlending, blendEquation: MinEquation }),
  };
}
