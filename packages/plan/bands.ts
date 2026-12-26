import { axis, OpeningError } from "./geometry.ts";
import type { Box, Opening, Plan, Wall } from "./model.ts";

type Run = ReturnType<typeof axis> & { readonly wall: Wall; readonly index: number };
interface Span { readonly id: string; readonly lo: number; readonly hi: number }
/** Half thickness of the crossing run on each side of a through join. */
type Join = [number, number];

// Each run visits only the perpendicular runs whose centerlines fall within its span, in
// wall order, so cost follows the joins found instead of every pair of walls. NaN compares
// false both ways and cannot be sorted, so such plans keep the full scan.
function crossings(runs: readonly Run[]) {
  const columns = runs.filter(r => !r.horizontal), rows = runs.filter(r => r.horizontal);
  if (runs.some(r => Number.isNaN(r.at + r.min + r.max))) {
    return (run: Run) => run.horizontal ? columns : rows;
  }
  const sortedColumns = [...columns].sort((a,b) => a.at - b.at);
  const sortedRows = [...rows].sort((a,b) => a.at - b.at);
  return (run: Run) => {
    const lines = run.horizontal ? sortedColumns : sortedRows;
    let first = 0, last = lines.length;
    while (first < last) {
      const middle = (first + last) >>> 1;
      if ((lines[middle] as Run).at < run.min) first = middle + 1;
      else last = middle;
    }
    const found: Run[] = [];
    for (let k = first; k < lines.length && (lines[k] as Run).at <= run.max; k++) {
      found.push(lines[k] as Run);
    }
    return found.sort((a,b) => a.index - b.index);
  };
}

// A run continues through a position strictly inside it, or where a collinear run shares
// its end. Number keys equate -0 with 0 and NaN with itself, as their string forms did.
function continuity(runs: readonly Run[]) {
  type Counts = Map<number, Map<number, number>>;
  const endpoints = [new Map(), new Map()] as readonly [Counts, Counts];
  for (const r of runs) {
    const lines = endpoints[r.horizontal ? 1 : 0];
    const counts = lines.get(r.at) ?? new Map<number, number>();
    lines.set(r.at,counts);
    counts.set(r.min,(counts.get(r.min) ?? 0)+1);
    counts.set(r.max,(counts.get(r.max) ?? 0)+1);
  }
  return (r:Run,pos:number) =>
    (r.min < pos && pos < r.max) || (endpoints[r.horizontal ? 1 : 0].get(r.at)?.get(pos) ?? 0)>1;
}

function box(run: Run, lo: number, hi: number): Box {
  const { thickness } = run.wall;
  const half = thickness / 2;
  return run.horizontal ? [lo, run.at-half, hi-lo, thickness] : [run.at-half, lo, thickness, hi-lo];
}

function emit(pieces: Box[], run: Run, cursor: number, end: number, stepped: boolean, side: number) {
  if (end <= cursor) return;
  const piece = box(run,cursor,end);
  const half = run.wall.thickness / 2;
  if (!stepped) pieces.push(piece);
  else if (run.horizontal) pieces.push([piece[0],piece[1]+side*half,piece[2],half]);
  else pieces.push([piece[0]+side*half,piece[1],half,piece[3]]);
}

// Cut openings and joins out of [lo, hi]. A stepped join is traced once per side.
function solid(run: Run, lo: number, hi: number, spans: readonly Span[], joins: Map<number, Join>) {
  let stepped = false;
  for (const sides of joins.values()) if (sides[0] !== sides[1]) stepped = true;
  const pieces: Box[] = [];
  for (let side=0; side<(stepped ? 2 : 1); side++) {
    const gaps: {lo:number;hi:number}[] = spans.slice();
    for (const join of joins) {
      const center = join[0], radius = join[1][side === 0 ? 0 : 1];
      gaps.push({lo:center-radius,hi:center+radius});
    }
    gaps.sort((a,b)=>a.lo-b.lo);
    let cursor = lo;
    for (const gap of gaps) {
      emit(pieces,run,cursor,Math.min(hi,gap.lo),stepped,side);
      cursor = Math.max(cursor,gap.hi);
    }
    emit(pieces,run,cursor,hi,stepped,side);
  }
  return pieces;
}

function band(
  run: Run, crosses: readonly Run[], through: (r: Run, pos: number) => boolean,
  hosted: readonly Opening[], cuts: Map<string, Box>,
) {
  const { wall, at, horizontal, sign, start } = run;
  let lo = run.min;
  let hi = run.max;
  const spans: Span[] = [];
  for (const o of hosted) {
    const a = start + sign * o.offset;
    const b = a + sign * o.width;
    spans.push({ id: o.id, lo: Math.min(a,b), hi: Math.max(a,b) });
  }
  spans.sort((a,b) => a.lo - b.lo);
  // Track each side independently. A through wall can change thickness at the join.
  const joins = new Map<number, Join>();
  for (const cross of crosses) {
    if (cross.at < run.min || cross.at > run.max || at < cross.min || at > cross.max) continue;
    const radius = cross.wall.thickness / 2;
    for (const s of spans) {
      if (s.lo < cross.at + radius && s.hi > cross.at - radius) {
        throw new OpeningError(s.id, `A junction intersects an opening on ${wall.id}`);
      }
    }
    // Horizontal bands own X joins. At a T the through run owns the square.
    const continues = through(run,cross.at);
    const crossContinues = through(cross,at);
    if (crossContinues && (!continues || !horizontal)) {
      const sides = joins.get(cross.at) ?? [0,0];
      if (cross.min < at) sides[0] = radius;
      if (cross.max > at) sides[1] = radius;
      joins.set(cross.at,sides);
      continue;
    }
    const inset = continues ? 0 : !horizontal ? radius : -radius;
    if (cross.at === run.min) lo = run.min + inset;
    if (cross.at === run.max) hi = run.max - inset;
  }
  let previous = Math.max(lo,run.min);
  for (const span of spans) {
    if (span.lo < previous || span.hi > Math.min(hi,run.max)) {
      throw new OpeningError(span.id, `Invalid or overlapping opening ${span.id}`);
    }
    cuts.set(span.id,box(run,span.lo,span.hi));
    previous = span.hi;
  }
  return solid(run,lo,hi,spans,joins);
}

const NO_OPENINGS: readonly Opening[] = [];

// Keep the centerline graph closed at doors. Cut their spans only in wall solids.
export function wallBands(plan: Plan) {
  const runs: Run[] = plan.walls.map((wall, index) => ({ ...axis(wall), wall, index }));
  const through = continuity(runs);
  const crossing = crossings(runs);
  const hosted = new Map<string, Opening[]>();
  for (const o of plan.openings) {
    const list = hosted.get(o.host);
    if (list) list.push(o);
    else hosted.set(o.host,[o]);
  }
  const solids = new Map<string, Box[]>();
  const cuts = new Map<string, Box>();
  for (const run of runs) {
    const pieces = band(run,crossing(run),through,hosted.get(run.wall.id) ?? NO_OPENINGS,cuts);
    solids.set(run.wall.id,pieces);
  }
  for (const opening of plan.openings) {
    if (!cuts.has(opening.id)) throw new Error(`Missing host for ${opening.id}`);
  }
  return { solids, cuts };
}
