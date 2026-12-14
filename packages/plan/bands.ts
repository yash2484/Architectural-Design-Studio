import { axis } from "./geometry.ts";
import type { Box, Plan } from "./model.ts";

// Keep the centerline graph closed at doors. Cut their spans only in wall solids.
export function wallBands(plan: Plan) {
  const runs = plan.walls.map(wall => ({ ...axis(wall), wall }));
  const solids = new Map<string, Box[]>();
  const cuts = new Map<string, Box>();
  for (const run of runs) {
    const { wall, at, horizontal, sign, start } = run;
    const half = wall.thickness / 2;
    const box = (lo: number, hi: number): Box => horizontal
      ? [lo, at-half, hi-lo, wall.thickness]
      : [at-half, lo, wall.thickness, hi-lo];
    let lo = run.min;
    let hi = run.max;
    const spans = plan.openings.filter(o => o.host === wall.id).map(o => {
      const a = start + sign * o.offset;
      const b = a + sign * o.width;
      return { id: o.id, lo: Math.min(a,b), hi: Math.max(a,b) };
    }).sort((a,b) => a.lo - b.lo);
    for (const cross of runs) {
      if (cross.horizontal === horizontal || cross.at < run.min || cross.at > run.max ||
          at < cross.min || at > cross.max) continue;
      const radius = cross.wall.thickness / 2;
      if (spans.some(s => s.lo < cross.at + radius && s.hi > cross.at - radius)) {
        throw new Error(`A junction intersects an opening on ${wall.id}`);
      }
      // At a corner horizontal bands own the square. At a T the through run owns it.
      if (cross.at !== run.min && cross.at !== run.max) continue;
      const continues = runs.some(other => other !== run && other.horizontal === horizontal &&
        other.at === at && (other.min === cross.at || other.max === cross.at));
      const crossContinues = (cross.min < at && at < cross.max) || runs.some(other =>
        other !== cross && other.horizontal === cross.horizontal && other.at === cross.at &&
        (other.min === at || other.max === at));
      const inset = continues ? 0 : !horizontal || crossContinues ? radius : -radius;
      if (cross.at === run.min) lo = run.min + inset;
      if (cross.at === run.max) hi = run.max - inset;
    }
    if (lo >= hi) throw new Error(`Wall ${wall.id} has no usable span`);
    const pieces: Box[] = [];
    for (const span of spans) {
      if (span.lo < Math.max(lo,run.min) || span.hi > Math.min(hi,run.max)) {
        throw new Error(`Invalid or overlapping opening ${span.id}`);
      }
      if (lo < span.lo) pieces.push(box(lo,span.lo));
      cuts.set(span.id,box(span.lo,span.hi));
      lo = span.hi;
    }
    if (lo < hi) pieces.push(box(lo,hi));
    solids.set(wall.id,pieces);
  }
  for (const opening of plan.openings) {
    if (!cuts.has(opening.id)) throw new Error(`Missing host for ${opening.id}`);
  }
  return { solids, cuts };
}
