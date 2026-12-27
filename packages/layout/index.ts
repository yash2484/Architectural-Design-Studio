import { type Sketch, sketches } from "./arrange.ts";
import type { Answer, Brief, Option, RoomKey } from "./brief.ts";
import { buildHome, type Home, type Known } from "./home.ts";
import { proveImpossible } from "./proof.ts";
import { readRequest } from "./request.ts";
import { check, inM2, inMm, isBedroom, theRoom } from "./rules.ts";
import { namesOf, places } from "./names.ts";
import { describe } from "./words.ts";

export type { Answer, Brief, Option } from "./brief.ts";
export { check };

export interface Settings {
  /** Changes the order in which equals are tried. The same seed gives the same answer. */
  readonly seed?: number;
  /** How many arrangements to try at most. It counts arrangements and not time, so that answers stay the same on any computer. */
  readonly budget?: number;
  /** 0 for the best options, 1 for up to three further ones, and so on. No page repeats an option of an earlier one, and `none` means that the arrangements tried for this page brought nothing new. A later page may still find something, because each page tries a limited number. */
  readonly page?: number;
}
const BUDGET = 24_000;
/** How many arrangements get walls and furniture for each page: at most, and how many that work are enough to choose from. */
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

function search(brief: Brief, seed: number, budget: number, quick: boolean, page = 0): { readonly options: readonly Option[]; readonly tried: number } {
  const { found, tried } = sketches(brief, seed, budget), known: Known = new Map();
  const queue = mixed(found), chosen: Home[] = [], left = new Set<Home>();
  let built = 0, works = 0, start = 0;
  // Every page chooses again as the pages before it did, and goes on from there.
  for (let turn = 0; turn <= page; turn++) {
    start = chosen.length;
    for (; built < BUILT.most * (turn + 1) && works < (quick ? 1 : BUILT.enough * (turn + 1)) && built < queue.length; built++) {
      const home = buildHome(brief, queue[built] as Sketch, known);
      if (home) { left.add(home); works++; }
    }
    choose(brief, chosen, left, start + (quick ? 1 : 3));
  }
  const options = chosen.map(home => describe(brief, home)), names = namesOf(chosen, options.map(({ areas }) => areas.living));
  return { options: options.map((option, i) => ({ ...option, family: names[i] as string })).slice(start), tried };
}

/** Takes the best homes that differ from the chosen ones, until there are `enough`. */
function choose(brief: Brief, chosen: Home[], left: Set<Home>, enough: number) {
  let clearly = true;
  while (chosen.length < enough) {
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
}

/** How much larger a home may get before it is another home, and how closely the smallest such change is looked for. */
const MORE = { most: 2000, step: 250 } as const;

/** The same brief with one change that brings a layout: first one that leaves the plot as it is, then the smallest addition to it. */
function easierThan(brief: Brief, works: (brief: Brief) => boolean): { readonly brief: Brief; readonly change: string } | undefined {
  const { areas = {} } = brief;
  for (const [room, area] of Object.entries(areas) as [RoomKey, { min?: number; want?: number }][]) {
    if (area?.min === undefined) continue;
    const { min, ...rest } = area, other = { ...brief, areas: { ...areas, [room]: rest } };
    if (works(other)) return { brief: other, change: `Without the minimum of ${inM2(min)} for ${theRoom(room)} there is a layout.` };
  }
  if (brief.kitchen === "separate") {
    const { kitchen: _, ...others } = areas, near = brief.near?.filter(({ rooms }) => !rooms.includes("kitchen")), open: Brief = { ...brief, kitchen: "open", ...(brief.areas ? { areas: others } : {}), ...(near ? { near } : {}) };
    if (works(open)) return { brief: open, change: "With the kitchen open to the living room instead of a separate one there is a layout." };
  }
  const larger = (["width", "depth"] as const).flatMap(side => {
    const most = Math.min(MORE.most, 30_000 - brief[side]), at = (more: number): Brief => ({ ...brief, [side]: brief[side] + more });
    if (most < MORE.step || !works(at(most))) return [];
    // Halving the range finds a small addition in few searches.
    let less = 0, more = most;
    while (more - less > MORE.step) {
      const middle = less + Math.ceil((more - less) / 2 / MORE.step) * MORE.step;
      if (middle >= more) break;
      if (works(at(middle))) more = middle; else less = middle;
    }
    return [{ brief: at(more), change: `With ${inMm(more)} more ${side}, which makes ${inMm(brief[side] + more)}, there is a layout.`, floor: at(more).width * at(more).depth }];
  }).sort((a, b) => a.floor - b.floor)[0];
  return larger && { brief: larger.brief, change: larger.change };
}

/** Furnished homes for a household's request, or why there are none. The rules are in README.md. */
export function suggest(request: unknown, { seed = 1, budget = BUDGET, page = 0 }: Settings = {}): Answer {
  const read = readRequest(request);
  if ("problems" in read) return { kind: "unsupported", problems: read.problems };
  const { brief } = read, because = proveImpossible(brief);
  if (because) return { kind: "impossible", because };
  const { options, tried } = search(brief, seed, budget, false, page);
  if (options.length) return { kind: "options", options, tried };
  if (page) return { kind: "none", tried };
  const easier = easierThan(brief, other => !proveImpossible(other) && search(other, seed, budget, true).options.length > 0);
  return { kind: "none", tried, ...(easier ? { easier } : {}) };
}
