import {backOf} from '../../packages/layout/place.ts';
import {CEILING_MM,DOOR_HEAD_MM,furnitureBounds,furnitureHeights,furnitureKind} from '../../packages/plan/furniture.ts';
import {contains} from '../../packages/plan/geometry.ts';
import type {FurnitureKind,Item,Opening,Plan,Plate,Point} from '../../packages/plan/model.ts';
import {plateFace,plateSpot,type PlateProblem,roomAt,WINDOW_SILL_MM} from '../../packages/plan/plates.ts';
import {length} from '../units.ts';
import {escapeText,type View} from '../plan/drawing.ts';
import {plateKind} from '../plan/names.ts';
import {about} from './words.ts';

/** One wall of a room as someone sees it who stands in front of it. Everything is in millimetres from its left end. */
export interface Elevation {
  readonly room:View['faces'][number];
  readonly length:number;
  readonly openings:readonly {readonly kind:Opening['kind'];readonly from:number;readonly to:number;/** The side of the handle. */readonly handle:'left'|'right'}[];
  /** The nearest to the wall come first. */
  readonly items:readonly {readonly item:Item;readonly from:number;readonly to:number;readonly low:number;readonly high:number;/** It turns its back to this wall. */readonly front:boolean}[];
  readonly plates:readonly {readonly plate:Plate;readonly at:number}[];
  /** The distance from the left end for a point of the plan, and the way back as a position along the wall. */
  at(point:Point):number;
  along(at:number):number;
}
/** How far from a wall furniture still belongs into its picture. */
const NEAR_MM=420;
/** What stands in the middle of a room, lies on its floor or hangs from its ceiling. */
const ELSEWHERE:ReadonlySet<FurnitureKind|undefined>=new Set<FurnitureKind>(['rug','round-rug','ceiling-light','pendant','bar-pendants','chandelier','ceiling-fan','dining-table','dining-chair','bar-stool','island','coffee-table','office-chair']);

/** The wall that a plate is on, or nothing when it is on none that a room has. */
export function elevation(plan:Plan,view:View,plate:Plate):Elevation|undefined{
  const spot=plateSpot(plan,plate),room=roomAt(view,spot),{nx,ny,horizontal}=spot,line=horizontal?spot.y:spot.x;
  if(!room)return;
  // Right is where the right hand of someone points who looks at the wall.
  const way={x:ny,y:-nx},on=(p:Point)=>p.x*way.x+p.y*way.y,{outline}=room;
  const edge=outline.map((p,i)=>[p,outline[(i+1)%outline.length] as Point] as const).find(([p,q])=>(horizontal?p.y===line&&q.y===line:p.x===line&&q.x===line)&&Math.min(on(p),on(q))<=on(spot)&&Math.max(on(p),on(q))>=on(spot));
  if(!edge)return;
  const from=Math.min(on(edge[0]),on(edge[1])),wide=Math.max(on(edge[0]),on(edge[1]))-from,at=(p:Point)=>on(p)-from;
  const reach=([x,y,w,h]:readonly [number,number,number,number])=>{const [a,b]=[at({x,y}),at({x:x+w,y:y+h})];return [Math.min(a,b),Math.max(a,b)] as const;};
  const behind=horizontal?ny:nx,back=horizontal?ny>0?0:2:nx>0?3:1;
  const openings=plan.openings.flatMap(o=>{
    const cut=view.cuts.get(o.id);
    if(!cut)return [];
    const [x,y,w,h]=cut,[near,far]=horizontal?[y,y+h]:[x,x+w],[a,b]=reach(cut);
    if(line-behind*5<near||line-behind*5>far||b<=0||a>=wide)return [];
    // The handle is away from the hinge, which is at the lower or higher end in the plan.
    const up=(horizontal?way.x:way.y)>0,hinge=o.hinge==='max';
    return [{kind:o.kind,from:Math.max(0,a),to:Math.min(wide,b),handle:up===hinge?'left' as const:'right' as const}];
  });
  const items=plan.items.flatMap(item=>{
    const box=furnitureBounds(item),[x,y,w,h]=box,kind=furnitureKind(item),gap=horizontal?ny>0?y-line:line-y-h:nx>0?x-line:line-x-w,[a,b]=reach(box);
    if(ELSEWHERE.has(kind)||gap>NEAR_MM||gap<-150||b<=0||a>=wide||!contains(outline,{x:Math.round(x+w/2),y:Math.round(y+h/2)}))return [];
    const [low,high]=furnitureHeights(item);
    return [{item,from:a,to:b,low,high,gap,front:!!kind&&backOf({kind,...item.rotation?{rotation:item.rotation}:{}})===back}];
  }).sort((a,b)=>a.gap-b.gap);
  const plates=(plan.plates??[]).flatMap(other=>{
    const its=plateSpot(plan,other),here=at(its);
    return its.nx===nx&&its.ny===ny&&(horizontal?its.y:its.x)===line&&here>=0&&here<=wide?[{plate:other,at:here}]:[];
  });
  return {room,length:wide,openings,items,plates,at,along:value=>(value+from)*(horizontal?way.x:way.y)};
}

// The picture ------------------------------------------------------------------------------------

const WOOD='#eadcc3',PALE='#f4ead7',SAGE='#d5dfd0',DOOR='#e0e8dc',CLAY='#e8cfc0',LINEN='#efe8dc',WHITE='#fbf9f3',GLOW='#fff3dd',METAL='#e3e6e7',INK='#282d30';
const box=(x:number,y:number,w:number,h:number,fill=WHITE,round=0)=>`<rect x="${x}" y="${-(y+h)}" width="${Math.max(0,w)}" height="${Math.max(0,h)}" fill="${fill}"${round?` rx="${round}"`:''}/>`;
const shade=(x:number,top:number,w:number)=>`<path d="M${x-w*.3} ${-top}h${w*.6}l${w*.2} ${w}h${-w}z" fill="${GLOW}"/>`;
const doors=(w:number,low:number,high:number,wide:number,fill=DOOR)=>{const count=Math.max(1,Math.round(w/wide)),each=w/count;return Array.from({length:count},(_,i)=>box(i*each+16,low,each-32,high-low,fill)).join('');};
type Art=(w:number,high:number,low:number)=>string;
const counter:Art=w=>`${box(0,100,w,760,SAGE)}${box(-10,860,w+20,40)}${doors(w,130,830,500)}`;
const table:Art=(w,h)=>`${box(0,h-50,w,50,WOOD)}${box(40,0,40,h-50,WOOD)}${box(w-80,0,40,h-50,WOOD)}`;
const lamp:Art=(w,h,low)=>`${box(w/2-8,low,16,h-low-160,INK)}${shade(w/2,h,Math.min(w,300))}`;
/** What a kind looks like from its front, from its left end and the floor. Simple shapes are enough to know it by. */
const FRONTS:Readonly<Partial<Record<FurnitureKind,Art>>>={
  bed:(w,h)=>`${box(0,0,w,h,WOOD,30)}${box(20,120,w-40,360,WHITE,50)}${w>1300?box(70,470,w/2-100,170,'#fff',60)+box(w/2+30,470,w/2-100,170,'#fff',60):box(70,470,w-140,170,'#fff',60)}${box(20,120,w-40,230,SAGE,40)}`,
  nightstand:(w)=>`${box(0,0,w,520,WOOD,14)}${box(30,290,w-60,190,PALE)}${box(w/2-14,520,28,110,CLAY)}${shade(w/2,820,190)}`,
  wardrobe:(w,h)=>`${box(0,0,w,h,WOOD,14)}${doors(w,60,h-40,600,PALE)}`,'tall-cabinet':(w,h)=>`${box(0,0,w,h,SAGE,8)}${doors(w,60,h-40,600)}`,
  'chest-of-drawers':(w,h)=>`${box(0,0,w,h,WOOD,14)}${[0,1,2].map(i=>box(30,60+i*(h-90)/3,w-60,(h-90)/3-24,PALE)).join('')}`,
  bookshelf:(w,h)=>`${box(0,0,w,h,WOOD,10)}${Array.from({length:5},(_,i)=>box(30,60+i*(h-60)/5,w-60,(h-60)/5-40,PALE)).join('')}`,
  fridge:(w,h)=>`${box(0,0,w,h,METAL,24)}<path d="M0 ${-h*.38}h${w}"/>${box(w-90,h*.45,20,380,INK)}${box(w-90,h*.2,20,200,INK)}`,
  counter,'sink-counter':w=>`${counter(w,900,0)}<path d="M${w/2} -900v-230q0 -60 -60 -60t-60 60" fill="none" stroke-width="26"/>`,
  'hob-counter':w=>`${counter(w,900,0)}${box(w/2-(w>1400?w*.103:0)-290,140,580,660,'#5a6165',12)}`,
  'wall-cabinet':(w,h,low)=>`${box(0,low,w,h-low,SAGE)}${doors(w,low+18,h-18,450)}`,
  'washing-machine':(w,h)=>`${box(0,0,w,h,'#f7f7f5',20)}<circle cx="${w/2}" cy="${-h*.44}" r="${w*.31}" fill="#dfe9ec"/><path d="M40 ${-h+130}h${w-80}"/>`,
  sofa:(w,h)=>`${box(0,80,w,h-80,LINEN,70)}${box(180,300,w/2-190,300,'#faf6ee',50)}${box(w/2+10,300,w/2-190,300,'#faf6ee',50)}${box(0,80,170,520,'#e8dfd0',60)}${box(w-170,80,170,520,'#e8dfd0',60)}`,
  armchair:(w,h)=>`${box(0,80,w,h-80,LINEN,70)}${box(130,300,w-260,h-420,'#faf6ee',50)}`,
  'tv-unit':(w)=>`${box(0,100,w,360,WOOD,10)}${doors(w,130,430,600,PALE)}${box(w*.14,520,w*.72,w*.405,INK,16)}`,
  tv:(w,h,low)=>box(0,low,w,h-low,INK,14),console:table,desk:table,bench:table,
  vanity:w=>`${box(0,250,w,560,WOOD)}${box(-10,810,w+20,50,'#fff')}${box(w*.25,860,w*.5,90,'#fff',40)}<path d="M${w/2} -950v-120h-60" fill="none" stroke-width="22"/>`,
  mirror:(w,h,low)=>box(0,low,w,h-low,'#e6eef0',30),'mirror-light':(w,h,low)=>box(0,low,w,h-low,GLOW,20),'wall-light':(w,h,low)=>box(0,low,w,h-low,GLOW,40),
  bathtub:w=>`${box(0,0,w,580,'#fff',120)}${box(-10,560,w+20,50,'#fff',24)}`,toilet:(w,h)=>`${box(20,380,w-40,h-380,'#fff',24)}${box(60,0,w-120,400,'#fff',60)}`,
  shower:(w,h)=>`${box(0,0,w,60,'#fff')}${box(0,60,w,h-60,'#e6eef0')}<path d="M${w/2} -1000v${1000-h+60}h90" fill="none" stroke-width="22"/>`,
  'side-table':(w)=>`${box(0,470,w,40,WOOD)}${box(w/2-20,0,40,470,WOOD)}${box(w/2-14,510,28,90,CLAY)}${shade(w/2,780,180)}`,'floor-lamp':lamp,'table-lamp':lamp,
  plant:(w,h)=>`${box(w/2-110,0,220,240,CLAY,20)}${[-19,-10,0,10,19].map(turn=>`<path d="M${w/2} -230q-90 ${-(h-230)*.55} 0 ${-(h-230)}q90 ${(h-230)*.45} 0 ${h-230}z" transform="rotate(${turn} ${w/2} -230)" fill="#b8c9b1"/>`).join('')}`,
  'air-conditioner':(w,h,low)=>`${box(0,low,w,h-low,'#fff',40)}${box(50,low+30,w-100,40,METAL,10)}`,
  'water-heater':(w,h,low)=>`${box(0,low,w,h-low,'#fff',w*.3)}<circle cx="${w/2}" cy="${-low-90}" r="26" fill="${INK}"/>`,
};
const SIDE_FILL:Readonly<Partial<Record<FurnitureKind,string>>>={bed:WHITE,sofa:LINEN,armchair:LINEN,fridge:METAL,bathtub:'#fff',toilet:'#fff','washing-machine':'#f7f7f5',counter:SAGE,'sink-counter':SAGE,'hob-counter':SAGE,'wall-cabinet':SAGE,'tall-cabinet':SAGE,'air-conditioner':'#fff',tv:INK,'water-heater':'#fff'};
function art({item,from,to,low,high,front}:Elevation['items'][number]){
  const kind=furnitureKind(item),draw=front||kind==='plant'||kind==='floor-lamp'||kind==='table-lamp'||kind==='side-table'?kind&&FRONTS[kind]:undefined;
  return draw?draw(to-from,high,low):box(0,low,to-from,(kind==='bed'?560:high)-low,(kind&&SIDE_FILL[kind])??WOOD,20);
}

/** How the wall lies in a picture of this many pixels: in the middle, and how many millimetres a pixel is. */
export function layWall({length:wide}:Elevation,width:number,height:number){
  const pixel=Math.max(wide/Math.max(1,width-150),(CEILING_MM+60)/Math.max(1,height-34)),left=-(width*pixel-wide)/2,top=-(height*pixel+CEILING_MM)/2;
  return {pixel,viewBox:`${left} ${top} ${width*pixel} ${height*pixel}`};
}

/** The wall as markup, with measurements for the selected plate. */
export function drawWall(plan:Plan,view:View,wall:Elevation,selected:string,problems:readonly PlateProblem[],pixel:number):string{
  const p=pixel,wrong=new Map(problems.flatMap(problem=>problem.kind==='unfed'?[]:[[problem.plate.id,problem.kind==='hidden'?problem.item.id:''] as const]));
  const openings=wall.openings.map(({kind,from,to,handle})=>{
    const w=to-from;
    if(kind==='window')return `<g stroke="${INK}" stroke-width="${p}">${box(from,WINDOW_SILL_MM,w,DOOR_HEAD_MM-WINDOW_SILL_MM,'#e4edf2')}<path d="M${from+w/2} ${-WINDOW_SILL_MM}v${WINDOW_SILL_MM-DOOR_HEAD_MM}"/></g>`;
    if(kind==='passage')return `${box(from,0,w,DOOR_HEAD_MM,'#ecebe6')}<text x="${from+w/2}" y="-1000" font-size="${12*p}">Passage</text>`;
    return `<g stroke="#8b908c" stroke-width="${p}">${box(from,0,w,DOOR_HEAD_MM,'#eee3cf')}</g><circle cx="${handle==='left'?from+80:to-80}" cy="-1000" r="28" fill="${INK}"/>`;
  }).join('');
  const covering=wrong.get(selected);
  const items=wall.items.map(one=>{const bad=!!covering&&one.item.id===covering;return `<g transform="translate(${one.from} 0)" stroke="${bad?'#a5421f':'#8b908c'}" stroke-width="${(bad?1.8:1)*p}" stroke-linejoin="round"${bad?' opacity=".75"':''}>${art(one)}</g>`;}).join('');
  const plates=wall.plates.toSorted((a,b)=>Number(a.plate.id===selected)-Number(b.plate.id===selected)).map(({plate,at})=>{
    const face=plateFace(plate),w=Math.max(face.width*1.35,26*p),h=Math.max(face.height*1.35,13*p),here=plate.id===selected,c=here?'#2056d9':wrong.has(plate.id)?'#a5421f':INK,y=-plate.height,sx=w/face.width,sy=h/face.height;
    const cells=face.cells.map(({module:{kind},x,y:up,width,height})=>{
      const mx=at+x*sx,my=y-up*sy,mw=width*sx;
      return kind==='switch'||kind==='fan'?`<rect x="${mx-Math.min(mw*.3,3*p)}" y="${my-height*sy*.38}" width="${Math.min(mw*.6,6*p)}" height="${height*sy*.76}" rx="${p}" fill="${c}"/>`:`<circle cx="${mx}" cy="${my}" r="${Math.min(mw*.34,height*sy*.36,3.4*p)}" fill="none" stroke="${c}" stroke-width="${1.5*p}"/>`;
    }).join('');
    return `<g class="plate" data-id="${escapeText(plate.id)}"><title>${escapeText(about(plan,view,plate).title)}</title><rect x="${at-w/2-8*p}" y="${y-h/2-8*p}" width="${w+16*p}" height="${h+16*p}" rx="${6*p}" fill="${here?'#2056d9':'transparent'}" fill-opacity=".14"/><rect class="edge" x="${at-w/2}" y="${y-h/2}" width="${w}" height="${h}" rx="${2.5*p}" fill="${plateKind(plate)==='board'&&!here?'#f0f1f2':'#fff'}" stroke="${c}" stroke-width="${(here?2:1.4)*p}"/>${cells}</g>`;
  }).join('');
  const own=wall.plates.find(({plate})=>plate.id===selected);
  return `${`<g stroke="#b9bfbc" stroke-width="${p}">${box(0,0,wall.length,CEILING_MM,'#fffefa')}</g>`}${openings}${items}<path d="M${-40*p} 0H${wall.length+40*p}" stroke="${INK}" stroke-width="${3*p}"/>${plates}${own?measures(wall,own,p):''}`;
}

/** How high the selected plate is, and how far from the nearest corner or door. */
function measures(wall:Elevation,{plate,at}:Elevation['plates'][number],p:number){
  const ends=[{at:0,name:'the corner'},{at:wall.length,name:'the corner'},...wall.openings.filter(({kind})=>kind!=='window').flatMap(({kind,from,to})=>[from,to].map(end=>({at:end,name:kind==='door'?'the door':'the passage'})))].sort((a,b)=>Math.abs(a.at-at)-Math.abs(b.at-at));
  const end=ends[0] as (typeof ends)[number],y=-plate.height,right=at<wall.length*.8,beside=at+(right?1:-1)*(Math.max(plateFace(plate).width*.68,13*p)+26*p),above=y-26*p<-CEILING_MM+4*p?y+30*p:y-26*p,far=Math.round(Math.abs(end.at-at));
  return `<g class="measures"><path stroke-width="${1.3*p}" d="M${beside} 0V${y}M${beside-5*p} 0h${10*p}M${beside-5*p} ${y}h${10*p}M${end.at} ${above}H${at}M${end.at} ${above-5*p}v${10*p}M${at} ${above-5*p}v${10*p}"/>
    <text x="${beside+(right?6:-6)*p}" y="${y/2+4*p}" font-size="${13*p}" stroke-width="${4*p}" text-anchor="${right?'start':'end'}">${length(plate.height)}</text>
    <text x="${(end.at+at)/2}" y="${above+(above<y?-8:16)*p}" font-size="${13*p}" stroke-width="${4*p}" text-anchor="middle">${length(far)} from ${end.name}</text></g>`;
}
