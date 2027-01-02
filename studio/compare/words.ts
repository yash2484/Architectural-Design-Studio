import type {Change,Comparison,Face,ItemChange,ItemSeen,Link,OpeningChange,OpeningSeen,RoomChange,Shift,Side,WallChange,WallSeen} from '../../packages/compare/index.ts';
import {isApartment} from '../../packages/plan/apartment.ts';
import {finishLabel} from '../../packages/plan/finishes.ts';
import {furnitureName} from '../furnishings.ts';
import {listed,objectName,openingPlace,roomNames} from '../plan/names.ts';
import {area,length,lengths,signed} from '../units.ts';

/** One line of the list, and what came along with it in smaller letters. */
export interface Line {readonly text:string;readonly note?:string}

const capital=(words:string)=>`${words.charAt(0).toUpperCase()}${words.slice(1)}`;

/** More than one of something. A bookshelf and a bench have their own way. */
function plural(name:string){
  if(name==='chest of drawers')return 'chests of drawers';
  if(name.endsWith('shelf'))return `${name.slice(0,-1)}ves`;
  return name.endsWith('s')?name:/(ch|sh|x)$/.test(name)?`${name}es`:`${name}s`;
}
/** Everything by its kind, such as "bed and 2 nightstands". */
function counted(names:readonly string[],most=4){
  const all=new Map<string,number>();
  for(const name of names)all.set(name,(all.get(name)??0)+1);
  return listed([...all].map(([name,n])=>n>1?`${n} ${plural(name)}`:name),most);
}
const some=<T>(links:readonly Link<T>[]):T[]=>links.flatMap(({a,b})=>b??a??[]);
const itemNames=(links:readonly Link<ItemSeen>[])=>some(links).map(({kind})=>furnitureName(kind)??'furniture');

/** Where something went, as it looks in the plan. Less than a millimetre is nothing that anybody can see. */
function moved({x,y}:Shift){
  const way=(mm:number,less:string,more:string)=>Math.abs(mm)>=.75?[`${length(Math.round(Math.abs(mm)))} ${mm<0?less:more}`]:[];
  return [...way(x,'to the left','to the right'),...way(y,'up','down')].join(' and ')||(x||y?'a little to one side':'');
}

const nameOf=(side:Side,i:number)=>roomNames(side.view.faces)[i]??'';
/** A pair of rooms goes by the name of the second plan, which is the later one most of the time. */
function roomCalled({a,b,rooms}:Comparison,pair:number|undefined){
  const room=pair===undefined?undefined:rooms[pair];
  return room?.b!==undefined?nameOf(b,room.b):room?.a!==undefined?nameOf(a,room.a):'';
}

/** A wall by the rooms at it, since its own name says nothing in a plan that somebody drew. */
function wallPlace(side:Side,{beside:[one,two],run}:WallSeen){
  const names=(all:readonly number[])=>all.map(i=>nameOf(side,i)),[less,more]=run.horizontal?['top','bottom']:['left','right'];
  if(!one.length&&!two.length)return 'wall';
  if(!one.length||!two.length)return `outside wall at the ${one.length?more:less}`;
  if(one.length===1&&two.length===1)return one[0]===two[0]?`wall in ${names(one)[0]}`:`wall between ${names(one)[0]} and ${names(two)[0]}`;
  if(one.length===1)return `wall at the ${more} of ${names(one)[0]}`;
  if(two.length===1)return `wall at the ${less} of ${names(two)[0]}`;
  return `long wall between ${new Set([...one,...two]).size} rooms`;
}

const openingNames=(links:readonly Link<OpeningSeen>[])=>counted(some(links).map(({opening})=>opening.kind));

function aboutWall({a,b}:Comparison,{act,walls:[link],shift,thicker,longer,openings}:WallChange):Line{
  const one=link?.a,two=link?.b,place=two?wallPlace(b,two):one?wallPlace(a,one):'wall',many=openings.length>1;
  if(act==='added')return {text:`New ${place}`,...(openings.length?{note:`With ${openingNames(openings)} in it`}:{})};
  if(act==='removed'||!one||!two)return {text:`${capital(place)} removed`,...(openings.length?{note:`Its ${openingNames(openings)} went with it`}:{})};
  const size=({run}:WallSeen)=>run.max-run.min;
  const parts=[moved(shift),thicker?`now ${length(two.wall.thickness)} thick instead of ${length(one.wall.thickness)}`:'',longer?size(one)===size(two)?'ends in other places':`now ${length(size(two))} long instead of ${length(size(one))}`:''].filter(Boolean);
  return {text:`${capital(place)}, ${parts.join(', ')}`,...(openings.length?{note:`${capital(openingNames(openings))} ${many?'move':'moves'} with it`}:{})};
}

const finished=(finishes:RoomChange['finishes'])=>finishes.map(({use,from,to})=>`${use} now ${finishLabel(use,to).toLowerCase()} instead of ${finishLabel(use,from).toLowerCase()}`);

function aboutRoom(all:Comparison,{act,rooms,renamed,finishes,walls,openings}:RoomChange):Line{
  const {a,b}=all,pair=rooms[0],face=(side:Side,i:number|undefined):Face|undefined=>i===undefined?undefined:side.view.faces[i];
  if(act!=='changed'){
    const name=pair?.b!==undefined?nameOf(b,pair.b):pair?.a!==undefined?nameOf(a,pair.a):'';
    const parts=[...(walls.length?[walls.length>1?`${walls.length} walls`:'a wall']:[]),...(openings.length?[openingNames(openings)]:[])];
    return {text:act==='added'?`New room: ${name}`:`Room removed: ${name}`,...(parts.length?{note:`With ${listed(parts)}`}:{})};
  }
  if(renamed&&pair){
    const was=face(a,pair.a)?.room?.name,is=face(b,pair.b)?.room?.name,text=was&&is?`${was} is now called ${is}`:is?`${is}, a space without a name before`:`${was} has no name any more`;
    return {text,...(finishes.length?{note:capital(listed(finished(finishes)))}:{})};
  }
  const names=listed(rooms.map(({b:j})=>j===undefined?'':nameOf(b,j)),4);
  return {text:`${names}, ${listed(finished(finishes))}`};
}

function aboutOpening({a,b}:Comparison,{act,openings,shift,wider,turned,swapped}:OpeningChange):Line{
  const first=openings[0],one=first?.a,two=first?.b,n=openings.length,kind=(two??one)?.opening.kind??'opening';
  const place=two?openingPlace(b.plan,b.view,two.opening):one?openingPlace(a.plan,a.view,one.opening):'';
  if(act==='added')return {text:n>1?`${n} new ${place.replace(kind,plural(kind))}`:`New ${place}`};
  if(act==='removed')return {text:`${n>1?`${n} ${place.replace(kind,plural(kind))}`:capital(place)} removed`};
  if(!one||!two)return {text:capital(place)};
  const parts=[...(swapped?[`a ${one.opening.kind} before`]:[]),moved(shift),...(wider?[`now ${length(two.opening.width)} wide instead of ${length(one.opening.width)}`]:[]),...(turned?['opens another way']:[])].filter(Boolean);
  return {text:`${n>1?`${n} ${plural(kind)}`:capital(place)}, ${parts.join(', ')}`};
}

/** What the finishes of furniture are called on their own. */
const USES={fabric:'fabric',wood:'wood',worktop:'worktop',floor:'floor',walls:'walls'} as const;
/** As the properties show it: from side to side and from top to bottom in the plan. A piece that was turned too is measured the way it faces. */
const sizes=(one:ItemSeen,two:ItemSeen,turned:boolean)=>{const of=({box,width,depth}:ItemSeen)=>turned?lengths(width,depth):lengths(box[2],box[3]);return `now ${of(two)} instead of ${of(one)}`;};
function aboutItems(all:Comparison,{act,items,shift,turned,resized,swapped,finishes,from,to}:ItemChange):Line{
  const names=itemNames(items),here=roomCalled(all,to),there=roomCalled(all,from);
  if(act==='added')return {text:here?`New in ${here}: ${counted(names)}`:`New outside the rooms: ${counted(names)}`};
  if(act==='removed')return {text:there?`Removed from ${there}: ${counted(names)}`:`Removed outside the rooms: ${counted(names)}`};
  if(act==='rearranged')return {text:`Furniture ${there?`in ${there}`:'outside the rooms'} moved around`,note:capital(counted(names))};
  const one=items[0]?.a,two=items[0]?.b,
    // What leans into a wall is in no room for the moment, so the room it has in the other plan tells where it is.
    place=here&&there&&from!==to?`, from ${there} to ${here}`:here||there?` in ${here||there}`:'';
  if(swapped)return {text:`${capital(counted(names))} in place of ${counted(items.flatMap(({a})=>a?[furnitureName(a.kind)??'furniture']:[]))}${place}`};
  const parts=[moved(shift),turned?'turned':'',resized&&one&&two?sizes(one,two,turned):'',
    ...finishes.map(({use,from:was,to:is})=>`${USES[use]} now ${finishLabel(use,is).toLowerCase()} instead of ${finishLabel(use,was).toLowerCase()}`)].filter(Boolean);
  return {text:`${capital(counted(names))}${place}, ${parts.join(', ')}`};
}

/** One difference in plain words. */
export function lineOf(all:Comparison,change:Change):Line{
  if(change.about==='wall')return aboutWall(all,change);
  if(change.about==='room')return aboutRoom(all,change);
  if(change.about==='opening')return aboutOpening(all,change);
  if(change.about==='item')return aboutItems(all,change);
  if(change.about==='lock')return {text:`${change.act==='added'?'Locked now':'No longer locked'}: ${listed(change.ids.map(({b})=>objectName(all.b.plan,b??'')),4)}`};
  const added=change.plates.filter(({a})=>!a).length,removed=change.plates.filter(({b})=>!b).length,changed=change.plates.length-added-removed;
  return {text:`Switches and sockets: ${[added?`${added} added`:'',removed?`${removed} removed`:'',changed?`${changed} changed`:''].filter(Boolean).join(', ')}`};
}

/** What stands in the place of the list, in one sentence, or nothing if there is a list. */
export function insteadOfList({a,b,same,changes}:Comparison):string{
  if(!a.plan.walls.length&&!b.plan.walls.length&&!changes.length)return 'Both plans are still empty, so there is nothing to compare yet.';
  if(!a.plan.walls.length!==!b.plan.walls.length)return `The ${a.plan.walls.length?'second':'first'} plan has no walls yet, so there is no list of single changes.`;
  if(!same)return 'These two are laid out differently, so there is no list of single changes. Compare the rooms above.';
  if(changes.length)return '';
  return isApartment(a.plan)===isApartment(b.plan)?'Nothing is different. Both plans are the same.':'One is a house and the other an apartment. Nothing else is different.';
}

/** What the second area has more or less than the first, from the numbers as they are shown, so that the reader's own sum agrees. Empty if both look the same. */
export function areaDifference(a:number,b:number):string{
  const [one,two]=[area(a),area(b)],[,digits='',unit='']=/\.(\d+)(.*)$/.exec(one)??[],by=Number.parseFloat(two)-Number.parseFloat(one);
  return one===two?'':`${signed(by)}${Math.abs(by).toFixed(digits.length)}${unit}`;
}
/** One row of the table of areas, in square millimetres. A room that is only in one plan has no area in the other. */
export interface AreaRow {readonly name:string;/** What the room is called in the second plan, if that is something else. */readonly other?:string;readonly a:number|undefined;readonly b:number|undefined}
export const areaRows=({a,b,rooms}:Comparison):readonly AreaRow[]=>rooms.map(({a:i,b:j})=>{
  const one=i===undefined?'':nameOf(a,i),two=j===undefined?'':nameOf(b,j);
  // Spaces without a name are only counted, so another number does not mean another name.
  const named=i!==undefined&&j!==undefined&&(a.view.faces[i]?.room||b.view.faces[j]?.room);
  return {name:one||two,...(named&&one!==two?{other:two}:{}),a:i===undefined?undefined:a.view.faces[i]?.areaMm2,b:j===undefined?undefined:b.view.faces[j]?.areaMm2};
});
