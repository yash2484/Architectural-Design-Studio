import type { Point, Wall } from "./model.ts";

/** A refusal because of one door, window or passage. `opening` is its ID, so that the interface can point to it. */
export class OpeningError extends Error {
  override name = "OpeningError";
  readonly opening: string;
  constructor(opening: string, message: string) {
    super(message);
    this.opening = opening;
  }
}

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

export function axis(wall: Pick<Wall,"start"|"end">) {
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

/** Intersection area of two clockwise orthogonal outlines in square mm. */
export function overlapArea(a: readonly Point[], b: readonly Point[]): number {
  // Each vertical edge adds or removes a strip extending to the left.
  // Pairwise signed strip intersections also handle concave outlines.
  let total = 0;
  let p = a.at(-1);
  if (!p) return 0;
  for (const q of a) {
    if (p.x === q.x) {
      let r = b.at(-1);
      if (!r) return 0;
      for (const s of b) {
        if (r.x === s.x) {
          const top = Math.max(Math.min(p.y,q.y),Math.min(r.y,s.y));
          const bottom = Math.min(Math.max(p.y,q.y),Math.max(r.y,s.y));
          if (bottom > top) {
            const sign = (q.y > p.y) === (s.y > r.y) ? 1 : -1;
            total += sign * Math.min(q.x,s.x) * (bottom-top);
          }
        }
        r = s;
      }
    }
    p = q;
  }
  return total;
}

export function bounds(outline:readonly Point[]) {
  let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
  for (const {x,y} of outline) {
    minX=Math.min(minX,x);minY=Math.min(minY,y);maxX=Math.max(maxX,x);maxY=Math.max(maxY,y);
  }
  return {minX,minY,maxX,maxY};
}

// Bucket faces by the cells their bounds cover. Faces over many cells stay in a broad list.
// Number keys equate -0 with 0 and NaN with itself, as the former "x/y" strings did.
function faceGrid<T extends {outline:readonly Point[]}>(faces:readonly T[],cellSize:number) {
  const grid=new Map<number,Map<number,T[]>>(), broad:T[]=[];
  for(const face of faces) {
    const b=bounds(face.outline);
    const x0=Math.floor(b.minX/cellSize),x1=Math.floor(b.maxX/cellSize);
    const y0=Math.floor(b.minY/cellSize),y1=Math.floor(b.maxY/cellSize);
    if((x1-x0+1)*(y1-y0+1)>256) { broad.push(face); continue; }
    for(let x=x0;x<=x1;x++) {
      const column=grid.get(x)??new Map<number,T[]>();
      grid.set(x,column);
      for(let y=y0;y<=y1;y++) {
        const bucket=column.get(y);
        if(bucket)bucket.push(face);else column.set(y,[face]);
      }
    }
  }
  return {broad,cell:(x:number,y:number)=>grid.get(x)?.get(y)};
}

export function indexFaces<T extends {outline:readonly Point[]}>(faces:readonly T[],cellSize=3000) {
  const {broad,cell}=faceGrid(faces,cellSize);
  return (point:Point)=>{
    const candidates=cell(Math.floor(point.x/cellSize),Math.floor(point.y/cellSize))??[];
    for(const face of candidates) if(contains(face.outline,point))return face;
    for(const face of broad) if(contains(face.outline,point))return face;
    return undefined;
  };
}

export function indexFaceBounds<T extends {outline:readonly Point[]}>(faces:readonly T[],cellSize=3000) {
  const {broad,cell}=faceGrid(faces,cellSize);
  return (box:ReturnType<typeof bounds>)=>{
    const x0=Math.floor(box.minX/cellSize),x1=Math.floor(box.maxX/cellSize);
    const y0=Math.floor(box.minY/cellSize),y1=Math.floor(box.maxY/cellSize);
    const intersects = (face:T) => {
      const b = bounds(face.outline);
      return b.minX < box.maxX && box.minX < b.maxX && b.minY < box.maxY && box.minY < b.maxY;
    };
    // Inspect actual faces instead of walking a large, mostly empty grid.
    if ((x1-x0+1)*(y1-y0+1)>256) return faces.filter(intersects);
    const candidates = new Set(broad);
    for(let x=x0;x<=x1;x++) for(let y=y0;y<=y1;y++) {
      for(const face of cell(x,y)??[]) candidates.add(face);
    }
    return [...candidates].filter(intersects);
  };
}

/** Ignore the traversal origin, direction and extra points on a straight edge. */
export function boundaryKey(outline: readonly Point[]): string {
  const corners = outline.filter((point,i) => {
    const prev = outline.at(i-1);
    const next = outline[(i+1)%outline.length];
    return !(prev?.x === point.x && point.x === next?.x) &&
      !(prev?.y === point.y && point.y === next?.y);
  });
  // Write each corner once. String < orders by code unit, as the default sort does.
  const names = corners.map(p => `${p.x},${p.y}`);
  return names.map((p,i) => {
    const q = names.at(i-1) as string;
    return p < q ? `${p}/${q}` : `${q}/${p}`;
  }).sort().join("|");
}

/** Centre of the box, or of the roomiest horizontal band when that centre lies outside the floor. */
export function labelPoint(outline:readonly Point[]):Point{
  const {minX,maxX,minY,maxY}=bounds(outline),centre={x:(minX+maxX)/2,y:(minY+maxY)/2};
  if(contains(outline,centre))return centre;
  const levels=[...new Set(outline.map(p=>p.y))].sort((a,b)=>a-b);
  let best=centre,most=0;
  for(const [i,top] of levels.slice(0,-1).entries()){
    const height=(levels[i+1]??top)-top,y=top+height/2,crossings:number[]=[];
    for(const [j,p] of outline.entries()){
      const q=outline[(j+1)%outline.length];
      if(q&&(p.y>y)!==(q.y>y))crossings.push(p.x);
    }
    crossings.sort((a,b)=>a-b);
    for(let j=0;j+1<crossings.length;j+=2){
      const left=crossings[j]??0,right=crossings[j+1]??0,room=(right-left)*height;
      if(room>most){most=room;best={x:(left+right)/2,y};}
    }
  }
  return best;
}
