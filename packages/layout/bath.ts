import type { Box, FurnitureKind } from "../plan/model.ts";
import { against, ALL, along, beside, common, deep, inside, meets, opposite, piece, type SideIndex, spotBeside } from "./place.ts";
import { doorsIn, doorstep, type Empty, Fitting, type Furnished, leafBox, longest, paneIn, panesFor, swingBox } from "./room.ts";
import { M2 } from "./rules.ts";

interface Fixture { readonly kind: FurnitureKind; readonly box: Box; readonly side: SideIndex; readonly front: Box; readonly flaws: number }

/** A shower or a bathtub in a corner, then the washbasin and the toilet where the door does not show it. */
export function furnishBath(room: Empty): Furnished | undefined {
  const { box, slots, glass } = room, area = box[2] * box[3] / M2;
  const at = (kind: FurnitureKind, side: SideIndex, from: number, length: number, depth: number, front: number, flaws: number): Fixture[] => {
    const stands = against(box, side, from, length, depth), before = beside(stands, opposite(side), front), wall = along(box, side);
    return from >= wall.from && from + length <= wall.to && inside(before, box) ? [{ kind, box: stands, side, front: before, flaws }] : [];
  };
  const wet: Fixture[] = [];
  for (const side of ALL) {
    const { from, to } = along(box, side), length = to - from, lit = glass.some(each => each.side === side);
    if (area > 5.6 && length >= 1700) for (const start of new Set([from, to - 1700])) wet.push(...at("bathtub", side, start, 1700, 750, 500, length < 1950 ? 0 : 0.12));
    for (const start of [from, to - 900]) wet.push(...at("shower", side, start, 900, 900, 550, (area > 6.6 ? 0.35 : 0.1) + (lit ? 0.12 : 0)));
  }
  const small = (kind: FurnitureKind, length: number, depth: number, gap: number, front: number, extra: number) => ALL.flatMap(side => {
    const { from, to } = along(box, side), first = from + gap, last = to - gap - length, places = new Set([first, last]);
    for (let step = first + 350; step < last - 100; step += 350) places.add(step);
    return last < first ? [] : [...places].flatMap(start => at(kind, side, start, length, depth, front, extra));
  });
  const toilets = small("toilet", 400, 680, 200, 550, 0), basins = [...small("vanity", 1000, 500, 0, 600, 0), ...small("vanity", 700, 500, 0, 600, 0.2)];

  let best: { readonly set: readonly Fixture[]; readonly door: ReturnType<typeof doorsIn>[number]; readonly flaws: number } | undefined;
  const parts = (set: readonly Fixture[], door: ReturnType<typeof doorsIn>[number]) =>
    new Fitting(box, set.map(each => piece(each.kind, each.box, each.side)), set.map(each => each.box), [leafBox(box, door)], [swingBox(box, door), ...set.map(each => each.front)], [doorstep(box, door), ...set.map(each => spotBeside(each.box, opposite(each.side)))]);
  for (const door of doorsIn(slots, 800)) {
    const swing = swingBox(box, door), view = against(box, door.side, door.at, door.width, deep(box, door.side)), own = door.leads === "hall" ? 0 : 0.2;
    const fits = (each: Fixture) => !meets(each.box, swing);
    const seats = toilets.filter(fits).map(each => {
      // Seen through the open door, the toilet is worst straight ahead with its front to the door.
      const seen = common(each.box, view);
      return { ...each, flaws: each.flaws + (seen ? each.side === opposite(door.side) ? 1 : 0.6 : 0) + (glass.some(({ side }) => side === each.side) ? 0 : 0.03) };
    });
    const sinks = basins.filter(fits).map(each => ({ ...each, flaws: each.flaws + (common(each.box, view) ? 0 : 0.1) + (glass.some(({ side }) => side === each.side) ? 0.15 : 0) }));
    for (const bath of wet) {
      if (!fits(bath) || own + bath.flaws >= (best?.flaws ?? Infinity)) continue;
      for (const seat of seats) {
        const so = own + bath.flaws + seat.flaws;
        if (so >= (best?.flaws ?? Infinity) || meets(seat.box, bath.box) || meets(seat.front, bath.box) || meets(bath.front, seat.box)) continue;
        for (const sink of sinks) {
          // Water and drains are simplest in one wall.
          const flaws = so + sink.flaws + (sink.side === seat.side ? 0 : 0.08) + (bath.side === seat.side || bath.side === sink.side ? 0 : 0.05);
          if (flaws >= (best?.flaws ?? Infinity) || meets(sink.box, bath.box) || meets(sink.box, seat.box) || meets(sink.front, bath.box) || meets(sink.front, seat.box) || meets(bath.front, sink.box) || meets(seat.front, sink.box)) continue;
          const set = [bath, seat, sink];
          if (parts(set, door).open()) best = { set, door, flaws };
        }
      }
    }
  }
  if (!best) return undefined;
  const fitting = parts(best.set, best.door), { door } = best, tall = best.set.filter(({ kind }) => kind !== "toilet" && kind !== "bathtub").map(each => each.box);
  const stretch = longest(panesFor(box, glass, tall).filter(({ from, to }) => to - from >= 600));
  const windows = stretch ? [paneIn(stretch, area > 7 ? 1000 : 800)] : [];
  if (area > 5.5) fitting.along("washing-machine", 600, 600, ALL, 600);
  if (area > 8) fitting.along("tall-cabinet", 600, 400, ALL.filter(side => side !== stretch?.side), 500);
  if (area > 6.5) fitting.corner("plant", 380);
  const wash = best.set[0] as Fixture, mat = beside(wash.box, opposite(wash.side), 500, 60), long = wash.kind === "bathtub" ? 900 : 760, [mx, my, mw, mh] = mat;
  if (!fitting.solids.some((other, i) => i > 0 && meets(mat, other))) fitting.rug(wash.side % 2 === 0 ? [mx + (mw - long) / 2, my, long, mh] : [mx, my + (mh - long) / 2, mw, long]);
  return { door, windows, items: fitting.items, flaws: best.flaws };
}
