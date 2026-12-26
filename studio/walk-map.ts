import type {analyze} from '../packages/plan/engine.ts';
import {axis} from '../packages/plan/geometry.ts';
import {doorGeometry} from '../packages/plan/door.ts';
import {furnitureKind,furnitureLayer,isEarlierCounter,liesFlat} from '../packages/plan/furniture.ts';
import {roomId} from '../packages/plan/walk.ts';
import type {Box,Item,Plan,Point} from '../packages/plan/model.ts';
import {earlierCounterSymbol,furnitureSymbol} from './furnishings.ts';
import {PAPER,SOFT} from './furnishings/art.ts';
import {dressSymbol} from './furnishings/dressing.ts';
import {escapeText} from './plan/drawing.ts';

type View=ReturnType<typeof analyze>;
/** The part of the plan that the picture shows, in millimetres. */
export interface Frame {readonly left:number;readonly top:number;readonly width:number;readonly height:number}

/** The home with its walls and nothing around it. */
export function frameOf(view:View):Frame|undefined{
  const boxes=[...view.solids.values()].flat();
  if(!boxes.length)return;
  const left=Math.min(...boxes.map(([x])=>x)),top=Math.min(...boxes.map(([,y])=>y));
  return {left,top,width:Math.max(...boxes.map(([x,,w])=>x+w))-left,height:Math.max(...boxes.map(([,y,,h])=>y+h))-top};
}
const within=(share:number)=>Math.max(0,Math.min(1,share));
/**
 * Moves a layer of the same size as the picture, so that its upper left corner lies where someone stands. Shares of that
 * size need no measuring, also not after the window changed. Someone outside the home shows at the edge.
 */
export function markerAt({left,top,width,height}:Frame,{x,y}:Point,yaw:number){
  const share=(value:number)=>`${(within(value)*100).toFixed(3)}%`;
  return `translate(${share((x-left)/width)},${share((y-top)/height)}) rotate(${yaw.toFixed(4)}rad)`;
}
/** The spot of the plan at a share of the picture's width and height. */
export const pointAt=({left,top,width,height}:Frame,across:number,down:number):Point=>({x:left+across*width,y:top+down*height});

const box=([x,y,w,h]:Box)=>`M${x} ${y}h${w}v${h}h${-w}z`;
/** Hairlines, and the paper below a finish that covers it. At this size nobody sees them, and they are more than a third of all symbols. */
const UNSEEN=new RegExp(`<g stroke="${SOFT}"[^>]*>(?:(?!</?g).)*</g>|<g fill="${PAPER}">(?:(?!</?g).)*</g>(?=<g class="finish")`,'gs');
function furniture(item:Item){
  const [x,y,w,h]=item.footprint,art=isEarlierCounter(item)?earlierCounterSymbol(w,h):furnitureSymbol(furnitureKind(item),w,h,item.id);
  return `<g class="item" transform="translate(${x+w/2} ${y+h/2}) rotate(${item.rotation??0}) translate(${-w/2} ${-h/2})">${dressSymbol(item,art.replace(UNSEEN,''))||`<path d="${box([0,0,w,h])}"/>`}</g>`;
}
/** The plan as Plan draws it, without names, measurements and whatever else a small picture has no room for. */
export function mapMarkup(plan:Plan,view:View){
  const floors=view.faces.map((face,i)=>`<polygon data-room="${escapeText(roomId(face,i))}" points="${face.outline.map(p=>`${p.x},${p.y}`).join(' ')}"/>`);
  const items=plan.items.toSorted((a,b)=>Number(liesFlat(b))-Number(liesFlat(a))||furnitureLayer(a)-furnitureLayer(b)).map(furniture);
  const gaps:string[]=[],windows:string[]=[],leaves:string[]=[],hosts=new Map(plan.walls.map(wall=>[wall.id,axis(wall).horizontal]));
  for(const opening of plan.openings){
    const cut=view.cuts.get(opening.id);
    if(!cut)continue;
    (opening.kind==='window'?windows:gaps).push(box(cut));
    if(opening.kind==='door'){const {pivot,tip}=doorGeometry(opening,cut,hosts.get(opening.host)===true);leaves.push(`M${pivot.x} ${pivot.y}L${tip.x} ${tip.y}`);}
  }
  return `<g class="floors">${floors.join('')}<path d="${gaps.join('')}"/></g>${items.join('')}<path class="leaves" d="${leaves.join('')}"/><path class="windows" d="${windows.join('')}"/><path class="walls" d="${[...view.solids.values()].flat().map(box).join('')}"/>`;
}

const KEPT='plan-studio-small-plan';
/** The browser can forbid storage, and then the choice lasts as long as the page. */
const kept={get:()=>{try{return localStorage.getItem(KEPT);}catch{return null;}},set:(value:string)=>{try{localStorage.setItem(KEPT,value);}catch{}}};
const icon=(d:string)=>`<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const HIDE=icon('M7 7l10 10M17 7L7 17'),SHOW=icon('M4 4h16v16H4zM4 11h8V4M12 20v-5');

/**
 * The small plan that lies over the picture during a walk. It shows where someone stands and looks, and `go` is told of a
 * click on it. The list of rooms does the same for the keyboard, so the picture is no Tab stop.
 */
export function mountWalkMap(panel:HTMLElement,bar:HTMLElement,go:(to:Point)=>void){
  panel.innerHTML=`<div class="head"><strong class="place"></strong><small class="how"><span class="mouse">Click to go there</span><span class="touch">Tap to go there</span></small><button type="button" class="toggle"></button></div>
    <div class="map"><svg role="img" aria-label="Plan of the home with the place where you stand. To go to a room, choose it from the list of rooms."></svg><div class="sight" aria-hidden="true"><svg class="marker"><path d="M0 0L66 -38A76 76 0 0 1 66 38Z"/></svg></div><svg class="marker" aria-hidden="true"><circle r="6"/></svg></div>`;
  const [name,button,map,picture]=['.place','.toggle','.map','.map svg'].map(part=>panel.querySelector(part)) as [HTMLElement,HTMLButtonElement,HTMLElement,SVGSVGElement];
  const markers=panel.querySelectorAll<SVGElement>('.marker');
  const low=matchMedia('(max-height:500px)');
  let plan:Plan|undefined,view:View|undefined,drawn:Plan|undefined,frame:Frame|undefined,names:ReadonlyMap<string,string>=new Map(),here='';
  let at:Point={x:0,y:0},yaw=0,choice=kept.get();
  const mark=()=>{if(!frame)return;const transform=markerAt(frame,at,yaw);for(const marker of markers)marker.style.transform=transform;};
  const label=()=>{
    name.textContent=names.get(here)??'';
    for(const floor of picture.querySelectorAll<SVGElement>('[data-room]'))floor.classList.toggle('here',floor.dataset.room===here);
  };
  /** A hidden picture waits until someone wants to see it. */
  const show=()=>{
    // A low window has no room to spare, so there it opens only when asked for.
    const open=choice?choice==='shown':!low.matches;
    panel.classList.toggle('closed',!open);
    button.innerHTML=open?HIDE:SHOW;button.setAttribute('aria-label',open?'Hide the small plan':'Show the small plan');
    if(!open||!plan||!view||drawn===plan)return;
    drawn=plan;frame=frameOf(view);
    if(!frame)return;
    const {left,top,width,height}=frame;
    panel.style.setProperty('--shape',String(width/height));
    picture.setAttribute('viewBox',`${left} ${top} ${width} ${height}`);picture.innerHTML=mapMarkup(plan,view);
    label();mark();
  };
  button.onclick=()=>{choice=panel.classList.contains('closed')?'shown':'hidden';kept.set(choice);show();};
  low.addEventListener('change',show);
  map.onclick=({clientX,clientY})=>{
    const {left,top,width,height}=map.getBoundingClientRect();
    if(frame)go(pointAt(frame,(clientX-left)/width,(clientY-top)/height));
  };
  // In a narrow window the card lies below the bar, whose height depends on what it says.
  new ResizeObserver(([entry])=>{panel.style.setProperty('--bar',`${entry?.borderBoxSize[0]?.blockSize??0}px`);}).observe(bar);
  show();
  return {
    /** Another plan, or the same one again. Rooms have their names by ID, and `""` is outside. When a walk `starts`, its first picture comes before the card, which would hold it up. */
    draw(next:Plan,seen:View,called:ReadonlyMap<string,string>,starts:boolean){
      plan=next;view=seen;names=called;label();
      if(!starts){show();return;}
      panel.classList.add('waiting');
      requestAnimationFrame(()=>setTimeout(()=>{show();panel.classList.remove('waiting');}));
    },
    room(id:string){here=id;label();},
    /** Follows every step, so it only moves the marker. */
    stands(to:Point,way:number){at=to;yaw=way;mark();},
  };
}
