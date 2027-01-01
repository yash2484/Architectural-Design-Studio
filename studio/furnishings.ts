import { type Box, furniture } from "../fixtures/willow.ts";
import type { Plan } from "../packages/plan/model.ts";
import {
  armchair, at, bathtub, bed, book, bookshelf, bowl, C, CLAY, chair, circle, coffeeTable, d, defs, desk, diningTable, fine, finish, GRAIN, glass,
  ink, islandSymbol, lamp, nightstand, OAT, PAPER, part, path, plant, rect, rnd, roundRug, rug, SAGE, sideTable, sofa, stool, taskChair, toilet, vanity, wardrobe,
} from "./furnishings/art.ts";

export { type FurnitureCatalogEntry, type FurnitureGroup, furnitureCatalog, furnitureName, furnitureSymbol } from "./furnishings/catalog.ts";

// The fixed illustrations: the Willow pieces around the ten items of an earlier project, and the study office.

function fixture(i: number): Box {
  const box = furniture[i];
  if (!box) throw new Error(`Missing Willow fixture ${i}`);
  return box;
}

// Willow ----------------------------------------------------------------------------------------

function hall(): string {
  return part(rect(1250, 3505, 1200, 330, 14), GRAIN, 14) + bowl(1520, 3670, 95) +
    book(1880, 3670, 240, 170, 4, C.sage) + plant(2270, 3670, 165, 11, true) +
    part(rect(9700, 4250, 1200, 340, 30), GRAIN, 14) +
    fine(path("M9730 4363H10870M9730 4477H10870"), 9) +
    part(rect(9770, 4295, 480, 250, 60), SAGE, 12) + plant(10930, 3770, 230, 7);
}

function kitchen(omitFixtures:ReadonlySet<number>=new Set()): string {
  const [wx, wy] = fixture(4), [sx, sy, sw, sh] = fixture(5), [ix, iy, iw, ih] = fixture(6);
  const drainer = [1580, 1640, 1700, 1760, 1820].map(k => `M130 ${k}H470`).join("");
  const west = (omitFixtures.has(4)?'':part(rect(0, 0, 600, 2300), "url(#art-stone)")) +
    part(rect(0, 0, 600, 700), C.metal, 14) + fine(path("M0 0L600 700M600 0L0 700"), 9) + ink(path("M560 120V580"), 12) +
    part(rect(95, 960, 410, 540, 60), PAPER, 14) + part(rect(135, 1000, 330, 460, 44), C.water, 10) +
    ink(circle(300, 1230, 28) + circle(300, 1230, 10), 10) + part(circle(48, 1230, 26), PAPER, 10) +
    ink(path("M48 1230H190"), 15) + fine(path(drainer), 9) + plant(310, 2080, 150, 5, true);
  const burners = ([[1830, 170, 105], [2210, 170, 82], [1830, 430, 82], [2210, 430, 105]] as const)
    .map(([cx, cy, r]) => ink(circle(cx, cy, r), 12) + fine(circle(cx, cy, r * 0.55) + path(
      [45, 135, 225, 315].map(a => {
        const c = Math.cos((a * Math.PI) / 180), s = Math.sin((a * Math.PI) / 180);
        return d`M${cx + c * r * 0.66} ${cy + s * r * 0.66}L${cx + c * r * 0.94} ${cy + s * r * 0.94}`;
      }).join("")), 9)).join("");
  const south = (omitFixtures.has(5)?'':part(rect(0, 0, sw, sh), "url(#art-stone)")) +
    part(rect(1640, 48, 760, 504, 28), C.metal, 14) + burners + fine(rect(1590, 0, 860, sh), 10, "70 50") +
    part(circle(820, 300, 105), PAPER, 13) + fine(circle(820, 300, 52), 9) + ink(path("M720 268l-80-42M820 195V405"), 12) +
    at(2860, 300, part(rect(-230, -150, 460, 300, 40), GRAIN, 12) + part(circle(-80, 10, 46) + circle(30, -40, 42), C.clay, 10), -6);
  const island = omitFixtures.has(6)?'':islandSymbol(iw,ih);
  return at(wx, wy, west) + at(sx, sy, south) + stool(ix + iw + 230, 5230) + stool(ix + iw + 230, 5640) + at(ix, iy, island);
}

function dining(omitTable: boolean): string {
  const box = fixture(7), [x, y, w, h] = box;
  return [y+h*.25,y+h*.5,y+h*.75].map(r => chair(x - 200, r, 90, OAT) + chair(x + w + 200, r, -90, OAT)).join("") + (omitTable ? "" : diningTable(box));
}

function willowFit(floor=true,omitFixtures:ReadonlySet<number>=new Set()): string {
  const bedA = fixture(0);
  const bedB = fixture(1);
  return (floor ? finish(rect(0, 0, 11200, 7600, 0, { fill: "url(#art-oak)" }) +
      rect(8100, 0, 3100, 3400, 0, { fill: "url(#art-tile)" })) : '') +
    rug([260, 1170, 2180, 1360], "weave-sage", "weave-linen") +
    roundRug(6720, 1700, 560, "weave-linen", "weave-clay") +
    rug([1150, 3940, 2200, 500], "weave-linen", "weave-clay") +
    rug([4400, 4980, 2400, 2180], "weave-linen", "weave-sage", 0) +
    rug([7880, 4880, 3080, 2380], "weave-clay", "weave-linen") +
    rug([9150, 1270, 800, 480], "weave-sage", "weave-sage", 0) +
    nightstand(bedA[0] - 460, 380) + nightstand(bedA[0] + bedA[2] + 50, 380) + (omitFixtures.has(0)?'':bed(bedA, false)) +
    plant(3180, 470, 300, 1) +
    nightstand(bedB[0] + bedB[2] + 50, 380) + (omitFixtures.has(1)?'':bed(bedB, true)) + wardrobe([7400, 1000, 600, 1300]) +
    armchair(6720, 1660, -25, 0.88, SAGE) + lamp(7200, 1130, 120) + plant(7630, 470, 320, 2) +
    (omitFixtures.has(2)?'':bathtub(fixture(2))) + (omitFixtures.has(3)?'':vanity(fixture(3))) + at(8100, 1750, toilet(), -90) + plant(10920, 3110, 240, 6, true) +
    hall() + kitchen(omitFixtures) + dining(omitFixtures.has(7)) + plant(4120, 7280, 280, 10) +
    (omitFixtures.has(8)?'':sofa(fixture(8))) + (omitFixtures.has(9)?'':coffeeTable(fixture(9))) + armchair(10630, 5570, -98, 1, CLAY) +
    sideTable(10880, 6290) + plant(10790, 7160, 360, 9);
}

// Office ----------------------------------------------------------------------------------------

function officeFit(): string {
  const desks = Array.from({ length: 12 }, (_, i): Box =>
    [3000 + (i % 4) * 1700, 600 + Math.floor(i / 4) * 1800, 1400, 700]);
  const studio = desks.map(([x, y, w, h], i) =>
    taskChair(x + w / 2 + (rnd(i + 3) - 0.5) * 60, y + h + 235 + rnd(i + 7) * 40, (rnd(i + 11) - 0.5) * 16,
      i < 6 ? SAGE : CLAY) + desk([x, y, w, h], i)).join("");
  const meeting = rug([300, 3560, 1900, 1420], "weave-sage", "weave-linen") + bookshelf([50, 1750, 330, 1500]) +
    chair(615, 4270, 90, "url(#art-boucle)") + chair(1885, 4270, -90, "url(#art-boucle)") +
    part(circle(1250, 4270, 450), GRAIN) + fine(circle(1250, 4270, 412), 9) +
    part(circle(1250, 4270, 62), C.water, 11) + fine(circle(1250, 4270, 24), 8) +
    book(985, 4300, 170, 240, 4, C.sage) + book(1515, 4230, 170, 240, -6, C.clay) + glass(1080, 4040) + glass(1420, 4500) +
    part(rect(700, 5550, 1100, 400, 16), GRAIN, 14) + part(rect(830, 5893, 840, 50, 14), C.screen, 12) +
    bowl(980, 5720, 85) + plant(1610, 5730, 150, 4, true) + plant(380, 380, 260, 8) + plant(2170, 5650, 210, 9, true);
  return finish(rect(50, 50, 9900, 5900, 0, { fill: "url(#art-carpet)" })) + meeting + studio +
    plant(9700, 330, 230, 12) + plant(9745, 1960, 210, 13, true) + plant(9690, 5680, 240, 14) +
    plant(3060, 5690, 230, 15, true);
}

/** Interior art for Willow House or the studio office as one SVG fragment, including its defs. */
export function furnishings(office: boolean, floor=true,omitFixtures:ReadonlySet<number>=new Set(),includeDefs=true): string {
  return (includeDefs?defs():'') + (office ? officeFit() : willowFit(floor,omitFixtures));
}

export function furnitureArtDefinitions():string{return defs();}

/** Draw each object on its own, without neighbouring furniture or floor finishes. */
export function catalog(office: boolean): string {
  function card(name: string, bounds: Box, symbol: string) {
    const [x, y, w, h] = bounds;
    return `<figure><svg aria-hidden="true" viewBox="${x-40} ${y-40} ${w+80} ${h+80}">${symbol}</svg><figcaption>${name}<small>${w} × ${h}</small></figcaption></figure>`;
  }
  if (office) return card('Work desk', [0,0,1400,700], desk([0,0,1400,700],0));
  return [card('Double bed',fixture(0),bed(fixture(0),false)),
    card('Dining table',[0,0,fixture(7)[2],fixture(7)[3]],diningTable([0,0,fixture(7)[2],fixture(7)[3]])),
    card('Sofa',fixture(8),sofa(fixture(8))),
    card('Bathtub',fixture(2),bathtub(fixture(2)))].join('');
}

/** The bare top of an earlier counter. Its sink or hob is one of the fixed illustrations above it. */
export const earlierCounterSymbol = (w: number, h: number) => part(rect(0, 0, w, h), "url(#art-stone)", 14);

/** Willow as it was saved before the full catalog. Its pieces beside the ten items are pictures and not objects. */
export const isEarlierWillow=({walls,furnished}:Pick<Plan,'walls'|'furnished'>)=>!furnished&&['north','east','south','west','hall-top','hall-bottom','partition','bath-wall'].every(id=>walls.some(wall=>wall.id===id));

export function willowCompanions(){
  return willowFit(false,new Set(furniture.keys()));
}
