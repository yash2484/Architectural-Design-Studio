import { type Sketch, sketches } from "./arrange.ts";
import type { Answer, Brief, Option, RoomKey } from "./brief.ts";
import { buildHome, type Home, type Known } from "./home.ts";
import { proveImpossible } from "./proof.ts";
import { readRequest } from "./request.ts";
import { check, inM2, inMm, isBedroom, theRoom } from "./rules.ts";
import { describe } from "./words.ts";

export type { Answer, Brief, Option } from "./brief.ts";
export { check };

export interface Settings {
  /** Changes the order in which equals are tried. The same seed gives the same answer. */
  readonly seed?: number;
  /** How many arrangements to try at most. It counts arrangements and not time, so that answers stay the same on any computer. */
  readonly budget?: number;
}
const BUDGET = 24_000;
/** How many arrangements get walls and furniture: at most, and how many that work are enough to choose from. */
const BUILT = { most: 70, enough: 18 } as const;

/** The best arrangements first, but not ten of the same kind in a row. */
function mixed(found: readonly Sketch[]): Sketch[] {
  const seen = new Map<string, number>();
  return found.slice(0, 1500).map(sketch => {
    const before = seen.get(sketch.kind) ?? 0;
    seen.set(sketch.kind, before + 1);
    return { sketch, rank: sketch.score + 0.22 * before };
  }).sort((a, b) => a.rank - b.rank).map(({ sketch }) => sketch);
}

const MIRRORS = [[false, false], [true, false], [false, true], [true, true]] as const;
/** The rooms of a home by their place in it, from 0 to 1. */
function places({ sketch }: Home) {
  const xs = sketch.cells.map(({ box }) => box[0] + box[2]), ys = sketch.cells.map(({ box }) => box[1] + box[3]), wide = Math.max(...xs) - 150, high = Math.max(...ys) - 150, sums = new Map<RoomKey, [number, number, number]>();
  for (const { room, box: [x, y, w, h] } of sketch.cells) {
    const sum = sums.get(room) ?? [0, 0, 0], size = w * h;
    sums.set(room, [sum[0] + (x - 150 + w / 2) / wide * size, sum[1] + (y - 150 + h / 2) / high * size, sum[2] + size]);
  }
  return [...sums].filter(([room]) => room !== "hall").map(([room, [x, y, size]]) => ({ room, x: x / size, y: y / size }));
}
/** How far the rooms of two homes lie apart on average, for the mirror image that is most alike. All bedrooms count as the same. */
function zoning(a: Home, b: Home) {
  const one = places(a), two = places(b);
  return Math.min(...MIRRORS.map(([across, down]) => {
    const image = two.map(({ room, x, y }) => ({ room, x: across ? 1 - x : x, y: down ? 1 - y : y }));
    const off = (from: typeof one[number]) => Math.min(...image.filter(({ room }) => room === from.room || isBedroom(room) && isBedroom(from.room)).map(to => Math.hypot(from.x - to.x, from.y - to.y)));
    return one.reduce((sum, room) => sum + off(room), 0) / one.length;
  }));
}
/** Which rooms open into which, where bedrooms 2 and 3 are the same, or all bedrooms. The front door is no such link. */
const access = ({ links }: Home, all: boolean) => links.filter(link => !link.startsWith("front")).map(link => link.replace(all ? /bedroom-\d/ : "bedroom-3", "bedroom-2")).sort().join();
const ZONED = 0.18;
/** Two homes where only the bedrooms trade places do connect the rooms in another way, but few people would call that an idea of its own. */
const differ = (a: Home, b: Home, clearly: boolean) => access(a, clearly) !== access(b, clearly) || zoning(a, b) > ZONED;

function search(brief: Brief, seed: number, budget: number, quick: boolean): { readonly options: readonly Option[]; readonly tried: number } {
  const { found, tried } = sketches(brief, seed, budget), homes: Home[] = [], known: Known = new Map();
  let built = 0;
  for (const sketch of mixed(found)) {
    if (++built > BUILT.most || homes.length >= (quick ? 1 : BUILT.enough)) break;
    const home = buildHome(brief, sketch, known);
    if (home) homes.push(home);
  }
  const chosen: Home[] = [], left = new Set(homes);
  let clearly = true;
  while (chosen.length < (quick ? 1 : 3)) {
    // A second option is worth more when it is another idea, and not the first one with one door moved.
    let best: Home | undefined, least = Infinity;
    for (const home of left) {
      if (!chosen.every(other => differ(home, other, clearly))) continue;
      const alike = chosen.reduce((most, other) => Math.max(most, 0.25 - zoning(home, other)), 0), flaws = home.flaws + alike * 5;
      if (flaws < least) { best = home; least = flaws; }
    }
    if (!best && !clearly) break;
    if (!best) { clearly = false; continue; }
    left.delete(best);
    // The search keeps to the rules, and the check of the whole plan has the last word.
    if (!check(brief, best.plan).length) chosen.push(best);
  }
  return { options: chosen.map(home => describe(brief, home)), tried };
}

/** The same brief with one thing less, and what that is. */
function* easierBriefs(brief: Brief): Generator<{ readonly brief: Brief; readonly change: string }> {
  const { areas = {} } = brief;
  for (const [room, area] of Object.entries(areas) as [RoomKey, { min?: number; want?: number }][]) {
    if (area?.min === undefined) continue;
    const { min, ...rest } = area;
    yield { brief: { ...brief, areas: { ...areas, [room]: rest } }, change: `Without the minimum of ${inM2(min)} for ${theRoom(room)} there is a layout.` };
  }
  for (const side of ["width", "depth"] as const) if (brief[side] + 500 <= 30_000)
    yield { brief: { ...brief, [side]: brief[side] + 500 }, change: `With 500 mm more ${side}, which makes ${inMm(brief[side] + 500)}, there is a layout.` };
  if (brief.kitchen === "separate") {
    const { kitchen: _, ...others } = areas, near = brief.near?.filter(({ rooms }) => !rooms.includes("kitchen"));
    yield { brief: { ...brief, kitchen: "open", ...(brief.areas ? { areas: others } : {}), ...(near ? { near } : {}) }, change: "With the kitchen open to the living room instead of a separate one there is a layout." };
  }
}

/** Furnished homes for a household's request, or why there are none. The rules are in README.md. */
export function suggest(request: unknown, { seed = 1, budget = BUDGET }: Settings = {}): Answer {
  const read = readRequest(request);
  if ("problems" in read) return { kind: "unsupported", problems: read.problems };
  const { brief } = read, because = proveImpossible(brief);
  if (because) return { kind: "impossible", because };
  const { options, tried } = search(brief, seed, budget, false);
  if (options.length) return { kind: "options", options, tried };
  for (const easier of easierBriefs(brief))
    if (!proveImpossible(easier.brief) && search(easier.brief, seed, budget, true).options.length) return { kind: "none", tried, easier };
  return { kind: "none", tried };
}
