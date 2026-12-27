import type { Brief, Side } from "../../packages/layout/brief.ts";
import { needed, smallest } from "./check.ts";

/** Requests that no layout can meet. Each proof uses only the rules in packages/layout/README.md. */
export interface Contradiction { readonly id: string; readonly by: keyof ReturnType<typeof bounds>; readonly brief: Brief; readonly proof: string }

const SQUARE = { living: 3600, kitchen: 2400, bath: 1800, "bedroom-1": 2800, "bedroom-2": 2800, "bedroom-3": 2800 } as const;

/**
 * What every layout needs and what the outline has, in four ways. Need above have is a contradiction.
 *
 * - `floor`: the smallest areas add up to more than the floor inside the outside walls, (width - 400) x (depth - 400).
 *   The main bedroom is at least as large as the largest `min` of the others.
 * - `walls`: rooms are at least 100 mm apart. Let every room grow by 50 mm on all sides, corners included. The grown
 *   rooms still do not overlap, and they lie in (width - 300) x (depth - 300). A room of area A in any shape grows to at
 *   least (√A + 100)², which is what a square does (Brunn-Minkowski).
 * - `row`: two rooms cannot lie behind one another if their clear squares and a 100 mm wall take more than the inside
 *   depth. If that holds for every two rooms of a group, their squares lie side by side with walls between them.
 * - `front`: a room with 1,200 mm of window needs 1,400 mm of wall with the 100 mm at both ends, more if the window is in
 *   several parts, and there is a 100 mm wall between two rooms on the same side. A front door on such a side takes 900 mm more.
 */
export function bounds(brief: Brief) {
  const rooms = needed(brief), beds = Math.max(...rooms.filter(room => room.startsWith("bedroom")).map(room => smallest(brief, room)));
  const areas = rooms.map(room => room === "bedroom-1" ? beds : smallest(brief, room)), sum = (values: readonly number[]) => values.reduce((a, b) => a + b, 0);
  const inside = { x: brief.width - 400, y: brief.depth - 400 }, sides = rooms.map(room => SQUARE[room]).sort((a, b) => b - a);
  const row = (long: number, deep: number) => {
    // The largest rooms of which even the two smallest do not fit behind one another.
    let count = 1;
    while (count < sides.length && (sides[count - 1] as number) + (sides[count] as number) + 100 > deep) count++;
    return { need: sum(sides.slice(0, count)) + 100 * (count - 1), have: long };
  };
  const rows = [row(inside.x, inside.y), row(inside.y, inside.x)] as const;
  const free = (["north", "east", "south", "west"] as const).filter((side: Side) => !brief.neighbours?.includes(side)), windows = brief.bedrooms + 1;
  return {
    floor: { need: sum(areas), have: inside.x * inside.y },
    walls: { need: sum(areas.map(area => (Math.sqrt(area) + 100) ** 2)), have: (brief.width - 300) * (brief.depth - 300) },
    row: rows[0].need - rows[0].have > rows[1].need - rows[1].have ? rows[0] : rows[1],
    front: { need: 1400 * windows + 100 * Math.max(0, windows - free.length) + (free.includes(brief.entry) ? 900 : 0), have: sum(free.map(side => side === "north" || side === "south" ? inside.x : inside.y)) },
  };
}

const M2 = 1_000_000;
const home = (width: number, depth: number, bedrooms: 2 | 3, kitchen: Brief["kitchen"], entry: Side, more: Pick<Brief, "neighbours" | "areas" | "near" | "outlook"> = {}): Brief =>
  ({ version: 1, width, depth, bedrooms, bathrooms: 1, kitchen, entry, ...more });

export const contradictions: readonly Contradiction[] = ([
  ["floor", home(6500, 7000, 2, "open", "south"), "Living 28 + bedrooms 2 × 10 + bath 4.5 = 52.5 m². Inside there are 6.1 × 6.6 = 40.26 m²."],
  ["floor", home(8000, 8000, 3, "separate", "east"), "Living 20 + kitchen 8 + bedrooms 3 × 10 + bath 4.5 = 62.5 m². Inside there are 7.6 × 7.6 = 57.76 m²."],
  ["floor", home(7600, 8500, 3, "open", "north"), "Living 28 + bedrooms 3 × 10 + bath 4.5 = 62.5 m². Inside there are 7.2 × 8.1 = 58.32 m²."],
  ["floor", home(9000, 8200, 2, "open", "west", { areas: { living: { min: 45 * M2 } } }), "Living 45 + bedrooms 2 × 10 + bath 4.5 = 69.5 m². Inside there are 8.6 × 7.8 = 67.08 m²."],
  ["floor", home(8600, 8400, 2, "separate", "south", { areas: { kitchen: { min: 22 * M2 } } }), "Living 20 + kitchen 22 + bedrooms 2 × 10 + bath 4.5 = 66.5 m². Inside there are 8.2 × 8.0 = 65.6 m²."],
  ["floor", home(8800, 8700, 2, "open", "east", { areas: { "bedroom-2": { min: 19 * M2 } } }), "Bedroom 2 has at least 19 m², so the main bedroom has too. Living 28 + 2 × 19 + bath 4.5 = 70.5 m². Inside there are 8.4 × 8.3 = 69.72 m²."],
  ["floor", home(9300, 8200, 3, "open", "south", { areas: { "bedroom-3": { min: 14 * M2 } } }), "Bedroom 3 has at least 14 m², so the main bedroom has too. Living 28 + 14 + 10 + 14 + bath 4.5 = 70.5 m². Inside there are 8.9 × 7.8 = 69.42 m²."],
  ["walls", home(7900, 7550, 2, "open", "north"), "The floors need 52.5 of 7.5 × 7.15 = 53.63 m², which leaves too little for walls. Grown by 50 mm, the rooms take (√28 + 0.1)² + 2 (√10 + 0.1)² + (√4.5 + 0.1)² = 29.07 + 21.29 + 4.93 = 55.29 m² of 7.6 × 7.25 = 55.10 m²."],
  ["walls", home(9000, 7900, 3, "separate", "west"), "The floors need 62.5 of 8.6 × 7.5 = 64.5 m². Grown by 50 mm, the rooms take 20.90 + 8.58 + 3 × 10.64 + 4.93 = 66.34 m² of 8.7 × 7.6 = 66.12 m²."],
  ["walls", home(9800, 8080, 3, "open", "south", { areas: { living: { min: 36 * M2 } } }), "The floors need 70.5 of 9.4 × 7.68 = 72.19 m². Grown by 50 mm, the rooms take 37.21 + 3 × 10.64 + 4.93 = 74.07 m² of 9.5 × 7.78 = 73.91 m²."],
  ["walls", home(9700, 8430, 3, "separate", "east", { areas: { "bedroom-2": { min: 15 * M2 } } }), "The main bedroom has at least the 15 m² of bedroom 2, so the floors need 72.5 of 9.3 × 8.03 = 74.68 m². Grown by 50 mm, the rooms take 20.90 + 8.58 + 2 × 15.78 + 10.64 + 4.93 = 76.63 m² of 9.4 × 8.13 = 76.42 m²."],
  ["row", home(12600, 6000, 3, "open", "south"), "Inside it is 5,600 mm deep. Two bedrooms behind one another need 2,800 + 100 + 2,800 = 5,700, and the living room needs more. So these four lie side by side: 3,600 + 3 × 2,800 + 3 × 100 = 12,300 mm of 12,200."],
  ["row", home(14100, 4600, 2, "separate", "north"), "Inside it is 4,200 mm deep. Even kitchen and bath need 2,400 + 100 + 1,800 = 4,300 behind one another. So all five rooms lie side by side: 3,600 + 2 × 2,800 + 2,400 + 1,800 + 4 × 100 = 13,800 mm of 13,700."],
  ["row", home(5000, 14500, 3, "open", "south"), "Inside it is 4,600 mm wide. Even a bedroom and the bath need 2,800 + 100 + 1,800 = 4,700 beside one another. So all five rooms lie one behind the other: 3,600 + 3 × 2,800 + 1,800 + 4 × 100 = 14,200 mm of 14,100."],
  ["row", home(6050, 12500, 3, "separate", "east"), "Inside it is 5,650 mm wide. Two bedrooms beside one another need 5,700, and the living room needs more. So these four lie one behind the other: 3,600 + 3 × 2,800 + 3 × 100 = 12,300 mm of 12,100."],
  ["row", home(16900, 4650, 3, "separate", "west"), "Inside it is 4,250 mm deep. Even kitchen and bath need 4,300 behind one another. So all six rooms lie side by side: 3,600 + 3 × 2,800 + 2,400 + 1,800 + 5 × 100 = 16,700 mm of 16,500."],
  ["front", home(4750, 16500, 2, "open", "south", { neighbours: ["east", "south", "west"] }), "Only the north has windows, and it is 4,350 mm long inside. Living and two bedrooms need 3 × 1,400 + 2 × 100 = 4,400 mm."],
  ["front", home(14800, 6250, 3, "open", "west", { neighbours: ["north", "south", "west"] }), "Only the east has windows, and it is 5,850 mm long inside. Living and three bedrooms need 4 × 1,400 + 3 × 100 = 5,900 mm."],
  ["front", home(5600, 15200, 2, "separate", "north", { neighbours: ["east", "south", "west"] }), "Windows and front door share the north, which is 5,200 mm long inside. Three rooms need 3 × 1,400 + 2 × 100, and the door 900 more: 5,300 mm."],
  ["front", home(7100, 13300, 3, "separate", "south", { neighbours: ["north", "east", "west"] }), "Windows and front door share the south, which is 6,700 mm long inside. Four rooms need 4 × 1,400 + 3 × 100, and the door 900 more: 6,800 mm."],
] satisfies [Contradiction["by"], Brief, string][]).map(([by, brief, proof], i) => ({ id: `contradiction-${String(i + 1).padStart(2, "0")}`, by, brief, proof }));
