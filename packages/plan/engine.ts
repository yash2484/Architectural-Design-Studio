import { wallBands } from "./bands.ts";
import { axis, boundaryKey, bounds, indexFaceBounds, indexFaces, onRun, overlapArea } from "./geometry.ts";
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
  const locate = indexFaces(faces);
  for (const room of plan.rooms) {
    if (typeof room.name !== "string" || !room.name.trim()) throw new Error("Missing room name");
    if (![room.anchor.x,room.anchor.y].every(Number.isSafeInteger)) throw new Error("Invalid room anchor");
    const face = locate(room.anchor);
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

function identityView(plan:Plan) {
  const view = analyze(plan);
  const byRoom = new Map<string, (typeof view.faces)[number]>();
  for (const face of view.faces) if (face.room) byRoom.set(face.room.id,face);
  return {view,byRoom,bounds:view.faces.map(face=>({face,box:bounds(face.outline)})),query:indexFaceBounds(view.faces)};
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
  const original = new Set([...plan.walls,...plan.openings,...plan.rooms].map(e=>e.id));
  const lockStates = new Map([...plan.walls,...plan.openings,...plan.rooms].map(e=>[e.id, Boolean(e.locked)]));
  for (const entity of [...next.walls,...next.openings,...next.rooms]) {
    if (original.has(entity.id) && Boolean(entity.locked) !== lockStates.get(entity.id)) {
      throw new Error(`Only a direct edit can change the lock on ${entity.id}`);
    }
    if (!original.has(entity.id) && entity.locked) {
      throw new Error(`Only a direct edit can create a locked element ${entity.id}`);
    }
  }
  const after = analyze(next);
  const removedWallIds=new Set(edits.filter((e):e is Extract<Edit,{type:"deleteWall"}>=>e.type==="deleteWall").map(e=>e.id));
  const createdWallIds=new Set(edits.filter((e):e is Extract<Edit,{type:"createWall"}>=>e.type==="createWall").map(e=>e.wall.id));
  const deletedOpeningIds=new Set(edits.filter((e):e is Extract<Edit,{type:"deleteOpening"}>=>e.type==="deleteOpening").map(e=>e.id));
  const createdOpenings=new Set(edits.filter((e):e is Extract<Edit,{type:"createOpening"}>=>e.type==="createOpening").map(e=>e.opening.id));
  if(removedWallIds.size && createdWallIds.size) {
    for(const opening of plan.openings) {
      if(!removedWallIds.has(opening.host) || !createdWallIds.has(opening.host)) continue;
      if(deletedOpeningIds.has(opening.id)) continue;
      const oldHost=plan.walls.find(w=>w.id===opening.host);
      const newHost=next.walls.find(w=>w.id===opening.host);
      const current=next.openings.find(o=>o.id===opening.id);
      if(!current) continue;
      if(!oldHost || !newHost || current.host!==opening.host) {
        throw new Error(`Opening ${opening.id} changed host. Explicit remapping is required.`);
      }
      if(axis(oldHost).sign!==axis(newHost).sign && !createdOpenings.has(opening.id)) {
        throw new Error(`Opening ${opening.id} changed direction with its replacement host. Explicit remapping is required.`);
      }
    }
  }
  const hasWallEdits = edits.some(e=>["createWall","moveWall","setThickness","deleteWall"].includes(e.type));
  const released = new Set(edits.filter(e=>e.type==="unassignRoom").map(e=>e.id));
  let priorView:ReturnType<typeof analyze>|undefined;
  if (hasWallEdits && plan.rooms.length) {
    const prior = identityView(plan);
    priorView = prior.view;
    const queryNext=indexFaceBounds(after.faces);
    const removedWalls = edits.filter((e): e is Extract<Edit,{type:"deleteWall"}> => e.type === "deleteWall")
      .map(e=>plan.walls.find(w=>w.id===e.id)).filter((w): w is Wall => w !== undefined);
    const addedWalls = edits.filter((e): e is Extract<Edit,{type:"createWall"}> => e.type === "createWall").map(e=>e.wall);
    for (const replacement of addedWalls) {
      const nextRun=axis(replacement);
      const matches=removedWalls.map(oldWall=>({wall:oldWall,run:axis(oldWall)})).filter(({run})=>
        run.horizontal===nextRun.horizontal && Math.max(run.min,nextRun.min)<Math.min(run.max,nextRun.max));
      matches.sort((a,b)=>{
        const ao=Math.min(a.run.max,nextRun.max)-Math.max(a.run.min,nextRun.min);
        const bo=Math.min(b.run.max,nextRun.max)-Math.max(b.run.min,nextRun.min);
        return bo-ao || Math.abs(a.run.at-nextRun.at)-Math.abs(b.run.at-nextRun.at);
      });
      for (const room of plan.rooms) {
        if (released.has(room.id) || room.anchor[nextRun.along]<nextRun.min || room.anchor[nextRun.along]>nextRun.max) continue;
        const match=matches.find(({run})=>run.min<=room.anchor[nextRun.along] && room.anchor[nextRun.along]<=run.max);
        if(!match || match.run.at===nextRun.at) continue;
        const before=match.run.at-room.anchor[nextRun.across];
        const after=nextRun.at-room.anchor[nextRun.across];
        if(before===0 || after===0 || Math.sign(before)!==Math.sign(after)) {
          throw new Error(`Replacement crosses the anchor of room ${room.id}`);
        }
      }
    }
    const nextById = new Map<string, (typeof after.faces)[number]>();
    for (const face of after.faces) if (face.room) nextById.set(face.room.id,face);
    // Retain released rooms as geometric sources. Names can be reassigned, but
    // deleting one must not change how much former floor supports other names.
    for (const room of plan.rooms) {
      if (released.has(room.id)) continue;
      const old = prior.byRoom.get(room.id);
      const candidate = nextById.get(room.id);
      if (!old || !candidate) throw new Error(`Missing room ${room.id}`);
      if (boundaryKey(old.outline) === boundaryKey(candidate.outline)) continue;
      const oldBox=bounds(old.outline);
      const split=queryNext(oldBox).some(face=>{
        if(face===candidate)return false;
        const faceBox=bounds(face.outline);
        return !(faceBox.minX>=oldBox.maxX || oldBox.minX>=faceBox.maxX ||
          faceBox.minY>=oldBox.maxY || oldBox.minY>=faceBox.maxY) &&
          overlapArea(old.outline,face.outline)>0;
      });
      // A pure merge retains the remaining room identity. Ambiguity arises when
      // the old room is also split and one of its fragments joins another room.
      if(!split)continue;
      const box = bounds(candidate.outline);
      const ownContribution = overlapArea(old.outline,candidate.outline);
      for (const source of prior.query(box)) {
        if (source === old) continue;
        if (overlapArea(source.outline,candidate.outline) >= ownContribution) {
          throw new Error(`Ambiguous room ${room.id}: its new boundary contains more floor from another room. Reassign it explicitly.`);
        }
      }
    }
  }
  if (![...plan.walls,...plan.openings,...plan.rooms].some(i=>i.locked)) return {plan:next, view:after};
  const lockedView = priorView ?? analyze(plan);
  const check = (id:string, a:unknown, b:unknown) => {
    if (JSON.stringify(a)!==JSON.stringify(b)) throw new Error(`Changed locked element ${id}`);
  };
  for (const wall of plan.walls) {
    if (!wall.locked) continue;
    check(wall.id,wall,next.walls.find(w=>w.id===wall.id));
    check(wall.id,lockedView.solids.get(wall.id),after.solids.get(wall.id));
  }
  for (const o of plan.openings) {
    if (o.locked) check(o.id,lockedView.cuts.get(o.id),after.cuts.get(o.id));
  }
  for (const face of lockedView.faces) {
    if (!face.room?.locked) continue;
    const id = face.room.id;
    const updated = after.faces.find(f=>f.room?.id===id);
    check(id,boundaryKey(face.outline),updated && boundaryKey(updated.outline));
  }
  return {plan:next, view:after};
}
