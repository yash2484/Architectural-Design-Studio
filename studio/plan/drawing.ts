import type {analyze} from '../../packages/plan/engine.ts';
import {axis,bounds,contains} from '../../packages/plan/geometry.ts';
import {doorGeometry,handing,intersectsSwing} from '../../packages/plan/door.ts';
import {blocksDoors,furnitureBounds,furnitureClashes,furnitureHitsWall,furnitureKind,furnitureLayer,furnitureObstacleBoxes,hangsFromCeiling,isEarlierCounter,liesFlat} from '../../packages/plan/furniture.ts';
import {earlierCounterSymbol,furnitureSymbol} from '../furnishings.ts';
import {dressSymbol} from '../furnishings/dressing.ts';
import {floorParts} from './floors.ts';
import {openingName,overlapWarnings,type Warning} from './names.ts';
import type {Box,Item,Plan,Point,Wall} from '../../packages/plan/model.ts';
import {area,change,inFeet,length as shown} from '../units.ts';

export type View=ReturnType<typeof analyze>;
export const escapeText=(value:string)=>value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
const points=(ps:readonly Point[])=>ps.map(p=>`${p.x},${p.y}`).join(' ');
const rect=([x,y,w,h]:Box)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}"/>`;
const intersects=([x,y,w,h]:Box,[u,v,a,b]:Box)=>x<u+a&&x+w>u&&y<v+b&&y+h>v;

export function extent(walls:readonly Wall[]) {
  if(!walls.length)return {left:0,top:0,width:11200,height:7600};
  const xs=walls.flatMap(w=>[w.start.x,w.end.x]),ys=walls.flatMap(w=>[w.start.y,w.end.y]);
  const left=Math.min(...xs),top=Math.min(...ys);
  return {left,top,width:Math.max(...xs)-left,height:Math.max(...ys)-top};
}

export function clearSize(face:View['faces'][number]){
  const {minX,maxX,minY,maxY}=bounds(face.outline);
  const width=maxX-minX,height=maxY-minY;
  if(width*height!==face.areaMm2)return;
  return {minX,minY,width,height};
}

/** What a ceiling light is caught by, at most. Beside that a click reaches the table under a chandelier. */
const CAUGHT_MM=540;
/** What anything is caught by, at least. A mirror is thinner than that. Once it is selected it is easier to hold. */
const LEAST_MM=90,HELD_MM=240;
/** What of an item a click meets: its footprint, or the middle of a wide light at the ceiling. */
function reach(item:Item,selected:boolean):Box{
  const [,,w,h]=item.footprint,share=hangsFromCeiling(item)?Math.min(1,CAUGHT_MM/Math.min(w,h)):1;
  const least=selected?HELD_MM:LEAST_MM,wide=Math.max(least,w*share),deep=Math.max(least,h*share);
  return [-wide/2,-deep/2,wide,deep];
}
interface Measure {field:string;length:number;vertical:boolean;along:number;sides:number[]}

// Lay out the selected dimensions in plan coordinates so zooming cannot move a badge.
function placeMeasure({field,length,vertical,along,sides}:Measure,occupied:Box[]){
  const half=Math.max(585,shown(length).length*59+65);
  const shifts=length>2*half?[0,-length/4,length/4]:[0];
  const candidates=shifts.flatMap(shift=>sides.map(across=>{
    const x=vertical?across:along+shift,y=vertical?along+shift:across;
    const dx=vertical?170:half,dy=vertical?half:170;
    const box:Box=[x-dx-35,y-dy-35,2*dx+70,2*dy+70];
    return {x,y,box};
  }));
  const position=candidates.find(c=>!occupied.some(b=>intersects(b,c.box)))??candidates[0];
  if(!position)return '';
  occupied.push(position.box);
  return `<g class="measure" data-field="${field}" transform="translate(${position.x} ${position.y}) rotate(${vertical?-90:0})">
    <rect x="${-half}" y="-170" width="${2*half}" height="340" rx="76"/><text y="65">${shown(length)}</text></g>`;
}

/** Centre of the box, or of the roomiest horizontal band when that centre lies outside the floor. */
export function labelPoint(outline:readonly Point[]):Point{
  const {minX,maxX,minY,maxY}=bounds(outline),centre={x:(minX+maxX)/2,y:(minY+maxY)/2};
  if(contains(outline,centre))return centre;
  const levels=[...new Set(outline.map(p=>p.y))].sort((a,b)=>a-b);
  let best=centre,most=0;
  for(const [i,top] of levels.slice(0,-1).entries()){
    const height=(levels[i+1]??top)-top,y=top+height/2,crossings:number[]=[];
    for(const [j,p] of outline.entries()){
      const q=outline[(j+1)%outline.length];
      if(q&&(p.y>y)!==(q.y>y))crossings.push(p.x);
    }
    crossings.sort((a,b)=>a-b);
    for(let j=0;j+1<crossings.length;j+=2){
      const left=crossings[j]??0,right=crossings[j+1]??0,room=(right-left)*height;
      if(room>most){most=room;best={x:(left+right)/2,y};}
    }
  }
  return best;
}

/** A preview keeps the objects it does not change, so each is worked out once. */
const ART=new WeakMap<Item,string>();
export function artOf(item:Item){
  const known=ART.get(item);
  if(known!==undefined)return known;
  const [,,w,h]=item.footprint;
  const art=dressSymbol(item,isEarlierCounter(item)?earlierCounterSymbol(w,h):furnitureSymbol(furnitureKind(item),w,h,item.id));
  ART.set(item,art);
  return art;
}

/** What the areas and warnings beside the plan tell, with the findings that the drawing shows too. */
function report(plan:Plan,view:View,base:View,selected:string){
  const obstacles=furnitureObstacleBoxes(plan,[...view.solids.values()].flat(),view.cuts),warnings:Warning[]=[];
  let unnamed=0;
  const spaces=view.faces.map(({room,areaMm2})=>{
    const old=room&&base.faces.find(f=>f.room?.id===room.id),diff=old?areaMm2-old.areaMm2:0;
    return {name:escapeText(room?.name??`Space ${++unnamed}`),old,diff,cls:diff>0?'gain':'loss',size:area(areaMm2)};
  });
  const rows=spaces.map(({name,diff,cls,size})=>`<div><span>${name}</span><b>${size}${diff?`<small class="${cls}">${change(diff)}</small>`:''}</b></div>`);
  rows.push(`<div><strong>Net area</strong><strong>${area(view.netAreaMm2)}</strong></div>`);
  /** What stops a door, by its ID. */
  const stopped=new Map<string,'wall'|'furniture'>(),inTheWay=plan.items.filter(blocksDoors).map(furnitureBounds);
  for(const o of plan.openings){
    const cut=view.cuts.get(o.id),host=plan.walls.find(w=>w.id===o.host);
    if(!cut||!host||o.kind!=='door')continue;
    const door=doorGeometry(o,cut,axis(host).horizontal);
    const obstruction=obstacles.some(b=>intersectsSwing(door,b))?'wall':inTheWay.some(b=>intersectsSwing(door,b))?'furniture':undefined;
    if(obstruction){
      stopped.set(o.id,obstruction);
      warnings.push({id:o.id,text:`${openingName(plan,o)} cannot open fully, because ${obstruction==='wall'?'a wall':'furniture'} is in the way`,advice:'Change its hinge or the side it opens to.'});
    }
    if(o.width<700)warnings.push({id:o.id,text:`${openingName(plan,o)} is narrow at ${shown(o.width)}`,advice:`From ${inFeet()?`2' 4"`:'700 mm'} it is easier to walk through.`});
  }
  const items=plan.items.toSorted((a,b)=>furnitureLayer(a)-furnitureLayer(b));
  const overlaps=items.flatMap(item=>{
    const wall=furnitureHitsWall(item,obstacles),others=furnitureClashes(plan,item);
    return wall||others.length?[{item,wall,others}]:[];
  });
  return {spaces,stopped,items,colliding:new Set(overlaps.map(({item})=>item)),
    rows:rows.join(''),warnings:[...overlapWarnings(plan,selected,overlaps),...warnings]};
}

/**
 * The plan as markup. `floors` and `lines` hold one element each, so that a change replaces only what it touches.
 * They are drawn when they are first read, because in 3D only the areas and warnings show.
 */
export function draw(plan:Plan,view:View,base:View,selected:string) {
  const found=report(plan,view,base,selected);
  let drawn:ReturnType<typeof markup>|undefined;
  const parts=()=>drawn??=markup(plan,view,base,selected,found);
  return {get floors(){return parts().floors;},get lines(){return parts().lines;},rows:found.rows,warnings:found.warnings};
}

function markup(plan:Plan,view:View,base:View,selected:string,{spaces,stopped,items,colliding}:ReturnType<typeof report>) {
  const {left,top,width,height}=extent(plan.walls);
  const floors:string[]=[],labels:string[]=[],measures:Measure[]=[];
  const occupied:Box[]=[];
  let topGap=350,leftGap=350;
  for(const [i,face] of view.faces.entries()) {
    const {room,outline}=face,{name,old,diff,cls,size:floorArea}=spaces[i] as (typeof spaces)[number];
    const x=(Math.min(...outline.map(p=>p.x))+Math.max(...outline.map(p=>p.x)))/2;
    const y=(Math.min(...outline.map(p=>p.y))+Math.max(...outline.map(p=>p.y)))/2;
    const anchor=room?.anchor??labelPoint(outline);
    if(room?.id===selected&&old&&!room.locked){
      const size=clearSize(face);
      if(size){
        measures.push({field:'clearWidth',length:size.width,vertical:false,along:x,sides:[size.minY+300,size.minY+size.height-300]});
        measures.push({field:'clearDepth',length:size.height,vertical:true,along:y,sides:[size.minX+300,size.minX+size.width-300]});
      }
    }
    floors.push(...floorParts(i,room,points(outline),room!==undefined&&room.id===selected));
    const labelHalf=Math.max(480,name.length*60);
    occupied.push([anchor.x-labelHalf,anchor.y-300,labelHalf*2,diff?740:540]);
    // In a small picture names grow to stay readable, but not beyond the room.
    const fits=((Math.max(...outline.map(p=>p.x))-Math.min(...outline.map(p=>p.x)))/Math.max(1,name.length*112)).toFixed(2);
    if(contains(outline,anchor))labels.push(`<g transform="translate(${anchor.x} ${anchor.y-100})"><g class="label" style="--fits:${fits}"><text>${name}</text><text class="size" y="225">${floorArea}</text>${diff?`<text class="${cls}" y="435">${change(diff)}</text>`:''}</g></g>`);
  }
  const lines:string[]=[],rugs:string[]=[];
  for(const wall of plan.walls){
    const id=escapeText(wall.id),r=axis(wall);
    const color=wall.id===selected?'#2056d9':'#282d30';
    lines.push(`<g data-id="${id}" fill="${color}">${view.solids.get(wall.id)?.map(rect).join('')??''}<polyline points="${points([wall.start,wall.end])}" stroke="transparent" fill="none" stroke-width="14" vector-effect="non-scaling-stroke"/></g>`);
    if(wall.id===selected&&!wall.locked){
      const middle=(r.min+r.max)/2;
      const near=r.at===(r.horizontal?top:left),far=r.at===(r.horizontal?top+height:left+width);
      const gap=wall.thickness/2+300;
      const sides=near?[r.at+gap]:far?[r.at-gap]:[r.at-gap,r.at+gap];
      measures.push({field:'length',length:r.max-r.min,vertical:!r.horizontal,along:middle,sides});
    }
  }
  for(const o of plan.openings){
    const cut=view.cuts.get(o.id),host=plan.walls.find(w=>w.id===o.host);
    if(!cut||!host)continue;
    const [x,y,w,h]=cut,vertical=!axis(host).horizontal;
    const size=o.width,t=host.thickness;
    const transform=vertical?`translate(${x+w} ${y}) rotate(90)`:`translate(${x} ${y})`;
    const active=o.id===selected;
    lines.push(`<g data-id="${escapeText(o.id)}" transform="${transform}" stroke="${active?'#2056d9':'#424b51'}" stroke-width="${active?36:14}">
      <rect width="${size}" height="${t}" fill="${active?'#c7dcff':'white'}" ${o.kind!=='window'&&!active?'stroke="none"':''}/>
      ${o.kind==='window'?`<path d="M0 ${t*.35}h${size} M0 ${t*.65}h${size}"/>`:''}
      <path stroke="transparent" stroke-width="14" vector-effect="non-scaling-stroke" d="M0 ${t/2}h${size}"/>
    </g>`);
    if(o.kind==='door'){
      const door=doorGeometry(o,cut,!vertical);
      const {pivot,tip,closed,clockwise}=door;
      occupied.push([Math.min(tip.x,closed.x),Math.min(tip.y,closed.y),size,size]);
      lines.push(`<g data-id="${escapeText(o.id)}" stroke="${stopped.has(o.id)?'#a22e18':active?'#2056d9':'#424b51'}" fill="none">
        <path stroke-width="34" d="M${pivot.x} ${pivot.y}L${tip.x} ${tip.y}"/>
        <path class="arc" stroke-width="${active?22:13}" d="M${tip.x} ${tip.y}A${size} ${size} 0 0 ${Number(clockwise)} ${closed.x} ${closed.y}"/>
        ${active?`<circle cx="${pivot.x}" cy="${pivot.y}" r="56" fill="white" stroke-width="28"/>`:''}</g>`);
    }
    if(active&&!o.locked){
      // Keep the full swing visible, including when an existing door is reversed.
      const before=o.kind==='door'&&handing(o,!vertical).swing==='positive';
      const offset=before?-290:t+290;
      const across=(vertical?x:y)+offset;
      const alternate=across+(offset<0?-1:1)*(size+t+400);
      if(vertical&&across<left)leftGap=left-across+300;
      if(!vertical&&across<top)topGap=top-across+300;
      measures.push({field:'width',length:size,vertical,along:vertical?y+h/2:x+w/2,sides:[across,alternate]});
    }
    if(active&&base.cuts.has(o.id)&&base.cuts.get(o.id)?.join()!==[x,y,w,h].join()) lines.push(`<g class="ghost">${rect(base.cuts.get(o.id) as Box)}</g>`);
  }
  if(view!==base)for(const [id,boxes] of base.solids){
    if(boxes.flat().join()!==view.solids.get(id)?.flat().join())lines.push(`<g class="ghost">${boxes.map(rect).join('')}</g>`);
  }
  // Rugs lie under walls and door swings too. What tucks under a table is drawn before it, and what hangs comes last.
  for(const item of items){
    const [x,y,w,h]=item.footprint,rotation=item.rotation??0,selectedItem=item.id===selected;
    const kind=furnitureKind(item),earlier=isEarlierCounter(item);
    const display=furnitureBounds(item),[dx,dy,displayW,displayH]=display;
    const collision=colliding.has(item);
    const round=kind==='coffee-table'||kind==='side-table'||kind==='round-rug'||kind==='bar-stool'||kind==='floor-lamp'||kind==='table-lamp'||kind==='ceiling-light'||kind==='pendant'||kind==='chandelier';
    const [hitX,hitY,hitW,hitH]=reach(item,selectedItem);
    const color=collision?'#a22e18':selectedItem?'#2056d9':'#59665e';
    if(selectedItem&&!item.locked){
       measures.push({field:'itemWidth',length:displayW,vertical:false,along:dx+displayW/2,sides:[dy-300,dy+displayH+300]});
       measures.push({field:'itemHeight',length:displayH,vertical:true,along:dy+displayH/2,sides:[dx+displayW+300,dx-300]});
    }
    const art=artOf(item);
    const transform=`translate(${x+w/2} ${y+h/2}) rotate(${rotation})`;
    const symbol=`<g class="furniture-art" transform="translate(${-w/2} ${-h/2})">${art}</g>`;
    // Earlier counters sit below the fixed sink and cooktop illustrations.
    if(earlier)floors.push(`<g transform="${transform}">${symbol}</g>`);
    (liesFlat(item)?rugs:lines).push(`<g class="furniture${selectedItem?' selected':''}${collision?' colliding':''}" data-id="${escapeText(item.id)}" data-furniture="${escapeText(item.id)}" transform="translate(${x+w/2} ${y+h/2}) rotate(${rotation})">
      <rect x="${hitX}" y="${hitY}" width="${hitW}" height="${hitH}" fill="transparent" stroke="none" pointer-events="all"/>
      ${earlier?'':symbol}
      <rect class="furniture-outline" x="${-w/2}" y="${-h/2}" width="${w}" height="${h}" rx="${round?w/2:40}" ry="${round?h/2:40}" fill="none" stroke="${art&&!selectedItem&&!collision?'none':color}" stroke-width="${collision||selectedItem?48:28}"/></g>`);
  }
  // An empty plan has nothing to measure.
  if(plan.walls.length&&width&&height)lines.push(`<g class="dimensions" transform="translate(${left} ${top})"><path d="M0 ${-topGap-100}v200m0 -100h${width}m0 -100v200 M${-leftGap-100} 0h200m-100 0v${height}m-100 0h200"/><text x="${width/2}" y="${-topGap-170}">${shown(width)} between wall centres</text><text transform="translate(${-leftGap-160} ${height/2}) rotate(-90)">${shown(height)}</text></g>`);
  const badges=measures.map(m=>placeMeasure(m,occupied)).filter(Boolean);
  return {floors,lines:[...rugs,...lines,`<g class="labels">${labels.join('')}</g>`,...badges]};
}

/** A frame around a door, window or passage that stands in the way, with the words beside it, so that it does not depend on colour. */
export function openingMark(plan:Plan,view:View,id:string){
  const o=plan.openings.find(other=>other.id===id),cut=view.cuts.get(id),host=plan.walls.find(w=>w.id===o?.host);
  if(!o||!cut||!host)return '';
  const [x,y,w,h]=cut,{horizontal,at}=axis(host),{left,top}=extent(plan.walls),pad=90;
  // The label lies on the side the door does not open to. Beyond the left and top walls it leaves room for the measurements.
  const side=o.kind==='door'&&handing(o,horizontal).swing==='negative'?1:-1,outer=side<0&&at===(horizontal?top:left),far=outer?820:400;
  const middle=horizontal?{x:x+w/2,y}:{x,y:y+h/2},edge=side>0?host.thickness+pad:-pad,away=side>0?host.thickness+far:-far;
  const point=(d:number)=>horizontal?`${middle.x} ${middle.y+d}`:`${middle.x+d} ${middle.y}`;
  // There the line would cross their numbers, so the label stands alone beside the frame.
  return `<g class="in-the-way"><rect x="${x-pad}" y="${y-pad}" width="${w+2*pad}" height="${h+2*pad}" rx="60"/>${outer?'':`<path d="M${point(edge)}L${point(away)}"/>`}
    <g transform="translate(${point(away)}) rotate(${horizontal?0:-90})"><rect class="pill" x="-560" y="-170" width="1120" height="340" rx="76"/><text y="65">In the way</text></g></g>`;
}
