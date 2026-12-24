import { type FabricFinish, type ItemFinishes, presentFinishes, type WoodFinish, type WorktopFinish } from "../../packages/plan/finishes.ts";
import { furnitureKind } from "../../packages/plan/furniture.ts";
import type { Item } from "../../packages/plan/model.ts";
import type { Finish } from "./finishes.ts";

const FABRIC: Readonly<Record<FabricFinish, Finish>> = { linen: "linen", sage: "sage", clay: "clay", charcoal: "charcoal", blue: "blue" };
const WOOD: Readonly<Record<WoodFinish, readonly [Finish, ...Finish[]]>> =
  { oak: ["oak"], walnut: ["walnut"], white: ["painted"], black: ["black"], sage: ["sage"], "oak-white": ["oak", "painted"] };
const WORKTOP: Readonly<Record<WorktopFinish, Finish>> = { stone: "stone", oak: "oak", "dark-stone": "dark-stone" };

/**
 * The material of each part of an item. Models are built in the present look of their kind, and a choice only swaps
 * the materials of its use, so every item of a kind and size shares one model. A choice of the present look swaps nothing.
 */
export function dressing(item: Item): (part: Finish) => Finish {
  const present: ItemFinishes = presentFinishes(furnitureKind(item)), swaps = new Map<Finish, Finish>();
  const { fabric, wood, worktop } = item;
  if (fabric && present.fabric && fabric !== present.fabric) {
    // A cushion or throw in the same colour would disappear, so it turns to linen.
    swaps.set(FABRIC[fabric], "linen");
    swaps.set(FABRIC[present.fabric], FABRIC[fabric]);
  }
  if (wood && present.wood && wood !== present.wood) {
    // Legs, handles and gaps are walnut. On walnut fronts they turn dark to stay visible.
    if (wood === "walnut") swaps.set("walnut", "graphite");
    for (const part of WOOD[present.wood]) swaps.set(part, WOOD[wood][0]);
  }
  if (worktop && present.worktop && worktop !== present.worktop) swaps.set(WORKTOP[present.worktop], WORKTOP[worktop]);
  return part => swaps.get(part) ?? part;
}
