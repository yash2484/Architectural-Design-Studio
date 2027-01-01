import type {Point} from '../../packages/plan/model.ts';
import type {Side} from '../../packages/compare/index.ts';
import {willowCompanions} from '../furnishings.ts';
import {draw,extent} from '../plan/drawing.ts';
import type {Places} from './places.ts';

/** What is marked in one plan for one row. */
export interface Mark extends Places {readonly row:number}
interface Camera {x:number;y:number;zoom:number}

const SVG='http://www.w3.org/2000/svg';
/** Between the smallest and the largest picture, as in the mockup that was approved. */
const LEAST=.5,MOST=5;
/** Room around a home that fills its pane, in millimetres. Under it is the zoom control. */
const AROUND=1300,UNDER=2300;
/** Numbers keep this size on the screen, in pixels, and do not lie on each other. */
const DOT=9,APART=21;
const path=(outline:readonly Point[])=>`M${outline.map(({x,y})=>`${x} ${y}`).join('L')}Z`;

/** The home that was saved before the full catalog has fixed pictures of its furniture, which are no items. */
export function isEarlierWillow({plan}:Pick<Side,'plan'>){
  const walls=new Set(plan.walls.map(({id})=>id));
  return !plan.furnished&&['north','east','south','west','hall-top','hall-bottom','partition','bath-wall'].every(id=>walls.has(id));
}

/** Two drawings at one scale that move together. `still` says whether the page is narrow, where they only show everything. */
export function mountTwins(panes:readonly [HTMLElement,HTMLElement],{still,zoomed}:{readonly still:()=>boolean;readonly zoomed:(percent:number)=>void}){
  const views=panes.map(pane=>{
    const svg=document.createElementNS(SVG,'svg');
    svg.classList.add('twin');svg.setAttribute('role','img');
    svg.innerHTML='<g class="drawn"></g><g class="marks"></g>';
    pane.append(svg);
    return {svg,drawn:svg.children[0] as SVGGElement,marks:svg.children[1] as SVGGElement,middle:{x:0,y:0}};
  }) as unknown as readonly [View2,View2];
  type View2={svg:SVGSVGElement;drawn:SVGGElement;marks:SVGGElement;middle:{x:number;y:number}};
  const camera:Camera={x:0,y:0,zoom:1};
  let wide=1,high=1,scale=1,shown=true;

  /** Puts the numbers at their places, and beside them where another one is already. */
  const number=({svg,marks}:View2)=>{
    const taken:Point[]=[];
    for(const dot of marks.querySelectorAll<SVGGElement>('.dot')){
      const x=Number(dot.dataset.x)/scale,y=Number(dot.dataset.y)/scale;
      const spots=[[0,0],[APART,0],[-APART,0],[0,APART],[0,-APART],[APART,APART],[-APART,APART],[APART,-APART],[-APART,-APART],[2*APART,0],[0,2*APART],[-2*APART,0],[0,-2*APART]] as const;
      const [dx,dy]=spots.find(([u,v])=>!taken.some(one=>Math.hypot(one.x-x-u,one.y-y-v)<APART-1))??[0,0];
      taken.push({x:x+dx,y:y+dy});
      dot.setAttribute('transform',`translate(${(x+dx)*scale} ${(y+dy)*scale}) scale(${scale})`);
    }
    svg.style.setProperty('--px',String(scale));
  };
  const aim=()=>{
    const {clientWidth:w,clientHeight:h}=views[0].svg;
    if(!w||!h||!shown)return;
    // One scale for both, so that the larger home also looks larger.
    scale=Math.max((wide+AROUND)/w,(high+UNDER)/h)/camera.zoom;
    const width=w*scale,height=h*scale,grow=Math.max(1,scale*11/196);
    for(const view of views){
      view.svg.setAttribute('viewBox',`${view.middle.x+camera.x-width/2} ${view.middle.y+camera.y-height/2} ${width} ${height}`);
      view.svg.style.setProperty('--grow',grow.toFixed(2));view.svg.classList.toggle('far',grow>1.35);
      number(view);
    }
    zoomed(Math.round(camera.zoom*100));
  };
  /** Keeps what is under the pointer there. `at` is from the middle of a pane, in pixels. */
  const zoom=(by:number,at:Point={x:0,y:0})=>{
    const next=Math.max(LEAST,Math.min(MOST,camera.zoom*by)),change=scale*(1-camera.zoom/next);
    camera.x+=at.x*change;camera.y+=at.y*change;camera.zoom=next;aim();
  };
  const fit=()=>{Object.assign(camera,{x:0,y:0,zoom:1});aim();};
  const slide=(x:number,y:number)=>{camera.x+=x*scale;camera.y+=y*scale;aim();};

  const held=new Map<number,Point>();
  const fromMiddle=(pane:HTMLElement,{x,y}:Point)=>{const box=pane.getBoundingClientRect();return {x:x-box.left-box.width/2,y:y-box.top-box.height/2};};
  for(const pane of panes){
    pane.addEventListener('pointerdown',e=>{
      if(!shown||still()||e.button>1)return;
      held.set(e.pointerId,{x:e.clientX,y:e.clientY});pane.setPointerCapture(e.pointerId);
    });
    pane.addEventListener('pointermove',e=>{
      const was=held.get(e.pointerId);
      if(!was)return;
      const now={x:e.clientX,y:e.clientY},other=[...held].find(([id])=>id!==e.pointerId)?.[1];
      held.set(e.pointerId,now);
      // Each of two fingers does half of the sliding.
      slide((was.x-now.x)/held.size,(was.y-now.y)/held.size);
      if(other){
        const before=Math.hypot(was.x-other.x,was.y-other.y),after=Math.hypot(now.x-other.x,now.y-other.y);
        if(before>10&&after>10)zoom(after/before,fromMiddle(pane,{x:(now.x+other.x)/2,y:(now.y+other.y)/2}));
      }
    });
    for(const end of ['pointerup','pointercancel','lostpointercapture'] as const)pane.addEventListener(end,e=>held.delete(e.pointerId));
    pane.addEventListener('wheel',e=>{
      if(!shown||still())return;
      e.preventDefault();zoom(e.deltaY<0?1.1:1/1.1,fromMiddle(pane,{x:e.clientX,y:e.clientY}));
    },{passive:false});
  }
  const observer=new ResizeObserver(aim);
  observer.observe(panes[0]);

  return {
    /** Draws both plans. `together` leaves them where they stand, so that what did not change is at the same place in both. */
    show(sides:readonly [Side,Side],names:readonly [string,string],together:boolean){
      const extents=sides.map(({plan})=>extent(plan.walls)) as [ReturnType<typeof extent>,ReturnType<typeof extent>];
      if(together){
        const left=Math.min(...extents.map(e=>e.left)),top=Math.min(...extents.map(e=>e.top)),right=Math.max(...extents.map(e=>e.left+e.width)),bottom=Math.max(...extents.map(e=>e.top+e.height));
        extents.fill({left,top,width:right-left,height:bottom-top});
      }
      wide=Math.max(...extents.map(e=>e.width));high=Math.max(...extents.map(e=>e.height));
      views.forEach((view,i)=>{
        const side=sides[i] as Side,{left,top,width,height}=extents[i] as ReturnType<typeof extent>,{floors,lines}=draw(side.plan,side.view,side.view,'');
        view.middle={x:left+width/2,y:top+height/2};
        view.drawn.innerHTML=floors.join('')+(isEarlierWillow(side)?willowCompanions():'')+lines.join('');
        view.svg.setAttribute('aria-label',`${names[i]}, plan`);
      });
      fit();
    },
    mark(marks:readonly [readonly Mark[],readonly Mark[]],chosen:number|undefined){
      views.forEach((view,i)=>{
        // The chosen one comes last, so that nothing covers it. Its number is placed first, and the corner of a room makes way for all others.
        const all=(marks[i] as readonly Mark[]).toSorted((a,b)=>Number(a.row===chosen)-Number(b.row===chosen)),first=all.toSorted((a,b)=>Number(b.row===chosen)-Number(a.row===chosen)||Number(!!a.rooms)-Number(!!b.rooms));
        const line=(row:number,kind:string,outline:readonly Point[])=>`<path class="${kind}${row===chosen?' on':''}" d="${path(outline)}"/>`;
        view.marks.innerHTML=all.map(({row,shapes,was,rooms})=>was.map(outline=>line(row,'was',outline)).join('')+shapes.map(outline=>line(row,`${i?'is':'was'}${rooms?' room':''}`,outline)).join('')).join('')
          +first.flatMap(({row,numbers})=>numbers.map(({x,y})=>`<g class="dot ${i?'is':'was'}" data-x="${x}" data-y="${y}"><circle r="${DOT}"/><text y="3.8">${row+1}</text></g>`)).join('');
        number(view);
      });
    },
    /** Brings these places into view if they are not, each in its own pane. */
    reveal(places:readonly [readonly Point[],readonly Point[]]){
      const points=places.flatMap((all,i)=>all.map(({x,y})=>({x:x-(views[i] as View2).middle.x,y:y-(views[i] as View2).middle.y})));
      if(!points.length||still())return;
      const xs=points.map(({x})=>x),ys=points.map(({y})=>y),left=Math.min(...xs),right=Math.max(...xs),top=Math.min(...ys),bottom=Math.max(...ys);
      const {clientWidth:w,clientHeight:h}=views[0].svg,halfW=w*scale/2*.94,halfH=h*scale/2*.84;
      if(left>=camera.x-halfW&&right<=camera.x+halfW&&top>=camera.y-halfH&&bottom<=camera.y+halfH)return;
      camera.x=(left+right)/2;camera.y=(top+bottom)/2;
      const needed=Math.max((right-left)/2/halfW,(bottom-top)/2/halfH);
      if(needed>1)camera.zoom=Math.max(LEAST,camera.zoom/needed);
      aim();
    },
    fit,zoom,slide,
    /** Hides the drawings while 3D is shown, and lets go of what is held. */
    turn(on:boolean){shown=on;held.clear();for(const {svg} of views)svg.style.display=on?'':'none';if(on)aim();},
    dispose(){observer.disconnect();},
  };
}
export type Twins=ReturnType<typeof mountTwins>;
