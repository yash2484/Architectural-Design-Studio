import type { Plan } from "../../packages/plan/model.ts";
import type { Brief } from "../../packages/layout/brief.ts";
import { draw, type Sketch } from "./build.ts";

/** Households that can get what they ask for. The witness is one home that proves it, not the best one. */
export interface Feasible { readonly id: string; readonly about: string; readonly tight: boolean; readonly brief: Brief; readonly witness: Plan }

const M2 = 1_000_000;
/** Areas are written in square metres here. */
type Wishes = Readonly<Partial<Record<keyof NonNullable<Brief["areas"]>, { readonly min?: number; readonly want?: number }>>>;
const areas = (rooms: Wishes): NonNullable<Brief["areas"]> => Object.fromEntries(Object.entries(rooms).map(([room, { min, want }]) =>
  [room, { ...min ? { min: Math.round(min * M2) } : {}, ...want ? { want: Math.round(want * M2) } : {} }]));

/** Every home is drawn with its front door in the south. The format is described in build.ts. */
const HOMES: readonly (Sketch & { readonly about: string; readonly tight?: true })[] = [
  // Two bedrooms
  { about: "a couple with a guest room", size: [8840, 8260], cols: [3360, 1900, 0], rows: [3620, 0], map: ["1B2", "LLL"], ways: "-L= L1> LB= L2<" },
  { about: "a starter home on a small plot", tight: true, size: [8010, 7830], cols: [2810, 1800, 0], rows: [3590, 0], map: ["1B2", "LLL"], ways: "-L= L1> LB= L2<", turn: 1 },
  { about: "two adults who want their rooms far apart", size: [11240, 7320], cols: [3300, 0, 3000], rows: [4400, 0], map: ["1L2", "1LB"], ways: "-L= L1= L2> LB<", turn: 2, near: [{ rooms: ["bedroom-2", "bath"], how: "wall" }] },
  { about: "a living room from front to back", size: [11480, 7640], cols: [3400, 0, 3300], rows: [4440, 0], map: ["1L2", "BLK"], ways: "-L= L1> LB< L2> LK=", turn: 3, areas: areas({ living: { min: 26 } }) },
  { about: "bedrooms behind a hall", size: [9260, 9380], cols: [3500, 0, 3100], rows: [3500, 1100, 0], map: ["1B2", "HHH", "LLL"], ways: "-L< LH~= H1> HB= H2<", outlook: "s" },
  { about: "a kitchen with a door to shut", size: [9900, 9140], cols: [3500, 2700, 400, 0], rows: [3300, 1100, 0], map: ["122B", "HHHH", "LLKK"], ways: "-L< LH~= H1> H2= HB= LK>", turn: 1, near: [{ rooms: ["kitchen", "living"], how: "door" }], skip: { 2: 3 } },
  { about: "a big room for friends", size: [9780, 9420], cols: [3350, 1100, 0], rows: [3500, 2000, 0], map: ["1HL", "BHL", "2HL"], ways: "-H= H1> HB< H2< HL~=", areas: areas({ living: { min: 36, want: 42 } }) },
  { about: "a cook who shuts the door", size: [9540, 10240], cols: [3420, 1150, 0], rows: [3600, 1900, 0], map: ["2HK", "BHL", "1HL"], ways: "-H= H2> HB= H1< HK> HL=", mirror: true, near: [{ rooms: ["bedroom-1", "bath"], how: "wall" }] },
  { about: "a terraced house", size: [6380, 13860], cols: [1800, 1100, 0], rows: [3600, 1100, 3000, 0], map: ["112", "HHH", "BHK", "LLL"], ways: "-L> LH~=:900 H1= H2= HB= HK=", neighbours: "ew", skip: { K: 3 } },
  { about: "a flat with windows on one side", tight: true, size: [9835, 7075], cols: [2815, 2810, 0], rows: [3565, 1000, 0], map: ["12L", "HHL", "BLL"], ways: "-L= LH~= H1> H2= HB<", neighbours: "esw" },
  { about: "a small house one room wide on each side", size: [7680, 8960], cols: [3480, 0], rows: [3300, 1950, 0], map: ["1L", "BL", "2L"], ways: "-L= L1> LB= L2<", turn: 2 },
  { about: "the narrowest plot on the street", tight: true, size: [7130, 9095], cols: [3005, 0], rows: [3350, 1800, 0], map: ["1L", "BL", "2L"], ways: "-L= L1> LB= L2<", turn: 1, skip: { L: 4 } },
  { about: "a weekend house with a kitchen in the back", size: [8140, 9740], cols: [3350, 0], rows: [2500, 1200, 1900, 0], map: ["1K", "1L", "BL", "2L"], ways: "-L= L1= LB= L2< LK=", mirror: true, areas: areas({ kitchen: { min: 9.5 } }) },
  { about: "a bath between two bedrooms", size: [9340, 7920], cols: [3300, 0, 3100], rows: [2300, 1100, 0], map: ["1B2", "1H2", "LLL"], ways: "-L= LH~= H1= H2= HB=", turn: 2, near: [{ rooms: ["bedroom-1", "bath"], how: "wall" }, { rooms: ["bedroom-2", "bath"], how: "wall" }] },
  { about: "retired and cooking every day", size: [9610, 8020], cols: [3420, 2200, 620, 0], rows: [2300, 1100, 0], map: ["1B22", "1H22", "LLLK"], ways: "-L= LH~= H1= H2= HB= LK=", turn: 3 },
  { about: "a bungalow without a hall", size: [9470, 8060], cols: [3050, 1900, 1200, 0], rows: [3500, 0], map: ["2B11", "LLLK"], ways: "-L= L2> LB= L1= LK<", outlook: "s" },
  { about: "a corner window for the dining table", size: [10220, 8630], cols: [3300, 2000, 0], rows: [3200, 1100, 0], map: ["2BL", "HHL", "1LL"], ways: "-L= LH~= H2> HB= H1>", turn: 1, areas: areas({ living: { want: 40 }, "bedroom-1": { min: 12 } }) },
  { about: "a long house along a slope", size: [14340, 5170], cols: [3000, 2900, 1800, 0], rows: [0, 1100], map: ["12BL", "HHHL"], ways: "-H< H1> H2= HB= HL=", outlook: "n", skip: { L: 1 } },
  { about: "a generous house for two", size: [13240, 9860], cols: [4200, 2900, 0], rows: [3900, 1200, 0], map: ["2BL", "HHL", "1KL"], ways: "-L= LH= H2> HB< H1> LK=", areas: areas({ living: { min: 40 }, "bedroom-1": { min: 16, want: 18 }, kitchen: { min: 11 } }) },
  { about: "a narrow infill house", tight: true, size: [5105, 14130], cols: [3560, 0], rows: [2805, 2820, 1800, 0], map: ["11", "2H", "BH", "LL"], ways: "-L= LH~=:800 H1=:800 H2= HB=" },
  { about: "a house with a neighbour behind it", size: [9460, 8140], cols: [3450, 2050, 0], rows: [3650, 0], map: ["1B2", "LLL"], ways: "-L< L1> LB= L2<", turn: 3, neighbours: "n" },
  { about: "a semi-detached house", size: [9920, 9170], cols: [4050, 0, 3300], rows: [3520, 1080, 0], map: ["1B2", "HHH", "LLL"], ways: "-L> LH~= H1> HB= H2<", turn: 3, neighbours: "w", areas: areas({ living: { min: 34 }, "bedroom-1": { min: 14 } }) },
  { about: "a wider terraced house", size: [6790, 13140], cols: [1950, 1150, 0], rows: [3700, 1100, 2850, 0], map: ["112", "HHH", "BHK", "LLL"], ways: "-L< LH~=:950 H1= H2= HB= HK=", turn: 1, neighbours: "ew", near: [{ rooms: ["bath", "bedroom-1"], how: "walk" }] },
  { about: "a flat on a corridor", size: [11020, 8630], cols: [2900, 2420, 1200, 0], rows: [3560, 1100, 0], map: ["211L", "HHHL", "BKHL"], ways: "-H= H2> H1< HB= HK< HL=", mirror: true, turn: 2, neighbours: "esw" },
  { about: "the smallest home with a hall", tight: true, size: [8120, 7730], cols: [2815, 1900, 0], rows: [2380, 1100, 0], map: ["1B2", "1H2", "LLL"], ways: "-L= LH~= H1= H2= HB=", skip: { 1: 4, 2: 12 } },
  { about: "a baker with a large kitchen", size: [10760, 8840], cols: [3650, 2350, 300, 0], rows: [2600, 1150, 0], map: ["2B11", "2H11", "LLLK"], ways: "-L= LH~= H1= H2= HB= LK=", turn: 1, neighbours: "e", areas: areas({ kitchen: { min: 14 } }) },
  { about: "an end flat with the stairs beside it", size: [11330, 8290], cols: [3150, 2450, 0], rows: [3250, 1150, 0], map: ["2BL", "HHL", "1LL"], ways: "-L= LH~= H2> HB= H1>", turn: 2, mirror: true, neighbours: "ns", outlook: "e" },
  { about: "a narrow house beside another", size: [5570, 14960], cols: [3850, 0], rows: [3350, 3000, 1900, 0], map: ["11", "2H", "BH", "LL"], ways: "-L= LH~=:900 H1= H2= HB=", turn: 1, neighbours: "e", near: [{ rooms: ["bath", "living"], how: "wall" }] },
  { about: "a lake house that looks away from the road", size: [8630, 10480], cols: [3620, 0], rows: [2650, 1200, 2050, 0], map: ["1K", "1L", "BL", "2L"], ways: "-L= L1= LB= L2< LK=", turn: 3 },
  { about: "the smallest home with a separate kitchen", tight: true, size: [8710, 7705], cols: [2810, 1800, 1000, 0], rows: [3600, 0], map: ["2B11", "LLLK"], ways: "-L= L2> LB= L1=:800 LK<", turn: 2 },

  // Three bedrooms
  { about: "a family with a proper entrance", size: [12380, 9690], cols: [2500, 1900, 1200, 2500, 700, 0], rows: [3300, 1100, 0], map: ["33222B", "HHHHHH", "LLHK11"], ways: "-H= H3> H2= HB= HL= HK> H1=", skip: { 2: 1 } },
  { about: "three bedrooms and no hall", size: [12080, 7650], cols: [3500, 1900, 2950, 0], rows: [3500, 0], map: ["1B23", "LLLL"], ways: "-L= L1> LB= L2= L3<", turn: 1 },
  { about: "a family on a small budget", tight: true, size: [10925, 7690], cols: [2820, 1800, 2805, 0], rows: [3575, 0], map: ["1B23", "LLLL"], ways: "-L= L1> LB= L2= L3<" },
  { about: "parents on one side and children on the other", size: [11160, 7480], cols: [3400, 0, 3200], rows: [3450, 1300, 0], map: ["1L2", "1L3", "BL3"], ways: "-L= L1= LB= L2> L3>", turn: 2, near: [{ rooms: ["bedroom-2", "bedroom-3"], how: "wall" }] },
  { about: "a kitchen at the garden", size: [11420, 9030], cols: [3400, 0, 3200], rows: [3500, 3000, 0], map: ["2LK", "3L1", "BL1"], ways: "-L= L2> L3= LB= LK> L1<", turn: 3, areas: areas({ "bedroom-1": { min: 15 } }) },
  { about: "quiet rooms behind a long hall", size: [12240, 9160], cols: [3500, 2000, 3000, 0], rows: [3400, 1100, 0], map: ["1B23", "HHHH", "LLLL"], ways: "-L> LH~= H1> HB= H2= H3<", outlook: "s", near: [{ rooms: ["bedroom-1", "bath"], how: "wall" }] },
  { about: "a family that eats in the living room", size: [12460, 8790], cols: [3620, 1980, 2990, 0], rows: [3420, 1120, 0], map: ["1B23", "HHHH", "LLLK"], ways: "-L= LH~= H1> HB= H2= H3< LK=", turn: 1 },
  { about: "a house in a row with a room at the street", size: [7040, 14230], cols: [1800, 950, 2490, 0], rows: [4300, 1100, 2700, 0], map: ["2211", "HHHH", "BKKH", "33LL"], ways: "-L> LH~=:900 H2> H1= HB= HK= L3<", neighbours: "ew" },
  { about: "a wide flat on a corridor", size: [13520, 8060], cols: [3300, 2900, 1200, 1600, 0], rows: [3450, 1100, 0], map: ["1233L", "HHHHL", "BKHLL"], ways: "-H= H1> H2= H3= HB= HK= HL=", neighbours: "esw" },
  { about: "a flat with a corner living room", size: [13450, 7410], cols: [3200, 1200, 1700, 2950, 0], rows: [3400, 1100, 0], map: ["1223L", "HHHHL", "BHLLL"], ways: "-H= H1> H2= H3= HB= HL~=", turn: 2, neighbours: "s", areas: areas({ living: { min: 34 } }) },
  { about: "children near their parents", size: [10160, 12820], cols: [3500, 1150, 0], rows: [3500, 1950, 3250, 0], map: ["1HK", "BHL", "2HL", "3HL"], ways: "-H= H1> HB= H2= H3< HK> HL=", areas: areas({ living: { min: 35 }, kitchen: { want: 15 } }) },
  { about: "a deep plot between hedges", size: [9320, 12880], cols: [3450, 1100, 0], rows: [3650, 3100, 1900, 0], map: ["1HL", "2HL", "BHL", "3HL"], ways: "-H= H1> H2= HB= H3< HL~=", turn: 3, mirror: true, outlook: "e" },
  { about: "a main bedroom apart from the others", size: [10150, 9160], cols: [2850, 1200, 2000, 0], rows: [3300, 1100, 0], map: ["33B2", "1HHH", "1LLL"], ways: "-L= LH~= H1= H3> HB= H2<", turn: 1, near: [{ rooms: ["bedroom-1", "living"], how: "wall" }] },
  { about: "a teacher who works in the bedroom", size: [11630, 9250], cols: [3050, 1900, 2800, 0], rows: [3200, 1130, 0], map: ["33B2", "1HHH", "1LLK"], ways: "-L= LH~= H1= H3> HB= H2< LK=", areas: areas({ "bedroom-1": { min: 16 } }) },
  { about: "a room for a grandparent near the door", size: [9220, 9660], cols: [3500, 2000, 0], rows: [3450, 2200, 0], map: ["1B2", "LLL", "LL3"], ways: "-L= L1> LB= L2= L3=", turn: 2 },
  { about: "a large family kitchen", size: [9520, 10930], cols: [3500, 2300, 0], rows: [3420, 3650, 0], map: ["1B2", "LLL", "KL3"], ways: "-L= L1> LB= L2= L3= LK=", turn: 3, areas: areas({ kitchen: { min: 11 } }), skip: { L: 93 } },
  { about: "a hall down the middle", size: [8920, 11120], cols: [3700, 1200, 0], rows: [3100, 900, 2100, 0], map: ["1H2", "1H3", "BH3", "LLL"], ways: "-L= LH~=:1000 H1> H2> H3= HB=", near: [{ rooms: ["bath", "living"], how: "wall" }] },
  { about: "a closed kitchen beside the front door", size: [9140, 11380], cols: [3720, 1180, 0], rows: [3150, 900, 2150, 0], map: ["1H2", "1H3", "BH3", "LLK"], ways: "-L= LH~=:950 H1> H2> H3= HB= LK=", turn: 1 },
  { about: "a long low house", size: [17470, 5290], cols: [3200, 2900, 2900, 1850, 0], rows: [0, 1150], map: ["123BL", "HHHHL"], ways: "-H< H1> H2= H3= HB= HL=", turn: 2, outlook: "e", skip: { L: 4 } },
  { about: "a farmhouse conversion", size: [19140, 5310], cols: [3300, 2900, 2900, 1800, 2500, 0], rows: [0, 1150], map: ["123BKL", "HHHHHL"], ways: "-H< H1> H2= H3= HB= HK= HL=", turn: 1, near: [{ rooms: ["kitchen", "living"], how: "wall" }] },
  { about: "a house on a corner with a blind wall", size: [13160, 10070], cols: [2700, 2100, 1250, 2600, 800, 0], rows: [3450, 1150, 0], map: ["33222B", "HHHHHH", "LLHK11"], ways: "-H= H3> H2= HB= HL= HK> H1=", turn: 3, neighbours: "w", areas: areas({ living: { min: 23 }, "bedroom-1": { min: 16, want: 17 } }) },
  { about: "a house against a wall in the back", size: [11890, 7710], cols: [3550, 0, 3300], rows: [3500, 1350, 0], map: ["1L2", "1L3", "BL3"], ways: "-L= L1= LB= L2> L3>", mirror: true, turn: 1, neighbours: "n" },
  { about: "a semi-detached family house", size: [11780, 8930], cols: [3380, 1870, 2900, 0], rows: [3480, 1050, 0], map: ["1B23", "HHHH", "LLLK"], ways: "-L= LH~= H1> HB= H2= H3< LK=", turn: 2, neighbours: "e" },
  { about: "a flat with one long front", tight: true, size: [12845, 8045], cols: [2810, 2805, 1100, 1600, 0], rows: [3580, 1000, 0], map: ["1233L", "HHHHL", "BKHLL"], ways: "-H= H1> H2= H3= HB= HK= HL=", turn: 1, neighbours: "esw", skip: { K: 3 } },
  { about: "a deep semi-detached house", size: [9870, 13290], cols: [3560, 1120, 0], rows: [3700, 1980, 3300, 0], map: ["1HK", "BHL", "2HL", "3HL"], ways: "-H= H1> HB= H2= H3< HK> HL=", turn: 1, neighbours: "e", near: [{ rooms: ["bath", "bedroom-1"], how: "wall" }] },
  { about: "a first house for four", tight: true, size: [9705, 9015], cols: [2805, 1060, 1800, 0], rows: [3010, 1000, 0], map: ["33B2", "1HHH", "1LLL"], ways: "-L= LH~= H1=:800 H3=:800 HB= H2<", mirror: true, skip: { 3: 100 } },
  { about: "a summer house in the wood", size: [10340, 9370], cols: [3900, 2250, 0], rows: [3300, 2250, 0], map: ["1B2", "LLL", "LL3"], ways: "-L= L1> LB= L2= L3=", turn: 3, areas: areas({ living: { min: 40 }, "bedroom-1": { min: 12 } }), outlook: "w" },
  { about: "a house with a blind side", size: [8480, 11060], cols: [3550, 1100, 0], rows: [3120, 900, 2120, 0], map: ["1H2", "1H3", "BH3", "LLL"], ways: "-L= LH~=:900 H1> H2> H3= HB=", turn: 2, neighbours: "w" },
  { about: "a wider house in a row", size: [7610, 14070], cols: [1900, 1150, 2650, 0], rows: [4310, 1100, 2650, 0], map: ["2211", "HHHH", "BKKH", "33LL"], ways: "-L> LH~=:900 H2> H1= HB= HK= L3<", turn: 3, neighbours: "ew", areas: areas({ living: { min: 21 } }) },
  { about: "the smallest home for three children", tight: true, size: [10330, 7555], cols: [2950, 0, 2850], rows: [3530, 1300, 0], map: ["1L2", "1L3", "BL3"], ways: "-L= L1= LB= L2> L3>" },
];

export const feasible: readonly Feasible[] = HOMES.map(({ about, tight = false, ...sketch }, i) => {
  const id = `home-${String(i + 1).padStart(2, "0")}`;
  try {
    const { brief, plan } = draw(sketch);
    return { id, about, tight, brief, witness: plan };
  } catch (error) { throw new Error(`${id}: ${error instanceof Error ? error.message : error}`); }
});
