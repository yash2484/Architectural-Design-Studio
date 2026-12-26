import type { Box } from "../plan/model.ts";
import { against, ALL, along, beside, deep, inside, meets, opposite, type Piece, piece, type SideIndex, type Span, spotBeside, without } from "./place.ts";
import { type Door, doorsIn, doorstep, type Empty, Fitting, type Furnished, longest, leafBox, type Pane, paneBox, paneIn, panesFor, swingBox } from "./room.ts";
import { M2 } from "./rules.ts";

export const WORKTOP = 600;
const FRIDGE = [600, 650] as const;
/** The shortest straight run with a fridge, a sink and a hob. */
export const SHORTEST_RUN = 2100;

export interface Run { readonly pieces: readonly Piece[]; readonly boxes: readonly Box[]; /** Where someone stands to cook, wash up and open the fridge. */ readonly fronts: readonly Box[]; readonly fridge: Box }

const pieces = (room: Box, side: SideIndex, parts: readonly (readonly [kind: "fridge" | "sink-counter" | "hob-counter" | "counter" | "tall-cabinet", length: number])[], span: Span, flip: boolean, front: number): Run => {
  let at = flip ? span.to : span.from;
  const boxes = parts.map(([kind, length]) => {
    const from = flip ? at - length : at, box = against(room, side, from, length, kind === "fridge" ? FRIDGE[1] : WORKTOP);
    at = flip ? from : from + length;
    return box;
  });
  return { pieces: boxes.map((box, i) => piece((parts[i] as (typeof parts)[number])[0], box, side)), boxes, fronts: boxes.map(box => beside(box, opposite(side), front)), fridge: boxes[parts.findIndex(([kind]) => kind === "fridge")] ?? boxes[0] as Box };
};
const tens = (value: number) => Math.round(value / 10) * 10;

/** Cupboards along one wall, with the fridge at the end where the run starts and everything else in one worktop. */
export function straightRun(room: Box, side: SideIndex, span: Span, flip: boolean, front: number): Run | undefined {
  let left = Math.floor((span.to - span.from) / 10) * 10 - FRIDGE[0];
  if (left < SHORTEST_RUN - FRIDGE[0]) return undefined;
  const store = left > 3000 ? 600 : 0;
  left -= store;
  const sink = Math.min(1600, tens(left * 0.5)), plain = left - sink > 1600 ? tens((left - sink) * 0.4) : 0, hob = left - sink - plain;
  return pieces(room, side, [["fridge", FRIDGE[0]], ...(store ? [["tall-cabinet", store] as const] : []), ["sink-counter", sink], ...(plain ? [["counter", plain] as const] : []), ["hob-counter", hob]], span, flip, front);
}

/** Two runs that meet in a corner. The first wall takes the corner, the sink and the fridge, the second one the hob. */
export function cornerRun(room: Box, side: SideIndex, next: SideIndex, span: Span, other: Span, front: number): Run | undefined {
  // The corner is where the first wall meets the second one.
  const end = next === 1 || next === 2, atEnd = side === 1 || side === 2, long = Math.floor((span.to - span.from) / 10) * 10, short = Math.floor((other.to - other.from) / 10) * 10 - WORKTOP;
  const rest = long - WORKTOP - FRIDGE[0];
  if (rest < 700 || short < 700) return undefined;
  const sink = Math.min(1600, rest), plain = rest - sink;
  const first = pieces(room, side, [["counter", WORKTOP], ["sink-counter", sink], ...(plain ? [["counter", plain] as const] : []), ["fridge", FRIDGE[0]]], span, end, front);
  const hob = Math.min(1200, short), extra = short - hob;
  const second = pieces(room, next, [...(extra >= 300 ? [["counter", extra] as const] : []), ["hob-counter", extra >= 300 ? hob : short]], atEnd ? { from: other.from, to: other.to - WORKTOP } : { from: other.from + WORKTOP, to: other.to }, atEnd, front);
  return { pieces: [...first.pieces, ...second.pieces], boxes: [...first.boxes, ...second.boxes], fronts: [...first.fronts.slice(1), ...second.fronts], fridge: first.fridge };
}

/** Cupboards on the wall above the worktop, apart from windows and the fridge. */
export function upperRun(run: Run, windows: readonly Box[]): Piece[] {
  return run.pieces.flatMap((each, i) => {
    const box = run.boxes[i] as Box, back = ALL.find(side => piece(each.kind, box, side).rotation === each.rotation) ?? 0;
    if (each.kind === "fridge" || each.kind === "tall-cabinet") return [];
    const { from, to } = along(box, back), length = to - from;
    // Cupboards of different runs would run into each other in the corner.
    if (length < 600) return [];
    const frame = box, hangs = (at: number, wide: number) => against(frame, back, at, wide, 350);
    const parts = length > 1100 ? [[from, tens(length / 2)], [from + tens(length / 2), length - tens(length / 2)]] as const : [[from, length]] as const;
    return parts.map(([at, wide]) => hangs(at, wide)).filter(up => !windows.some(pane => meets(up, pane))).map(up => piece("wall-cabinet", up, back));
  });
}
/** Whether tall kitchen furniture would hide a window. */
export const tallIn = (run: Run) => run.boxes.filter((_, i) => ["fridge", "tall-cabinet"].includes((run.pieces[i] as Piece).kind));

/** A separate kitchen: the longest worktop that the room and its door allow. */
export function furnishKitchen(room: Empty): Furnished | undefined {
  const { box, slots, glass } = room, area = box[2] * box[3] / M2, sets: { readonly run: Run; readonly door: Door; readonly flaws: number }[] = [];
  for (const door of [...doorsIn(slots, 900), ...doorsIn(slots, 800)]) {
    const swing = swingBox(box, door), way = beside(swing, opposite(door.side), 0), spans = ALL.map(side => {
      const taken = [swing, way].filter(each => meets(each, against(box, side, along(box, side).from, along(box, side).to - along(box, side).from, FRIDGE[1]))).map(each => { const { from, to } = along(each, side); return { from: from - 60, to: to + 60 }; });
      return without([along(box, side)], taken);
    });
    const own = (door.leads === "living" ? 0 : 0.15) + (door.width < 900 ? 0.1 : 0);
    for (const side of ALL) for (const span of spans[side] as Span[]) {
      const length = span.to - span.from, room2 = deep(box, side) - WORKTOP, corner = along(box, side);
      if (room2 < 900) continue;
      const kept = { from: span.to - span.from > 4800 && span.from !== corner.from ? span.to - 4800 : span.from, to: span.to - span.from > 4800 && span.from === corner.from ? span.from + 4800 : span.to };
      for (const flip of [false, true]) {
        const run = straightRun(box, side, kept, flip, 750);
        if (run) sets.push({ run, door, flaws: own + Math.max(0, 3600 - length) / 2400 + 0.15 + (area > 11 ? 0.2 : 0) });
      }
      for (const next of [(side + 1) % 4, (side + 3) % 4] as SideIndex[]) {
        const end = next === 1 || next === 2;
        if (end ? span.to !== corner.to : span.from !== corner.from) continue;
        const other = along(box, next), part = (spans[next] as Span[]).find(each => side === 1 || side === 2 ? each.to === other.to : each.from === other.from);
        if (!part || deep(box, next) - WORKTOP < 1500) continue;
        const first = length > 4200 ? end ? { from: span.to - 4200, to: span.to } : { from: span.from, to: span.from + 4200 } : span;
        const most = 3000, second = part.to - part.from > most ? side === 1 || side === 2 ? { from: part.to - most, to: part.to } : { from: part.from, to: part.from + most } : part;
        const run = cornerRun(box, side, next, first, second, 750);
        if (run) sets.push({ run, door, flaws: own + Math.max(0, 5000 - (first.to - first.from) - (second.to - second.from)) / 3500 });
      }
    }
  }
  const lit = sets.map(set => {
    const windows = panesFor(box, glass, tallIn(set.run));
    return { ...set, windows, flaws: set.flaws + (glass.length && !windows.some(({ from, to }) => to - from >= 800) ? 0.5 : 0) };
  }).sort((a, b) => a.flaws - b.flaws);
  let tries = 0;
  for (const { run, door, windows, flaws } of lit) {
    if (++tries > 60) break;
    const swing = swingBox(box, door);
    if (run.boxes.some((each, i) => meets(each, swing) || !inside(each, box) || run.boxes.some((other, k) => k > i && meets(each, other)))) continue;
    const spots = [doorstep(box, door), ...run.boxes.flatMap((each, i) => ["counter", "tall-cabinet"].includes((run.pieces[i] as Piece).kind) ? [] : [spotBeside(each, facing(run.pieces[i] as Piece, each))])];
    const fitting = new Fitting(box, run.pieces, run.boxes, [leafBox(box, door)], [swing, ...run.fronts], spots);
    if (!fitting.open()) continue;
    const stretch = longest(windows.filter(({ from, to }) => to - from >= 700)), sink = run.pieces.findIndex(({ kind }) => kind === "sink-counter"), over = stretch && along(run.boxes[sink] as Box, stretch.side);
    const panes: Pane[] = stretch ? [paneIn(stretch, area > 12 ? 1600 : 1200, over && facing(run.pieces[sink] as Piece, run.boxes[sink] as Box) === opposite(stretch.side) ? (over.from + over.to) / 2 : undefined)] : [];
    fillKitchen(fitting, area);
    fitting.items.push(...upperRun(run, panes.map(pane => paneBox(box, pane))));
    return { door, windows: panes, items: fitting.items, flaws };
  }
  return undefined;
}
/** The side that a kitchen piece is used from. */
const facing = (each: Piece, box: Box) => opposite(ALL.find(side => piece(each.kind, box, side).rotation === each.rotation) ?? 0);

/** What a large kitchen has in its middle: an island, or a small table for breakfast. */
function fillKitchen(fitting: Fitting, area: number) {
  const { room } = fitting, [x, y, w, h] = room;
  if (area < 11) return;
  const tries: (readonly [kind: "island" | "dining-table", w: number, h: number])[] = [["island", 1700, 750], ["island", 750, 1700], ["dining-table", 800, 800]];
  for (const [kind, wide, high] of tries) {
    let best: { readonly box: Box; readonly off: number } | undefined;
    for (let left = x + 100; left + wide <= x + w - 100; left += 100) for (let top = y + 100; top + high <= y + h - 100; top += 100) {
      const box: Box = [left, top, wide, high], around: Box = [left - 850, top - 850, wide + 1700, high + 1700];
      if (!inside(around, room) && kind === "island") { if (left - x < 850 || top - y < 850 || x + w - left - wide < 850 || y + h - top - high < 850) continue; }
      if (!fitting.clear(box, kind === "island" ? 950 : 700)) continue;
      const off = Math.abs(left + wide / 2 - x - w / 2) + Math.abs(top + high / 2 - y - h / 2);
      if (!best || off < best.off) best = { box, off };
    }
    if (!best || !fitting.add(kind, best.box, 0)) continue;
    if (kind === "dining-table") {
      const [a, b, c, d] = best.box;
      for (const [box, back] of [[[a - 430, b + d / 2 - 210, 500, 420], 3], [[a + c - 70, b + d / 2 - 210, 500, 420], 1]] as const)
        if (inside(box, room) && !fitting.solids.some(other => other !== best.box && meets(other, box)) && !fitting.keep.some(other => meets(other, box))) { fitting.items.push(piece("dining-chair", box, back)); fitting.solids.push(box); }
    }
    return;
  }
}
