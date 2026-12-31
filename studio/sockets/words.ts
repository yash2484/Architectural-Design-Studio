import {isLamp,USUAL_MM,usesOf} from '../../packages/layout/sockets.ts';
import {furnitureBounds,furnitureKind} from '../../packages/plan/furniture.ts';
import {contains} from '../../packages/plan/geometry.ts';
import type {FurnitureKind,Item,Module,ModuleKind,Plan,Plate,Point} from '../../packages/plan/model.ts';
import {feeds,hiddenBy,PLUGGED,plateSpot,roomAt} from '../../packages/plan/plates.ts';
import {furnitureName} from '../furnishings.ts';
import type {View} from '../plan/drawing.ts';
import {besideOpening,itemName,kindTitle,listed,plateKind} from '../plan/names.ts';

/** What a mark or a line in a list shows. */
export type Sign='board'|'socket'|'power'|'ac'|'heater'|'tv'|'net';
/** What a plate is there for, in the words of whoever lives there. It follows from the plan of now, so nothing of it is stored. */
export interface About {readonly title:string;readonly why:string;readonly sign:Sign}

export const MODULE_NAMES:Readonly<Record<ModuleKind,string>>={switch:'Switch',fan:'Fan control',socket:'Socket',power:'Power socket',usb:'USB charger',tv:'TV cable',network:'Network'};

const MACHINES:Readonly<Partial<Record<FurnitureKind,readonly [title:string,why:string]>>>={
  fridge:['Fridge','Behind the fridge, on a socket of its own.'],
  'washing-machine':['Washing machine','At the washing machine, high enough to reach the plug.'],
  'hob-counter':['Hob and oven','Behind the oven. Ask an electrician whether it needs a line of its own.'],
  'air-conditioner':['Air conditioner','High up beside the air conditioner, on a socket of its own.'],
  'water-heater':['Water heater','High up beside the water heater. Its switch is better outside the bathroom.'],
  tv:['TV','Behind the TV, so that no cable shows.'],'tv-unit':['TV','Behind the TV, so that no cable shows.'],
};
/** How far a spot is from the footprint of an item. */
function away({x,y}:Point,item:Item){
  const [left,top,w,h]=furnitureBounds(item);
  return Math.hypot(Math.max(left-x,0,x-left-w),Math.max(top-y,0,y-top-h));
}
const middle=(item:Item):Point=>{const [x,y,w,h]=furnitureBounds(item);return {x:Math.round(x+w/2),y:Math.round(y+h/2)};};
export const roomOf=(view:View,item:Item)=>view.faces.find(({outline})=>contains(outline,middle(item)));

type Face=View['faces'][number];
const STANDING=new WeakMap<readonly Item[],WeakMap<Face,readonly {readonly item:Item;readonly kind:FurnitureKind|undefined}[]>>();
/** The furniture of a room, worked out once for all of its plates. */
function standing({items}:Plan,face:Face){
  const known=STANDING.get(items)??new WeakMap<Face,readonly {readonly item:Item;readonly kind:FurnitureKind|undefined}[]>(),found=known.get(face)??items.filter(item=>contains(face.outline,middle(item))).map(item=>({item,kind:furnitureKind(item)}));
  STANDING.set(items,known.set(face,found));
  return found;
}

export function about(plan:Plan,view:View,plate:Plate):About{
  const kind=plateKind(plate),{height,modules}=plate,has=(...kinds:ModuleKind[])=>modules.some(module=>kinds.includes(module.kind));
  const sign:Sign=kind==='network'?'net':kind==='usb'?'socket':kind,plain={board:'Switchboard',socket:'Socket',power:'Power socket',tv:'TV point',network:'Wi-Fi point',usb:'USB charger'}[kind];
  const spot=plan.walls.some(({id})=>id===plate.host)?plateSpot(plan,plate):undefined,room=spot&&roomAt(view,spot);
  if(!spot||!room)return {title:plain,why:'It is not on the wall of a room any more.',sign};
  const near=standing(plan,room).map(({item,kind})=>({item,kind,far:away(spot,item)})).sort((a,b)=>a.far-b.far);
  const at=(most:number,...kinds:FurnitureKind[])=>near.find(one=>one.far<=most&&kinds.includes(one.kind as FurnitureKind))?.item;
  const bed=height>400&&height<1000&&at(700,'bed');
  if(kind==='board'){
    if(bed)return {title:'Beside the bed',why:'For the lamp and a phone, within reach from the bed.',sign};
    const runs=new Set(modules.flatMap(({runs=[]})=>runs)),lit=plan.items.filter(({id})=>runs.has(id)),places=new Set(lit.map(item=>roomOf(view,item)));
    const [other]=places;
    if(other&&places.size===1&&other!==room&&other.room)return {title:`For ${other.room.name}`,why:usesOf(plan,other).has('bath')?'Outside the door, so that wet hands do not reach it.':`It is for ${other.room.name}, which is next door.`,sign};
    const way=plan.openings.flatMap(o=>{
      const cut=view.cuts.get(o.id),sides=o.kind==='window'?[]:besideOpening(plan,view,o);
      if(!cut||!sides.includes(room))return [];
      const [x,y,w,h]=cut;
      return [{o,beyond:sides.find(face=>face!==room),far:Math.hypot(Math.max(x-spot.x,0,spot.x-x-w),Math.max(y-spot.y,0,spot.y-y-h))}];
    }).sort((a,b)=>a.far-b.far)[0];
    if(!way||way.far>1500)return {title:plain,why:lit.length?`For ${runsName(plan,[...runs])}.`:'It has no lamp yet. Choose one below.',sign};
    const fronts=plan.openings.filter(o=>o.kind==='door'&&besideOpening(plan,view,o).filter(face=>face).length===1);
    const title=way.beyond?`By the ${way.o.kind}${way.beyond.room?` to ${way.beyond.room.name}`:''}`:way.o.kind==='door'&&fronts.length===1?'By the front door':`By the ${way.o.kind} outside`;
    const again=lit.length>0&&plan.plates?.some(one=>one.id<plate.id&&lit.every(({id})=>one.modules.some(({runs:own})=>own?.includes(id))));
    return {title,why:again?'A second switch for the same lamps, so that nobody crosses a dark room.':'Where your hand looks for it when you come in.',sign};
  }
  const machine=near.filter(({item,kind:of})=>PLUGGED.has(of)&&feeds(plan,view,plate,item)).map(({item})=>item);
  const named=(item:Item|undefined,own:Sign=sign):About|undefined=>{const words=item&&MACHINES[furnitureKind(item) as FurnitureKind];return words&&{title:words[0],why:words[1],sign:own};};
  const of=(...kinds:FurnitureKind[])=>machine.find(item=>kinds.includes(furnitureKind(item) as FurnitureKind));
  if(has('power')&&height>1700){
    const found=named(of('air-conditioner'),'ac')??named(of('water-heater'),'heater');
    if(found)return found;
  }
  if(has('tv')){const found=named(of('tv','tv-unit'),'tv');if(found)return found;}
  if(kind==='network')return {title:plain,why:at(600,'console')?'Above the console, for a router close to the middle of the home.':'For a router. The middle of the home reaches every room best.',sign};
  if(height>1000&&height<1500&&at(150,'counter','sink-counter','hob-counter','island'))return {title:'Above the counter',why:'For a kettle and other small machines, away from the tap.',sign};
  if(has('power')||kind==='socket'&&machine.some(item=>hiddenBy({...plan,items:[item]},{...plate,modules:[{kind:'usb'}]}))){const found=named(of('fridge','washing-machine','hob-counter','tv','tv-unit'));if(found)return found;}
  if(bed)return {title:'Beside the bed',why:'For a phone and a lamp, within reach from the bed.',sign};
  if(height>1000&&at(400,'vanity'))return {title:'At the washbasin',why:'For a shaver or a hair dryer. It needs a splash cover.',sign};
  if(height>700&&at(300,'desk'))return {title:'At the desk',why:'For a computer and a lamp, above the desk.',sign};
  if(height<700){
    const lamp=near.find(({item,kind:one,far})=>far<1500&&(one==='floor-lamp'||one==='table-lamp'||one==='side-table')&&isLamp(item))?.item;
    if(lamp&&!at(300,'sofa'))return {title:kindTitle(lamp),why:`For the ${furnitureName(furnitureKind(lamp))} next to it.`,sign};
    if(at(500,'sofa'))return {title:'Beside the sofa',why:'For a phone or a lamp.',sign};
    if(kind==='socket')return {title:plain,why:'On a free wall, for a vacuum cleaner or a laptop.',sign};
  }
  return {title:plain,why:'You can move it along the wall and change its height.',sign};
}

/** The height that a plate usually has at its place, for the button that brings it there. */
export function usualHeight(plan:Plan,view:View,plate:Plate):number{
  const {title}=about(plan,view,plate),kind=plateKind(plate);
  const known={Fridge:USUAL_MM.fridge,'Washing machine':USUAL_MM.washer,'Hob and oven':USUAL_MM.hob,'Air conditioner':USUAL_MM.ac,'Water heater':USUAL_MM.heater,TV:USUAL_MM.tv,'Beside the bed':USUAL_MM.bedside,'Above the counter':USUAL_MM.counter,'At the washbasin':USUAL_MM.basin,'At the desk':USUAL_MM.desk}[title];
  return known??{board:USUAL_MM.board,socket:USUAL_MM.socket,usb:USUAL_MM.socket,power:USUAL_MM.fridge,tv:USUAL_MM.tv,network:USUAL_MM.wifi}[kind];
}

/** Lamps on small tables have no name of their own. */
const lampName=(plan:Plan,item:Item)=>ON_TABLES.has(furnitureKind(item))?`Lamp on ${itemName(plan,item)}`:itemName(plan,item);
const ON_TABLES:ReadonlySet<FurnitureKind|undefined>=new Set<FurnitureKind>(['nightstand','side-table']);
/** What a switch turns on: one lamp by its name, or "3 ceiling lights". */
export function runsName(plan:Plan,runs:readonly string[]|undefined):string{
  const items=(runs??[]).flatMap(id=>plan.items.filter(item=>item.id===id)),kinds=new Set(items.map(furnitureKind));
  if(!items.length)return 'nothing yet';
  if(items.length>1&&kinds.size===1){const name=furnitureName([...kinds][0]);return name?`${items.length} ${ON_TABLES.has([...kinds][0])?`lamps on ${name}s`:`${name}s`}`:`${items.length} lamps`;}
  return listed(items.map(item=>lampName(plan,item)));
}
/** What a switch did, such as "3 ceiling lights are off". */
export function switchText(plan:Plan,runs:readonly string[]|undefined,on:boolean):string{
  const count=plan.items.filter(({id})=>runs?.includes(id)).length;
  return count?`${runsName(plan,runs)} ${count>1?'are':'is'} ${on?'on':'off'}`:'This switch turns nothing on yet. Choose its lamps with Sockets in Plan.';
}
/** The switches to press so that all lamps of a room change together: off if one of them is on. A lamp with two switches needs only one of them. */
export function roomSwitches(plan:Plan,view:View,room:string,on:(plate:string,module:number)=>boolean|undefined):{readonly press:readonly {readonly plate:string;readonly module:number}[];readonly on:boolean;/** Some lamps of the room have no switch. */readonly some:boolean}|undefined{
  const face=view.faces.find((one,i)=>(one.room?.id??`face:${i}`)===room),here=new Set(face?plan.items.filter(item=>isLamp(item)&&roomOf(view,item)===face).map(({id})=>id):[]),seen=new Set<string>();
  const all=(plan.plates??[]).flatMap(({id,modules})=>modules.flatMap(({kind,runs=[]},module)=>{
    if(kind!=='switch'||!runs.some(one=>here.has(one)&&!seen.has(one)))return [];
    for(const one of runs)seen.add(one);
    return [{plate:id,module,lit:!!on(id,module)}];
  }));
  if(!all.length)return undefined;
  const lit=all.some(one=>one.lit);
  return {press:all.filter(one=>one.lit===lit).map(({plate,module})=>({plate,module})),on:!lit,some:[...here].some(id=>!seen.has(id))};
}
/** One use of a plate in a sentence or list. */
export const moduleName=(plan:Plan,{kind,runs}:Module)=>kind==='switch'?runs?.length?`switch for ${runsName(plan,runs)}`:'spare switch':kind==='fan'?`control for ${runs?.length?runsName(plan,runs):'a ceiling fan'}`:MODULE_NAMES[kind].replace(/^(?![A-Z]{2})./,first=>first.toLowerCase());
/** Everything on a plate, such as "switch for Pendant lamp, 2 × socket". */
export function contents(plan:Plan,{modules}:Pick<Plate,'modules'>):string{
  const counts=new Map<string,number>();
  for(const module of modules){const name=moduleName(plan,module);counts.set(name,(counts.get(name)??0)+1);}
  return [...counts].map(([name,count])=>count>1?`${count} × ${name}`:name).join(', ');
}

export interface Choice {readonly name:string;readonly runs:readonly string[]}
/** What a switch or fan control can turn on: first what is in the room of the plate, and there first all lamps of one kind together. */
export function choices(plan:Plan,view:View,plate:Plate,{kind,runs=[]}:Module):Choice[]{
  const room=plan.walls.some(({id})=>id===plate.host)?roomAt(view,plateSpot(plan,plate)):undefined;
  const right=(item:Item)=>kind==='fan'?furnitureKind(item)==='ceiling-fan':isLamp(item)||furnitureKind(item)==='water-heater'||furnitureKind(item)==='ceiling-fan';
  const found=[...view.faces].sort((a,b)=>Number(b===room)-Number(a===room)).flatMap(face=>{
    const items=plan.items.filter(item=>right(item)&&contains(face.outline,middle(item))),place=face===room?'':` in ${face.room?.name??'a space without a name'}`;
    const groups=new Map<string,Item[]>();
    for(const item of items){const of=furnitureKind(item)??'';groups.set(of,[...groups.get(of)??[],item]);}
    return [...[...groups.values()].filter(({length})=>length>1).map(all=>({name:`All ${runsName(plan,all.map(({id})=>id))}${place}`,runs:all.map(({id})=>id)})),...items.map(item=>({name:`${lampName(plan,item)}${place}`,runs:[item.id]}))];
  });
  const same=(a:readonly string[],b:readonly string[])=>a.length===b.length&&a.every(id=>b.includes(id));
  return [{name:kind==='fan'?'A fan you add later':'A lamp you add later',runs:[]},...runs.length&&!found.some(one=>same(one.runs,runs))?[{name:runsName(plan,runs),runs}]:[],...found];
}
export const chosen=(all:readonly Choice[],runs:readonly string[]=[])=>all.findIndex(one=>one.runs.length===runs.length&&one.runs.every(id=>runs.includes(id)));
