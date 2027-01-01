import {furnitureKind} from "./furniture.ts";
import type { FurnitureKind, Item, Room } from "./model.ts";

/** Every finish a person can choose, by use. The plan stores the names on the left. The labels are what people read. */
export const FINISHES = {
  floor: { boards: "Oak boards", "walnut-boards": "Walnut boards", stone: "Stone", carpet: "Carpet", tile: "Light tile", "dark-tile": "Dark tile" },
  walls: { white: "White", "warm-white": "Warm white", sage: "Sage", clay: "Clay", grey: "Soft grey", tile: "Bathroom tile" },
  fabric: { linen: "Linen", sage: "Sage", clay: "Clay", charcoal: "Charcoal", blue: "Soft blue" },
  /** The last two are looks that some furniture already had. Only those kinds offer them. */
  wood: { oak: "Oak", walnut: "Walnut", white: "Painted white", black: "Painted black", sage: "Painted sage", "oak-white": "Oak and white" },
  worktop: { stone: "Pale stone", oak: "Oak", "dark-stone": "Dark stone" },
} as const;

export type FinishUse = keyof typeof FINISHES;
export type RoomUse = "floor" | "walls";
export type ItemUse = "fabric" | "wood" | "worktop";
type Named<Use extends FinishUse> = keyof (typeof FINISHES)[Use];
export type FloorFinish = Named<"floor">;
export type WallFinish = Named<"walls">;
export type FabricFinish = Named<"fabric">;
export type WoodFinish = Named<"wood">;
export type WorktopFinish = Named<"worktop">;
/** The finishes chosen for an item. A missing one means the look its kind has always had. */
export interface ItemFinishes {
  readonly fabric?: FabricFinish;
  readonly wood?: WoodFinish;
  readonly worktop?: WorktopFinish;
}

export const ROOM_USES: readonly RoomUse[] = ["floor", "walls"];
export const ITEM_USES: readonly ItemUse[] = ["fabric", "wood", "worktop"];

const cupboards = { wood: "sage" } as const, fitted = { ...cupboards, worktop: "stone" } as const;
/** The uses each kind has, with the name of the look it has without a choice. */
const USES: Readonly<Record<FurnitureKind, ItemFinishes>> = {
  bed: { fabric: "linen", wood: "oak" }, nightstand: { wood: "oak" }, wardrobe: { wood: "oak-white" }, "chest-of-drawers": { wood: "oak-white" },
  sofa: { fabric: "linen" }, armchair: { fabric: "linen" }, "coffee-table": { wood: "oak" }, "side-table": { wood: "oak" }, "tv-unit": { wood: "oak-white" },
  bookshelf: { wood: "oak" }, console: { wood: "oak" }, bench: { fabric: "sage", wood: "oak" }, rug: { fabric: "sage" }, "round-rug": { fabric: "linen" },
  plant: {},
  "dining-table": { wood: "oak" }, "dining-chair": { fabric: "linen", wood: "oak" }, "bar-stool": { fabric: "clay", wood: "walnut" },
  counter: fitted, "sink-counter": fitted, "hob-counter": fitted, island: fitted, fridge: {}, "wall-cabinet": cupboards, "tall-cabinet": cupboards,
  bathtub: {}, shower: {}, toilet: {}, vanity: { wood: "oak", worktop: "stone" }, mirror: { wood: "oak" }, "washing-machine": {},
  desk: { wood: "oak-white" }, "office-chair": { fabric: "sage" },
  "air-conditioner": {}, "ceiling-fan": { wood: "oak" }, tv: {}, "water-heater": {},
  "floor-lamp": {}, "table-lamp": {}, "ceiling-light": {}, pendant: {}, "bar-pendants": {}, chandelier: {}, "wall-light": {}, "mirror-light": {},
};

/** The look of each use a kind has while nothing is chosen. A use that is missing here cannot be chosen. */
export const presentFinishes = (kind: FurnitureKind | undefined): ItemFinishes => kind ? USES[kind] : {};
export const isCupboard = (kind: FurnitureKind | undefined) => presentFinishes(kind).wood === "sage";

const EVERYWHERE: Readonly<Record<ItemUse, readonly string[]>> = {
  fabric: Object.keys(FINISHES.fabric), wood: ["oak", "walnut", "white", "black"], worktop: Object.keys(FINISHES.worktop),
};
/** The names an item of this kind can take for a use, its own look first if others lack it. Empty when it has no such use. */
export function itemFinishNames(kind: FurnitureKind | undefined, use: ItemUse): readonly string[] {
  const present = presentFinishes(kind)[use], names = EVERYWHERE[use];
  if (!present) return [];
  return names.includes(present) ? names : [present, ...names];
}

export const finishLabel = (use: FinishUse, name: string): string => (FINISHES[use] as Readonly<Record<string, string>>)[name] ?? name;

const WET = /\b(bath(room)?s?|en[- ]?suite|shower|wet ?room|wc|w\.c|toilet|lavatory|powder|laundry|utility|washroom|restroom)\b/i;

/** The floor of a room, or of an enclosure without a name. Until someone chooses one, wet rooms go by name. */
export function floorFinish(room: Pick<Room, "name" | "floor"> | undefined): FloorFinish {
  return room?.floor ?? (room && WET.test(room.name) ? "tile" : "boards");
}

/** The finish of the wall faces a room looks at. */
export const wallFinish = (room: Pick<Room, "walls"> | undefined): WallFinish => room?.walls ?? "white";

const shown = (value: unknown) => typeof value === "string" ? `“${value.slice(0, 40)}”` : "a value that is not a name";

/** Throws when a room or an item stores a finish that does not exist or that it cannot have. */
export function checkRoomFinishes(room: Room) {
  for (const use of ROOM_USES) {
    const name: unknown = room[use];
    if (name !== undefined && !(typeof name === "string" && Object.hasOwn(FINISHES[use], name)))
      throw new Error(`Room ${room.id} has an unknown ${use === "floor" ? "floor" : "wall"} finish: ${shown(name)}.`);
  }
}
export function checkItemFinishes(item: Item) {
  for (const use of ITEM_USES) {
    const name: unknown = item[use];
    if (name === undefined) continue;
    const kind = furnitureKind(item), names = itemFinishNames(kind, use);
    if (!names.length) throw new Error(`Furniture ${item.id} cannot have a ${use} finish, because a ${kind?.replaceAll("-", " ") ?? "piece without a kind"} has no ${use}.`);
    if (typeof name !== "string" || !names.includes(name)) throw new Error(`Furniture ${item.id} has an unknown ${use} finish: ${shown(name)}.`);
  }
}
