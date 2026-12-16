import type { Point } from "./model.ts";
import type { Topology, TopologyFace, TopologySegment } from "./topology.ts";

interface AxisRun {
  readonly id: string;
  readonly horizontal: boolean;
  readonly line: number;
  readonly lo: number;
  readonly hi: number;
  readonly half: number;
  readonly forward: boolean;
}

// When every run reaches both sides of the envelope, consecutive centerlines
// define every face. Irregular or collapsed grids use the general validator.
export function rectangularGrid(runs: readonly AxisRun[]): Topology | undefined {
  const rows = runs.filter(r => r.horizontal).sort((a,b) => a.line-b.line);
  const columns = runs.filter(r => !r.horizontal).sort((a,b) => a.line-b.line);
  const top = rows[0], bottom = rows.at(-1), left = columns[0], right = columns.at(-1);
  if (!top || !bottom || !left || !right || top === bottom || left === right) return;
  function spans(axis: AxisRun[], lo: number, hi: number) {
    let last = -Infinity;
    for (const r of axis) {
      if (r.lo !== lo || r.hi !== hi || r.line - r.half <= last) return false;
      last = r.line + r.half;
    }
    return true;
  }
  if (!spans(rows,left.line,right.line) || !spans(columns,top.line,bottom.line)) return;
  const nx = columns.length, ny = rows.length;
  const junctions: Point[] = [];
  const faces: TopologyFace[] = [];
  let y0 = 0;
  for (const row of rows) {
    let x0 = 0;
    const y1 = (row.line-row.half)/2;
    for (const col of columns) {
      const x1 = (col.line-col.half)/2;
      junctions.push({x:col.line/2, y:row.line/2});
      if (col !== left && row !== top) {
        const w = x1-x0, h = y1-y0;
        faces.push({outline:[{x:x0,y:y0},{x:x1,y:y0},{x:x1,y:y1},{x:x0,y:y1}],
          areaMm2:w*h, perimeterMm:2*(w+h)});
      }
      x0 = (col.line+col.half)/2;
    }
    y0 = (row.line+row.half)/2;
  }
  const locations = new Map<AxisRun,number>();
  rows.forEach((r,i)=>{ locations.set(r,i*nx); });
  columns.forEach((c,i)=>{ locations.set(c,i); });
  const segments: TopologySegment[] = [];
  for (const run of runs) {
    const stride = run.horizontal ? 1 : nx;
    const count = (run.horizontal ? nx : ny)-1;
    const step = run.forward ? stride : -stride;
    let index = (locations.get(run) as number) + (run.forward ? 0 : count*stride);
    for (let k=0;k<count;k++,index+=step) {
      segments.push({host:run.id,start:junctions[index] as Point,end:junctions[index+step] as Point});
    }
  }
  const w = (right.line+right.half-left.line+left.half)/2;
  const h = (bottom.line+bottom.half-top.line+top.half)/2;
  return {junctions,segments,faces,grossAreaMm2:w*h};
}
