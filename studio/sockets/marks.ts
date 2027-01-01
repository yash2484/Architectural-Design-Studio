import {furnitureBounds} from '../../packages/plan/furniture.ts';
import type {Plan,Plate} from '../../packages/plan/model.ts';
import {plateFace,plateSpot,type PlateProblem} from '../../packages/plan/plates.ts';
import {length} from '../units.ts';
import {escapeText,type View} from '../plan/drawing.ts';
import {plateKind} from '../plan/names.ts';
import {SIGNS} from './plate.ts';
import {about,type Sign} from './words.ts';

/** Its badge has the size of 24 pixels, whatever the plan is zoomed to, and stands this many pixels in front of the wall. */
const OUT=17;

/** The mark of a plate on its wall. The bar is as wide as the plate, and the badge says what it is. */
function mark(plan:Plan,plate:Plate,sign:Sign,state:string,title:string){
  const {x,y,nx,ny,horizontal}=plateSpot(plan,plate),half=plateFace(plate).width/2,dx=nx*OUT,dy=ny*OUT;
  return `<g class="mark ${plateKind(plate)==='board'?'board':'other'}${state}" data-id="${escapeText(plate.id)}"><title>${escapeText(title)}</title><path class="bar" d="${horizontal?`M${x-half} ${y}h${2*half}`:`M${x} ${y-half}v${2*half}`}"/>
    <g transform="translate(${x} ${y})"><g class="badge"><circle class="near" cx="${dx}" cy="${dy}" r="17"/><circle class="disc" cx="${dx}" cy="${dy}" r="12"/><g class="sign" transform="translate(${dx-8} ${dy-8}) scale(.6667)">${SIGNS[sign]}</g>${state.includes('wrong')?`<g transform="translate(${dx+9.5} ${dy-9.5})"><circle class="alarm" r="6.5"/><path class="alarm" d="M0 -3.2v3.6M0 3v.01"/></g>`:''}</g></g></g>`;
}

/** Lines from a plate to what its switches turn on. */
function wires(plan:Plan,plate:Plate){
  const {x,y}=plateSpot(plan,plate),runs=new Set(plate.modules.flatMap(({runs=[]})=>runs));
  return plan.items.filter(({id})=>runs.has(id)).map(item=>{
    const [left,top,w,h]=furnitureBounds(item),to={x:left+w/2,y:top+h/2},bow={x:(x+to.x)/2-(to.y-y)*.18,y:(y+to.y)/2+(to.x-x)*.18},line=`M${x} ${y}Q${bow.x} ${bow.y} ${to.x} ${to.y}`;
    return `<g class="wire"><path class="under" d="${line}"/><path d="${line}"/><g transform="translate(${to.x} ${to.y})"><circle class="badge" r="15"/></g></g>`;
  });
}

/** Everything that the plan shows about switches and sockets, with the selected one on top. */
export function marks(plan:Plan,view:View,selected:string,problems:readonly PlateProblem[]):string[]{
  const wrong=new Set(problems.flatMap(problem=>problem.kind==='unfed'?[]:[problem.plate.id])),all=(plan.plates??[]).toSorted((a,b)=>Number(a.id===selected)-Number(b.id===selected)),own=all.at(-1);
  return [...own?.id===selected?wires(plan,own as Plate):[],...all.map(plate=>{
    const {title,sign}=about(plan,view,plate);
    return mark(plan,plate,sign,`${plate.id===selected?' here':''}${wrong.has(plate.id)?' wrong':''}`,`${title}, ${length(plate.height)} high`);
  })];
}
/** Where a plate would go with the next click. */
export const comingMark=(plan:Plan,plate:Plate,sign:Sign)=>mark(plan,plate,sign,' coming','').replace(/ data-id="[^"]*"/,'');
