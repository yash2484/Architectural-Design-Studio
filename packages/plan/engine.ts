import { wallBands } from "./bands.ts";
import { axis, boundaryKey, contains, onRun } from "./geometry.ts";
import type { Opening, Plan, Point, Room, Wall } from "./model.ts";
import { topology } from "./topology.ts";

export type Edit =
  | { type: "createWall"; wall: Wall }
  | { type: "moveWall"; id: string; delta: number }
  | { type: "setThickness"; id: string; thickness: number }
  | { type: "deleteWall"; id: string }
  | { type: "createOpening"; opening: Opening }
  | { type: "deleteOpening"; id: string }
  | { type: "assignRoom"; room: Room }
  | { type: "unassignRoom"; id: string }
  | { type: "lock"; id: string; locked: boolean };

export function analyze(plan: Plan) {
  if (!Number.isSafeInteger(plan.revision) || plan.revision < 0 || !Number.isSafeInteger(plan.level.elevation)) {
    throw new Error("Invalid revision or level");
  }
  const ids = new Set<string>();
  for (const entity of [plan.level,...plan.walls,...plan.openings,...plan.items,...plan.rooms]) {
    const {id} = entity;
    if (typeof id !== "string" || !id.trim() || ids.has(id)) throw new Error(`Missing or duplicate ID ${id}`);
    if ("locked" in entity && typeof entity.locked !== "boolean") throw new Error(`Invalid lock on ${id}`);
    ids.add(id);
  }
  for (const o of plan.openings) {
    if (!["door","window","passage"].includes(o.kind) || !Number.isSafeInteger(o.offset) || o.offset < 0 || !Number.isSafeInteger(o.width) || o.width <= 0) {
      throw new Error(`Invalid opening ${o.id}`);
    }
  }
  for (const {footprint: box} of plan.items) {
    if (box.length !== 4 || !box.every(Number.isSafeInteger) || box[2] <= 0 || box[3] <= 0) throw new Error("Invalid footprint");
  }
  const bands = wallBands(plan);
  const graph = topology(plan.walls);
  const faces = graph.faces.map(face => ({...face, room: undefined as Room | undefined}));
  for (const room of plan.rooms) {
    if (typeof room.name !== "string" || !room.name.trim()) throw new Error("Missing room name");
    if (![room.anchor.x,room.anchor.y].every(Number.isSafeInteger)) throw new Error("Invalid room anchor");
    const face = faces.find(f => contains(f.outline, room.anchor));
    if (!face) throw new Error(`Room ${room.id} lost its enclosure or anchor`);
    if (face.room) throw new Error("Choose which room identity to keep before merging");
    face.room = room;
  }
  return {...graph, ...bands, faces, netAreaMm2: faces.reduce((a,f) => a + f.areaMm2,0)};
}

function move(plan: Plan, id: string, delta: number): readonly Wall[] {
  const wall = plan.walls.find(w => w.id === id);
  if (!wall || !Number.isSafeInteger(delta)) throw new Error("Invalid wall move");
  const run = axis(wall);
  const shift = (p: Point) => ({...p, [run.across]: run.at + delta});
  return plan.walls.map(w => {
    if (w === wall) return {...w, start:shift(w.start), end:shift(w.end)};
    const other = axis(w);
    if (other.horizontal === run.horizontal) {
      if (other.min < run.max && other.max > run.min &&
          other.at >= Math.min(run.at, run.at + delta) && other.at <= Math.max(run.at, run.at + delta)) {
        throw new Error("Move crosses a parallel wall");
      }
      if (other.at === run.at && (other.max === run.min || other.min === run.max)) {
        throw new Error("Cannot detach a collinear continuation");
      }
      return w;
    }
    if (other.at < run.min || other.at > run.max) return w;
    const start = onRun(w.start,run) ? shift(w.start) : w.start;
    const end = onRun(w.end,run) ? shift(w.end) : w.end;
    if (Math.sign(end[run.across] - start[run.across]) !== other.sign) throw new Error("Inverted wall");
    if (start === w.start && end === w.end) {
      const crosses = (x:number) => other.min <= x && x <= other.max;
      if (crosses(run.at) !== crosses(run.at+delta)) throw new Error("Move would change a junction");
    }
    // A large numerical move must not jump over a hosted opening.
    for (const o of plan.openings) {
      if (o.host !== w.id || start !== w.start) continue;
      const a = other.start + other.sign * o.offset;
      const b = a + other.sign * o.width;
      if (Math.min(run.at,run.at+delta) < Math.max(a,b) && Math.max(run.at,run.at+delta) > Math.min(a,b)) {
        throw new Error("Move crosses an opening");
      }
    }
    return {...w,start,end};
  });
}

function remove<T extends {id:string; locked?:boolean}>(items:readonly T[], id:string) {
  const item = items.find(i => i.id === id);
  if (!item || item.locked) throw new Error(`Missing or locked element ${id}`);
  return items.filter(i => i !== item);
}

function editPlan(plan:Plan, edit:Edit):Plan {
  switch (edit.type) {
    case "createWall": return {...plan,walls:[...plan.walls,edit.wall]};
    case "moveWall": return {...plan,walls:move(plan,edit.id,edit.delta)};
    case "setThickness": {
      if (!plan.walls.some(w => w.id === edit.id)) throw new Error("Unknown wall");
      return {...plan, walls:plan.walls.map(w => w.id === edit.id ? {...w,thickness:edit.thickness} : w)};
    }
    case "deleteWall": return {...plan,walls:remove(plan.walls,edit.id)};
    case "createOpening": return {...plan,openings:[...plan.openings,edit.opening]};
    case "deleteOpening": return {...plan,openings:remove(plan.openings,edit.id)};
    case "assignRoom": return {...plan,rooms:[...plan.rooms,edit.room]};
    case "unassignRoom": return {...plan,rooms:remove(plan.rooms,edit.id)};
    case "lock": {
      const change = <T extends {id:string}>(i:T) => i.id === edit.id ? {...i,locked:edit.locked} : i;
      if (![...plan.rooms,...plan.walls,...plan.openings].some(i=>i.id===edit.id)) throw new Error("Unknown lock target");
      return {...plan,walls:plan.walls.map(change),rooms:plan.rooms.map(change),openings:plan.openings.map(change)};
    }
    default: throw new Error("Unsupported plan edit");
  }
}

export function applyEdit(plan:Plan, edit:Edit, expectedRevision:number):Plan {
  if (edit.type !== "lock") return applyProposal(plan,[edit],expectedRevision);
  if (expectedRevision !== plan.revision) throw new Error("Stale revision");
  const next = {...editPlan(plan,edit),revision:plan.revision+1};
  analyze(next);
  return next;
}

export function applyProposal(plan:Plan, edits:readonly Edit[], expectedRevision:number):Plan {
  return previewProposal(plan, edits, expectedRevision).plan;
}

/** Return both products of validation so a live preview need not re-run the face walk. */
export function previewProposal(plan:Plan, edits:readonly Edit[], expectedRevision:number) {
  if (expectedRevision !== plan.revision) throw new Error("Stale revision");
  if (!edits.length || edits.some(edit=>edit.type === "lock")) throw new Error("Expected edits without lock changes");
  const next = {...edits.reduce(editPlan,plan),revision:plan.revision+1};
  const after = analyze(next);
  if (![...plan.walls,...plan.openings,...plan.rooms].some(i=>i.locked)) return {plan:next, view:after};
  const before = analyze(plan);
  const check = (id:string, a:unknown, b:unknown) => {
    if (JSON.stringify(a)!==JSON.stringify(b)) throw new Error(`Changed locked element ${id}`);
  };
  for (const wall of plan.walls) {
    if (!wall.locked) continue;
    check(wall.id,wall,next.walls.find(w=>w.id===wall.id));
    check(wall.id,before.solids.get(wall.id),after.solids.get(wall.id));
  }
  for (const o of plan.openings) {
    if (o.locked) check(o.id,before.cuts.get(o.id),after.cuts.get(o.id));
  }
  for (const face of before.faces) {
    if (!face.room?.locked) continue;
    const id = face.room.id;
    const updated = after.faces.find(f=>f.room?.id===id);
    check(id,boundaryKey(face.outline),updated && boundaryKey(updated.outline));
  }
  return {plan:next, view:after};
}
