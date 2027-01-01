import { wallBands } from "./bands.ts";
import { axis, boundaryKey, bounds, indexFaceBounds, indexFaces, OpeningError, onRun, overlapArea } from "./geometry.ts";
import type { HomeKind, Item, Opening, Plan, Plate, Point, Room, Wall } from "./model.ts";
import { checkPlates, keepPlates } from "./plates.ts";
import {furnitureBounds,isFurnitureKind,resizeFurniture,rotateFurniture} from './furniture.ts';
import { checkItemFinishes, checkRoomFinishes, type FinishUse, ITEM_USES, type ItemUse } from "./finishes.ts";
import { deriveTopology, type TopologySegment } from "./topology.ts";

export type Edit =
  | { type: 'createItem'; item: Item }
  | { type: 'updateItem'; item: Item }
  | { type: 'moveItem'; id: string; x: number; y: number }
  | { type: 'rotateItem'; id: string }
  | { type: 'resizeItem'; id: string; width: number; height: number }
  | { type: 'deleteItem'; id: string }
  | { type: "createWall"; wall: Wall }
  | { type: "moveWall"; id: string; delta: number }
  | { type: "setThickness"; id: string; thickness: number }
  | { type: "deleteWall"; id: string }
  | { type: "createOpening"; opening: Opening }
  | { type: "resizeOpening"; id: string; offset: number; width: number }
  | { type: 'setDoorSwing'; id:string; hinge:'min'|'max'; swing:'negative'|'positive' }
  | { type: "deleteOpening"; id: string }
  | { type: "assignRoom"; room: Room }
  | { type: 'renameRoom'; id:string; name:string }
  | { type: "unassignRoom"; id: string }
  /** The name is checked against the uses of the room or item it goes to. */
  | { type: "setFinish"; id: string; use: FinishUse; name: string }
  | { type: "createPlate"; plate: Plate }
  | { type: "updatePlate"; plate: Plate }
  | { type: "deletePlate"; id: string }
  | { type: "setHome"; home: HomeKind }
  | { type: "lock"; id: string; locked: boolean };

export function analyze(plan: Plan) {
  return analyzePlan(plan).view;
}

function analyzePlan(plan: Plan, separators?: TopologySegment[]) {
  if (!Number.isSafeInteger(plan.revision) || plan.revision < 0 || !Number.isSafeInteger(plan.level.elevation)) {
    throw new Error("Invalid revision or level");
  }
  if (plan.home !== undefined && plan.home !== "house" && plan.home !== "apartment") throw new Error("A home is a house or an apartment");
  if (plan.furnished !== undefined && plan.furnished !== true) throw new Error("Invalid furnished mark");
  if (plan.plates !== undefined && (!Array.isArray(plan.plates) || !plan.plates.every(plate => plate && typeof plate === "object"))) throw new Error("Invalid list of switches and sockets");
  const ids = new Set<string>();
  for (const entity of [plan.level,...plan.walls,...plan.openings,...plan.items,...plan.rooms,...plan.plates??[]]) {
    const {id} = entity;
    if (typeof id !== "string" || !id.trim() || ids.has(id)) throw new Error(`Missing or duplicate ID ${id}`);
    if ("locked" in entity && typeof entity.locked !== "boolean") throw new Error(`Invalid lock on ${id}`);
    ids.add(id);
  }
  for (const o of plan.openings) {
    if ((o.hinge!==undefined && (o.kind!=='door'||!['min','max'].includes(o.hinge))) ||
        (o.swing!==undefined && (o.kind!=='door'||!['negative','positive'].includes(o.swing)))) {
      throw new Error('Invalid door hinge or swing');
    }
    if (!["door","window","passage"].includes(o.kind) || !Number.isSafeInteger(o.offset) || o.offset < 0 || !Number.isSafeInteger(o.width) || o.width <= 0) {
      throw new Error(`Invalid opening ${o.id}`);
    }
  }
  for (const {footprint: box} of plan.items) {
    if (!Array.isArray(box)||box.length !== 4 || ![box[0],box[1]].every(value=>typeof value==='number'&&Number.isSafeInteger(value*2)) ||
        !Number.isSafeInteger(box[2])||!Number.isSafeInteger(box[3])||box[2] <= 0 || box[3] <= 0) throw new Error("Invalid footprint");
  }
  for(const item of plan.items){
    if(item.kind!==undefined&&!isFurnitureKind(item.kind))throw new Error(`Invalid furniture kind on ${item.id}`);
    if(item.rotation!==undefined&&![0,90,180,270].includes(item.rotation))throw new Error(`Invalid furniture rotation on ${item.id}`);
    checkItemFinishes(item);
    const [x,y,w,h]=furnitureBounds(item);
    if(x< -1_000_000||y< -1_000_000||x+w>1_000_000||y+h>1_000_000)throw new Error(`Furniture ${item.id} exceeds the supported plan boundary`);
  }
  checkPlates(plan);
  const graph = deriveTopology(plan.walls,separators);
  const bands = wallBands(plan);
  const faces = graph.faces.map(face => ({...face, room: undefined as Room | undefined}));
  const locate = indexFaces(faces);
  for (const room of plan.rooms) {
    if (typeof room.name !== "string" || !room.name.trim()) throw new Error("Missing room name");
    if (![room.anchor.x,room.anchor.y].every(Number.isSafeInteger)) throw new Error("Invalid room anchor");
    checkRoomFinishes(room);
    const face = locate(room.anchor);
    if (!face) throw new Error(`Room ${room.id} lost its enclosure or anchor`);
    if (face.room) throw new Error("Choose which room identity to keep before merging");
    face.room = room;
  }
  const view={...graph, ...bands, faces, netAreaMm2: faces.reduce((a,f) => a + f.areaMm2,0)};
  return {view,locate};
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

// Compare signed clearance in the opening's frame. A zero gap is allowed;
// moving from one clear side to the other still crosses the opening.
function crossesOpening(a:number, b:number, from:number, to:number, radius:number) {
  return Math.min(from,to)-radius < Math.max(a,b) && Math.max(from,to)+radius > Math.min(a,b);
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
    // Compare in the opening's frame: if the directed start moves, every
    // stationary junction travels by -delta and the carried corner stays put.
    for (const o of plan.openings) {
      if (o.host !== w.id) continue;
      const a = other.start + other.sign * o.offset;
      const b = a + other.sign * o.width;
      const checkSweep = (at:number, travel:number, radius:number) => {
        if (crossesOpening(a,b,at,at+travel,radius)) {
          throw new OpeningError(o.id, `Move crosses an opening on ${w.id}`);
        }
      };
      if (start === w.start) checkSweep(run.at,delta,wall.thickness/2);
      else for (const fixed of plan.walls) {
        if (fixed===wall) continue;
        const cross=axis(fixed);
        if (cross.horizontal===other.horizontal || other.at<cross.min || other.at>cross.max) continue;
        checkSweep(cross.at,-delta,fixed.thickness/2);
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

function furnitureItem(plan:Plan,id:string){
  const item=plan.items.find(candidate=>candidate.id===id);
  if(!item||item.locked)throw new Error(`Missing or locked furniture ${id}`);
  return item;
}

function editPlan(plan:Plan, edit:Edit):Plan {
  switch (edit.type) {
    case 'createItem': {
      if(plan.items.some(item=>item.id===edit.item.id))throw new Error(`Duplicate furniture ${edit.item.id}`);
      return {...plan,items:[...plan.items,edit.item]};
    }
    case 'updateItem': {
      const item=furnitureItem(plan,edit.item.id);
      return {...plan,items:plan.items.map(candidate=>candidate===item?edit.item:candidate)};
    }
    case 'moveItem': {
      const item=furnitureItem(plan,edit.id);
      if(!Number.isSafeInteger(edit.x*2)||!Number.isSafeInteger(edit.y*2))throw new Error('Furniture position must use whole or half millimetres');
      const [, ,w,h]=item.footprint;
      return {...plan,items:plan.items.map(candidate=>candidate===item?{...item,footprint:[edit.x,edit.y,w,h]}:candidate)};
    }
    case 'rotateItem': {
      const item=furnitureItem(plan,edit.id),rotated=rotateFurniture(item);
      return {...plan,items:plan.items.map(candidate=>candidate===item?rotated:candidate)};
    }
    case 'resizeItem': {
      const item=furnitureItem(plan,edit.id);
      if(!Number.isSafeInteger(edit.width)||!Number.isSafeInteger(edit.height)||edit.width<=0||edit.height<=0)throw new Error('Furniture dimensions must be whole millimetres above zero');
      const resized=resizeFurniture(item,edit.width,edit.height);
      return {...plan,items:plan.items.map(candidate=>candidate===item?resized:candidate)};
    }
    case 'deleteItem': return {...plan,items:remove(plan.items,edit.id)};
    case "createWall": return {...plan,walls:[...plan.walls,edit.wall]};
    case "moveWall": return {...plan,walls:move(plan,edit.id,edit.delta)};
    case "setThickness": {
      if (!plan.walls.some(w => w.id === edit.id)) throw new Error("Unknown wall");
      return {...plan, walls:plan.walls.map(w => w.id === edit.id ? {...w,thickness:edit.thickness} : w)};
    }
    case "deleteWall": return {...plan,walls:remove(plan.walls,edit.id)};
    case "createOpening": return {...plan,openings:[...plan.openings,edit.opening]};
    case 'setDoorSwing': {
      const target=plan.openings.find(o=>o.id===edit.id);
      if(target?.kind!=='door'||target.locked)throw new Error('Select an unlocked door to change its swing.');
      return {...plan,openings:plan.openings.map(o=>o===target?{...o,hinge:edit.hinge,swing:edit.swing}:o)};
    }
    case "resizeOpening": {
      const target=plan.openings.find(o=>o.id===edit.id);
      if (!target || target.locked) throw new Error(`Missing or locked opening ${edit.id}`);
      const host=plan.walls.find(w=>w.id===target.host);
      if(!host) throw new Error(`Missing host for ${edit.id}`);
      const run=axis(host);
      const from=run.start+run.sign*(target.offset+target.width/2);
      const to=run.start+run.sign*(edit.offset+edit.width/2);
      for(const wall of plan.walls){
        const cross=axis(wall);
        if(cross.horizontal!==run.horizontal && cross.min<=run.at && run.at<=cross.max &&
          Math.min(from,to)<cross.at && cross.at<Math.max(from,to)) {
          throw new Error('Cannot move across a junction. Create a new opening on the other side.');
        }
      }
      return {...plan,openings:plan.openings.map(o=>o===target ? {...o,offset:edit.offset,width:edit.width} : o)};
    }
    case "deleteOpening": return {...plan,openings:remove(plan.openings,edit.id)};
    case "assignRoom": return {...plan,rooms:[...plan.rooms,edit.room]};
    case 'renameRoom': {
      const target=plan.rooms.find(room=>room.id===edit.id);
      if(!target||target.locked)throw new Error('Select an unlocked room to rename.');
      return {...plan,rooms:plan.rooms.map(room=>room===target?{...room,name:edit.name}:room)};
    }
    case "setFinish": {
      const {id,use,name}=edit,room=plan.rooms.find(candidate=>candidate.id===id);
      if(room){
        if(room.locked)throw new Error('Select an unlocked room to change its finishes.');
        if(use!=='floor'&&use!=='walls')throw new Error(`A room has no ${use} finish.`);
        return {...plan,rooms:plan.rooms.map(candidate=>candidate===room?{...room,[use]:name}:candidate)};
      }
      const item=furnitureItem(plan,id);
      if(!ITEM_USES.includes(use as ItemUse))throw new Error(`Furniture has no ${use} finish.`);
      return {...plan,items:plan.items.map(candidate=>candidate===item?{...item,[use]:name}:candidate)};
    }
    case "createPlate": return {...plan,plates:[...plan.plates??[],edit.plate]};
    case "updatePlate": {
      const target=plan.plates?.find(plate=>plate.id===edit.plate.id);
      if(!target)throw new Error(`Missing plate ${edit.plate.id}`);
      return {...plan,plates:plan.plates?.map(plate=>plate===target?edit.plate:plate)??[]};
    }
    case "deletePlate": return {...plan,plates:remove(plan.plates??[],edit.id)};
    case "setHome": return {...plan,home:edit.home};
    case "unassignRoom": return {...plan,rooms:remove(plan.rooms,edit.id)};
    case "lock": {
      const change = <T extends {id:string}>(i:T) => i.id === edit.id ? {...i,locked:edit.locked} : i;
      if (![...plan.rooms,...plan.walls,...plan.openings,...plan.items].some(i=>i.id===edit.id)) throw new Error("Unknown lock target");
      return {...plan,walls:plan.walls.map(change),rooms:plan.rooms.map(change),openings:plan.openings.map(change),items:plan.items.map(change)};
    }
    default: throw new Error("Unsupported plan edit");
  }
}

// Canonical enclosure geometry, independent of host IDs, direction and subdivision.
function boundaries(edges:readonly TopologySegment[]) {
  const ordered=edges.map(axis).sort((a,b)=>Number(a.horizontal)-Number(b.horizontal) || a.at-b.at || a.min-b.min);
  const runs:ReturnType<typeof axis>[]=[];
  for (const run of ordered) {
    const last=runs.at(-1);
    if (last && last.horizontal===run.horizontal && last.at===run.at && last.max===run.min) {
      runs[runs.length-1]={...last,max:run.max};
    } else runs.push(run);
  }
  return runs;
}

function translation(before:ReturnType<typeof boundaries>, after:ReturnType<typeof boundaries>) {
  const first=before[0], target=after[0];
  if (!first || !target || before.length!==after.length) return;
  // Bounded faces always have vertical edges, which sort first.
  const shift={x:target.at-first.at,y:target.min-first.min};
  for (const [i,run] of before.entries()) {
    const next=after[i];
    if (!next || run.horizontal!==next.horizontal || next.at-run.at!==shift[run.across] ||
        next.min-run.min!==shift[run.along] || next.max-run.max!==shift[run.along]) return;
  }
  return shift;
}

// Locate the anchor's open interval on each axis. Geometry behind the first
// wall cannot help establish continuity of this room. Keep the full position
// sets to distinguish a removed boundary from one hidden by a new partition.
function sections(runs:ReturnType<typeof boundaries>) {
  // All scanlines strictly inside a full-span grid intersect the same runs.
  // Build their sorted cuts once, even when each room has a different anchor.
  function group(lines:typeof runs) {
    const first=lines[0];
    if (first && lines.every(r=>r.min===first.min && r.max===first.max)) {
      const cuts=lines.map(r=>r.at);
      return {lines,common:{min:first.min,max:first.max,cuts,positions:new Set(cuts)}};
    }
    return {lines,common:undefined};
  }
  const horizontal=group(runs.filter(r=>r.horizontal)), vertical=group(runs.filter(r=>!r.horizontal));
  // Within one proposal all anchors on a scanline share the same sorted cuts.
  const cache=new Map<string,{cuts:number[];positions:Set<number>}>();
  return (anchor:Point, along:"x"|"y", side:-1|1)=>{
    const line=anchor[along];
    const {lines,common}=along==="x" ? horizontal : vertical;
    const shared=common && line>common.min && line<common.max;
    const key=shared ? "" : `${along}/${line}/${side}`;
    let row=shared ? common : cache.get(key);
    if (!row) {
      const cuts:number[]=[];
      for (const run of lines) {
        if (line<run.min || line>run.max) continue;
        if (line===(side===-1 ? run.min : run.max)) continue;
        cuts.push(run.at);
      }
      row={cuts,positions:new Set(cuts)};
      if (cache.size<256) cache.set(key,row);
    }
    const {cuts,positions}=row, at=along==="x"?anchor.y:anchor.x;
    let left=0,right=cuts.length;
    while (left<right) {
      const mid=(left+right)>>>1;
      if ((cuts[mid] as number)<at) left=mid+1;
      else right=mid;
    }
    return {low:cuts[left-1]??-Infinity,high:cuts[left]??Infinity,positions};
  };
}

function replacementGuard(oldRuns:ReturnType<typeof boundaries>, newRuns:ReturnType<typeof boundaries>, shift:Point|undefined) {
  const oldSection=sections(oldRuns), newSection=sections(newRuns);
  return (room:Room)=>{
    if (shift) {
      // Anchors stay in world coordinates. A translated divider can still cross one.
      for (const run of oldRuns) {
        const distance=room.anchor[run.across]-run.at;
        const delta=shift[run.across];
        if (!delta || distance*delta<0 || Math.abs(distance)>Math.abs(delta)) continue;
        // Compare at the crossing time distance/delta without rounding a vertex hit.
        const scale=Math.abs(delta);
        const pos=room.anchor[run.along]*scale-shift[run.along]*Math.abs(distance);
        if (pos>=run.min*scale && pos<=run.max*scale) throw new Error(`Replacement crosses the anchor of room ${room.id}`);
      }
      return;
    }
    // Check both one-sided limits at vertices. A corner on one side of the
    // scanline cannot supply a missing boundary on its other side.
    for (const along of ["x","y"] as const) for (const side of [-1,1] as const) {
      const old=oldSection(room.anchor,along,side), next=newSection(room.anchor,along,side);
      if ((!next.positions.has(old.low) && !old.positions.has(next.high)) ||
          (!next.positions.has(old.high) && !old.positions.has(next.low))) {
        throw new Error(`Ambiguous replacement crosses the anchor of room ${room.id}. Reassign it explicitly.`);
      }
    }
  };
}

// Inspect both sides separately: a T on the far side of a door must not
// cancel a crossing on the near side. Finished faces lie on a half-mm grid.
function openingContext(plan:Plan, analysis:ReturnType<typeof analyzePlan>, enclosures:ReturnType<typeof boundaries>,
  hasBranches:boolean) {
  const runs=hasBranches ? boundaries(analysis.view.segments) : enclosures;
  const section=sections(runs), enclosed=hasBranches ? sections(enclosures) : section;
  const hosts=new Map(plan.walls.map(w=>[w.id,w]));
  const spans=new Map<string,typeof runs[number]>();
  const profiles=new Map<typeof runs[number],Map<number,Set<number>>>();
  function beside(host:Wall, opening:Opening, side:-1|1) {
    const run=axis(host);
    const center=run.start+run.sign*(opening.offset+opening.width/2);
    const point=run.horizontal?{x:center,y:run.at}:{x:run.at,y:center};
    const floor={...point,[run.across]:run.at+side*(host.thickness/2+0.25)};
    const face=analysis.locate(floor);
    let line=spans.get(host.id);
    if (!line) {
      line=runs.find(r=>r.horizontal===run.horizontal && r.at===run.at && r.min<center && center<r.max);
      if (!line) throw new Error(`Missing host span for ${opening.id}`);
      spans.set(host.id,line);
    }
    // A dangling T is a junction on an unfinished wall, but cannot stand in
    // for a vanished partition on the enclosed side, even without a label.
    const cuts=(face ? enclosed : section)(point,run.across,side);
    const key=face ? side : 2*side;
    let sides=profiles.get(line);
    if (!sides) { sides=new Map(); profiles.set(line,sides); }
    let positions=sides.get(key);
    if (!positions) {
      positions=new Set<number>();
      for (const at of cuts.positions) if (at>=line.min && at<=line.max) positions.add(at);
      sides.set(key,positions);
    }
    return {positions,center,low:cuts.low,high:cuts.high,face};
  }
  return {hosts,beside};
}

function checkOpeningContinuity(opening:Opening, updatedOpening:Opening, oldContext:ReturnType<typeof openingContext>, newContext:ReturnType<typeof openingContext>,
  identity:ReturnType<typeof identityView>, removedWallIds:Set<string>) {
  const oldHost=oldContext.hosts.get(opening.host), newHost=newContext.hosts.get(opening.host);
  if (!oldHost || !newHost) throw new Error(`Missing host for ${opening.id}`);
  const dx=newHost.start.x-oldHost.start.x, dy=newHost.start.y-oldHost.start.y;
  if (removedWallIds.has(opening.host) && (dx!==newHost.end.x-oldHost.end.x || dy!==newHost.end.y-oldHost.end.y)) {
    throw new OpeningError(opening.id, `Opening ${opening.id} needs explicit remapping after a host shape or direction change.`);
  }
  // Room anchors stay in world coordinates. Openings travel with their host,
  // so a proven rigid translation preserves the adjacent faces without overlap.
  const carried=identity.shift && dx===identity.shift.x && dy===identity.shift.y;
  for (const side of [-1,1] as const) {
    const old=oldContext.beside(oldHost,opening,side), next=newContext.beside(newHost,updatedOpening,side);
    // Missing floor on one side is a change in adjacency, even if neither
    // space has a name. A stationary opening can gain a new adjoining room.
    if ((dx!==0 || dy!==0) && Boolean(old.face)!==Boolean(next.face)) {
      throw new OpeningError(opening.id, `Opening ${opening.id} needs explicit remapping after changing enclosed sides.`);
    }
    const room=old.face?.room;
    const changedRoom=room && !identity.released.has(room.id) && next.face?.room?.id!==room.id;
    const floor=!carried && old.face && next.face ? identity.continuity(old.face,next.face) : undefined;
    // Compare the junctions in the opening's frame first. A translated
    // facade has the same profile even if another component stayed put.
    const delta=next.center-old.center;
    const translated=delta!==0 && old.positions.size===next.positions.size &&
      [...old.positions].every(x=>next.positions.has(x+delta));
    const crossed=delta!==0 && [...old.positions].some(x=>next.positions.has(x) && (x<old.center)!==(x<next.center));
    const replaced=(a:number,b:number)=>old.positions.has(a) && !next.positions.has(a) &&
      next.positions.has(b) && !old.positions.has(b);
    const opposite=replaced(old.low,next.high) || replaced(old.high,next.low);
    const expanded=floor==="contained" && dx===0 && dy===0;
    if (changedRoom || floor==="ambiguous" || (!translated && (crossed || (opposite && !expanded)))) {
      throw new OpeningError(opening.id, `Opening ${opening.id} needs explicit remapping across a junction.`);
    }
  }
}

function identityView(view:ReturnType<typeof analyze>, released:Set<string>, shift:Point|undefined) {
  type Face = (typeof view.faces)[number];
  const byRoom = new Map<string, Face>();
  for (const face of view.faces) if (face.room) byRoom.set(face.room.id,face);
  const sources=indexFaceBounds(view.faces);
  // Containment proves a pure merge or expansion. Otherwise compare the
  // surviving floor even if the missing area became wall or exterior space.
  function continuity(old:Face, candidate:Face) {
    if (old.outline.length===candidate.outline.length && old.outline.every((p,i)=>{
      const q=candidate.outline[i];
      return q && p.x===q.x && p.y===q.y;
    })) return "contained";
    const own=overlapArea(old.outline,candidate.outline);
    if (own===old.areaMm2) return "contained";
    if (own===0 || sources(bounds(candidate.outline)).some(source=>
      source!==old && overlapArea(source.outline,candidate.outline)>=own)) return "ambiguous";
    return "dominant";
  }
  return {view,byRoom,continuity,released,shift};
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

/** A drag previews many edits of one saved plan, which never changes in place, so that plan is analyzed once. */
const PRIOR=new WeakMap<Plan,{analysis:ReturnType<typeof analyzePlan>;edges:TopologySegment[]}>();
function analyzePrior(plan:Plan) {
  const known=PRIOR.get(plan);
  if (known) return known;
  const edges:TopologySegment[]=[], prior={analysis:analyzePlan(plan,edges),edges};
  PRIOR.set(plan,prior);
  return prior;
}

/** Return both products of validation so a live preview need not re-run the face walk. */
export function previewProposal(plan:Plan, edits:readonly Edit[], expectedRevision:number) {
  if (expectedRevision !== plan.revision) throw new Error("Stale revision");
  if (!edits.length || edits.some(edit=>edit.type === "lock")) throw new Error("Expected edits without lock changes");
  const next = {...keepPlates(plan,edits.reduce(editPlan,plan)),revision:plan.revision+1};
  const original = new Set([...plan.walls,...plan.openings,...plan.rooms,...plan.items].map(e=>e.id));
  const lockStates = new Map([...plan.walls,...plan.openings,...plan.rooms,...plan.items].map(e=>[e.id, Boolean(e.locked)]));
  for (const entity of [...next.walls,...next.openings,...next.rooms,...next.items]) {
    if (original.has(entity.id) && Boolean(entity.locked) !== lockStates.get(entity.id)) {
      throw new Error(`Only a direct edit can change the lock on ${entity.id}`);
    }
    if (!original.has(entity.id) && entity.locked) {
      throw new Error(`Only a direct edit can create a locked element ${entity.id}`);
    }
  }
  // Final-state continuity depends on the two plans, not the sequence of
  // commands used to produce the second. Move sweeps are checked separately.
  const hasWallEdits=edits.some(e=>e.type==="createWall" || e.type==="deleteWall" ||
    e.type==="moveWall" || e.type==="setThickness");
  const checkContinuity=hasWallEdits && (plan.rooms.length>0 || plan.openings.length>0);
  const newEdges:TopologySegment[]=[];
  const updated=analyzePlan(next,checkContinuity ? newEdges : undefined), after=updated.view;
  let priorView:ReturnType<typeof analyze>|undefined;
  if (checkContinuity) {
    const {analysis:previous,edges:oldEdges}=analyzePrior(plan);
    priorView=previous.view;
    const oldRuns=boundaries(oldEdges), newRuns=boundaries(newEdges);
    const shift=translation(oldRuns,newRuns);
    const released=new Set(edits.filter(e=>e.type==="unassignRoom").map(e=>e.id));
    const prior=identityView(priorView,released,shift);
    if (plan.openings.length) {
      const removedWallIds=new Set(edits.filter(e=>e.type==="deleteWall").map(e=>e.id));
      const deletedOpeningIds=new Set(edits.filter(e=>e.type==="deleteOpening").map(e=>e.id));
      const oldContext=openingContext(plan,previous,oldRuns,oldEdges.length!==priorView.segments.length);
      const newContext=openingContext(next,updated,newRuns,newEdges.length!==after.segments.length);
      const finalOpenings=new Map(next.openings.map(o=>[o.id,o]));
      for(const opening of plan.openings) {
        if(deletedOpeningIds.has(opening.id)) continue;
        const updatedOpening=finalOpenings.get(opening.id);
        if(!updatedOpening)throw new Error(`Missing opening ${opening.id}`);
        checkOpeningContinuity(opening,updatedOpening,oldContext,newContext,prior,removedWallIds);
      }
    }
    const checkReplacement = replacementGuard(oldRuns,newRuns,shift);
    const nextById = new Map<string, (typeof after.faces)[number]>();
    for (const face of after.faces) if (face.room) nextById.set(face.room.id,face);
    // Retain released rooms as geometric sources. Names can be reassigned, but
    // deleting one must not change how much former floor supports other names.
    for (const room of plan.rooms) {
      if (released.has(room.id)) continue;
      const old = prior.byRoom.get(room.id);
      const candidate = nextById.get(room.id);
      if (!old || !candidate) throw new Error(`Missing room ${room.id}`);
      checkReplacement(room);
      if (prior.continuity(old,candidate)==="ambiguous") {
        throw new Error(`Ambiguous room ${room.id}: its new boundary contains at least as much floor from another room. Reassign it explicitly.`);
      }
    }
  }
  if (![...plan.walls,...plan.openings,...plan.rooms,...plan.items].some(i=>i.locked)) return {plan:next, view:after};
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
  for(const item of plan.items){
    if(!item.locked)continue;
    const updated=next.items.find(candidate=>candidate.id===item.id);
    check(item.id,item,updated);
  }
  for (const face of lockedView.faces) {
    if (!face.room?.locked) continue;
    const id = face.room.id;
    const updated = after.faces.find(f=>f.room?.id===id);
    check(id,boundaryKey(face.outline),updated && boundaryKey(updated.outline));
  }
  return {plan:next, view:after};
}
