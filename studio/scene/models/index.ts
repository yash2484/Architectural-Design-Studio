import type { FurnitureKind } from "../../../packages/plan/model.ts";
import type { Finish } from "../finishes.ts";
import { airConditioner, ceilingFan, tv, waterHeater } from "./appliances.ts";
import { bathtub, mirror, shower, toilet, vanity, washingMachine } from "./bath.ts";
import { type Build, GAP } from "./common.ts";
import { barStool, dining, diningChair } from "./dining.ts";
import { counter, fridge, island, tallCabinet, wallCabinet } from "./kitchen.ts";
import { barPendants, ceilingLight, chandelier, mirrorLight, pendant, tableLamp, wallLight } from "./lighting.ts";
import { armchair, bench, bookshelf, coffeeTable, console, floorLamp, plant, roundRug, rug, sideTable, sofa, tvUnit } from "./living.ts";
import { type Part, Sculptor } from "./shapes.ts";
import { bed, chestOfDrawers, nightstand, wardrobe } from "./sleeping.ts";
import { desk, officeChair } from "./work.ts";

/** Below this size a model is drawn at this size and squeezed into its footprint. */
const SMALLEST = 300;
/** Some lamps and things on walls are smaller than that when they have their usual size. */
const SMALLEST_SLIGHT = 80, SLIGHT: ReadonlySet<FurnitureKind | undefined> = new Set<FurnitureKind>(["table-lamp", "bar-pendants", "wall-light", "mirror-light", "mirror", "air-conditioner", "tv"]);
/** What only lies on these tops. No other part of them has these finishes. */
const LYING: Partial<Record<FurnitureKind, ReadonlySet<Finish>>> = { console: new Set<Finish>(["clay", "sage", "soil", "leaf"]), "chest-of-drawers": new Set<Finish>(["clay", "sage"]) };
const { max } = Math;

/** An object the plan has no symbol for. */
function plain(m: Sculptor, w: number, d: number) {
  m.block("walnut", { y: GAP, w: w * 0.92, h: 60, d: d * 0.92 });
  m.block("painted", { y: 60, w, h: 690, d }, { corner: 14, edge: 14, round: 2, bevel: 2 });
}

/** Quarter turns that take each front from +Z to the side its plan symbol faces. */
const MODELS: Record<FurnitureKind, readonly [turn: 0 | 1 | 2 | 3, build: Build]> = {
  bed: [0, bed],
  "dining-table": [0, dining],
  sofa: [2, sofa],
  bathtub: [0, bathtub],
  desk: [0, desk],
  vanity: [3, vanity],
  counter: [0, counter],
  island: [0, island],
  "coffee-table": [0, coffeeTable],
  nightstand: [0, nightstand],
  wardrobe: [0, wardrobe],
  "chest-of-drawers": [0, chestOfDrawers],
  armchair: [2, armchair],
  "side-table": [0, sideTable],
  "tv-unit": [0, tvUnit],
  bookshelf: [0, bookshelf],
  console: [0, console],
  bench: [0, bench],
  rug: [0, rug],
  "round-rug": [0, roundRug],
  plant: [0, plant],
  "dining-chair": [2, diningChair],
  "bar-stool": [0, barStool],
  "sink-counter": [0, (m, w, d) => counter(m, w, d, "sink")],
  "hob-counter": [0, (m, w, d) => counter(m, w, d, "hob")],
  fridge: [0, fridge],
  "wall-cabinet": [0, wallCabinet],
  "tall-cabinet": [0, tallCabinet],
  shower: [0, shower],
  toilet: [0, toilet],
  mirror: [0, mirror],
  "air-conditioner": [0, airConditioner],
  "ceiling-fan": [0, ceilingFan],
  tv: [0, tv],
  "water-heater": [0, waterHeater],
  "washing-machine": [0, washingMachine],
  "office-chair": [2, officeChair],
  "floor-lamp": [0, floorLamp],
  "table-lamp": [0, tableLamp],
  "ceiling-light": [0, ceilingLight],
  pendant: [0, pendant],
  "bar-pendants": [0, barPendants],
  chandelier: [0, chandelier],
  "wall-light": [0, wallLight],
  "mirror-light": [0, mirrorLight],
};

/**
 * One item as merged geometry per finish, in metres. The origin is the middle of the footprint on
 * the finished floor, +X runs along its local width and +Z along its local depth. A `bare` top has nothing lying on it,
 * which makes room for a lamp.
 */
export function furnitureModel(kind: FurnitureKind | undefined, widthMm: number, depthMm: number, bare = false): readonly Part[] {
  const [turn, build] = kind ? MODELS[kind] : [0, plain] as const;
  const model = new Sculptor(turn);
  const least = SLIGHT.has(kind) ? SMALLEST_SLIGHT : SMALLEST, w = max(least, widthMm), d = max(least, depthMm);
  const [across, deep] = [w - 2 * GAP, d - 2 * GAP];
  if (turn % 2) build(model, deep, across); else build(model, across, deep);
  const parts = model.parts(widthMm / w, depthMm / d), lying = bare && kind && LYING[kind];
  return lying ? parts.filter(({ finish }) => !lying.has(finish)) : parts;
}

export type { Part } from "./shapes.ts";
