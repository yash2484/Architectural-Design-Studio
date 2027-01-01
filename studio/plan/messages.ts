import {RoomError,SMALLEST_ROOM_MM} from '../../packages/plan/add-room.ts';
import {DimensionError} from '../../packages/plan/dimensions.ts';
import {analyze} from '../../packages/plan/engine.ts';
import {furnitureBounds} from '../../packages/plan/furniture.ts';
import {axis,OpeningError} from '../../packages/plan/geometry.ts';
import type {Item,Opening,Plan} from '../../packages/plan/model.ts';
import {TopologyError} from '../../packages/plan/topology.ts';
import {area,change,inFeet,length,lengths} from '../units.ts';
import type {State} from './against.ts';
import {contents} from '../sockets/words.ts';
import {itemName,kindWord,listed,objectName,openingPlace,plateCount} from './names.ts';

const capital=(words:string)=>`${words.charAt(0).toUpperCase()}${words.slice(1)}`;

// What a preview changes ------------------------------------------------------------------------

/** What someone did to one object, for a change that leaves every area as it was. */
function deed({plan}:State,{plan:next}:State,id:string):string{
  const name=objectName(next,id),find=<T extends {readonly id:string}>(all:readonly T[])=>all.find(one=>one.id===id);
  const wall=find(next.walls),o=find(next.openings),room=find(next.rooms),item=find(next.items);
  if(wall){
    const was=find(plan.walls),r=axis(wall);
    if(!was)return 'New wall';
    if(was.thickness!==wall.thickness)return `${name}, now ${length(wall.thickness)} thick`;
    const old=axis(was);
    return r.max-r.min!==old.max-old.min?`${name}, now ${length(r.max-r.min)} long`:`${name}, moved`;
  }
  if(o){
    const was=find(plan.openings);
    if(!was)return `New ${o.kind}, ${length(o.width)} wide`;
    return was.width!==o.width?`${name}, now ${length(o.width)} wide`:was.offset!==o.offset?`${name}, moved`:`${name}, now opens another way`;
  }
  if(room){
    const was=find(plan.rooms);
    if(!was)return `New name: ${room.name}`;
    return was.name!==room.name?`${was.name}, now called ${room.name}`:`${room.name}, with another finish`;
  }
  const plate=find(next.plates??[]);
  if(plate){
    const was=find(plan.plates??[]);
    if(!was)return `New ${kindWord(next,id)}`;
    if(JSON.stringify(was.modules)!==JSON.stringify(plate.modules))return `${name}, now with ${contents(next,plate)}`;
    return was.height!==plate.height?`${name}, now ${length(plate.height)} high`:`${name}, moved`;
  }
  if(!item)return name;
  const was=find(plan.items);
  if(!was)return `New ${kindWord(next,id)}`;
  const [,,w,h]=furnitureBounds(item),[,,u,v]=furnitureBounds(was);
  if(w!==u||h!==v)return `${name}, now ${lengths(w,h)}`;
  if((item.rotation??0)!==(was.rotation??0))return `${name}, turned`;
  return item.footprint.some((mm,i)=>mm!==was.footprint[i])?`${name}, moved`:`${name}, with another finish`;
}

/** What a preview changes, in one short line: the rooms that grow and shrink, or else the object. */
export function summary(before:State,after:State,id:string):string{
  const old=new Map(before.view.faces.map(face=>[face.room?.id,face.areaMm2]));
  const rooms=after.view.faces.flatMap(({room,areaMm2})=>{
    const diff=room&&old.has(room.id)?areaMm2-(old.get(room.id)??0):0;
    return room&&area(Math.abs(diff))!==area(0)?[{text:`${room.name} ${change(diff)}`,size:Math.abs(diff)}]:[];
  }).toSorted((a,b)=>b.size-a.size).map(({text})=>text);
  if(!rooms.length)return deed(before,after,id);
  const shown=rooms.length>3?`${rooms.slice(0,2).join(', ')} and ${rooms.length-2} more`:rooms.join(', ');
  return after.plan.walls.length>before.plan.walls.length?`New wall · ${shown}`:shown;
}

/** What the step from one saved plan to the next one did, for whoever takes it back or does it again. */
export function changeBetween(before:State,after:State):string{
  const all=({plan}:State)=>[...plan.rooms,...plan.walls,...plan.openings,...plan.items,...plan.plates??[]],old=new Map(all(before).map(one=>[one.id,one])),now=new Map(all(after).map(one=>[one.id,one]));
  const gone=[...old.keys()].filter(id=>!now.has(id)),fresh=[...now.keys()].filter(id=>!old.has(id));
  const placed=(after.plan.plates??[]).filter(({id})=>fresh.includes(id)).length,taken=(before.plan.plates??[]).filter(({id})=>gone.includes(id)).length;
  if(placed>1)return `${plateCount(placed)} placed`;
  if(taken>1&&taken===gone.length)return `${plateCount(taken)} removed`;
  if(gone[0])return gone.length>1?`${gone.length} things deleted`:deleted(before.plan,gone[0]);
  const room=after.plan.rooms.find(({id})=>fresh.includes(id)),walls=after.plan.walls.filter(({id})=>fresh.includes(id)).length;
  if(room&&walls)return `New room: ${room.name}`;
  if(walls>1)return `${walls} new walls`;
  if(fresh[0])return summary(before,after,fresh[0]);
  // Walls that reach to the one that moved change as well, but only in length.
  const changed=[...now.values()].filter(one=>JSON.stringify(one)!==JSON.stringify(old.get(one.id)));
  const moved=after.plan.walls.find(wall=>{const was=before.plan.walls.find(({id})=>id===wall.id);return was&&(axis(was).at!==axis(wall).at||was.thickness!==wall.thickness);});
  const id=(moved??changed[0])?.id;
  if(id===undefined)return '';
  const locks=(one:object|undefined)=>!!one&&'locked' in one&&one.locked===true,[was,is]=[locks(old.get(id)),locks(now.get(id))];
  return was!==is?`${objectName(after.plan,id)} ${is?'locked':'unlocked'}`:summary(before,after,id);
}

export function noLongerTouches(plan:Plan,items:readonly Item[]):string{
  if(!items.length)return '';
  return `${listed(items.map(item=>itemName(plan,item)))} no longer ${items.length>1?'touch':'touches'} the wall`;
}

// Deleting --------------------------------------------------------------------------------------

/** A room keeps its walls and only loses its name. */
function deleted(plan:Plan,id:string){
  const room=plan.rooms.find(r=>r.id===id);
  return room?`Name ${room.name}${room.floor||room.walls?' and its finishes':''} removed`:`${objectName(plan,id)} deleted`;
}
/** What is told right after deleting, since nothing was asked before. */
export const removed=(plan:Plan,id:string)=>`${deleted(plan,id)} · Undo brings it back`;

/** Why a wall with doors or windows cannot be deleted. */
export function heldBy(plan:Plan,id:string,held:readonly Opening[]):string{
  return `${objectName(plan,id)} has ${counted(held)} in it. Delete ${held.length>1?'them':'it'} first, then the wall.`;
}
function counted(openings:readonly Opening[]){
  return listed((['door','window','passage'] as const).flatMap(kind=>{
    const count=openings.filter(o=>o.kind===kind).length;
    return count?[count>1?`${count} ${kind}s`:`a ${kind}`]:[];
  }));
}

// What does not work ----------------------------------------------------------------------------

/** A number or a name that cannot be used. The interface throws it and has already said what to do. */
export class FieldError extends Error {override name='FieldError';}

/** What someone did, because the way out depends on it. */
export type How='drag'|'distance'|'length'|'size'|'thickness'|'slide'|'opening'|'place'|'draw'|'room'|'delete'|'other';
const WAYS:Readonly<Record<How,readonly string[]>>={
  drag:['move the wall less'],distance:['enter a smaller distance'],
  length:['change the length less','keep the other end fixed'],size:['change the size less','keep the other side fixed'],
  thickness:['enter a smaller thickness'],slide:['move it less','make it narrower'],opening:['make it narrower','change its distance'],
  place:['click a longer free piece of wall','choose a smaller width'],draw:['draw the wall somewhere else'],room:['draw the room somewhere else'],delete:['keep this wall'],other:['make a smaller change'],
};
/** The ways out as one sentence. `first` is what else could be done before trying again. */
function advice(how:How,first?:string){
  const ways=[...(first?[`${first} first`]:[]),...WAYS[how]];
  return `${capital(ways.length>1?`${ways.slice(0,-1).join(', ')}, or ${ways.at(-1)}`:ways.join(''))}.`;
}

/** The doors, windows and passages that a message is about, to mark them in the drawing. */
export function inTheWay(plan:Plan,e:unknown):string[]{
  if(e instanceof OpeningError)return plan.openings.filter(({id})=>id===e.opening).map(({id})=>id);
  const wall=e instanceof DimensionError?/of wall (.+) rebuilds the wall/.exec(e.message)?.[1]:undefined;
  return plan.openings.filter(({host})=>host===wall).map(({id})=>id);
}

/** What went wrong and what to do about it, without the terms and IDs of the engine. */
export function explain(plan:Plan,e:unknown,how:How='other',view?:State['view']):string{
  if(e instanceof FieldError)return e.message;
  if(e instanceof RoomError)return aboutRoom(plan,e);
  const reason=e instanceof Error?e.message:String(e);
  if(e instanceof OpeningError)return aboutOpening(plan,e,how,view??analyze(plan));
  if(e instanceof TopologyError)return aboutWalls(plan,e,how);
  if(e instanceof DimensionError)return aboutSize(plan,e,how);
  const found=(pattern:RegExp)=>pattern.exec(reason)?.[1];
  if(reason==='Missing room name')return 'Enter a name for the room.';
  if(reason.startsWith('Choose which room identity'))return `Two rooms with names would become one. ${advice(how,'Select one of them and choose Remove name')}`;
  if(reason==='Move crosses a parallel wall')return `Another wall is in the way${how==='drag'||how==='distance'?' of this move':''}. ${advice(how)}`;
  if(reason==='Move would change a junction'||reason==='Inverted wall')return `The walls would no longer meet where they do now. ${advice(how)}`;
  if(reason==='Cannot detach a collinear continuation')return 'This wall continues another wall in one line, so it cannot move on its own. Draw a new wall where you want it, then delete this one.';
  if(reason.startsWith('Cannot move across a junction'))return `Another wall meets this one on the way. ${advice(how)} To have it on the other side, delete it and place a new one there.`;
  const orphan=plan.openings.find(({id})=>id===found(/^Missing host for (.+)$/));
  if(orphan)return heldBy(plan,orphan.host,plan.openings.filter(({host})=>host===orphan.host));
  if(reason.startsWith('Invalid opening')&&how==='place')return `It does not fit there. It would go past the end of the wall. ${advice(how)}`;
  if(reason.startsWith('Invalid opening'))return 'Enter a width above zero, and a distance of zero or more.';
  const locked=found(/^Changed locked element (.+)$/);
  if(locked)return `${objectName(plan,locked)} is locked, and this would change it. ${advice(how,'Unlock it')}`;
  if(reason.startsWith('Missing or locked'))return 'This is locked. Unlock it first.';
  const room=found(/anchor of room (.+?)(?:\. Reassign it explicitly\.)?$/)??found(/^Room (.+) lost its enclosure/)??found(/^Ambiguous room (.+): its new boundary/)??found(/^Missing room (.+)$/);
  if(room){
    const name=objectName(plan,room),way=advice(how,`Select ${name} and choose Remove name`);
    if(reason.startsWith('Wall crosses'))return `The wall would cross the name of ${name}. ${way}`;
    if(reason.startsWith('Room '))return `${name} would no longer have walls on every side. ${way}`;
    return `It would no longer be clear which space is ${name}. ${way}`;
  }
  if(/^Furniture .+ exceeds the supported/.test(reason))return 'That is too far away from the home. Enter a smaller number, or move it closer.';
  if(reason==='Invalid footprint')return `Enter a width and depth ${inFeet()?'':'in whole millimetres '}above zero.`;
  return `This change does not work here, so nothing was changed. ${advice(how)}`;
}

function aboutOpening(plan:Plan,{opening,message}:OpeningError,how:How,view:State['view']){
  const own=how==='slide'||how==='opening'||how==='place',o=plan.openings.find(({id})=>id===opening);
  if(own||!o)return `It does not fit there. ${message.startsWith('A junction')?'Another wall meets this one in that place.':'It would go past the end of the wall, or into another door, window or passage.'} ${advice(own?how:'opening')}`;
  const place=openingPlace(plan,view,o);
  if(message.includes('needs explicit remapping'))
    return `The ${place} would ${o.kind==='window'?'belong to another room':'lead to other rooms than now'}. Delete it first, and place it again afterwards.`;
  if(message.startsWith('Invalid'))return `The ${place} would no longer fit in its wall. ${advice(how,`Move the ${o.kind} or make it narrower`)}`;
  return `The ${place} is in the way${how==='drag'||how==='distance'?' of this move':''}. ${advice(how,`Move the ${o.kind}`)}`;
}

function aboutRoom(plan:Plan,{code,id=''}:RoomError){
  if(code==='small')return `The room is too small. Inside it has to be at least ${length(SMALLEST_ROOM_MM)} each way.`;
  if(code==='taken')return `${objectName(plan,id)} is there already. Click it to change its name.`;
  return `${objectName(plan,id)} runs through it. Draw the room up to that wall, or somewhere else.`;
}

function aboutWalls(plan:Plan,{code,wallIds}:TopologyError,how:How){
  if(code==='hole'){
    if(how==='draw')return 'A wall cannot stand on its own inside a room. Connect one of its ends to another wall.';
    if(how==='room')return 'A room cannot stand on its own inside another one. Let one of its sides lie on a wall.';
    return `Another wall would then stand on its own inside a room. ${how==='delete'?'Delete that wall first.':advice(how)}`;
  }
  if(code==='overlap'){
    const names=wallIds.filter(id=>plan.walls.some(w=>w.id===id)).map(id=>objectName(plan,id));
    if(how==='draw')return `The new wall would lie on top of ${names[0]??'another wall'}. Let it end in the middle of the other wall, or leave a gap between them.`;
    return `${names.length>1?listed(names):'Two walls'} would lie on top of each other. ${advice(how)}`;
  }
  if(code==='collapsed')return `A room would have no floor left between its walls. ${advice(how)}`;
  if(code==='thickness')return `Enter the wall thickness ${inFeet()?'':'in whole millimetres '}above zero, for example ${inFeet()?'4 1/2"':100}.`;
  if(code==='length')return 'Enter a length above zero.';
  if(code==='coordinate')return 'That is too far away from the home. Enter a smaller number.';
  if(code==='limit')return 'This plan has more walls than the studio can measure. Delete some walls first.';
  return 'Walls run straight across or straight up and down.';
}

/** Refusals of a typed length of a wall, or of a typed width or depth of a room. */
function aboutSize(plan:Plan,{code,message}:DimensionError,how:How){
  const room=how==='size',found=(pattern:RegExp)=>pattern.exec(message)?.slice(1);
  if(code==='locked')return `${objectName(plan,found(/^Wall (.+?) is locked/)?.[0]??'')} is locked, and this would change it. ${advice(how,'Unlock it')}`;
  if(code==='invalid'){
    const [name,side,now,next]=found(/^(.+) has a clear (width|depth) of (\S+) mm .* Try (\S+) mm/)??[];
    if(name)return `${name} is ${length(Number(now))} ${side==='width'?'wide':'deep'} inside, and walls move in whole millimetres. Try ${length(Number(next))}.`;
    return `Enter a ${room?'size':'length'} above zero.`;
  }
  if(code==='conflict'){
    const [at,verb,other]=found(/^At (\S+) mm, wall .+ would (reach|cut back past) wall (.+)\. Choose a length/)??[];
    if(other)return `At ${length(Number(at))} this wall would ${verb==='reach'?'run into':'no longer reach'} ${objectName(plan,other)}. ${advice('length')}`;
    return 'The room would be too small to hold its name. Enter a larger size, or keep the other side fixed.';
  }
  const held=plan.openings.filter(({host})=>host===found(/of wall (.+) rebuilds the wall/)?.[0]);
  if(held.length)return `This wall has ${counted(held)} in it, so its loose end cannot move. Delete ${held.length>1?'them':'it'} first, or keep the other end fixed.`;
  if(room)return 'That side of the room cannot move in one piece. Choose it under Keep fixed, so that the opposite side moves.';
  return 'That end cannot move, because a wall continues there in a straight line. Choose it under Keep fixed, so that the other end moves.';
}
