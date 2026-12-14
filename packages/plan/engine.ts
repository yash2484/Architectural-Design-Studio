import { wallBands } from "./bands.ts";
import { axis, boundaryKey, contains, onRun, overlapArea } from "./geometry.ts";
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
  const graph = topology(plan.walls);
  const bands = wallBands(plan);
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

function checkAnchors(wall: Wall, target: number, rooms: readonly Room[]) {
  const run = axis(wall);
  for (const {anchor, id} of rooms) {
    if (anchor[run.along] < run.min || anchor[run.along] > run.max) continue;
    const position = anchor[run.across];
    if (position >= Math.min(run.at,target) && position <= Math.max(run.at,target)) {
      throw new Error(`Wall crosses the anchor of room ${id}`);
    }
  }
}

function move(plan: Plan, id: string, delta: number): readonly Wall[] {
  const wall = plan.walls.find(w => w.id === id);
  if (!wall || !Number.isSafeInteger(delta)) throw new Error("Invalid wall move");
  if (delta === 0) return plan.walls;
  const run = axis(wall);
  checkAnchors(wall,run.at+delta,plan.rooms);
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
  if (edits.length > 1) {
    const original = new Set([...plan.walls,...plan.openings,...plan.rooms].map(e=>e.id));
    const locked = new Set([...plan.walls,...plan.openings,...plan.rooms].filter(e=>e.locked).map(e=>e.id));
    for (const entity of [...next.walls,...next.openings,...next.rooms]) {
      if (original.has(entity.id) && Boolean(entity.locked) !== locked.has(entity.id)) {
        throw new Error(`Only a direct edit can change the lock on ${entity.id}`);
      }
    }
    // A replaced partition can have a new ID and reversed drawing direction.
    const removed = new Set(edits.filter(e=>e.type==="deleteWall").map(e=>e.id));
    const added = new Set(edits.filter(e=>e.type==="createWall").map(e=>e.wall.id));
    const released = new Set(edits.filter(e=>e.type==="unassignRoom").map(e=>e.id));
    const retained = plan.rooms.filter(r=>!released.has(r.id));
    if (removed.size && added.size && retained.length) {
      const prior = analyze(plan);
      for (const {id} of retained) {
        const old = prior.faces.find(f=>f.room?.id===id);
        const candidate = after.faces.find(f=>f.room?.id===id);
        if (!old || !candidate) throw new Error(`Missing room ${id}`);
        // Pure splits keep the anchor. Pure merges keep the remaining name.
        // When both occur, a neighboring room may now dominate the anchor's face.
        const split = after.faces.some(f=>f!==candidate && overlapArea(old.outline,f.outline)>0);
        if (!split) continue;
        const shared = overlapArea(old.outline,candidate.outline);
        if (prior.faces.some(f=>f!==old && overlapArea(f.outline,candidate.outline)>=shared)) {
          throw new Error(`Ambiguous anchor for room ${id}. Reassign the room explicitly.`);
        }
      }
    }
    const oldRuns = plan.walls.filter(w=>removed.has(w.id)).map(axis);
    const newRuns = next.walls.filter(w=>added.has(w.id)).map(axis);
    for (const {anchor,id} of retained) {
      for (const along of ["x","y"] as const) {
        const positions = (runs:typeof oldRuns) => new Set(runs.filter(r=>
          r.along === along && r.min <= anchor[along] && anchor[along] <= r.max
        ).map(r=>r.at));
        const before = positions(oldRuns);
        const after = positions(newRuns);
        for (const at of before) if (after.delete(at)) before.delete(at);
        const coordinate = along === "x" ? anchor.y : anchor.x;
        const sides = (values:Set<number>) => new Set([...values].map(v=>Math.sign(v-coordinate)));
        const from = sides(before), to = sides(after);
        if ((from.has(-1) && to.has(1)) || (from.has(1) && to.has(-1))) {
          throw new Error(`Replacement crosses the anchor of room ${id}`);
        }
      }
    }
  }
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
