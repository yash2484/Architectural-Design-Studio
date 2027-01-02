import type { ItemFinishes } from "../packages/plan/finishes.ts";
import type { Item, Opening, Plan, Room, Wall } from "../packages/plan/model.ts";
import { around, piece } from "./willow.ts";

// Clear interior origin at the building corridor, as in Willow. The apartment steps around the lift core in the
// north-west and is L-shaped in the south, so that the rooms at the inner corner need no daylight: they are the wet ones.
//
//        lift core | toilet  FOYER   |  HALL      | bed 2
//        ----------+-----------------+ utility    | baths
//        LIVING     DINING  KITCHEN  | store,bath | bed 3
//        -- facade -----------------+ bed 4      | bed 5
//                                    | MASTER SUITE
function wall(id: string, x: number, y: number, u: number, v: number, thickness = 100): Wall {
  return { id, start: { x, y }, end: { x: u, y: v }, thickness };
}

const walls: readonly Wall[] = [
  // Shared with the building, so they have no windows.
  wall("corridor", 6050, -100, 23500, -100, 200),
  wall("core-east", 6050, -100, 6050, 2400, 200),
  wall("core-south", -100, 2400, 6050, 2400, 200),
  wall("neighbour", -100, 2400, -100, 8100, 200),
  // Facades.
  wall("facade-living", -100, 8100, 13700, 8100, 200),
  wall("facade-west", 13700, 8100, 13700, 16700, 200),
  wall("facade-south", 13700, 16700, 23500, 16700, 200),
  wall("facade-east", 23500, -100, 23500, 16700, 200),
  // Inside. The engine keeps walls on one line together, so partitions that people will want to move stand 50 mm beside
  // the line of the next wall.
  wall("service", 6050, 2400, 17450, 2400, 150),
  wall("wing", 13700, -100, 13700, 8100, 150),
  wall("toilet-east", 8050, -100, 8050, 2400),
  wall("living-dining", 6100, 2400, 6100, 8100),
  wall("dining-kitchen", 10150, 2400, 10150, 8100),
  wall("utility-store", 15950, 2400, 15950, 5400),
  wall("shared-bath-north", 13700, 5400, 17450, 5400),
  wall("bedroom-4-north", 13700, 8100, 17450, 8100),
  wall("hall-west", 17450, 2400, 17450, 12250),
  wall("hall-east", 18750, -100, 18750, 12250),
  wall("bedroom-2-south", 18750, 3550, 23500, 3550),
  wall("bath-divider", 21100, 3550, 21100, 5550),
  wall("bedroom-3-north", 18750, 5550, 23500, 5550),
  wall("bedroom-3-south", 18750, 9150, 23500, 9150),
  wall("suite-north", 13700, 12250, 23500, 12250),
  wall("suite", 17500, 12250, 17500, 16700),
  wall("dressing-south", 13700, 14150, 17500, 14150),
];

/** An opening whose first jamb is at `from`, an x on a horizontal wall and a y on a vertical one. */
function opening(id: string, host: string, kind: Opening["kind"], from: number, width: number, hinge?: Opening["hinge"], swing?: Opening["swing"]): Opening {
  const run = walls.find((each) => each.id === host);
  if (!run) throw new Error(`Missing wall ${host}`);
  const offset = from - (run.start.y === run.end.y ? run.start.x : run.start.y);
  return { id, host, kind, offset, width, ...(hinge && { hinge }), ...(swing && { swing }) };
}

const openings: readonly Opening[] = [
  // The open leaf stands between the visitor and the private hall.
  opening("front-door", "corridor", "door", 11300, 1000, "max", "positive"),
  opening("guest-toilet-door", "toilet-east", "door", 1400, 750, "max", "negative"),
  opening("foyer-dining", "service", "passage", 8400, 1300),
  opening("foyer-kitchen", "service", "door", 10450, 850, "min", "positive"),
  opening("foyer-hall", "wing", "passage", 800, 1300),
  opening("living-dining-opening", "living-dining", "passage", 3600, 3000),
  opening("dining-kitchen-opening", "dining-kitchen", "passage", 3500, 1500),
  opening("utility-door", "wing", "door", 2600, 800, "min", "positive"),
  opening("store-door", "service", "door", 16300, 800, "max", "positive"),
  opening("shared-bath-door", "hall-west", "door", 5600, 750, "min", "negative"),
  opening("bedroom-2-door", "hall-east", "door", 2450, 900, "max", "positive"),
  opening("bath-2-door", "bedroom-2-south", "door", 21300, 750, "min", "positive"),
  opening("bedroom-3-door", "hall-east", "door", 8150, 900, "max", "positive"),
  opening("bath-3-door", "bedroom-3-north", "door", 19000, 750, "min", "negative"),
  opening("bedroom-4-door", "hall-west", "door", 11200, 900, "max", "negative"),
  opening("bedroom-5-door", "hall-east", "door", 9300, 900, "min", "positive"),
  opening("master-door", "suite-north", "door", 17650, 900, "min", "positive"),
  opening("dressing-opening", "suite", "passage", 13200, 850),
  opening("master-bath-door", "dressing-south", "door", 16500, 800, "max", "positive"),
  opening("living-window", "facade-living", "window", 1000, 4000),
  opening("dining-window", "facade-living", "window", 6900, 2400),
  opening("kitchen-window", "facade-living", "window", 11000, 1800),
  opening("bedroom-4-window", "facade-west", "window", 9000, 2000),
  opening("dressing-window", "facade-west", "window", 13100, 800),
  opening("master-bath-window", "facade-west", "window", 15100, 1200),
  opening("master-window-south", "facade-south", "window", 19000, 3200),
  opening("master-window-east", "facade-east", "window", 13500, 1500),
  opening("bedroom-5-window", "facade-east", "window", 9900, 1800),
  opening("bedroom-3-window", "facade-east", "window", 6300, 2000),
  opening("bath-2-window", "facade-east", "window", 4500, 600),
  opening("bedroom-2-window", "facade-east", "window", 700, 2000),
];

function room(id: string, name: string, x: number, y: number, floor: NonNullable<Room["floor"]>, finish: NonNullable<Room["walls"]>): Room {
  return { id, name, anchor: { x, y }, floor, walls: finish };
}

const rooms: readonly Room[] = [
  room("foyer", "Foyer", 10150, 1320, "stone", "warm-white"),
  room("guest-toilet", "Guest toilet", 7050, 1000, "dark-tile", "clay"),
  room("living", "Living room", 2300, 3500, "walnut-boards", "warm-white"),
  room("dining", "Dining room", 8100, 3500, "walnut-boards", "warm-white"),
  room("kitchen", "Kitchen", 12000, 4100, "stone", "white"),
  room("utility", "Utility", 14600, 4000, "tile", "white"),
  room("store", "Store", 16850, 4100, "stone", "white"),
  room("hall", "Hall", 15700, 1650, "walnut-boards", "warm-white"),
  room("shared-bath", "Shared bath", 15600, 7000, "tile", "tile"),
  room("bedroom-2", "Bedroom 2", 21000, 2850, "carpet", "grey"),
  room("bath-2", "Bath 2", 22460, 4520, "dark-tile", "tile"),
  room("bath-3", "Bath 3", 19480, 4530, "dark-tile", "tile"),
  room("bedroom-3", "Bedroom 3", 21000, 6590, "carpet", "sage"),
  room("bedroom-4", "Bedroom 4", 15500, 11000, "carpet", "warm-white"),
  room("bedroom-5", "Bedroom 5 (study)", 20500, 10900, "boards", "grey"),
  room("master", "Master bedroom", 19600, 15600, "walnut-boards", "clay"),
  room("dressing", "Dressing", 15500, 13600, "walnut-boards", "warm-white"),
  room("master-bath", "Master bath", 15600, 15300, "stone", "tile"),
];

type Placed = Omit<Item, "id">;
const styled = (finishes: ItemFinishes, ...pieces: Placed[]): Placed[] => pieces.map((each) => ({ ...each, ...finishes }));
const walnut = { wood: "walnut" } as const, black = { wood: "black" } as const;
/** Cabinets below the worktop, in the kitchen and the utility room. */
const fitted = { wood: "walnut", worktop: "dark-stone" } as const;

// Storage, beds and fittings have their back at the top at 0°, right at 90°, below at 180° and left at 270°.
// Seats look up at 0°, right at 90°, down at 180° and left at 270°. A vanity starts with its back on the right.
const items: readonly Placed[] = [
  // Foyer
  piece("rug", [9000, 750, 2300, 1100]),
  ...styled({ wood: "walnut", fabric: "charcoal" }, piece("bench", [9100, 0, 1300, 360])),
  ...styled(walnut, piece("console", [11600, 1995, 1300, 330], 180)),
  ...styled(walnut, piece("wardrobe", [12525, 0, 1100, 600])),
  // Guest toilet
  piece("toilet", [6850, 0, 400, 680]),
  ...styled({ wood: "black", worktop: "dark-stone" }, piece("vanity", [6150, 1050, 480, 850], 180)),
  // Living
  ...styled({ fabric: "charcoal" }, piece("rug", [900, 3800, 3700, 2900])),
  ...styled(black, piece("tv-unit", [0, 4050, 420, 2400], 270)),
  ...styled({ fabric: "linen" }, piece("sofa", [3650, 3950, 950, 2600], 270)),
  ...styled(walnut, piece("coffee-table", around(2350, 5250, 1000)), piece("side-table", around(4150, 6850, 450))),
  ...styled({ fabric: "clay" }, ...[1150, 2350].map((x) => piece("armchair", [x, 6900, 820, 770]))),
  ...styled(walnut, ...[1000, 2800].map((x) => piece("bookshelf", [x, 2500, 1800, 330]))),
  piece("floor-lamp", around(4150, 3650, 400)),
  piece("plant", around(5550, 7500, 720)),
  // Dining
  ...styled({ fabric: "linen" }, piece("rug", [6700, 3950, 2800, 3300])),
  ...styled(walnut, piece("dining-table", [7550, 4350, 1100, 2500])),
  ...styled({ wood: "walnut", fabric: "charcoal" },
    ...[4850, 5600, 6350].flatMap((y) => [piece("dining-chair", [7230, y - 210, 500, 420], 90), piece("dining-chair", [8470, y - 210, 500, 420], 270)]),
    piece("dining-chair", [7890, 4030, 420, 500], 180), piece("dining-chair", [7890, 6670, 420, 500])),
  ...styled(walnut, piece("chest-of-drawers", [6400, 2475, 1700, 450])),
  piece("plant", around(9650, 7550, 660)),
  // Kitchen
  piece("fridge", [12975, 3550, 650, 700], 90),
  ...styled(black, piece("tall-cabinet", [13025, 4250, 600, 600], 90)),
  ...styled(fitted, piece("counter", [13025, 4850, 600, 500], 90), piece("hob-counter", [13025, 5350, 600, 1400], 90), piece("counter", [13025, 6750, 600, 650], 90)),
  ...styled(fitted, piece("counter", [10200, 7400, 1000, 600], 180), piece("sink-counter", [11200, 7400, 1600, 600], 180), piece("counter", [12800, 7400, 825, 600], 180)),
  ...styled(black, ...[4850, 5650, 6450].map((y) => piece("wall-cabinet", [13275, y, 350, 800], 90))),
  ...styled(fitted, piece("island", [11200, 4750, 750, 1650], 270)),
  ...styled({ wood: "black", fabric: "charcoal" }, ...[5250, 5900].map((y) => piece("bar-stool", around(11080, y, 400)))),
  // Utility
  ...styled(fitted, piece("sink-counter", [15300, 2475, 600, 1400], 90), piece("counter", [15300, 4475, 600, 875], 90)),
  piece("washing-machine", [15300, 3875, 600, 600], 90),
  ...styled(black, piece("tall-cabinet", [13775, 4750, 700, 600], 180)),
  // Store
  ...styled(walnut, piece("bookshelf", [16000, 3500, 330, 1800], 270)),
  ...styled({ wood: "white" }, piece("tall-cabinet", [16700, 4750, 700, 600], 180)),
  // Hall
  ...styled(walnut, piece("bookshelf", [14100, 0, 2200, 330])),
  ...styled({ fabric: "sage" }, piece("armchair", [16550, 60, 820, 770], 180)),
  piece("plant", around(18350, 350, 520)),
  ...styled({ fabric: "clay" }, ...[3300, 7300].map((y) => piece("rug", [17750, y, 700, 3000]))),
  // Shared bath
  piece("bathtub", [13775, 6350, 750, 1700], 90),
  piece("shower", [13775, 5450, 900, 900]),
  piece("toilet", [15000, 7370, 400, 680], 180),
  ...styled({ wood: "walnut", worktop: "stone" }, piece("vanity", [15900, 7550, 1300, 500], 90)),
  // Bedroom 2
  ...styled({ wood: "black", fabric: "blue" }, piece("bed", [20500, 0, 1600, 2050])),
  ...styled(black, ...[20030, 22120].map((x) => piece("nightstand", [x, 0, 450, 400]))),
  ...styled({ fabric: "charcoal" }, piece("rug", [20050, 1000, 2500, 1500])),
  ...styled(black, piece("wardrobe", [18800, 100, 600, 2100], 270)),
  ...styled(black, piece("desk", [22750, 2050, 650, 1300], 90)),
  ...styled({ fabric: "charcoal" }, piece("office-chair", [22130, 2370, 660, 690], 90)),
  // Bath 2
  piece("shower", [21150, 4600, 900, 900], 180),
  piece("toilet", [22300, 4820, 400, 680], 180),
  ...styled({ wood: "black", worktop: "stone" }, piece("vanity", [22900, 3650, 500, 850])),
  // Bath 3
  piece("toilet", [19300, 3600, 400, 680]),
  piece("shower", [20150, 3600, 900, 900]),
  ...styled({ wood: "walnut", worktop: "stone" }, piece("vanity", [20550, 4600, 500, 850])),
  // Bedroom 3
  ...styled({ wood: "walnut", fabric: "sage" }, piece("bed", [20600, 7050, 1600, 2050], 180)),
  ...styled(walnut, ...[20130, 22220].map((x) => piece("nightstand", [x, 8700, 450, 400], 180))),
  ...styled({ fabric: "linen" }, piece("rug", [20100, 6800, 2600, 1500])),
  ...styled(walnut, piece("wardrobe", [20100, 5600, 2200, 600])),
  ...styled({ fabric: "clay" }, piece("armchair", [22550, 6500, 770, 820], 270)),
  // Bedroom 4
  ...styled({ wood: "walnut", fabric: "clay" }, piece("bed", [14600, 8150, 1600, 2050])),
  ...styled(walnut, ...[14130, 16220].map((x) => piece("nightstand", [x, 8150, 450, 400]))),
  ...styled({ fabric: "linen" }, piece("rug", [14150, 9100, 2500, 1500])),
  ...styled(walnut, piece("wardrobe", [13800, 11600, 2400, 600], 180)),
  ...styled(walnut, piece("chest-of-drawers", [16920, 9300, 480, 1100], 90)),
  // Bedroom 5, a study that sleeps one guest
  ...styled({ wood: "oak", fabric: "blue" }, piece("bed", [19900, 9200, 2050, 950], 270)),
  ...styled({ wood: "oak" }, piece("desk", [22700, 9950, 700, 1700], 90), piece("bookshelf", [20350, 11870, 2300, 330], 180)),
  ...styled({ fabric: "blue" }, piece("office-chair", [22080, 10450, 660, 690], 90)),
  ...styled({ wood: "oak" }, piece("wardrobe", [18800, 11600, 1500, 600], 180)),
  // Master bedroom
  ...styled({ wood: "walnut", fabric: "charcoal" }, piece("bed", [19900, 12300, 1800, 2150])),
  ...styled(walnut, ...[19420, 21730].map((x) => piece("nightstand", [x, 12300, 450, 420]))),
  ...styled({ fabric: "linen" }, piece("rug", [19300, 13300, 3000, 1900])),
  ...styled({ wood: "walnut", fabric: "clay" }, piece("bench", [20100, 14500, 1400, 420], 180)),
  ...styled(walnut, piece("chest-of-drawers", [17550, 14700, 480, 1500], 270)),
  ...styled({ fabric: "linen" }, piece("armchair", [22350, 14950, 770, 820], 270)),
  ...styled(walnut, piece("side-table", around(22750, 16050, 430))),
  // Dressing
  ...styled(walnut, ...[13800, 15625].map((x) => piece("wardrobe", [x, 12300, 1825, 600])), piece("chest-of-drawers", [13800, 13000, 480, 1050], 270)),
  // Master bath
  piece("bathtub", [13800, 14800, 800, 1800], 90),
  piece("shower", [16550, 15700, 900, 900], 180),
  ...styled({ wood: "walnut", worktop: "dark-stone" }, piece("vanity", [14650, 14200, 1600, 520], 270)),
  piece("toilet", [15400, 15920, 400, 680], 180),
  // Lights came last, so everything before them keeps its ID.
  // Foyer, hall, utility, store and dressing
  ...[[9600, 1250], [12000, 1250], [15600, 1250], [18100, 1250], [18100, 4400], [18100, 7600], [18100, 10800], [14650, 3900], [16800, 3700], [15600, 13400]]
    .map(([x = 0, y = 0]) => piece("ceiling-light", around(x, y, 400))),
  // Living, dining and kitchen
  piece("chandelier", [1900, 4850, 900, 800]),
  ...[5000, 6200].map((y) => piece("pendant", around(8100, y, 500))),
  piece("bar-pendants", [11455, 4875, 240, 1400], 90),
  piece("ceiling-light", around(11900, 3300, 400)),
  // Baths, with a light over each washbasin
  ...[[7150, 1250], [15300, 6700], [22300, 4350], [19700, 4600], [15500, 15400]].map(([x = 0, y = 0]) => piece("ceiling-light", around(x, y, 400))),
  piece("mirror-light", [6150, 1175, 90, 600], 270),
  piece("mirror-light", [16250, 7960, 600, 90], 180),
  ...[[23310, 3775], [20960, 4725]].map(([x = 0, y = 0]) => piece("mirror-light", [x, y, 90, 600], 90)),
  piece("mirror-light", [15050, 14200, 800, 90]),
  // The lamps on the desks, where their symbol shows one, and a reading light at the guest bed
  piece("table-lamp", around(23220, 3210, 260)),
  piece("table-lamp", around(23210, 11470, 260)),
  piece("wall-light", [20150, 9200, 160, 140]),
  // A mirror over each washbasin, and one in the foyer
  piece("mirror", [6150, 1125, 40, 700], 270),
  ...styled(walnut, piece("mirror", [16050, 8010, 1000, 40], 180)),
  ...styled(black, piece("mirror", [23360, 3725, 40, 700], 90)),
  ...styled(walnut, piece("mirror", [21010, 4675, 40, 700], 90)),
  ...styled(walnut, piece("mirror", [14850, 14200, 1200, 40])),
  ...styled(walnut, piece("mirror", [11850, 2285, 800, 40], 180)),
];

/** A furnished apartment on one level of a building: five bedrooms, a foyer, living and dining rooms and a kitchen. */
export const banyanPlan: Plan = {
  revision: 0,
  level: { id: "ground", elevation: 0 },
  home: "apartment",
  walls,
  openings,
  rooms,
  items: items.map((item, i) => ({ ...item, id: `banyan-${i + 1}` })),
  furnished: true,
};
