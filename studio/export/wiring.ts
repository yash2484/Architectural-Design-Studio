import {isLamp} from '../../packages/layout/sockets.ts';
import {furnitureBounds,furnitureKind} from '../../packages/plan/furniture.ts';
import {bounds,labelPoint} from '../../packages/plan/geometry.ts';
import type {Item,Module,ModuleKind,Plan,Point} from '../../packages/plan/model.ts';
import {type Numbered,numberedPlates} from '../../packages/plan/plate-order.ts';
import {PLUGGED,plateFits} from '../../packages/plan/plates.ts';
import {feetAndInches} from '../../packages/plan/units.ts';
import {furnitureName} from '../furnishings.ts';
import type {View} from '../plan/drawing.ts';
import {kindTitle} from '../plan/names.ts';
import {about,moduleName} from '../sockets/words.ts';
import {inFeet,plain} from '../units.ts';
import {lines,short,wide} from './letters.ts';
import {type Area,around,boxInRoom,lineMeets,meets,placeBeside,placeMarks,type Seat} from './marks.ts';
import {asPage,GAP,home,INK,inPlace,MARGIN,MUTED,n,type Page,PAPERS,type PaperId,reach,scaleBar,scales,words} from './sheet.ts';

/** `upright` says how the paper has to stand. Without it the way that shows the home larger is taken. */
export interface WiringOptions {readonly paper:PaperId;readonly furniture:boolean;readonly name:string;readonly date:string;readonly upright?:boolean|undefined}
/** The pages for an electrician: the plan with numbered marks, and the list, which goes on for as many pages as it needs. */
export interface Wiring {readonly pages:readonly Page[];readonly scale:number;readonly scaleName:string}

const TITLE='Switches and sockets';
const NOTE='Positions and wishes only. An electrician decides wires, loads and safety.';
/** The least that the list gets beside a wide home, and below a tall one. A column is never narrower than `COLUMN`. */
const ASIDE=81,BELOW=74,COLUMN=75,WIDEST=125;
const LEGEND=9,BAR=15,NUMBER=2.3,TAG=3.3,SMALL=2.3;

/** What a fan or machine is for an electrician. All other furniture only tells where things are. */
const strong=(item:Item)=>isLamp(item)||PLUGGED.has(furnitureKind(item))||furnitureKind(item)==='ceiling-fan';

// Words ---------------------------------------------------------------------------------------------

/** A, B and so on, without I and O, which look like numbers. After Z comes AA. */
const LETTERS='ABCDEFGHJKLMNPQRSTUVWXYZ';
export const letter=(i:number):string=>`${i>=LETTERS.length?letter(Math.floor(i/LETTERS.length)-1):''}${LETTERS[i%LETTERS.length]}`;
/** A letter for everything that a switch or fan control turns on, in the order of the list. */
export function lettersOf(plan:Plan,all:readonly Numbered[]):ReadonlyMap<string,string>{
  const items=new Set(plan.items.map(({id})=>id)),ids=new Set(all.flatMap(({plate})=>plate.modules.flatMap(({runs=[]})=>runs)).filter(id=>items.has(id)));
  return new Map([...ids].map((id,i)=>[id,letter(i)]));
}
/** The same words as in the tool for switches and sockets. Lamps on small tables have no name of their own. */
function lampName(kind:string,items:readonly Item[]){
  const [one]=items as readonly [Item],on=kind==='nightstand'||kind==='side-table',name=furnitureName(furnitureKind(one))??'lamp';
  return items.length>1?`${items.length} ${on?'lamps on ':''}${name}s`:`${on?'Lamp on ':''}${kindTitle(one)}`;
}
/** Everything on a plate. Each lamp has its letter on the plan, so its name needs no number: "switch for 3 ceiling lights (B, C, D)". */
export function wired(plan:Plan,modules:readonly Module[],letters:ReadonlyMap<string,string>):string{
  const named=(module:Module)=>{
    const kinds=new Map<string,Item[]>();
    for(const item of plan.items)if(module.runs?.includes(item.id)){const kind=furnitureKind(item)??'';kinds.set(kind,[...kinds.get(kind)??[],item]);}
    if(!kinds.size)return moduleName(plan,{kind:module.kind});
    const told=[...kinds].map(([kind,items])=>`${lampName(kind,items)}\u00a0(${items.map(({id})=>letters.get(id)).join(items.length>4?', ':',\u00a0')})`);
    return `${module.kind==='fan'?'control':'switch'} for ${told.length>1?`${told.slice(0,-1).join(', ')} and ${told.at(-1)}`:told[0]}`;
  };
  const counts=new Map<string,number>();
  for(const module of modules){const text=named(module);counts.set(text,(counts.get(text)??0)+1);}
  return [...counts].map(([text,count])=>count>1?`${count}\u00a0×\u00a0${text}`:text).join(', ');
}
const SUMS:readonly (readonly [ModuleKind,string,string])[]=[['switch','switch','switches'],['fan','fan control','fan controls'],['socket','socket','sockets'],['power','power socket','power sockets'],['usb','USB charger','USB chargers'],['tv','TV point','TV points'],['network','network point','network points']];
/** Text that goes on beside other text: the first line has less room. A `×` stays with its number. */
function flow(text:string,size:number,first:number,room:number):string[]{
  const kept=[''];
  for(const word of text.split(' ').flatMap(one=>wide(one,size)<=room?[one]:lines(one,size,room,99))){
    const last=kept.at(-1) as string,next=last?`${last} ${word}`:word;
    if(wide(next,size)<=(kept.length>1?room:first))kept[kept.length-1]=next;else kept.push(word);
  }
  return kept;
}

// The list ------------------------------------------------------------------------------------------

const circle=({x,y}:Point,radius:number,dark:boolean,number:number)=>`<circle cx="${n(x)}" cy="${n(y)}" r="${n(radius)}" fill="${dark?INK:'#fff'}" stroke="${INK}" stroke-width=".25"/>${words(x,y+NUMBER*.35,String(number),NUMBER,{anchor:'middle',bold:true,fill:dark?'#fff':INK})}`;
/** A part of the list that stays whole. `room` is the heading that is repeated where its room goes on in another column. */
interface Block {readonly high:number;readonly draw:(x:number,y:number)=>string;readonly room?:string;readonly heads?:boolean}
interface Column {readonly page:number;readonly w:number;readonly x:number;readonly top:number;readonly bottom:number}

function headingBlock(text:string,w:number):Block{
  const shown=lines(text,2.8,w,2,true);
  return {high:3+shown.length*3.6,heads:true,draw:(x,y)=>shown.map((line,i)=>words(x,y+5+i*3.6,line,2.8,{bold:true})).join('')};
}
function entryBlock({plate,number}:Numbered,dark:boolean,radius:number,title:string,what:string,off:boolean,room:string,w:number):Block{
  const start=2*radius+1.6,high=plain(plate.height),free=w-start-wide(high,2.5)-2.5,titles=lines(title,2.5,free,4),used=wide(titles.at(-1) as string,2.5)+1.8;
  const [first='',...rest]=flow(what,SMALL,free-used,free),low=(titles.length-1)*3.5;
  const more=off?flow('Not on free wall any more. Choose a new place with the electrician.',SMALL,free,free):[];
  const all=[...rest,...more];
  return {high:Math.max(2*radius+.7,(titles.length+all.length)*3.5+1.3),room,draw:(x,y)=>{
    const base=y+radius+.35+.85,at={x:x+radius,y:y+radius+.35};
    return `<g data-entry="${number}">${circle(at,radius,dark,number)}${titles.map((line,i)=>words(x+start,base+i*3.5,line,2.5)).join('')}${first?words(x+start+used,base+low,first,SMALL,{fill:MUTED}):''}${
      all.map((line,i)=>words(x+start,base+low+(i+1)*3.5,line,SMALL,i<rest.length?{fill:MUTED}:{bold:true})).join('')}${words(x+w,base,high,2.5,{anchor:'end'})}</g>`;
  }};
}
function sumBlock(plan:Plan,w:number):Block{
  const uses=(plan.plates??[]).flatMap(({modules})=>modules),counts=SUMS.map(([kind,one,many])=>[uses.filter(use=>use.kind===kind).length,one,many] as const).filter(([count])=>count);
  const sums=flow(counts.map(([count,one,many])=>`${count}\u00a0${(count===1?one:many).replaceAll(' ','\u00a0')}`).join(', '),2.5,w,w);
  const own=counts.some(([,one])=>one==='socket'||one==='power socket')?flow('Every socket has its own switch beside it, which is not counted here.',SMALL,w,w):[];
  return {high:7+sums.length*3.6+own.length*3.3,draw:(x,y)=>`<g data-sums=""><path d="M${n(x)} ${n(y+2.5)}h${n(w)}" stroke="${MUTED}" stroke-width=".15"/>${sums.map((line,i)=>words(x,y+6.6+i*3.6,line,2.5,{bold:true})).join('')}${own.map((line,i)=>words(x,y+6.6+sums.length*3.6+i*3.3,line,SMALL,{fill:MUTED})).join('')}</g>`};
}
/** Puts the blocks into the columns, one after another. A heading never stands alone at the end of a column. */
function fill(blocksFor:(w:number)=>readonly Block[],columns:(i:number)=>Column){
  const drawn:string[][]=[];
  let i=0,column=columns(0),y=column.top,blocks=blocksFor(column.w);
  const put=(block:Block)=>{const page=drawn[column.page]??[];drawn[column.page]=page;page.push(block.draw(column.x,y));y+=block.high;};
  for(let at=0;at<blocks.length;at++){
    let block=blocks[at] as Block;
    const needs=block.heads?block.high+(blocks[at+1]?.high??0):block.high;
    if(y+needs>column.bottom&&(y>column.top||column.bottom-column.top<columns(i+1).bottom-columns(i+1).top)){
      column=columns(++i);y=column.top;
      // Pages without the drawing have columns of another width, where lines break elsewhere.
      blocks=blocksFor(column.w);block=blocks[at] as Block;
      if(block.room)put(headingBlock(`${block.room}, continued`,column.w));
    }
    put(block);
  }
  return drawn;
}

// The drawing ---------------------------------------------------------------------------------------

/** The marks, the letters of the lamps and the names of the rooms, placed so that none covers another. */
function marked(plan:Plan,view:View,all:readonly Numbered[],letters:ReadonlyMap<string,string>,names:readonly string[],radius:number,zone:Area,at:(p:Point)=>Point,isDark:(one:Numbered)=>boolean){
  const area=([x,y,w,h]:readonly [number,number,number,number]):Area=>{const a=at({x,y}),b=at({x:x+w,y:y+h});return [a.x,a.y,b.x,b.y];};
  const walls=[...[...view.solids.values()].flat(),...plan.openings.filter(({kind})=>kind==='window').flatMap(({id})=>{const cut=view.cuts.get(id);return cut?[cut]:[];})].map(area);
  const outlines=view.faces.map(({outline})=>outline.map(at)),items=plan.items.filter(strong).map(item=>({item,box:area(furnitureBounds(item))}));
  const shown=items.filter(({item})=>letters.has(item.id));
  // A wide lamp is still known when a mark covers a part of it, but not when its middle is gone.
  const keep=items.map(({item,box})=>{const lamp=letters.has(item.id),w=box[2]-box[0],h=box[3]-box[1];return {box:lamp?around({x:(box[0]+box[2])/2,y:(box[1]+box[3])/2},Math.min(w,7),Math.min(h,7)):box,cost:lamp?7:1.5};});
  const seats=all.map(({spot,face}):Seat=>({...at(spot),nx:spot.nx,ny:spot.ny,radius,room:face&&outlines[view.faces.indexOf(face)]}));
  const places=placeMarks(seats,{zone,walls,keep}),taken=places.map(place=>around(place,2*radius+.3));
  const leaders:(readonly [Point,Point])[]=seats.map((seat,i)=>[seat,places[i] as Point]);
  const marks=all.map((one,i)=>{
    const seat=seats[i] as Seat,place=places[i] as Point,long=Math.hypot(place.x-seat.x,place.y-seat.y),end={x:place.x-(place.x-seat.x)*radius/long,y:place.y-(place.y-seat.y)*radius/long};
    const foot=around({x:seat.x+seat.nx*.35,y:seat.y+seat.ny*.35},seat.nx?.7:1.8,seat.nx?1.8:.7);
    return `<g data-mark="${one.number}"><rect x="${n(foot[0])}" y="${n(foot[1])}" width="${n(foot[2]-foot[0])}" height="${n(foot[3]-foot[1])}" fill="${INK}"/><path d="M${n(seat.x)} ${n(seat.y)}L${n(end.x)} ${n(end.y)}" stroke="${INK}" stroke-width=".2"/>${circle(place,radius,isDark(one),one.number)}</g>`;
  }).join('');
  const pointers:string[]=[],tags=shown.map(({item,box})=>{
    const text=letters.get(item.id) as string,w=Math.max(TAG,wide(text,SMALL,true)+1.2),middle={x:(box[0]+box[2])/2,y:(box[1]+box[3])/2};
    const own=outlines.find(outline=>boxInRoom(outline,around(middle,.1)));
    const place=placeBeside(box,w,TAG,zone,(tag,to)=>{
      if(taken.some(one=>meets(one,tag)))return 1000;
      const across=walls.some(wall=>meets(wall,tag))?20:own&&!boxInRoom(own,tag)?10:0;
      return across+leaders.reduce((sum,[a,b])=>sum+(lineMeets(a,b,tag)?5:0),0)+items.reduce((sum,other)=>sum+(other.item!==item&&meets(other.box,tag)?letters.has(other.item.id)?4:1:0),0)+(walls.some(wall=>lineMeets(middle,to,wall))?6:0)+taken.reduce((sum,one)=>sum+(lineMeets(middle,to,one)?3:0),0);
    })??middle;
    const tag=around(place,w,TAG),edge={x:Math.max(tag[0],Math.min(tag[2],middle.x)),y:Math.max(tag[1],Math.min(tag[3],middle.y))};
    taken.push(tag);
    if(Math.max(box[0]-edge.x,edge.x-box[2],box[1]-edge.y,edge.y-box[3])>1){
      leaders.push([middle,edge]);
      pointers.push(`<path d="M${n(middle.x)} ${n(middle.y)}L${n(edge.x)} ${n(edge.y)}" stroke="${INK}" stroke-width=".2"/>`);
    }
    return `<g data-tag="${text}">${tagArt(place,w,text)}</g>`;
  }).join('');
  const labels=view.faces.map((face,i)=>{
    const outline=outlines[i] as Point[],name=names[i] as string,{minX,maxX,minY,maxY}=bounds(outline),wanted=face.room?at(face.room.anchor):labelPoint(outline);
    const upwards=(rows:readonly string[],size:number,turn:boolean)=>{
      const long=Math.max(...rows.map(row=>wide(row,size,true)))+.6,deep=rows.length*(size+.7)+.3,[w,h]=turn?[deep,long]:[long,deep];
      let least=Infinity,found:Point|undefined;
      for(let x=minX+w/2+.3;x<=maxX-w/2-.2;x+=1)for(let y=minY+h/2+.3;y<=maxY-h/2-.2;y+=1){
        const box=around({x,y},w,h),far=Math.hypot(x-wanted.x,y-wanted.y);
        if(far*.5>=least||taken.some(one=>meets(one,box))||!boxInRoom(outline,box))continue;
        const cost=far*.5+leaders.reduce((sum,[a,b])=>sum+(lineMeets(a,b,box)?6:0),0)+items.reduce((sum,other)=>sum+(meets(other.box,box)?letters.has(other.item.id)?4:1:0),0);
        if(cost<least){least=cost;found={x,y};}
      }
      if(!found)return;
      const {x,y}=found;
      taken.push(around(found,w,h));
      return rows.map((row,j)=>{const shift=(j-(rows.length-1)/2)*(size+.7)+size*.35;return words(turn?x+shift:x,turn?y:y+shift,row,size,{anchor:'middle',bold:true,halo:true,turn});}).join('');
    };
    // A name that does not fit is broken, turned, and then shortened. Where no part of it fits, its numbers lead to it in the list.
    const w=maxX-minX-1.2,h=maxY-minY-1.2,broken=halves(name);
    const tries:(readonly [readonly string[],number,boolean])[]=[[[name],2.9,false],[[name],SMALL,false],...broken?[[broken,SMALL,false] as const]:[],[[name],SMALL,true],...broken?[[broken,SMALL,true] as const]:[],
      ...[1,.75,.5].flatMap(share=>[[[short(name,SMALL,w*share,true)],SMALL,false] as const,[[short(name,SMALL,h*share,true)],SMALL,true] as const])];
    for(const [rows,size,turn] of tries){
      if(rows.some(row=>[...row].length<4&&row!==name))continue;
      const drawn=upwards(rows,size,turn);
      if(drawn)return drawn;
    }
    return '';
  }).join('');
  // Lines come first, so that none is drawn over a letter or number.
  return `${labels}${pointers.join('')}${tags}${marks}`;
}
/** A name on two lines that are about as long as each other. */
function halves(name:string){
  const parts=name.trim().split(/\s+/),all=parts.slice(1).map((_,i)=>[parts.slice(0,i+1).join(' '),parts.slice(i+1).join(' ')] as const);
  return all.sort((a,b)=>Math.max(...a.map(row=>row.length))-Math.max(...b.map(row=>row.length)))[0];
}
const tagArt=({x,y}:Point,w:number,text:string)=>`<rect x="${n(x-w/2)}" y="${n(y-TAG/2)}" width="${n(w)}" height="${TAG}" rx=".5" fill="#fff" stroke="${INK}" stroke-width=".2"/>${words(x,y+SMALL*.35,text,SMALL,{anchor:'middle',bold:true})}`;

/** What the marks mean, in one line. */
function legend(x:number,y:number,radius:number,tags:boolean){
  let at=x;
  const put=(sign:(middle:Point)=>string,wideOf:number,text:string)=>{const made=`${sign({x:at+wideOf/2,y})}${words(at+wideOf+1.2,y+.85,text,2.4)}`;at+=wideOf+1.2+wide(text,2.4)+5;return made;};
  const dot=(dark:boolean)=>({x:u,y:v}:Point)=>`<circle cx="${n(u)}" cy="${n(v)}" r="${n(radius)}" fill="${dark?INK:'#fff'}" stroke="${INK}" stroke-width=".25"/>`;
  return `${put(dot(true),2*radius,'With switches')}${put(dot(false),2*radius,'Only sockets and other points')}${tags?put(middle=>tagArt(middle,TAG,'A'),TAG,'What a switch turns on'):''}`;
}

// The pages -----------------------------------------------------------------------------------------

export function wiring(plan:Plan,view:View,{paper,furniture,name,date,upright:wanted}:WiringOptions):Wiring|undefined{
  if(!plan.plates?.length||!plan.walls.length||!view.solids.size)return;
  const all=numberedPlates(plan,view),letters=lettersOf(plan,all),{name:paperName,long,short:narrow}=PAPERS[paper];
  const radius=Math.max(2.1,wide(String(all.length),NUMBER,true)/2+.45),{home:outer,out}=reach(plan,view,true),pad=2*radius+1.5;
  const across=outer.right-outer.left,down=outer.bottom-outer.top;
  const fitted=([scale,scaleName]:readonly [number,string],upright:boolean)=>{
    const [width,height]=upright?[narrow,long]:[long,narrow],room=upright?{w:width-2*MARGIN,h:height-2*MARGIN-LEGEND-BAR-BELOW}:{w:width-2*MARGIN-ASIDE-GAP,h:height-2*MARGIN-LEGEND-BAR};
    // Marks that find no place in a small room stand around the home.
    const left=Math.max(pad,out.left/scale+1),right=Math.max(pad,out.right/scale+1),top=Math.max(pad,out.top/scale+1),bottom=Math.max(pad,out.bottom/scale+1);
    const w=across/scale+left+right,h=down/scale+top+bottom;
    return w<=room.w&&h<=room.h?{scale,scaleName,upright,width,height,w,h,left,top}:undefined;
  };
  let page:ReturnType<typeof fitted>;
  for(const scale of scales()){page=wanted===undefined?fitted(scale,false)??fitted(scale,true):fitted(scale,wanted);if(page)break;}
  if(!page)return;
  const {scale,scaleName,upright,width,height,w,h,left,top}=page,full=width-2*MARGIN,foot=height-MARGIN;

  // What the drawing leaves over belongs to the list. The legend needs some width too.
  const most=full-GAP-Math.max(w,112),count=upright?Math.max(1,Math.floor((full+GAP)/(COLUMN+GAP))):Math.max(1,Math.floor((most-5+GAP)/(COLUMN+GAP)));
  const aside=upright?0:Math.max(ASIDE,Math.min(most,count*WIDEST+(count-1)*GAP+5)),column=upright?(full-(count-1)*GAP)/count:(aside-5-(count-1)*GAP)/count;
  const zone:Area=upright?[MARGIN,MARGIN+LEGEND,width-MARGIN,MARGIN+LEGEND+h]:[MARGIN,MARGIN+LEGEND,width-MARGIN-aside-GAP,foot-BAR];
  const from={x:(zone[0]+zone[2])/2-w/2+left,y:(zone[1]+zone[3])/2-h/2+top},origin={x:from.x-outer.left/scale,y:from.y-outer.top/scale};
  const at=({x,y}:Point)=>({x:origin.x+x/scale,y:origin.y+y/scale});
  let unnamed=0;
  const names=view.faces.map(({room})=>room?.name??`Space ${++unnamed}`);
  const isDark=({plate}:Numbered)=>plate.modules.some(({kind})=>kind==='switch'||kind==='fan');

  // The heading of the first page is a part of the list, at the top of its first column.
  const title=lines(name,5,column,2,true),heights=flow(`Heights in ${inFeet()?'feet and inches':'millimetres'} from the finished floor to the middle of the plate.`,SMALL,column,column);
  const heading:Block={high:title.length*6+7+heights.length*3.3,draw:(x,y)=>`${title.map((line,i)=>words(x,y+5+i*6,line,5,{bold:true})).join('')}${words(x,y+5+(title.length-1)*6+5.2,TITLE,3,{bold:true})}${words(x+column,y+5+(title.length-1)*6+5.2,date,2.5,{fill:MUTED,anchor:'end'})}${heights.map((line,i)=>words(x,y+5+(title.length-1)*6+10+i*3.3,line,SMALL,{fill:MUTED})).join('')}`};
  const listIn=(w2:number)=>[...view.faces,undefined].flatMap(face=>{
    const entries=all.filter(one=>one.face===face);
    if(!entries.length)return [];
    const room=face?names[view.faces.indexOf(face)] as string:'Not in a room';
    return [headingBlock(room,w2),...entries.map(one=>entryBlock(one,isDark(one),radius,about(plan,view,one.plate).title,wired(plan,one.plate.modules,letters),!!face&&!plateFits(plan,view,one.plate),room,w2))];
  });
  // The heading only ever stands in the first column, so it has just the width of that one.
  const blocksFor=(w2:number)=>[heading,...listIn(w2),sumBlock(plan,w2)];
  const line=upright?zone[3]+BAR:0,start=upright?line+2:MARGIN,side=upright?MARGIN:width-MARGIN-aside+5;
  const later=Math.floor((full+GAP)/(COLUMN+GAP)),each=(full-(later-1)*GAP)/later,head=MARGIN+7;
  const drawn=fill(blocksFor,i=>i<count?{page:0,w:column,x:side+i*(column+GAP),top:start,bottom:foot-2}:{page:1+Math.floor((i-count)/later),w:each,x:MARGIN+(i-count)%later*(each+GAP),top:head,bottom:foot-2});

  const bar=scaleBar(MARGIN,zone[3]+6.5,scale,55),told=`Print at 100 % for this scale. The bar is then ${inFeet()?feetAndInches(bar.long):`${bar.long.toFixed(1)} mm`} long.`;
  const footer=(i:number)=>`${words(MARGIN,height-MARGIN/2+.5,NOTE,2.5,{bold:true})}${drawn.length>1?words(width-MARGIN,height-MARGIN/2+.5,`${TITLE}, page ${i+1} of ${drawn.length}`,SMALL,{anchor:'end',fill:MUTED}):''}`;
  const first=`${inPlace(home(plan,view,furniture,scale,strong),origin.x,origin.y,scale)}${marked(plan,view,all,letters,names,radius,zone,at,isDark)}${legend(MARGIN,MARGIN+2.4,radius,letters.size>0)}
    ${words(MARGIN,zone[3]+4,`Scale ${scaleName} on ${paperName}`,2.6,{bold:true})}${bar.svg}${lines(told,SMALL,zone[2]-MARGIN-bar.long-6,2).map((text,i)=>words(MARGIN+bar.long+6,zone[3]+8+i*3.2,text,SMALL,{fill:MUTED})).join('')}
    <path d="${upright?`M${MARGIN} ${n(line)}h${n(full)}`:`M${n(side-5)} ${MARGIN}V${n(foot)}`}" stroke="${INK}" stroke-width=".25"/>`;
  const pages=drawn.map((parts,i):Page=>({width,height,svg:asPage(width,height,`${name}, ${TITLE.toLowerCase()}${drawn.length>1?`, page ${i+1} of ${drawn.length}`:''}`,
    `${i?`${words(MARGIN,MARGIN+3.5,short(`${name} · ${TITLE}, continued`,3.4,full,true),3.4,{bold:true})}<path d="M${MARGIN} ${MARGIN+6}h${n(full)}" stroke="${INK}" stroke-width=".25"/>`:first}${parts.join('')}${footer(i)}`)}));
  return {pages,scale,scaleName};
}
