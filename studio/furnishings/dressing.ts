import { type FabricFinish, type ItemFinishes, presentFinishes, type WoodFinish, type WorktopFinish } from "../../packages/plan/finishes.ts";
import { furnitureKind, isEarlierCounter } from "../../packages/plan/furniture.ts";
import type { Item } from "../../packages/plan/model.ts";
import { C, CLAY, d, fine, finish, GRAIN, INK, OAT, path, rect, SAGE, SOFT } from "./art.ts";

const url = (name: string) => `url(#art-${name})`;
/** Large pieces are drawn in a fine twill, and cushions, seats and rugs in a coarser weave. */
const TWILL: Readonly<Record<FabricFinish, string>> = { linen: url("linen"), sage: url("twill-sage"), clay: url("twill-clay"), charcoal: url("twill-charcoal"), blue: url("twill-blue") };
const WEAVE: Readonly<Record<FabricFinish, string>> = { linen: OAT, sage: SAGE, clay: CLAY, charcoal: url("weave-charcoal"), blue: url("weave-blue") };
const WOOD: Readonly<Record<WoodFinish, string>> = { oak: GRAIN, "oak-white": GRAIN, walnut: url("grain-walnut"), white: url("grain-white"), black: url("grain-black"), sage: C.sage };
const WORKTOP: Readonly<Record<WorktopFinish, string>> = { stone: url("stone"), oak: GRAIN, "dark-stone": url("dark-stone") };

const UPHOLSTERY = [url("linen"), url("boucle"), C.linen];
/** Storage that is drawn paler than its wood, so that what lies inside shows. */
const CASES: Partial<Record<string, string>> = { wardrobe: "#faf7f1", bookshelf: "#f8f5ee", "wall-cabinet": C.sage, "tall-cabinet": C.sage };
const upright = (fill: string) => fill === GRAIN ? url("grain-v") : fill.replace("grain-", "grain-v-");
/** Wide enough to read as a colour when the whole home fits the screen. */
const FRONT = 60;
const DARK = new Set([TWILL.charcoal, WEAVE.charcoal, WOOD.walnut, WOOD.black, WORKTOP["dark-stone"]]);

/**
 * Colours the plan symbol of an item in the finishes chosen for it. A use without a choice, or with the look the kind
 * always had, leaves the symbol as it is.
 */
export function dressSymbol(item: Item, art: string): string {
  const kind = furnitureKind(item), present: ItemFinishes = presentFinishes(kind), swaps = new Map<string, string>();
  const { fabric, wood, worktop } = item, [, , w, h] = item.footprint;
  let before = "", after = "";
  if (fabric && present.fabric && fabric !== present.fabric) {
    // As in 3D, an accent in the chosen colour turns to linen.
    swaps.set(WEAVE[fabric], OAT);
    if (kind === "bed" || kind === "sofa" || kind === "armchair") for (const fill of UPHOLSTERY) swaps.set(fill, TWILL[fabric]);
    else swaps.set(WEAVE[present.fabric], WEAVE[fabric]);
  }
  // The ring of a bar stool is only an outline in its symbol, so a chosen wood is always drawn.
  if (wood && kind === "bar-stool") before = finish(`<ellipse cx="${w / 2}" cy="${h / 2}" rx="${w / 2}" ry="${h / 2}" fill="${WOOD[wood]}"/>`);
  else if (wood && present.wood && wood !== present.wood) {
    const fill = WOOD[wood], pale = CASES[kind ?? ""];
    if (pale) swaps.set(pale, fill);
    else if (present.worktop) after = fronts(item, w, h, fill);
    else swaps.set(GRAIN, fill).set(upright(GRAIN), upright(fill));
  }
  if (worktop && present.worktop && worktop !== present.worktop) swaps.set(WORKTOP[present.worktop], WORKTOP[worktop]);
  if (!swaps.size) return before + art + after;
  const dyed = art.replace(/fill="([^"]+)"/g, (whole, fill: string) => swaps.has(fill) ? `fill="${swaps.get(fill)}"` : whole);
  // Fine lines are a middle grey, which a dark finish would swallow.
  return before + ([...swaps.values()].some(fill => DARK.has(fill)) ? dyed.replaceAll(`stroke="${SOFT}"`, `stroke="${INK}"`) : dyed) + after;
}

/** The fronts below a worktop, as a strip along the edges they face. */
function fronts(item: Item, w: number, h: number, fill: string): string {
  const kind = furnitureKind(item), across = (y: number, line: number) => finish(rect(7, y, w - 14, FRONT - 7, 0, { fill })) + fine(path(d`M0 ${line}H${w}`), 9);
  const down = (x: number, line: number) => finish(rect(x, 7, FRONT - 7, h - 14, 0, { fill })) + fine(path(d`M${line} 0V${h}`), 9);
  const top = across(7, FRONT), bottom = across(h - FRONT, h - FRONT), left = down(7, FRONT), right = down(w - FRONT, w - FRONT);
  if (isEarlierCounter(item)) return kind === "hob-counter" ? top : right;
  return kind === "island" ? top + bottom : kind === "vanity" ? left : bottom;
}
