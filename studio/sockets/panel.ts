import {foundIn,openWishes,USUAL_MM,type Wish} from '../../packages/layout/sockets.ts';
import {furnitureKind} from '../../packages/plan/furniture.ts';
import type {Module,ModuleKind,Plan,Plate} from '../../packages/plan/model.ts';
import {hasRoomFor,hiddenBy,plateFits,plateSpot,type PlateProblem,roomAt} from '../../packages/plan/plates.ts';
import {furnitureName} from '../furnishings.ts';
import {length} from '../units.ts';
import {escapeText,type View} from '../plan/drawing.ts';
import {lengthField} from '../plan/inspector.ts';
import {itemName,kindWord,listed,plateName,roomNames} from '../plan/names.ts';
import {platePicture,SIGNS} from './plate.ts';
import {about,choices,chosen,MODULE_NAMES,roomOf,type Sign,usualHeight} from './words.ts';

const icon=(path:string)=>`<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${path}</svg>`;
const sign=(name:Sign)=>icon(SIGNS[name]);
const socket:Module={kind:'socket'},power:Module={kind:'power'};
/** What someone can place without a suggestion. A switchboard gets a switch for each kind of lamp in its room. */
export const KINDS={
  board:{name:'Switchboard',modules:[{kind:'switch'},{kind:'switch'},socket],height:USUAL_MM.board,sign:'board'},
  socket:{name:'Socket',modules:[socket],height:USUAL_MM.socket,sign:'socket'},
  power:{name:'Power socket',modules:[power],height:USUAL_MM.fridge,sign:'power'},
  ac:{name:'Air conditioner',modules:[power],height:USUAL_MM.ac,sign:'ac'},
  heater:{name:'Water heater',modules:[power],height:USUAL_MM.heater,sign:'heater'},
  tv:{name:'TV point',modules:[{kind:'tv'},socket,socket],height:USUAL_MM.tv,sign:'tv'},
  wifi:{name:'Wi-Fi point',modules:[{kind:'network'},socket],height:USUAL_MM.wifi,sign:'net'},
} as const satisfies Record<string,{name:string;modules:readonly Module[];height:number;sign:Sign}>;
export type Kind=keyof typeof KINDS;

export const WISH_NAMES:Readonly<Record<Wish,string>>={'bedroom-ac':'Air conditioners in the bedrooms','living-ac':'Air conditioner in the living room',fans:'Ceiling fans',heater:'Water heater in the bathroom',tv:'TV opposite the sofa',wifi:'Wi-Fi router'};

const many=(count:number,one:string)=>count===1?one:`${count} ${/(sh|ch|s|x)$/.test(one)?`${one}es`:/[^aeiou]y$/.test(one)?`${one.slice(0,-1)}ies`:`${one}s`}`;
const FOUND:Readonly<Record<string,string>>={'hob-counter':'hob and oven','tv-unit':'TV'};
/** What the suggestion goes by, as one sentence. */
export function foundText(plan:Plan):string{
  const all=foundIn(plan).map(({what,kind,count})=>many(count,what==='lamp'?'lamp':FOUND[kind??'']??furnitureName(kind)??'machine'));
  const text=listed(all,all.length);
  return text?`${text.charAt(0).toUpperCase()}${text.slice(1)}`:'';
}

/** Rooms with their plates, in the order of the plan. What is on no wall of a room comes last. */
export function byRoom(plan:Plan,view:View){
  const names=roomNames(view.faces),rooms=view.faces.map((face,i)=>({key:face.room?.id??`face:${i}`,name:names[i]??'',face,plates:[] as Plate[]})),lost:Plate[]=[];
  for(const plate of plan.plates??[]){const face=roomAt(view,plateSpot(plan,plate));(rooms.find(room=>room.face===face)?.plates??lost).push(plate);}
  return {rooms:rooms.filter(({plates})=>plates.length),lost};
}

/** What is wrong, in one sentence that names the place. */
export function problemText(plan:Plan,view:View,problem:PlateProblem):string{
  const room=(face:View['faces'][number]|undefined)=>face?.room?` in ${face.room.name}`:'';
  if(problem.kind==='unfed')return `${itemName(plan,problem.item)}${room(roomOf(view,problem.item))} has no socket`;
  const place=room(roomAt(view,plateSpot(plan,problem.plate)));
  if(problem.kind==='off')return `${plateName(plan,problem.plate)}${place} is not on a free piece of wall any more`;
  return `${itemName(plan,problem.item)} hides a ${kindWord(plan,problem.plate.id)}${place}`;
}

export interface Section {readonly part:string;readonly html:string}

function suggesting(plan:Plan,view:View,wishes:ReadonlySet<Wish>,again:boolean):string{
  const open=openWishes(plan,view),found=foundText(plan),ticks=open.map(wish=>`<label class="tick"><input type="checkbox" data-wish="${wish}"${wishes.has(wish)?' checked':''}> ${WISH_NAMES[wish]}</label>`).join('');
  const lead=again?'<p>This replaces what was suggested before. Everything you placed or changed stays.</p>':'<p>Suggest places switches and sockets for the furniture in this home. You can move every one afterwards.</p>';
  return `${lead}${!again&&found?`<h3>Found in this home</h3><p>${escapeText(found)}</p>`:''}${ticks?`<h3>What else will you have?</h3>${ticks}`:''}<button type="button" class="go" data-do="suggest">${again?'Suggest again':'Suggest for the whole home'}</button>`;
}
const placing=()=>`<h3>Place one yourself</h3><div class="kinds">${Object.entries(KINDS).map(([key,{name,sign:of}])=>`<button type="button" data-place="${key}">${sign(of)}<span>${name}</span></button>`).join('')}</div>`;

/** The panel with nothing selected. `missed` are wishes that found no place. */
export function overview(plan:Plan,view:View,problems:readonly PlateProblem[],{wishes,missed,open}:{readonly wishes:ReadonlySet<Wish>;readonly missed:readonly Wish[];readonly open:ReadonlySet<string>}):Section[]{
  if(!view.faces.length)return [{part:'empty',html:'<p>Switches and sockets go on the walls of a room. Draw a room first.</p>'}];
  if(!plan.plates?.length)return [{part:'suggest',html:suggesting(plan,view,wishes,false)},{part:'place',html:placing()}];
  const {rooms,lost}=byRoom(plan,view),line=(plate:Plate)=>{const {title,sign:of}=about(plan,view,plate);return `<button type="button" class="line" data-open="${escapeText(plate.id)}">${sign(of)}<span>${escapeText(title)}</span><small>${length(plate.height)}</small></button>`;};
  const list=[...rooms,...lost.length?[{key:'lost',name:'Not in a room',plates:lost}]:[]].map(({key,name,plates})=>`<details data-room="${escapeText(key)}"${open.has(key)?' open':''}><summary>${escapeText(name)}<span>${plates.length}</span></summary>${plates.map(line).join('')}</details>`).join('');
  const checks=problems.map(problem=>`<button type="button" class="check" data-${problem.kind==='unfed'?'feed':'open'}="${escapeText(problem.kind==='unfed'?problem.item.id:problem.plate.id)}">${escapeText(problemText(plan,view,problem))}<span>${problem.kind==='unfed'?'Add one':'Show'}</span></button>`).join('');
  const none=missed.length?`<p class="told">No free wall was found for this: ${missed.map(wish=>WISH_NAMES[wish].replace(/^[A-Z](?=[a-z]+\b(?!-))/,first=>first.toLowerCase())).join(', ')}.</p>`:'';
  return [
    ...checks||none?[{part:'check',html:`<h3>To check</h3>${none}${checks}`}]:[],
    {part:'rooms',html:`<h3>By room</h3>${list}`},{part:'place',html:placing()},
    {part:'again',html:`<details data-room="again"${open.has('again')?' open':''}><summary>Suggest again</summary>${suggesting(plan,view,wishes,true)}</details><button type="button" class="quiet" data-do="clear">Remove all</button>`},
  ];
}
/** The panel while the next click places something. */
export const placingNow=(kind:Kind):Section[]=>[{part:'placing',html:`<p>Click a wall. It keeps clear of doors and windows, and starts ${length(KINDS[kind].height)} above the floor.</p><button type="button" class="quiet" data-do="stop">Stop placing</button>`}];

const ADDS:readonly ModuleKind[]=['switch','fan','socket','power','usb','tv','network'];
/** The panel for one plate. Its height has a part of its own, because someone may be typing it. */
export function details(plan:Plan,view:View,plate:Plate,wall:'open'|'closed'|'none'):Section[]{
  const {title,why}=about(plan,view,plate),room=roomAt(view,plateSpot(plan,plate)),name=plateName(plan,plate),covering=plateFits(plan,view,plate)?hiddenBy(plan,plate):undefined,off=!plateFits(plan,view,plate),usual=usualHeight(plan,view,plate);
  const problem=off?`<div class="told"><p>A door, a window or a corner is in this place now.</p><button type="button" data-do="move">Move it to a free place</button></div>`:covering?`<div class="told"><p>${escapeText(itemName(plan,covering))} stands in front of it.</p><button type="button" data-do="move">Move it to a free place</button></div>`:'';
  const last=plate.modules.length<2,rows=plate.modules.map((module,i)=>{
    const {kind,runs}=module;
    let what=`<span>${MODULE_NAMES[kind]}</span>`;
    if(kind==='switch'||kind==='fan'){
      const all=choices(plan,view,plate,module),now=chosen(all,runs);
      what=`<select data-runs="${i}" aria-label="What ${MODULE_NAMES[kind].toLowerCase()} ${i+1} turns on">${all.map((one,n)=>`<option value="${n}"${n===now?' selected':''}>${escapeText(one.name)}</option>`).join('')}</select>`;
    }
    return `<li><b>${i+1}</b>${what}<button type="button" class="less" data-less="${i}" aria-label="Take ${MODULE_NAMES[kind]} ${i+1} off"${last?' disabled':''}>${icon('<path d="M7 7l10 10M17 7L7 17"/>')}</button></li>`;
  }).join('');
  const adds=ADDS.filter(kind=>hasRoomFor(plate,kind)).map(kind=>`<button type="button" data-more="${kind}">${MODULE_NAMES[kind]}</button>`).join('');
  return [
    {part:'where',html:`<p class="where">${escapeText([room?.room?.name??'',title===name?'':name].filter(Boolean).join(' · '))}</p>${problem}<div class="front">${platePicture(plate)}</div>`},
    {part:'uses',html:`<ol class="uses">${rows}</ol>${adds?`<div class="more"><span>Add</span>${adds}</div>`:'<p>This plate is full.</p>'}`},
    {part:'height',html:lengthField('plate-height','Height above the floor',plate.height)},
    {part:'why',html:`${plate.height===usual?'':`<button type="button" class="link" data-do="usual" data-mm="${usual}">Usual height, ${length(usual)}</button>`}<p>${escapeText(why)}</p>`},
    {part:'end',html:`<button type="button" class="quiet delete" data-do="delete">Delete</button>${wall==='closed'?'<button type="button" class="quiet" data-do="wall">Show the wall</button>':''}`},
  ];
}
/** The modules that a new switchboard gets in its room: a switch for each kind of lamp, a control for a fan, and a socket. */
export function boardFor(plan:Plan,view:View,plate:Plate):readonly Module[]{
  const room=roomAt(view,plateSpot(plan,plate)),here=(runs:readonly string[])=>runs.every(id=>{const item=plan.items.find(one=>one.id===id);return item&&roomOf(view,item)===room;});
  const kindOf=(runs:readonly string[])=>furnitureKind(plan.items.find(({id})=>id===runs[0])as Plan['items'][number]),seen=new Set<unknown>();
  const lamps=choices(plan,view,plate,{kind:'switch'}).filter(({runs})=>runs.length&&here(runs)&&kindOf(runs)!=='ceiling-fan'&&kindOf(runs)!=='water-heater').filter(({runs})=>!seen.has(kindOf(runs))&&seen.add(kindOf(runs))).slice(0,4);
  const [fan]=choices(plan,view,plate,{kind:'fan'}).filter(({runs})=>runs.length&&here(runs));
  return [...lamps.length?lamps.map(({runs}):Module=>({kind:'switch',runs})):[{kind:'switch'} as const],...fan?[{kind:'fan',runs:fan.runs} as const]:[],{kind:'socket'}];
}
