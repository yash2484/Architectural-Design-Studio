/**
 * Direct dimension edits expressed as ordinary validated plan edits.
 *
 * Each helper inspects the plan, refuses targets it cannot change unambiguously with a
 * `DimensionError`, and otherwise returns the `Edit[]` to pass to `previewProposal`. The
 * engine stays the final judge of rooms, openings and locks. The helpers never emit lock
 * or opening edits, so anything the engine would need remapped is refused, not repaired.
 * An empty result means the dimension already holds.
 */
import { analyze, type Edit } from "./engine.ts";
import { axis, bounds, onRun } from "./geometry.ts";
import type { Plan, Point, Wall } from "./model.ts";

export type DimensionErrorCode = "invalid" | "unknown" | "locked" | "ambiguous" | "scope" | "conflict";

/** A refusal written for the person editing. `code` groups the reasons for the interface. */
export class DimensionError extends Error {
  override name = "DimensionError";
  readonly code: DimensionErrorCode;
  constructor(code: DimensionErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

type Run = ReturnType<typeof axis>;

function orthogonal(wall: Wall): Run {
  if ((wall.start.x === wall.end.x) === (wall.start.y === wall.end.y)) {
    throw new DimensionError("scope", `Wall ${wall.id} is not a straight orthogonal wall, so it has no editable length.`);
  }
  return axis(wall);
}

function list(walls: readonly Wall[]) {
  return walls.map(w => w.id).join(", ");
}

// Moving a wall carries the ends of every cross wall on its centerline. A collinear
// neighbour would be torn away, and the engine has no edit that moves a chain at once.
function movable(plan: Plan, wall: Wall, purpose: string): Run {
  const run = orthogonal(wall);
  if (wall.locked) throw new DimensionError("locked", `Wall ${wall.id} is locked. Unlock it to ${purpose}.`);
  const chain = plan.walls.filter(w => {
    if (w === wall) return false;
    const other = axis(w);
    return other.horizontal === run.horizontal && other.at === run.at && (other.max === run.min || other.min === run.max);
  });
  if (chain.length) {
    throw new DimensionError("ambiguous",
      `Wall ${wall.id} continues straight into ${list(chain)}, and moving one wall would detach the run. Join or edit those walls first to ${purpose}.`);
  }
  for (const w of plan.walls) {
    if (w === wall || !w.locked) continue;
    const other = axis(w);
    if (other.horizontal !== run.horizontal && (onRun(w.start, run) || onRun(w.end, run))) {
      throw new DimensionError("locked", `Wall ${w.id} is locked and joins ${wall.id}. Moving ${wall.id} would stretch it, so unlock it to ${purpose}.`);
    }
  }
  return run;
}

// The edited wall must keep its junctions: its moving end may not meet, cross, leave or
// stop inside any other wall on its own centerline between the old and new positions.
function checkSweep(plan: Plan, wall: Wall, run: Run, from: number, to: number, skip: readonly Wall[], length: number) {
  const lo = Math.min(from,to), hi = Math.max(from,to);
  for (const w of plan.walls) {
    if (w === wall || skip.includes(w)) continue;
    const other = axis(w), half = w.thickness/2;
    const hit = other.horizontal !== run.horizontal
      ? other.at !== from && other.at+half >= lo && other.at-half <= hi && run.at >= other.min && run.at <= other.max
      : other.at === run.at && other.min <= hi && other.max >= lo;
    if (!hit) continue;
    const verb = Math.abs(to-run.start) + Math.abs(to-run.end) > run.max-run.min ? "reach" : "cut back past";
    throw new DimensionError("conflict",
      `At ${length} mm, wall ${wall.id} would ${verb} wall ${w.id}. Choose a length that keeps its junctions, or edit them explicitly.`);
  }
}

/**
 * Edits that give a wall a new centerline length, measured between its stored start and
 * end points, while the named end stays put. A moving end on a cross wall moves that whole
 * wall with `moveWall`, which also stretches every other wall ending on it. A free end
 * rebuilds the wall in place, keeping its id and fields, when it hosts no openings.
 */
export function wallLengthEdits(plan: Plan, wallId: string, length: number, fixed: "start" | "end"): Edit[] {
  if (fixed !== "start" && fixed !== "end") throw new DimensionError("invalid", "Choose which end of the wall stays fixed: start or end.");
  if (!Number.isSafeInteger(length) || length <= 0) {
    throw new DimensionError("invalid", "Wall length must be a whole number of millimetres above zero.");
  }
  const wall = plan.walls.find(w => w.id === wallId);
  if (!wall) throw new DimensionError("unknown", `There is no wall ${wallId} on this level.`);
  const run = orthogonal(wall);
  if (wall.locked) throw new DimensionError("locked", `Wall ${wall.id} is locked. Unlock it to change its length.`);
  const moving = fixed === "start" ? "end" : "start";
  const anchor = wall[fixed][run.along], from = wall[moving][run.along];
  const to = anchor + Math.sign(from-anchor)*length;
  if (to === from) return [];
  const end = wall[moving];
  const others = plan.walls.filter(w => w !== wall);
  const cross = others.filter(w => axis(w).horizontal !== run.horizontal && onRun(end,axis(w)));
  const straight = others.filter(w => axis(w).horizontal === run.horizontal && onRun(end,axis(w)));
  if (cross.length > 1) {
    throw new DimensionError("ambiguous",
      `The ${moving} of wall ${wall.id} meets cross walls ${list(cross)}, which continue one another. Moving one would detach the others, so fix the ${moving} instead or join them first.`);
  }
  const [boundary] = cross;
  if (boundary) {
    movable(plan, boundary, `change the length of ${wall.id} at its ${moving}`);
    checkSweep(plan, wall, run, from, to, straight, length);
    return [{type:"moveWall", id:boundary.id, delta:to-from}];
  }
  if (straight.length) {
    throw new DimensionError("ambiguous",
      `The ${moving} of wall ${wall.id} continues straight into ${list(straight)} with no cross wall to move. Fix the ${moving} instead or edit both walls.`);
  }
  const hosted = plan.openings.filter(o => o.host === wall.id);
  if (hosted.length) {
    throw new DimensionError("scope",
      `Changing the free ${moving} of wall ${wall.id} rebuilds the wall, and its openings ${hosted.map(o=>o.id).join(", ")} would need explicit remapping. Remove or remap them first.`);
  }
  checkSweep(plan, wall, run, from, to, [], length);
  const point: Point = {...end, [run.along]: to};
  return [{type:"deleteWall", id:wall.id}, {type:"createWall", wall:{...wall, [moving]:point}}];
}

const SIDE_NAMES = {x:{min:"left", max:"right"}, y:{min:"top", max:"bottom"}} as const;
const AXIS_NAMES = {x:"width", y:"depth"} as const;

function corners(outline: readonly Point[]) {
  return outline.filter((p,i) => {
    const prev = outline.at(i-1), next = outline[(i+1)%outline.length];
    return !(prev?.x === p.x && p.x === next?.x) && !(prev?.y === p.y && p.y === next?.y);
  });
}

/**
 * Edits that set a named rectangular room's clear size between finished wall faces along
 * `axis`. The `fixed` side (min is left or top, X right, Y down) stays put and the single
 * wall forming the opposite face moves. Faces lie on a half-millimetre grid while walls move
 * in whole millimetres, so the size must differ from the current one by whole millimetres.
 */
export function clearSizeEdits(plan: Plan, roomId: string, axisName: "x" | "y", size: number, fixed: "min" | "max"): Edit[] {
  if (axisName !== "x" && axisName !== "y") throw new DimensionError("invalid", "Choose the x or y clear size.");
  if (fixed !== "min" && fixed !== "max") throw new DimensionError("invalid", "Choose which side of the room stays fixed: min or max.");
  const room = plan.rooms.find(r => r.id === roomId);
  if (!room) throw new DimensionError("unknown", `There is no named room ${roomId} on this level.`);
  if (!Number.isFinite(size) || size <= 0) throw new DimensionError("invalid", "Clear size must be a length in millimetres above zero.");
  if (room.locked) throw new DimensionError("locked", `${room.name} is locked. Unlock it to change its clear size.`);
  const face = analyze(plan).faces.find(f => f.room?.id === room.id);
  if (!face) throw new DimensionError("unknown", `${room.name} has no enclosed floor.`);
  const outline = corners(face.outline);
  if (outline.length !== 4) {
    throw new DimensionError("scope", `${room.name} is not rectangular (${outline.length} corners). Clear sizes apply to rectangular rooms only.`);
  }
  const box = bounds(outline);
  const [lo, hi, spanLo, spanHi]: [number, number, number, number] =
    axisName === "x" ? [box.minX,box.maxX,box.minY,box.maxY] : [box.minY,box.maxY,box.minX,box.maxX];
  const current = hi-lo, change = size-current;
  if (!Number.isSafeInteger(change)) {
    throw new DimensionError("invalid",
      `${room.name} has a clear ${AXIS_NAMES[axisName]} of ${current} mm and its walls move in whole millimetres. Try ${current+Math.round(change)} mm.`);
  }
  if (change === 0) return [];
  const side = fixed === "min" ? "max" : "min";
  const name = `${SIDE_NAMES[axisName][side]} side of ${room.name}`;
  const facing = plan.walls.filter(w => {
    const run = axis(w);
    if (run.across !== axisName || run.min >= spanHi || run.max <= spanLo) return false;
    return (side === "max" ? run.at-w.thickness/2 : run.at+w.thickness/2) === (side === "max" ? hi : lo);
  });
  const [wall] = facing;
  if (!wall) throw new DimensionError("scope", `No single wall forms the ${name}.`);
  if (facing.length > 1) {
    throw new DimensionError("ambiguous", `The ${name} is formed by walls ${list(facing)}. Clear sizes move one wall run, so join them first.`);
  }
  const run = axis(wall);
  if (run.min > spanLo || run.max < spanHi) {
    throw new DimensionError("ambiguous", `Wall ${wall.id} forms only part of the ${name}. Clear sizes move one wall run.`);
  }
  const delta = side === "max" ? change : -change;
  const label = room.anchor[axisName];
  if (side === "max" ? label >= hi+delta : label <= lo+delta) {
    throw new DimensionError("conflict",
      `At ${size} mm the ${name} would pass its label point at ${axisName} = ${label}. Move the label or fix the other side.`);
  }
  movable(plan, wall, `change the clear ${AXIS_NAMES[axisName]} of ${room.name}`);
  return [{type:"moveWall", id:wall.id, delta}];
}
