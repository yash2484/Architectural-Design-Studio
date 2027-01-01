import { FITTED_COUNTER_MM, TWO_PILLOWS_MM } from "../../packages/plan/furniture.ts";
import type { FurnitureKind } from "../../packages/plan/model.ts";
import {
  airConditioner, armchair, at, barPendants, bathtub, bed, bench, bookshelf, CLAY, ceilingFan, ceilingLight, chair, chandelier, coffeeTable, console, desk, diningTable, drawers, fridge, hobCounter, islandSymbol, lamp,
  mirror, mirrorLight, nightstand, OAT, pendant, plant, roundRug, rug, SAGE, shower, sideTable, sinkCounter, sofa, stool, tableLamp, tallCabinet, taskChair, toilet, tv, tvUnit, vanity, wallCabinet, wallLight, wardrobe, washingMachine, waterHeater, worktop,
} from "./art.ts";

/** Art drawn at one size and scaled to another. */
const scaled = (art: string, w0: number, h0: number) => (w: number, h: number) => `<g transform="scale(${w / w0} ${h / h0})">${art}</g>`;
/** Art that faces sideways, turned so its back is at the top. */
const turned = (art: (w: number, h: number) => string, back: "left" | "right") => (w: number, h: number) =>
  back === "left" ? at(w, 0, art(h, w), 90) : at(0, h, art(h, w), -90);

/** The plan symbol of each kind, from the upper left corner of its own footprint. `variant` only changes how covers lie. */
const SYMBOLS: Readonly<Record<FurnitureKind, (w: number, h: number, variant: boolean) => string>> = {
  bed: (w, h, variant) => w < TWO_PILLOWS_MM ? scaled(bed([0, 0, 900, 2000], variant, 1), 900, 2000)(w, h) : scaled(bed([0, 0, 1600, 2000], variant), 1600, 2000)(w, h),
  nightstand: scaled(nightstand(0, 0), 420, 400),
  wardrobe: turned((w, h) => wardrobe([0, 0, w, h]), "right"),
  "chest-of-drawers": drawers,
  sofa: scaled(sofa([0, 0, 2180, 900]), 2180, 900),
  armchair: scaled(at(410, 380, armchair(0, 0, 0, 1, CLAY)), 820, 770),
  "coffee-table": scaled(coffeeTable([0, 0, 990, 990]), 990, 990),
  "side-table": scaled(sideTable(215, 215), 430, 430),
  "tv-unit": tvUnit,
  bookshelf: turned((w, h) => scaled(bookshelf([0, 0, 330, h]), 330, h)(w, h), "left"),
  console,
  bench,
  // The fringe is on the short sides and inside the footprint.
  rug: (w, h) => {
    const across = (long: number, short: number) => { const fringe = Math.min(55, short * 0.04); return rug([fringe, 0, long - 2 * fringe, short], "weave-sage", "weave-linen", fringe); };
    return w >= h ? across(w, h) : at(w, 0, across(h, w), 90);
  },
  "round-rug": scaled(roundRug(560, 560, 560, "weave-linen", "weave-clay"), 1120, 1120),
  plant: scaled(plant(300, 300, 300, 1), 600, 600),
  "dining-table": scaled(diningTable([0, 0, 1340, 1800]), 1340, 1800),
  "dining-chair": scaled(at(210, 224, chair(0, 0, 0, OAT)), 420, 500),
  "bar-stool": scaled(stool(205, 205), 410, 410),
  counter: worktop,
  // A counter too narrow for its sink or hob is a plain one, as in 3D.
  "sink-counter": (w, h) => (w < FITTED_COUNTER_MM ? worktop : sinkCounter)(w, h),
  "hob-counter": (w, h) => (w < FITTED_COUNTER_MM ? worktop : hobCounter)(w, h),
  island: scaled(islandSymbol(1700, 750), 1700, 750),
  fridge,
  "wall-cabinet": wallCabinet,
  "tall-cabinet": tallCabinet,
  bathtub: scaled(bathtub([0, 0, 2200, 950]), 2200, 950),
  shower,
  "washing-machine": washingMachine,
  toilet: scaled(at(250, 0, toilet()), 500, 740),
  vanity: scaled(vanity([0, 0, 700, 1200]), 700, 1200),
  mirror: (w, h) => scaled(mirror(w * 40 / h, 40), w * 40 / h, 40)(w, h),
  "air-conditioner": (w, h) => scaled(airConditioner(w * 220 / h, 220), w * 220 / h, 220)(w, h),
  "ceiling-fan": scaled(ceilingFan(600), 1200, 1200),
  tv: (w, h) => scaled(tv(w * 60 / h, 60), w * 60 / h, 60)(w, h),
  "water-heater": scaled(waterHeater(400, 400), 400, 400),
  desk: scaled(desk([0, 0, 1400, 700], 0), 1400, 700),
  "office-chair": scaled(at(345, 298, taskChair(0, 0, 0, SAGE)), 690, 660),
  "floor-lamp": scaled(lamp(160, 160, 160), 320, 320),
  "table-lamp": scaled(tableLamp(130), 260, 260),
  "ceiling-light": scaled(ceilingLight(200), 400, 400),
  pendant: scaled(pendant(250), 500, 500),
  "bar-pendants": barPendants,
  chandelier: scaled(chandelier(900, 800), 900, 800),
  "wall-light": scaled(wallLight(160, 140), 160, 140),
  "mirror-light": (w, h) => scaled(mirrorLight(w * 90 / h, 90), w * 90 / h, 90)(w, h),
};

export function furnitureSymbol(kind: FurnitureKind | undefined, width: number, height: number, id = ""): string {
  return kind ? SYMBOLS[kind](width, height, id === "item-1") : "";
}

/** A kind as people say it, in the middle of a sentence. */
export const furnitureName = (kind: FurnitureKind | undefined) => kind?.replaceAll("-", " ").replace(/^tv/, "TV").replace(/^pendant$/, "pendant lamp");

export const FURNITURE_GROUPS = ["Sleeping", "Living", "Dining", "Kitchen", "Bath", "Work", "Lighting"] as const;
export type FurnitureGroup = (typeof FURNITURE_GROUPS)[number];
export interface FurnitureCatalogEntry {
  /** Unique, unlike `kind`: a kind can be offered in more than one size. */
  readonly id: string;
  readonly kind: FurnitureKind;
  readonly name: string;
  /** Footprint in millimetres, as placed without a turn. */
  readonly width: number;
  readonly height: number;
  /** SVG markup that fills `0 0 width height`. It needs the patterns of `furnitureArtDefinitions`. */
  readonly symbol: string;
  readonly group: FurnitureGroup;
  /** Lower-case words people may search for that the name does not contain. */
  readonly words: readonly string[];
}

const OFFERED: readonly (readonly [group: FurnitureGroup, id: string, kind: FurnitureKind, name: string, width: number, height: number, words: string])[] = [
  ["Sleeping", "double-bed", "bed", "Double bed", 1600, 2000, "queen king mattress bedroom"],
  ["Sleeping", "single-bed", "bed", "Single bed", 900, 2000, "twin child guest mattress bedroom"],
  ["Sleeping", "nightstand", "nightstand", "Nightstand", 450, 400, "bedside table lamp bedroom"],
  ["Sleeping", "wardrobe", "wardrobe", "Wardrobe", 1500, 600, "closet clothes cupboard storage bedroom"],
  ["Sleeping", "chest-of-drawers", "chest-of-drawers", "Chest of drawers", 1000, 480, "dresser clothes storage bedroom"],
  ["Living", "sofa", "sofa", "Sofa", 2180, 900, "couch settee seat"],
  ["Living", "armchair", "armchair", "Armchair", 820, 770, "lounge reading seat"],
  ["Living", "coffee-table", "coffee-table", "Coffee table", 900, 900, "low round"],
  ["Living", "side-table", "side-table", "Side table", 450, 450, "end round lamp"],
  ["Living", "tv", "tv", "TV", 1230, 60, "television telly flat screen led wall mounted bedroom"],
  ["Living", "tv-unit", "tv-unit", "TV unit", 1800, 420, "television media stand screen"],
  ["Living", "bookshelf", "bookshelf", "Bookshelf", 1000, 330, "bookcase books shelves storage"],
  ["Living", "console", "console", "Console table", 1100, 330, "hall entry hallway sideboard"],
  ["Living", "bench", "bench", "Bench", 1200, 340, "hall entry hallway seat shoes"],
  ["Living", "rug", "rug", "Rug", 2400, 1700, "carpet mat runner"],
  ["Living", "round-rug", "round-rug", "Round rug", 1600, 1600, "carpet mat circle"],
  ["Living", "plant", "plant", "Plant", 600, 600, "pot green leaves"],
  ["Living", "ceiling-fan", "ceiling-fan", "Ceiling fan", 1200, 1200, "overhead blades air cooling breeze electric appliance bedroom"],
  ["Living", "air-conditioner", "air-conditioner", "Air conditioner", 900, 220, "ac aircon airconditioner conditioning split indoor unit cooling cooler wall appliance bedroom"],
  ["Dining", "dining-table", "dining-table", "Dining table", 1340, 1800, "eat kitchen"],
  ["Dining", "dining-chair", "dining-chair", "Dining chair", 420, 500, "seat kitchen"],
  ["Dining", "bar-stool", "bar-stool", "Bar stool", 400, 400, "counter island seat breakfast"],
  ["Kitchen", "counter", "counter", "Counter", 1200, 600, "worktop cupboard cabinet base unit"],
  ["Kitchen", "sink-counter", "sink-counter", "Sink counter", 1600, 600, "tap basin washing dishwasher worktop"],
  ["Kitchen", "hob-counter", "hob-counter", "Hob counter", 1600, 600, "stove cooker cooktop oven range worktop"],
  ["Kitchen", "island", "island", "Kitchen island", 1700, 750, "worktop breakfast bar"],
  ["Kitchen", "fridge", "fridge", "Fridge", 600, 650, "refrigerator freezer tall appliance"],
  ["Kitchen", "wall-cabinet", "wall-cabinet", "Wall cabinet", 800, 350, "cupboard upper overhead hanging storage"],
  ["Kitchen", "tall-cabinet", "tall-cabinet", "Tall cabinet", 600, 600, "pantry larder cupboard broom storage"],
  ["Bath", "bathtub", "bathtub", "Bathtub", 1700, 750, "tub bathroom soak"],
  ["Bath", "shower", "shower", "Shower", 900, 900, "glass cubicle tray bathroom"],
  ["Bath", "toilet", "toilet", "Toilet", 400, 680, "wc loo lavatory bathroom"],
  ["Bath", "vanity", "vanity", "Vanity", 550, 950, "washbasin sink bathroom basin tap"],
  ["Bath", "mirror", "mirror", "Mirror", 700, 40, "looking glass wall bathroom washbasin hall hallway dressing bedroom"],
  ["Bath", "washing-machine", "washing-machine", "Washing machine", 600, 600, "washer laundry utility appliance"],
  ["Bath", "water-heater", "water-heater", "Water heater", 400, 400, "geyser boiler hot tank storage cylinder electric wall appliance bathroom"],
  ["Work", "desk", "desk", "Work desk", 1400, 700, "office study computer table"],
  ["Work", "office-chair", "office-chair", "Office chair", 690, 660, "swivel task desk study seat"],
  ["Lighting", "ceiling-light", "ceiling-light", "Ceiling light", 400, 400, "lamp bulb flush round overhead bathroom hall hallway bedroom kitchen"],
  ["Lighting", "pendant", "pendant", "Pendant lamp", 500, 500, "light bulb hanging overhead ceiling dining"],
  ["Lighting", "bar-pendants", "bar-pendants", "Bar pendants", 1400, 240, "lamps lights bulbs hanging overhead ceiling rail island kitchen breakfast"],
  ["Lighting", "chandelier", "chandelier", "Chandelier", 900, 800, "lamp light bulbs hanging overhead ceiling arms living dining"],
  ["Lighting", "wall-light", "wall-light", "Wall light", 160, 140, "lamp bulb sconce bedside bedroom hall hallway reading"],
  ["Lighting", "mirror-light", "mirror-light", "Mirror light", 600, 90, "lamp bulb wall bar vanity bathroom washbasin"],
  ["Lighting", "table-lamp", "table-lamp", "Table lamp", 260, 260, "light bulb desk bedside reading"],
  ["Lighting", "floor-lamp", "floor-lamp", "Floor lamp", 400, 400, "light bulb standing reading"],
];

/** Everything a person can place, in the order of `FURNITURE_GROUPS`. */
export function furnitureCatalog(): FurnitureCatalogEntry[] {
  return OFFERED.map(([group, id, kind, name, width, height, words]) =>
    ({ id, kind, name, width, height, symbol: furnitureSymbol(kind, width, height), group, words: words.split(" ") }));
}
