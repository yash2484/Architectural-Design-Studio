import { axis } from "./geometry.ts";
import type { Box, Plan } from "./model.ts";

// Keep the centerline graph closed at doors. Cut their spans only in wall solids.
export function wallBands(plan: Plan) {
  const runs = plan.walls.map(wall => ({ ...axis(wall), wall }));
  const endpoints = new Map<string, number>();
  const key = (horizontal:boolean, at:number, pos:number) => `${horizontal}/${at}/${pos}`;
  for (const r of runs) {
    for (const end of [r.min,r.max]) {
      const k = key(r.horizontal,r.at,end);
      endpoints.set(k,(endpoints.get(k) ?? 0)+1);
    }
  }
  const through = (r:typeof runs[number],pos:number) =>
    (r.min < pos && pos < r.max) || (endpoints.get(key(r.horizontal,r.at,pos)) ?? 0)>1;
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
    const spans: {id?:string;lo:number;hi:number}[] = plan.openings.filter(o => o.host === wall.id).map(o => {
      const a = start + sign * o.offset;
      const b = a + sign * o.width;
      return { id: o.id, lo: Math.min(a,b), hi: Math.max(a,b) };
    }).sort((a,b) => a.lo - b.lo);
    const intersections = new Map<number,number>();
    for (const cross of runs) {
      if (cross.horizontal === horizontal || cross.at < run.min || cross.at > run.max ||
          at < cross.min || at > cross.max) continue;
      const radius = cross.wall.thickness / 2;
      if (spans.some(s => s.lo < cross.at + radius && s.hi > cross.at - radius)) {
        throw new Error(`A junction intersects an opening on ${wall.id}`);
      }
      // Horizontal bands own X joins. At a T the through run owns the square.
      const continues = through(run,cross.at);
      const crossContinues = through(cross,at);
      if (!horizontal && continues && crossContinues) {
        intersections.set(cross.at,Math.max(radius,intersections.get(cross.at) ?? 0));
        continue;
      }
      const inset = continues ? 0 : !horizontal || crossContinues ? radius : -radius;
      if (cross.at === run.min) lo = run.min + inset;
      if (cross.at === run.max) hi = run.max - inset;
    }
    for (const [center,radius] of intersections) {
      spans.push({lo:Math.max(run.min,center-radius),hi:Math.min(run.max,center+radius)});
    }
    if (intersections.size) spans.sort((a,b)=>a.lo-b.lo);
    if (lo >= hi) throw new Error(`Wall ${wall.id} has no usable span`);
    const pieces: Box[] = [];
    for (const span of spans) {
      if (span.lo < Math.max(lo,run.min) || span.hi > Math.min(hi,run.max)) {
        throw new Error(`Invalid or overlapping opening ${span.id}`);
      }
      if (lo < span.lo) pieces.push(box(lo,span.lo));
      if (span.id) cuts.set(span.id,box(span.lo,span.hi));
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
