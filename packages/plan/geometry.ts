import type { Point, Wall } from "./model.ts";

export function contains(outline: readonly Point[], point: Point): boolean {
  let inside = false;
  let previous = outline.at(-1);
  if (!previous) return false;
  for (const vertex of outline) {
    const { x, y } = point;
    if (x >= Math.min(previous.x, vertex.x) && x <= Math.max(previous.x, vertex.x) &&
        y >= Math.min(previous.y, vertex.y) && y <= Math.max(previous.y, vertex.y)) return false;
    if ((previous.y > y) !== (vertex.y > y) && vertex.x > x) inside = !inside;
    previous = vertex;
  }
  return inside;
}

export function axis(wall: Wall) {
  const horizontal = wall.start.y === wall.end.y;
  const along = horizontal ? "x" : "y";
  const across = horizontal ? "y" : "x";
  const start = wall.start[along];
  const end = wall.end[along];
  return {
    along, across, horizontal, start, end, at: wall.start[across],
    min: Math.min(start,end), max: Math.max(start,end), sign: Math.sign(end-start),
  } as const;
}

export function onRun(p: Point, run: ReturnType<typeof axis>) {
  return p[run.across] === run.at && p[run.along] >= run.min && p[run.along] <= run.max;
}

export function project(p: Point, wall: Wall): Point {
  const run = axis(wall);
  const pos = Math.max(run.min, Math.min(run.max, p[run.along]));
  return { ...wall.start, [run.along]: pos };
}

export function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** Ignore the traversal origin, direction and extra points on a straight edge. */
export function boundaryKey(outline: readonly Point[]): string {
  const corners = outline.filter((point,i) => {
    const prev = outline.at(i-1);
    const next = outline[(i+1)%outline.length];
    return !(prev?.x === point.x && point.x === next?.x) &&
      !(prev?.y === point.y && point.y === next?.y);
  });
  return corners.map((p,i) => {
    const q = corners.at(i-1);
    return [`${p.x},${p.y}`,`${q?.x},${q?.y}`].sort().join("/");
  }).sort().join("|");
}
