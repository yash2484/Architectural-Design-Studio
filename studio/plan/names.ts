import type {analyze} from '../../packages/plan/engine.ts';
import {furnitureKind} from '../../packages/plan/furniture.ts';
import {axis,contains} from '../../packages/plan/geometry.ts';
import type {Item,Opening,Plan,Plate,Wall} from '../../packages/plan/model.ts';
import {furnitureName} from '../furnishings.ts';

type View=ReturnType<typeof analyze>;
const capital=(words:string)=>`${words.charAt(0).toUpperCase()}${words.slice(1)}`;

/** Names as a person says them. Of a longer list the first ones, such as "Fridge, Sofa and 2 more". */
export function listed(names:readonly string[],most=3){
  const shown=names.length>most?[...names.slice(0,most-1),`${names.length-most+1} more`]:names;
  return shown.length>1?`${shown.slice(0,-1).join(', ')} and ${shown.at(-1)}`:shown.join('');
}

/** A kind as a title, such as in a list. */
export const kindTitle=(item:Item)=>capital(furnitureName(furnitureKind(item))??'Furniture');

/** What a piece of furniture is called everywhere, with a number where the plan has more of its kind. */
export function itemName(plan:Plan,item:Item){
  const alike=plan.items.filter(other=>furnitureKind(other)===furnitureKind(item));
  return `${kindTitle(item)}${alike.length>1?` ${alike.findIndex(({id})=>id===item.id)+1}`:''}`;
}

/** The example homes name their walls in the ID, which stays as it is stored. */
export function wallName(plan:Plan,wall:Wall){
  if(/^wall-[0-9a-f]{8}$/.test(wall.id))return `Wall ${plan.walls.findIndex(({id})=>id===wall.id)+1}`;
  if(wall.id==='partition')return 'Inner wall';
  const words=capital(wall.id.replaceAll('-',' '));
  return /\bwall\b/i.test(words)?words:`${words} wall`;
}

export const openingName=(plan:Plan,o:Opening)=>`${capital(o.kind)} ${plan.openings.filter(({kind})=>kind===o.kind).findIndex(({id})=>id===o.id)+1}`;

/** What a plate mostly is. One with a switch for a lamp or fan is a switchboard, whatever else it has. */
export function plateKind({modules}:Pick<Plate,'modules'>):'board'|'tv'|'network'|'power'|'socket'|'usb'{
  const has=(kind:string)=>modules.some(module=>module.kind===kind);
  return has('switch')||has('fan')?'board':has('tv')?'tv':has('network')?'network':has('power')?'power':has('socket')?'socket':'usb';
}
/** How many plates, in words. */
/** The rooms by name, in the order of the view. Those without one are counted on their own, on the screen as on paper. */
export function roomNames(faces:readonly {readonly room?:{readonly name:string}|undefined}[]):string[]{let unnamed=0;return faces.map(({room})=>room?.name??`Space ${++unnamed}`);}
export const plateCount=(count:number)=>count===1?'1 switch or socket':`${count} switches and sockets`;
const PLATES={board:'switchboard',tv:'TV point',network:'Wi-Fi point',power:'power socket',socket:'socket',usb:'USB charger'} as const;
export function plateName(plan:Plan,plate:Plate){
  const kind=plateKind(plate),alike=(plan.plates??[]).filter(other=>plateKind(other)===kind);
  return `${capital(PLATES[kind])}${alike.length>1?` ${alike.findIndex(({id})=>id===plate.id)+1}`:''}`;
}

/** What anything in the plan is called in a message. The list of objects uses the same names. */
export function objectName(plan:Plan,id:string){
  const room=plan.rooms.find(r=>r.id===id),wall=plan.walls.find(w=>w.id===id);
  const o=plan.openings.find(other=>other.id===id),item=plan.items.find(other=>other.id===id),plate=plan.plates?.find(other=>other.id===id);
  return room?room.name:wall?wallName(plan,wall):o?openingName(plan,o):item?itemName(plan,item):plate?plateName(plan,plate):'This object';
}

/** The plain word for a kind of object, as on a button. */
export function kindWord(plan:Plan,id:string){
  const item=plan.items.find(other=>other.id===id),plate=plan.plates?.find(other=>other.id===id);
  return plate?PLATES[plateKind(plate)]:item?furnitureName(furnitureKind(item))??'furniture':plan.openings.find(o=>o.id===id)?.kind??(plan.walls.some(w=>w.id===id)?'wall':'room');
}

const BESIDE=new WeakMap<View,Map<Opening,readonly (View['faces'][number]|undefined)[]>>();
/** The enclosures on both sides of a door, window or passage. Outside there is none. Each is worked out once for a view. */
export function besideOpening(plan:Plan,view:View,o:Opening){
  const known=BESIDE.get(view)??new Map<Opening,readonly (View['faces'][number]|undefined)[]>(),found=known.get(o)??facesBeside(plan,view,o);
  BESIDE.set(view,known.set(o,found));
  return found;
}
function facesBeside(plan:Plan,view:View,o:Opening){
  const cut=view.cuts.get(o.id),host=plan.walls.find(w=>w.id===o.host);
  if(!cut||!host)return [];
  const [x,y,w,h]=cut,across=axis(host).horizontal?[0,h/2+1]:[w/2+1,0];
  return [-1,1].map(side=>view.faces.find(face=>contains(face.outline,{x:x+w/2+side*(across[0]??0),y:y+h/2+side*(across[1]??0)})));
}

/** Where a door, window or passage is, for someone who looks for it on the plan: "front door" or "window in Living". */
export function openingPlace(plan:Plan,view:View,o:Opening){
  const rooms=(other:Opening)=>besideOpening(plan,view,other).filter(face=>face!==undefined);
  const [one,two]=rooms(o),name=(face:View['faces'][number])=>face.room?.name??'a space without a name';
  if(!one)return `${o.kind} in ${objectName(plan,o.host)}`;
  if(two)return one===two?`${o.kind} in ${name(one)}`:`${o.kind} between ${name(one)} and ${name(two)}`;
  if(o.kind==='window')return `window in ${name(one)}`;
  const alone=plan.openings.filter(other=>other.kind===o.kind&&rooms(other).length===1).length===1;
  return o.kind==='door'&&alone?'front door':`${o.kind} from ${name(one)} to the outside`;
}

export interface Overlap {readonly item:Item;readonly wall:boolean;readonly others:readonly Item[]}
/** Something to look at in the plan. `id` is the object it is about, and `advice` helps once that object is selected. */
export interface Warning {readonly id:string;readonly text:string;readonly advice?:string}

/**
 * One line for each object, starting with the selected piece and then with what overlaps most. Each pair is told once, so
 * a sofa between three chairs is one line and not four.
 */
export function overlapWarnings(plan:Plan,selected:string,overlaps:readonly Overlap[]):Warning[]{
  const told=new Set<Item>(),weight=({item,wall,others}:Overlap)=>item.id===selected?Infinity:others.length+Number(wall);
  return overlaps.toSorted((a,b)=>weight(b)===weight(a)?0:weight(b)-weight(a)).flatMap(({item,wall,others})=>{
    const names=[...(wall?['a wall']:[]),...others.filter(other=>!told.has(other)).map(other=>itemName(plan,other))];
    told.add(item);
    return names.length?[{id:item.id,text:`${itemName(plan,item)} overlaps ${listed(names,item.id===selected?names.length:3)}`}]:[];
  });
}
