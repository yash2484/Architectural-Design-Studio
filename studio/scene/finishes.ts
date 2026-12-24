import { type Material, type MaterialParameters, MeshPhysicalMaterial, MeshStandardMaterial } from "three";

/** Every material in the 3D view, by name. Colours are deeper versions of the plan palette in `furnishings.ts`. */
const PALETTE = {
  oak: { color: 0xe8d6b8, roughness: 0.62 },
  walnut: { color: 0x94745a, roughness: 0.58 },
  painted: { color: 0xf1ede4, roughness: 0.7 },
  linen: { color: 0xece4d6, roughness: 0.95 },
  sheet: { color: 0xfaf8f3, roughness: 0.92 },
  sage: { color: 0xa9b79f, roughness: 0.95 },
  clay: { color: 0xcd9c80, roughness: 0.95 },
  ceramic: { color: 0xfbfaf7, roughness: 0.22 },
  stone: { color: 0xe7e4dc, roughness: 0.38 },
  // Metal needs something to reflect. The scene has no environment map, so a high metalness turns black.
  steel: { color: 0xc0c4c3, roughness: 0.35, metalness: 0.15 },
  graphite: { color: 0x33393b, roughness: 0.55 },
  leaf: { color: 0x7f966f, roughness: 0.85 },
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
