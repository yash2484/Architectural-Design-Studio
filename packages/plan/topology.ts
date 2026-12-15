/**
 * Centerline topology for one level of orthogonal walls.
 *
 * `topology` splits wall runs wherever centerlines meet, walks the planar faces of the
 * resulting graph and measures each enclosed face after removing every wall body.
 *
 * Geometry
 * - Input is whole millimetres, X right, Y down. Internally every value is doubled so
 *   half-thickness faces of odd walls stay integers. Outline points are multiples of
 *   0.5 mm and areas of 0.25 mm², all exact in double precision.
 * - A wall body spans half its thickness on each side of the centerline and stops flush at
 *   its endpoints. Where exactly two perpendicular walls meet (an L corner) the outer
 *   corner square is filled, sized by each wall's own half thickness. T and X junctions need
 *   no fill. Collinear runs of different thickness step at their shared junction.
 * - A face's net outline is the enclosed centerline face minus every wall body and corner
 *   fill: the finished interior. Its vertices run clockwise on screen (positive shoelace
 *   area in X/Y), starting at the top-most, then left-most corner.
 * - Gross area covers the enclosed faces plus the bodies of the exterior walls around them,
 *   with corner fills judged on those walls alone. Stubs protruding outward and
 *   free-standing walls do not count.
 *
 * Output order
 * - Junctions are every distinct segment endpoint, including the free ends of unfinished
 *   walls, sorted top to bottom, then left to right.
 * - Segments follow the input wall order and, within a wall, run from its start to its end.
 *   Their endpoints are the junction point objects themselves, so treat them as read-only.
 * - Faces are sorted by the top-most, then left-most corner of their centerline loop.
 *
 * Validation throws `TopologyError`, a `RangeError` with a `code` and the affected wall ids.
 * In the order checked:
 * - Per wall: `id` (empty or repeated), `coordinate` (non-integer or beyond ±1,000,000 mm),
 *   `thickness` (not a whole number from 1 to 1,000,000 mm), `length` (zero length) and
 *   `orthogonal`.
 * - `limit` (see cost below), then `overlap` when collinear centerlines share a stretch.
 * - `hole` when a wall group floats inside a room.
 * - Per room: `collapsed` when an enclosed face has no finished floor, splits into several or
 *   pinches to a point, and `hole` when its finished interior surrounds a void.
 * - `overlap` when wall bodies overlap where their centerlines do not meet. Room checks come
 *   first, so a room too narrow for its walls reports `collapsed`.
 *
 * Limitations
 * - Orthogonal straight walls on one level only. No angled or curved walls, columns or
 *   stairs.
 * - Faces cannot have holes, so a free-standing wall or nested loop inside a room is
 *   rejected. A courtyard drawn as an enclosed face is reported as a face and counts
 *   toward gross area, since topology cannot tell it from a room.
 * - Faces carry no room identity or use. Matching faces to rooms is left to the caller.
 * - Openings are ignored. Doorways neither join rooms nor change net area, so thresholds
 *   are neither counted nor excluded.
 * - Topology uses exact equality on whole millimetres. A free end that stops inside another
 *   wall's body without reaching its centerline is an overlap. Snapping belongs to the
 *   interaction layer.
 * - Wall ends are flush with no caps, and L corners always use a square join.
 * - Gross area is a union, so a void enclosed only by separate structures whose bodies touch
 *   is not counted.
 * - Cost: perpendicular intersection is quadratic in the wall count. Areas are rasterized on
 *   a grid compressed to distinct face coordinates, linear in its cell count. Plans needing
 *   more than `GRID_CELL_LIMIT` cells are refused with `limit` before allocation. Time also
 *   grows with output size: 200 crossing walls yield 9,801 faces and about 88,000 objects.
 */
import { rectangularGrid } from "./grid.ts";
import type { Point, Wall } from "./model.ts";

export const COORDINATE_LIMIT_MM = 1_000_000;
export const THICKNESS_LIMIT_MM = 1_000_000;
/** Largest compressed raster the area pass may allocate, roughly 100 MB of working arrays. */
export const GRID_CELL_LIMIT = 1 << 22;

export type TopologyErrorCode =
  | "id"
  | "coordinate"
  | "thickness"
  | "orthogonal"
  | "length"
  | "overlap"
  | "hole"
  | "collapsed"
  | "limit";

export class TopologyError extends RangeError {
  override name = "TopologyError";
  readonly code: TopologyErrorCode;
  /** Ids of the walls involved, in input order. */
  readonly wallIds: readonly string[];

  constructor(code: TopologyErrorCode, message: string, wallIds: readonly string[] = []) {
    super(message);
    this.code = code;
    this.wallIds = wallIds;
  }
}

export interface TopologySegment {
  readonly host: string;
  readonly start: Point;
  readonly end: Point;
}

export interface TopologyFace {
  /** Finished interior outline in millimetres, clockwise on screen. */
  readonly outline: Point[];
  readonly areaMm2: number;
  readonly perimeterMm: number;
}

export interface Topology {
  readonly junctions: Point[];
  readonly segments: TopologySegment[];
  readonly faces: TopologyFace[];
  readonly grossAreaMm2: number;
}

// Directions in doubled grid space. Index order is a quarter turn from +X toward +Y.
const EAST = 0;
const SOUTH = 1;
const WEST = 2;
const NORTH = 3;
const STEP_I = Int32Array.of(1, 0, -1, 0);
const STEP_J = Int32Array.of(0, 1, 0, -1);
// Cells ahead of a boundary vertex, on the side the traced region keeps (left) and the other.
const LEFT_I = Int32Array.of(0, -1, -1, 0);
const LEFT_J = Int32Array.of(0, 0, -1, -1);
const RIGHT_I = Int32Array.of(0, 0, -1, -1);
const RIGHT_J = Int32Array.of(-1, 0, 0, -1);

/**
 * Reads an index the caller has bounded, which `noUncheckedIndexedAccess` cannot see. Kept to
 * one array type so the engine's element access stays monomorphic.
 */
const at = (values: Int32Array, index: number): number => values[index] as number;

/** A wall in doubled coordinates, measured along its own axis. */
interface Run {
  readonly index: number;
  readonly id: string;
  readonly horizontal: boolean;
  /** Centerline coordinate across the run. */
  readonly line: number;
  readonly lo: number;
  readonly hi: number;
  /** Half thickness, which equals the thickness in millimetres once doubled. */
  readonly half: number;
  /** Whether the wall is drawn from `lo` to `hi`. */
  readonly forward: boolean;
  /** Positions along the run where it must split. */
  readonly stops: number[];
}

interface Grid {
  readonly xs: Int32Array;
  readonly ys: Int32Array;
  readonly nx: number;
  readonly ny: number;
  readonly col: Map<number, number>;
  readonly row: Map<number, number>;
}

interface Graph {
  readonly vx: Int32Array;
  readonly vy: Int32Array;
  /** Row-major grid point of each vertex, so key order is top to bottom, left to right. */
  readonly vkey: Int32Array;
  /** Vertex at each grid point plus one, or 0. */
  readonly slot: Int32Array;
  /** Outgoing half-edge at `vertex * 4 + direction`, or -1. */
  readonly out: Int32Array;
  readonly segRun: Int32Array;
  readonly segFrom: Int32Array;
  readonly segTo: Int32Array;
  /** Half-edge `2s` runs along its host and `2s + 1` against it. */
  readonly halfDir: Int32Array;
}

interface Faces {
  /** Bounded face on the left of each half-edge, in output order, or -1 outside. */
  readonly halfFace: Int32Array;
  readonly count: number;
  /** Connected-component root of each vertex. */
  readonly component: Int32Array;
}

/** An axis-aligned piece of wall body in doubled coordinates. */
interface Body {
  readonly x0: number;
  readonly x1: number;
  readonly y0: number;
  readonly y1: number;
  /** Indices of the walls the piece belongs to. */
  readonly owners: readonly number[];
}

export function topology(walls: readonly Wall[]): Topology {
  return deriveTopology(walls);
}

/** Optionally collect edges separating distinct faces during the same walk. */
export function deriveTopology(walls: readonly Wall[], separators?: TopologySegment[]): Topology {
  const runs = readRuns(walls);
  if (runs.length === 0) return { junctions: [], segments: [], faces: [], grossAreaMm2: 0 };
  const grid = makeGrid(runs);
  const rectangular = rectangularGrid(runs);
  if (rectangular) {
    if (separators) for (const segment of rectangular.segments) separators.push(segment);
    return rectangular;
  }
  const meets = connect(runs);
  const graph = buildGraph(runs, grid);
  const faces = walkFaces(graph);
  const label = labelCells(graph, faces, grid, runs);
  const bodies = [...runs.map(runBody), ...cornerFills(graph, runs, () => true)];
  const measured = measureFaces(graph, faces, grid, runs, label, cover(grid, bodies));
  checkClashes(bodies, meets, runs);

  // Segments share their junction's point object, which callers must treat as read-only.
  const { vx, vy, slot, segRun, segFrom, segTo } = graph;
  const points: Point[] = new Array(vx.length);
  for (let v = 0; v < vx.length; v++) points[v] = { x: at(vx, v) / 2, y: at(vy, v) / 2 };
  const junctions: Point[] = [];
  for (let k = 0; k < slot.length; k++) {
    const v = at(slot, k) - 1;
    if (v >= 0) junctions.push(points[v] as Point);
  }
  const segments: TopologySegment[] = new Array(segRun.length);
  for (let s = 0; s < segRun.length; s++) {
    const host = (runs[at(segRun, s)] as Run).id;
    const segment = {
      host,
      start: points[at(segFrom, s)] as Point,
      end: points[at(segTo, s)] as Point,
    };
    segments[s] = segment;
    // Both sides of a dangling branch belong to the same face. Its solid
    // affects net area, but it cannot preserve or replace an enclosure.
    if (separators && faces.halfFace[2*s] !== faces.halfFace[2*s+1]) separators.push(segment);
  }
  return {
    junctions,
    segments,
    faces: measured,
    grossAreaMm2: grossArea(graph, faces, grid, runs, label),
  };
}

function readRuns(walls: readonly Wall[]): Run[] {
  const seen = new Set<string>();
  return walls.map(({ id, start, end, thickness }, index) => {
    if (typeof id !== "string" || id === "") {
      throw new TopologyError("id", `Wall ${index} needs a non-empty id`);
    }
    if (seen.has(id)) throw new TopologyError("id", `Wall id ${id} is used more than once`, [id]);
    seen.add(id);
    if (!start || !end || typeof start !== "object" || typeof end !== "object") {
      throw new TopologyError("coordinate", `Wall ${id} needs two endpoints`, [id]);
    }
    for (const value of [start.x, start.y, end.x, end.y]) {
      if (!Number.isInteger(value) || Math.abs(value) > COORDINATE_LIMIT_MM) {
        throw new TopologyError(
          "coordinate",
          `Wall ${id} needs whole-millimetre coordinates within ±${COORDINATE_LIMIT_MM} mm`,
          [id],
        );
      }
    }
    if (!Number.isInteger(thickness) || thickness <= 0 || thickness > THICKNESS_LIMIT_MM) {
      throw new TopologyError(
        "thickness",
        `Wall ${id} needs a whole-millimetre thickness from 1 to ${THICKNESS_LIMIT_MM} mm`,
        [id],
      );
    }
    const horizontal = start.y === end.y;
    if (horizontal && start.x === end.x) {
      throw new TopologyError("length", `Wall ${id} has zero length`, [id]);
    }
    if (!horizontal && start.x !== end.x) {
      throw new TopologyError("orthogonal", `Wall ${id} must be horizontal or vertical`, [id]);
    }
    // Doubling keeps odd half thicknesses integral; adding 0 folds -0 into 0.
    const a = (horizontal ? start.x : start.y) * 2 + 0;
    const b = (horizontal ? end.x : end.y) * 2 + 0;
    const line = (horizontal ? start.y : start.x) * 2 + 0;
    const [lo, hi] = a < b ? [a, b] : [b, a];
    return { index, id, horizontal, line, lo, hi, half: thickness, forward: a < b, stops: [a, b] };
  });
}

function makeGrid(runs: readonly Run[]): Grid {
  const xset = new Set<number>();
  const yset = new Set<number>();
  for (const run of runs) {
    const along = run.horizontal ? xset : yset;
    const across = run.horizontal ? yset : xset;
    along.add(run.lo).add(run.hi);
    across
      .add(run.line - run.half)
      .add(run.line)
      .add(run.line + run.half);
  }
  const xs = Int32Array.from(xset).sort();
  const ys = Int32Array.from(yset).sort();
  const cells = (xs.length - 1) * (ys.length - 1);
  if (cells > GRID_CELL_LIMIT) {
    throw new TopologyError(
      "limit",
      `The plan needs ${cells} raster cells to measure; the limit is ${GRID_CELL_LIMIT}`,
    );
  }
  const index = (values: Int32Array) => new Map(Array.from(values, (value, k) => [value, k]));
  return { xs, ys, nx: xs.length - 1, ny: ys.length - 1, col: index(xs), row: index(ys) };
}

const colOf = (grid: Grid, x: number): number => grid.col.get(x) as number;
const rowOf = (grid: Grid, y: number): number => grid.row.get(y) as number;
const pairKey = (a: number, b: number, n: number): number => (a < b ? a * n + b : b * n + a);

/**
 * Rejects collinear overlaps, records where runs must split and returns the pairs of walls
 * whose centerlines share a point.
 */
function connect(runs: readonly Run[]): Set<number> {
  const n = runs.length;
  const meets = new Set<number>();
  const lines = new Map<string, Run[]>();
  for (const run of runs) {
    const key = `${run.horizontal ? "h" : "v"}${run.line}`;
    const group = lines.get(key);
    if (group) group.push(run);
    else lines.set(key, [run]);
  }
  for (const group of lines.values()) {
    group.sort((a, b) => a.lo - b.lo);
    for (let k = 1; k < group.length; k++) {
      const prev = group[k - 1] as Run;
      const run = group[k] as Run;
      if (run.lo < prev.hi) {
        const ids = [prev, run].sort((a, b) => a.index - b.index).map((r) => r.id);
        throw new TopologyError(
          "overlap",
          `Walls ${ids.join(" and ")} share a centerline stretch`,
          ids,
        );
      }
      if (run.lo === prev.hi) meets.add(pairKey(prev.index, run.index, n));
    }
  }

  const verticals = runs.filter((r) => !r.horizontal).sort((a, b) => a.line - b.line);
  for (const h of runs) {
    if (!h.horizontal) continue;
    for (let k = lowerBound(verticals, h.lo); k < verticals.length; k++) {
      const v = verticals[k] as Run;
      if (v.line > h.hi) break;
      if (h.line < v.lo || h.line > v.hi) continue;
      h.stops.push(v.line);
      v.stops.push(h.line);
      meets.add(pairKey(h.index, v.index, n));
    }
  }
  return meets;
}

/** First index whose run line is at least `value`, for runs sorted by line. */
function lowerBound(sorted: readonly Run[], value: number): number {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((sorted[mid] as Run).line < value) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function buildGraph(runs: readonly Run[], grid: Grid): Graph {
  // Sort and deduplicate split positions in place, then size every array exactly.
  let stopCount = 0;
  let segCount = 0;
  for (const { stops } of runs) {
    stops.sort((a, b) => a - b);
    let kept = 1;
    for (let k = 1; k < stops.length; k++) {
      if (stops[k] !== stops[kept - 1]) {
        stops[kept] = stops[k] as number;
        kept++;
      }
    }
    stops.length = kept;
    stopCount += kept;
    segCount += kept - 1;
  }

  const width = grid.nx + 1;
  const slot = new Int32Array(width * (grid.ny + 1));
  const vx = new Int32Array(stopCount);
  const vy = new Int32Array(stopCount);
  const vkey = new Int32Array(stopCount);
  const out = new Int32Array(4 * stopCount).fill(-1);
  const segRun = new Int32Array(segCount);
  const segFrom = new Int32Array(segCount);
  const segTo = new Int32Array(segCount);
  const halfDir = new Int32Array(2 * segCount);
  let vertices = 0;
  let s = 0;
  for (const run of runs) {
    const { stops, horizontal, forward } = run;
    // Stops are axis coordinates, so walk the axis instead of hashing each one.
    const axis = horizontal ? grid.xs : grid.ys;
    const across = horizontal ? rowOf(grid, run.line) : colOf(grid, run.line);
    const ids = new Int32Array(stops.length);
    let p = horizontal ? colOf(grid, stops[0] as number) : rowOf(grid, stops[0] as number);
    for (let k = 0; k < stops.length; k++) {
      const stop = stops[k] as number;
      while (at(axis, p) < stop) p++;
      const key = horizontal ? across * width + p : p * width + across;
      let v = at(slot, key) - 1;
      if (v < 0) {
        v = vertices;
        vertices++;
        vx[v] = horizontal ? stop : run.line;
        vy[v] = horizontal ? run.line : stop;
        vkey[v] = key;
        slot[key] = v + 1;
      }
      ids[k] = v;
    }
    if (!forward) ids.reverse();
    const dir = horizontal ? (forward ? EAST : WEST) : forward ? SOUTH : NORTH;
    for (let k = 1; k < ids.length; k++, s++) {
      const from = at(ids, k - 1);
      const to = at(ids, k);
      segRun[s] = run.index;
      segFrom[s] = from;
      segTo[s] = to;
      halfDir[2 * s] = dir;
      halfDir[2 * s + 1] = dir ^ 2;
      out[from * 4 + dir] = 2 * s;
      out[to * 4 + (dir ^ 2)] = 2 * s + 1;
    }
  }
  return {
    vx: vx.subarray(0, vertices),
    vy: vy.subarray(0, vertices),
    vkey: vkey.subarray(0, vertices),
    slot,
    out: out.subarray(0, 4 * vertices),
    segRun,
    segFrom,
    segTo,
    halfDir,
  };
}

const halfFrom = (g: Graph, h: number): number => at(h & 1 ? g.segTo : g.segFrom, h >> 1);
const halfTo = (g: Graph, h: number): number => at(h & 1 ? g.segFrom : g.segTo, h >> 1);

const compareVertices = (g: Graph, a: number, b: number): number => at(g.vkey, a) - at(g.vkey, b);

/** Takes the sharpest left turn so each face stays on the left of its half-edges. */
function nextHalf(g: Graph, h: number): number {
  const v = halfTo(g, h);
  const back = at(g.halfDir, h) ^ 2;
  for (let k = 1; k < 4; k++) {
    const next = at(g.out, v * 4 + ((back - k) & 3));
    if (next >= 0) return next;
  }
  return h ^ 1;
}

function walkFaces(g: Graph): Faces {
  const halves = g.halfDir.length;
  const raw = new Int32Array(halves).fill(-1);
  const corners: number[] = [];
  for (let start = 0; start < halves; start++) {
    if (at(raw, start) >= 0) continue;
    let corner = halfFrom(g, start);
    let h = start;
    do {
      raw[h] = corners.length;
      if (compareVertices(g, halfFrom(g, h), corner) < 0) corner = halfFrom(g, h);
      h = nextHalf(g, h);
    } while (h !== start);
    corners.push(corner);
  }

  // The top-left vertex of a component has edges only east or south. The face above the
  // eastward edge, or left of the southward one, is that component's unbounded face.
  const component = components(g);
  const topLeft = new Int32Array(g.vx.length).fill(-1);
  for (let v = 0; v < g.vx.length; v++) {
    const root = at(component, v);
    const best = at(topLeft, root);
    if (best < 0 || compareVertices(g, v, best) < 0) topLeft[root] = v;
  }
  const outer = new Uint8Array(corners.length);
  for (const v of topLeft) {
    if (v < 0) continue;
    const east = at(g.out, v * 4 + EAST);
    outer[east >= 0 ? at(raw, east ^ 1) : at(raw, at(g.out, v * 4 + SOUTH))] = 1;
  }

  // A bounded face owns the east and south edges at its top-left vertex, so no two share
  // one. Sorting the exact composite key vertex rank * faces + face orders them natively.
  const span = corners.length;
  const keys: number[] = [];
  for (let f = 0; f < span; f++) {
    if (outer[f] === 0) keys.push(at(g.vkey, corners[f] as number) * span + f);
  }
  const sorted = Float64Array.from(keys).sort();
  const order = new Int32Array(span).fill(-1);
  for (let k = 0; k < sorted.length; k++) order[(sorted[k] as number) % span] = k;
  const halfFace = new Int32Array(halves);
  for (let h = 0; h < halves; h++) halfFace[h] = at(order, at(raw, h));
  return { halfFace, count: sorted.length, component };
}

function components(g: Graph): Int32Array {
  const parent = new Int32Array(g.vx.length);
  for (let v = 0; v < parent.length; v++) parent[v] = v;
  const find = (start: number): number => {
    let v = start;
    while (at(parent, v) !== v) {
      const up = at(parent, at(parent, v));
      parent[v] = up;
      v = up;
    }
    return v;
  };
  for (let s = 0; s < g.segRun.length; s++) {
    const a = find(at(g.segFrom, s));
    const b = find(at(g.segTo, s));
    if (a !== b) parent[a] = b;
  }
  for (let v = 0; v < parent.length; v++) parent[v] = find(v);
  return parent;
}

/** Ids of the walls hosting the segments `keep` selects, in input order. */
function hostIds(g: Graph, runs: readonly Run[], keep: (s: number) => boolean): string[] {
  const hosts = new Set<number>();
  for (let s = 0; s < g.segRun.length; s++) if (keep(s)) hosts.add(at(g.segRun, s));
  return [...hosts].sort((a, b) => a - b).map((r) => (runs[r] as Run).id);
}

/**
 * Labels every raster cell with the bounded face containing it, or -1, by scanning each row
 * across vertical centerlines. A segment whose own side disagrees with the scan belongs to a
 * component floating inside a room.
 */
function labelCells(g: Graph, faces: Faces, grid: Grid, runs: readonly Run[]): Int32Array {
  const { nx, ny } = grid;
  const { segFrom, segTo, halfDir } = g;
  const { halfFace } = faces;
  const expect = (own: number, seen: number, s: number) => {
    if (own === seen) return;
    if (own !== -1 || seen < 0) throw new Error("Topology invariant failed while labelling faces");
    const root = at(faces.component, at(segFrom, s));
    const ids = hostIds(g, runs, (k) => at(faces.component, at(segFrom, k)) === root);
    throw new TopologyError(
      "hole",
      `Walls ${ids.join(", ")} stand inside a room without meeting its walls`,
      ids,
    );
  };

  // Odd directions are vertical. Grid point k sits at column k % (nx + 1), row k / (nx + 1).
  const vertical = (s: number) => (at(halfDir, 2 * s) & 1) === 1;
  const width = nx + 1;
  const crossing = new Int32Array(nx * ny).fill(-1);
  for (let s = 0; s < segFrom.length; s++) {
    if (!vertical(s)) continue;
    const top = Math.min(at(g.vkey, at(segFrom, s)), at(g.vkey, at(segTo, s)));
    const bottom = Math.max(at(g.vkey, at(segFrom, s)), at(g.vkey, at(segTo, s)));
    const i = top % width;
    for (let j = (top - i) / width; j < (bottom - i) / width; j++) crossing[j * nx + i] = s;
  }
  const label = new Int32Array(nx * ny);
  for (let j = 0; j < ny; j++) {
    let current = -1;
    for (let i = 0; i < nx; i++) {
      const c = j * nx + i;
      const s = at(crossing, c);
      if (s >= 0) {
        const down = at(halfDir, 2 * s) === SOUTH ? 2 * s : 2 * s + 1;
        expect(at(halfFace, down), current, s);
        current = at(halfFace, down ^ 1);
      }
      label[c] = current;
    }
  }
  // Components without vertical segments cross no scan line, so check horizontals directly.
  for (let s = 0; s < segFrom.length; s++) {
    if (vertical(s)) continue;
    const left = Math.min(at(g.vkey, at(segFrom, s)), at(g.vkey, at(segTo, s)));
    const i = left % width;
    const c = ((left - i) / width) * nx + i;
    const east = at(halfDir, 2 * s) === EAST ? 2 * s : 2 * s + 1;
    expect(at(halfFace, east), at(label, c), s);
    expect(at(halfFace, east ^ 1), at(label, c - nx), s);
  }
  return label;
}

function body(
  horizontal: boolean,
  line: number,
  half: number,
  lo: number,
  hi: number,
  owners: number[],
): Body {
  return horizontal
    ? { x0: lo, x1: hi, y0: line - half, y1: line + half, owners }
    : { x0: line - half, x1: line + half, y0: lo, y1: hi, owners };
}

const runBody = (run: Run): Body =>
  body(run.horizontal, run.line, run.half, run.lo, run.hi, [run.index]);

function segmentBody(g: Graph, runs: readonly Run[], s: number): Body {
  const run = runs[at(g.segRun, s)] as Run;
  const values = run.horizontal ? g.vx : g.vy;
  const a = at(values, at(g.segFrom, s));
  const b = at(values, at(g.segTo, s));
  return body(run.horizontal, run.line, run.half, Math.min(a, b), Math.max(a, b), [run.index]);
}

/** Outer corner squares where exactly two kept segments meet at a right angle. */
function cornerFills(g: Graph, runs: readonly Run[], keep: (s: number) => boolean): Body[] {
  const fills: Body[] = [];
  for (let v = 0; v < g.vx.length; v++) {
    let across = -1;
    let along = -1;
    let count = 0;
    for (let d = 0; d < 4; d++) {
      const h = at(g.out, v * 4 + d);
      if (h < 0 || !keep(h >> 1)) continue;
      count++;
      if (d === EAST || d === WEST) across = h;
      else along = h;
    }
    if (count !== 2 || across < 0 || along < 0) continue;
    const horizontal = runs[at(g.segRun, across >> 1)] as Run;
    const vertical = runs[at(g.segRun, along >> 1)] as Run;
    const x = at(g.vx, v);
    const y = at(g.vy, v);
    const east = at(g.halfDir, across) === EAST;
    const south = at(g.halfDir, along) === SOUTH;
    fills.push({
      x0: east ? x - vertical.half : x,
      x1: east ? x : x + vertical.half,
      y0: south ? y - horizontal.half : y,
      y1: south ? y : y + horizontal.half,
      owners: [horizontal.index, vertical.index],
    });
  }
  return fills;
}

/** Marks the raster cells covered by any body, using a summed difference array. */
function cover(grid: Grid, bodies: readonly Body[]): Uint8Array {
  const { nx, ny } = grid;
  const w = nx + 1;
  const diff = new Int32Array(w * (ny + 1));
  const add = (i: number, j: number, delta: number) => {
    diff[j * w + i] = at(diff, j * w + i) + delta;
  };
  for (const { x0, x1, y0, y1 } of bodies) {
    const i0 = colOf(grid, x0);
    const i1 = colOf(grid, x1);
    const j0 = rowOf(grid, y0);
    const j1 = rowOf(grid, y1);
    add(i0, j0, 1);
    add(i1, j0, -1);
    add(i0, j1, -1);
    add(i1, j1, 1);
  }
  const covered = new Uint8Array(nx * ny);
  for (let j = 0; j < ny; j++) {
    let sum = 0;
    for (let i = 0; i < nx; i++) {
      sum += at(diff, j * w + i);
      const total = sum + (j > 0 ? at(diff, (j - 1) * w + i) : 0);
      diff[j * w + i] = total;
      covered[j * nx + i] = total > 0 ? 1 : 0;
    }
  }
  return covered;
}

function measureFaces(
  g: Graph,
  faces: Faces,
  grid: Grid,
  runs: readonly Run[],
  label: Int32Array,
  occupied: Uint8Array,
): TopologyFace[] {
  const { xs, ys, nx, ny } = grid;
  const cells = nx * ny;
  const net = new Int32Array(cells);
  for (let c = 0; c < cells; c++) net[c] = occupied[c] === 1 ? -1 : at(label, c);
  const area = new Float64Array(faces.count);
  const edges = new Int32Array(faces.count);
  const parts = new Int32Array(faces.count);
  const first = new Int32Array(faces.count).fill(-1);
  const seen = new Uint8Array(cells);
  const stack = new Int32Array(cells);
  for (let j = 0; j < ny; j++) {
    const height = at(ys, j + 1) - at(ys, j);
    for (let i = 0; i < nx; i++) {
      const c = j * nx + i;
      const f = at(net, c);
      if (f < 0) continue;
      area[f] = (area[f] as number) + (at(xs, i + 1) - at(xs, i)) * height;
      let sides = 0;
      if (i === 0 || at(net, c - 1) !== f) sides++;
      if (i === nx - 1 || at(net, c + 1) !== f) sides++;
      if (j === 0 || at(net, c - nx) !== f) sides++;
      if (j === ny - 1 || at(net, c + nx) !== f) sides++;
      edges[f] = at(edges, f) + sides;
      if (at(first, f) < 0) first[f] = c;
      if (seen[c] === 1) continue;
      // Flood the finished cells reachable from here to count separate floors.
      parts[f] = at(parts, f) + 1;
      seen[c] = 1;
      stack[0] = c;
      let top = 1;
      while (top > 0) {
        top--;
        const k = at(stack, top);
        const ki = k % nx;
        for (let side = 0; side < 4; side++) {
          const n =
            k +
            (side === 0
              ? ki > 0
                ? -1
                : 0
              : side === 1
                ? ki < nx - 1
                  ? 1
                  : 0
                : side === 2
                  ? -nx
                  : nx);
          if (n === k || n < 0 || n >= cells || seen[n] === 1 || at(net, n) !== f) continue;
          seen[n] = 1;
          stack[top] = n;
          top++;
        }
      }
    }
  }

  const fail = (f: number, code: TopologyErrorCode, problem: string) => {
    const ids = hostIds(
      g,
      runs,
      (s) => at(faces.halfFace, 2 * s) === f || at(faces.halfFace, 2 * s + 1) === f,
    );
    return new TopologyError(code, `The room bounded by walls ${ids.join(", ")} ${problem}`, ids);
  };
  const result: TopologyFace[] = [];
  const walked = new Float64Array(2);
  for (let f = 0; f < faces.count; f++) {
    const count = at(parts, f);
    if (count === 0) throw fail(f, "collapsed", "has no finished floor between its wall faces");
    if (count > 1) throw fail(f, "collapsed", `splits into ${count} separate finished floors`);
    const outline = trace(grid, net, f, at(first, f), walked);
    if (!outline) throw fail(f, "collapsed", "pinches its finished floor to a point");
    if (walked[1] !== at(edges, f)) throw fail(f, "hole", "surrounds an enclosed void");
    result.push({
      outline,
      areaMm2: (area[f] as number) / 4,
      perimeterMm: (walked[0] as number) / 2,
    });
  }
  return result;
}

const inFace = (grid: Grid, net: Int32Array, f: number, i: number, j: number): boolean =>
  i >= 0 && i < grid.nx && j >= 0 && j < grid.ny && at(net, j * grid.nx + i) === f;

/**
 * Follows the boundary of one face's finished cells with the region on the left, from the
 * top-left corner of its first cell. Writes the doubled length and the number of cell edges
 * walked into `walked`. Returns undefined if the boundary touches itself.
 */
function trace(
  grid: Grid,
  net: Int32Array,
  f: number,
  start: number,
  walked: Float64Array,
): Point[] | undefined {
  const { xs, ys, nx } = grid;
  const si = start % nx;
  const sj = (start - si) / nx;
  const outline: Point[] = [{ x: at(xs, si) / 2, y: at(ys, sj) / 2 }];
  let i = si;
  let j = sj;
  let d = EAST;
  let length = 0;
  let steps = 0;
  for (;;) {
    const ni = i + at(STEP_I, d);
    const nj = j + at(STEP_J, d);
    length += Math.abs(at(xs, ni) - at(xs, i)) + Math.abs(at(ys, nj) - at(ys, j));
    i = ni;
    j = nj;
    steps++;
    if (i === si && j === sj) {
      walked[0] = length;
      walked[1] = steps;
      return outline;
    }
    const left = inFace(grid, net, f, i + at(LEFT_I, d), j + at(LEFT_J, d));
    const right = inFace(grid, net, f, i + at(RIGHT_I, d), j + at(RIGHT_J, d));
    let turn = d;
    if (left && right) turn = (d + 3) & 3;
    else if (!left && right) return undefined;
    else if (!left) turn = (d + 1) & 3;
    if (turn !== d) {
      outline.push({ x: at(xs, i) / 2, y: at(ys, j) / 2 });
      d = turn;
    }
  }
}

/** Wall bodies may overlap only where their centerlines share a point. */
function checkClashes(bodies: readonly Body[], meets: Set<number>, runs: readonly Run[]): void {
  const n = runs.length;
  const related = (a: Body, b: Body) =>
    a.owners.some((u) => b.owners.some((w) => u === w || meets.has(pairKey(u, w, n))));
  const sorted = [...bodies].sort((a, b) => a.x0 - b.x0);
  for (let p = 0; p < sorted.length; p++) {
    const a = sorted[p] as Body;
    for (let q = p + 1; q < sorted.length; q++) {
      const b = sorted[q] as Body;
      if (b.x0 >= a.x1) break;
      if (b.y0 >= a.y1 || a.y0 >= b.y1 || related(a, b)) continue;
      const ids = [...new Set([...a.owners, ...b.owners])]
        .sort((u, w) => u - w)
        .map((k) => (runs[k] as Run).id);
      throw new TopologyError(
        "overlap",
        `Walls ${ids.join(", ")} overlap without their centerlines meeting`,
        ids,
      );
    }
  }
}

/**
 * Enclosed faces plus the bodies and corner joins of exterior walls. Interior walls already
 * lie inside enclosed faces, so they add nothing.
 */
function grossArea(
  g: Graph,
  faces: Faces,
  grid: Grid,
  runs: readonly Run[],
  label: Int32Array,
): number {
  const { xs, ys, nx, ny } = grid;
  const exterior = (s: number) =>
    at(faces.halfFace, 2 * s) < 0 !== at(faces.halfFace, 2 * s + 1) < 0;
  const bodies = cornerFills(g, runs, exterior);
  for (let s = 0; s < g.segRun.length; s++) if (exterior(s)) bodies.push(segmentBody(g, runs, s));
  const covered = cover(grid, bodies);
  let sum = 0;
  for (let j = 0; j < ny; j++) {
    const height = at(ys, j + 1) - at(ys, j);
    for (let i = 0; i < nx; i++) {
      const c = j * nx + i;
      if (at(label, c) >= 0 || covered[c] === 1) sum += (at(xs, i + 1) - at(xs, i)) * height;
    }
  }
  return sum / 4;
}
