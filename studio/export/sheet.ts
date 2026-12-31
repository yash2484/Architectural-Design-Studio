import {doorGeometry} from '../../packages/plan/door.ts';
import {furnitureBounds,furnitureLayer,isEarlierCounter,liesFlat} from '../../packages/plan/furniture.ts';
import {axis,bounds,contains,labelPoint} from '../../packages/plan/geometry.ts';
import {type Chain,chains,type SideOfPlan} from '../../packages/plan/measures.ts';
import type {Item,Plan,Point} from '../../packages/plan/model.ts';
import {feetAndInches} from '../../packages/plan/units.ts';
import {furnitureArtDefinitions} from '../furnishings.ts';
import {artOf,clearSize,escapeText,type View} from '../plan/drawing.ts';
import {area,inFeet,plain} from '../units.ts';
import {FONTS,lines,short,wide} from './letters.ts';

/** Papers on their long side, in millimetres. */
export const PAPERS={
  a4:{name:'A4',long:297,short:210},a3:{name:'A3',long:420,short:297},
  letter:{name:'Letter',long:279.4,short:215.9},tabloid:{name:'Tabloid',long:431.8,short:279.4},
} as const;
export type PaperId=keyof typeof PAPERS;
export interface SheetOptions {readonly paper:PaperId;readonly furniture:boolean;readonly measures:boolean;readonly name:string;readonly date:string}
/** One page as a picture of its own. Width and height are the paper's, in millimetres. */
export interface Page {readonly svg:string;readonly width:number;readonly height:number}
/** `scale` is how many millimetres of the home are one millimetre on paper. */
export interface Sheet extends Page {readonly scale:number;readonly scaleName:string}

const NOTE='Concept only · verify dimensions and consult a qualified professional';
// Everything on the paper is in millimetres from here on. Only what is drawn inside the scaled group is in those of the home.
export const MARGIN=10,GAP=7,INK='#23282b',MUTED='#59616a';
const ASIDE=60,BELOW=50,DIMENSION=2.5;
const METRIC=[20,25,50,75,100,125,150,200,250,300,400,500,750,1000,1500,2000,3000,5000,10_000,20_000,50_000];
/** Scales that a ruler for feet has, and what they are called there. */
const FEET:readonly (readonly [number,string])[]=[[16,'3/4"'],[24,'1/2"'],[32,'3/8"'],[48,'1/4"'],[64,'3/16"'],[96,'1/8"'],[128,'3/32"'],[192,'1/16"'],[384,'1/32"']];
export const scales=():readonly (readonly [number,string])[]=>inFeet()?[...FEET.map(([scale,inch])=>[scale,`${inch} = 1' 0"`] as const),...METRIC.filter(scale=>scale>=500).map(scale=>[scale,`1:${scale}`] as const)]:METRIC.map(scale=>[scale,`1:${scale}`] as const);

/** An SVG that is a file of its own allows no control characters. */
export const clean=(text:string)=>escapeText(text.replace(/\p{Cc}/gu,' '));
export const n=(value:number)=>String(Math.round(value*1000)/1000);
export function words(x:number,y:number,text:string,size:number,{anchor='start',bold=false,fill=INK,halo=false,turn=false}:{anchor?:'start'|'middle'|'end';bold?:boolean;fill?:string;halo?:boolean;turn?:boolean}={}){
  return `<text ${turn?`transform="translate(${n(x)} ${n(y)}) rotate(-90)"`:`x="${n(x)}" y="${n(y)}"`} font-size="${size}"${anchor==='start'?'':` text-anchor="${anchor}"`}${bold?' font-weight="600"':''} fill="${fill}"${halo?` stroke="#fff" stroke-width="${n(size*.32)}" stroke-linejoin="round" paint-order="stroke"`:''}>${clean(text)}</text>`;
}
/** The texts of one row of measurements. One that is wider than its stretch moves outwards, to the first level with room for it. */
function row({side,kind,stretches}:Chain,scale:number){
  const levels:(readonly [number,number])[][]=[],texts:{at:number;text:string;level:number}[]=[];
  for(const {from,to,wall} of stretches){
    // Walls would fill the row with the same number again and again, so the sheet tells their thickness once.
    if(wall)continue;
    const text=plain(to-from),at=(from+to)/2/scale,half=wide(text,DIMENSION)/2+.5;
    let level=0;
    if(2*half>(to-from)/scale)for(level=1;levels[level]?.some(([a,b])=>at-half<b&&at+half>a);level++);
    if(level)levels[level]=[...levels[level]??[],[at-half,at+half]];
    texts.push({at,text,level});
  }
  return {side,kind,marks:[...new Set(stretches.flatMap(({from,to})=>[from,to]))].map(mark=>mark/scale),texts,deep:3.4+Math.max(0,...texts.map(({level})=>level))*3};
}
type Row=ReturnType<typeof row>;
const SIDES:readonly SideOfPlan[]=['top','right','bottom','left'];
/** Distance from the home to the first line, and from the last line to the edge. */
const FIRST=5.5;
const deepOf=(rows:readonly Row[])=>rows.length?FIRST+rows.reduce((sum,{deep},i)=>sum+deep+(i?2.2:0),0):0;

/** What the drawing covers: the home with its walls, and doors or furniture that reach out of it. */
export function reach(plan:Plan,view:View,furniture:boolean){
  const boxes=[...view.solids.values()].flat().concat([...view.cuts.values()]);
  const edge=(all:readonly (readonly [number,number,number,number])[])=>({left:Math.min(...all.map(([x])=>x)),top:Math.min(...all.map(([,y])=>y)),right:Math.max(...all.map(([x,,w])=>x+w)),bottom:Math.max(...all.map(([,y,,h])=>y+h))});
  const doors=plan.openings.flatMap(o=>{
    const cut=view.cuts.get(o.id),host=plan.walls.find(w=>w.id===o.host);
    return o.kind==='door'&&cut&&host?[doorGeometry(o,cut,axis(host).horizontal).leaf]:[];
  });
  const home=edge(boxes),all=edge([...boxes,...doors,...furniture?plan.items.map(furnitureBounds):[]]);
  return {home,out:{top:home.top-all.top,left:home.left-all.left,right:all.right-home.right,bottom:all.bottom-home.bottom}};
}

let colours:Map<string,string>|undefined;
/**
 * The ground colour of a fabric, wood or stone. Its pattern is finer than a printer can show at these scales, and with the
 * patterns a browser needed 10 seconds for the PDF of a small home.
 */
function plainColour(id:string):string{
  colours??=new Map([...furnitureArtDefinitions().matchAll(/<pattern id="([^"]+)"([^>]*)>(?:<rect[^>]* fill="(#\w+)")?/g)].map(([,name='',rest='',fill])=>[name,fill??`=${/href="#([^"]+)"/.exec(rest)?.[1]}`]));
  const found=colours.get(id);
  return found?.startsWith('=')?plainColour(found.slice(1)):found??'#fff';
}

/**
 * The home in its own millimetres, as it is drawn within the scaled group. `line` is the width of a line of one paper
 * millimetre. With `strong` all other furniture is pale, and lies under what is strong.
 */
export function home(plan:Plan,view:View,furniture:boolean,line:number,strong?:(item:Item)=>boolean){
  const under:string[]=[],over:string[]=[],openings:string[]=[];
  const put=(item:Item)=>{
    const [x,y,w,h]=item.footprint,art=artOf(item);
    return `<g transform="translate(${x+w/2} ${y+h/2}) rotate(${item.rotation??0}) translate(${-w/2} ${-h/2})">${art||`<rect width="${w}" height="${h}" fill="none" stroke="${MUTED}" stroke-width="${n(.2*line)}"/>`}</g>`;
  };
  if(furniture&&!strong)for(const item of plan.items.toSorted((a,b)=>furnitureLayer(a)-furnitureLayer(b)))(isEarlierCounter(item)||liesFlat(item)?under:over).push(put(item));
  if(strong){
    const sorted=plan.items.toSorted((a,b)=>furnitureLayer(a)-furnitureLayer(b)),pale=(items:readonly Item[])=>items.length&&furniture?[`<g opacity=".32">${items.map(put).join('')}</g>`]:[];
    const flat=(item:Item)=>isEarlierCounter(item)||liesFlat(item);
    under.push(...pale(sorted.filter(item=>flat(item)&&!strong(item))));
    over.push(...pale(sorted.filter(item=>!flat(item)&&!strong(item))),...sorted.filter(strong).map(put));
  }
  for(const o of plan.openings){
    const cut=view.cuts.get(o.id),host=plan.walls.find(w=>w.id===o.host);
    if(!cut||!host)continue;
    const [x,y,w,h]=cut,{horizontal}=axis(host);
    if(o.kind==='window')openings.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#fff"/><path d="${horizontal?`M${x} ${y+h*.35}h${w}M${x} ${y+h*.65}h${w}`:`M${x+w*.35} ${y}v${h}M${x+w*.65} ${y}v${h}`}"/>`);
    if(o.kind==='door'){
      const {pivot,tip,closed,clockwise,radius}=doorGeometry(o,cut,horizontal);
      openings.push(`<path stroke-width="${n(.35*line)}" d="M${pivot.x} ${pivot.y}L${tip.x} ${tip.y}"/><path d="M${tip.x} ${tip.y}A${radius} ${radius} 0 0 ${Number(clockwise)} ${closed.x} ${closed.y}"/>`);
    }
  }
  // One path for all walls, so that no hairline shows where two of them meet.
  const walls=[...view.solids.values()].flat().map(([x,y,w,h])=>`M${x} ${y}h${w}v${h}h${-w}z`).join('');
  return `${under.join('')}<path d="${walls}" fill="#282d30"/><g fill="none" stroke="#424b51" stroke-width="${n(.18*line)}">${openings.join('')}</g>${over.join('')}`;
}

/** The drawing of a home at a scale, with its origin at this place on the paper. */
export const inPlace=(art:string,x:number,y:number,scale:number)=>`<g data-home="" transform="translate(${n(x)} ${n(y)}) scale(${1/scale})">${art}</g>`.replace(/url\(#(art-[\w-]+)\)/g,(_,id:string)=>plainColour(id));
/** A page as a file of its own. */
export const asPage=(width:number,height:number,label:string,content:string)=>`<svg xmlns="http://www.w3.org/2000/svg" width="${width}mm" height="${height}mm" viewBox="0 0 ${width} ${height}" font-family="${FONTS}" style="font-variant-numeric:normal" role="img" aria-label="${clean(label)}"><rect width="${width}" height="${height}" fill="#fff"/>${content}</svg>`;

/** The rooms with the texts that fit into them. Where not even the name fits, a number leads to the list of rooms, and `mark` draws it. */
function rooms(view:View,scale:number,at:(p:Point)=>Point){
  let unnamed=0,numbered=0;
  const labels:string[]=[],list=view.faces.map(face=>{
    const {room,outline,areaMm2}=face,name=room?.name??`Space ${++unnamed}`,size=clearSize(face),{minX,maxX,minY,maxY}=bounds(outline);
    const floor=area(areaMm2),clear=size?`${plain(size.width)} × ${plain(size.height)}`:'';
    const texts=[[name,2.9],[floor,2.5],...clear?[[clear,2.3] as const]:[]] as readonly (readonly [string,number])[];
    const within=(p:Point,w:number,h:number)=>[[-1,-1],[1,-1],[1,1],[-1,1]].every(([a,b])=>contains(outline,{x:p.x+(a as number)*w/2*scale,y:p.y+(b as number)*h/2*scale}));
    const anchor=room?.anchor??labelPoint(outline);
    for(const count of texts.length>2?[3,2]:[2]){
      const shown=texts.slice(0,count),w=Math.max(...shown.map(([text,font],i)=>wide(text,font,!i)))+1,h=count*3.4+.8;
      const near=(value:number,from:number,to:number,half:number)=>from+half>to-half?(from+to)/2:Math.max(from+half,Math.min(to-half,value));
      const place=[anchor,{x:near(anchor.x,minX,maxX,w/2*scale),y:near(anchor.y,minY,maxY,h/2*scale)},labelPoint(outline)].find(p=>within(p,w,h));
      if(!place)continue;
      const {x,y}=at(place);
      labels.push(shown.map(([text,font],i)=>words(x,y-h/2+3.3+i*3.4,text,font,{anchor:'middle',bold:!i,halo:true})).join(''));
      return {name,floor,number:0,mark:''};
    }
    const number=++numbered,{x,y}=at([anchor,labelPoint(outline)].find(p=>within(p,wide(String(number),2.9,true)+.8,3.6))??labelPoint(outline));
    return {name,floor,number,mark:words(x,y+1,String(number),2.9,{anchor:'middle',bold:true,halo:true})};
  });
  return {labels:labels.join(''),list};
}

/** A bar of four equal parts to check a print with, at most `room` long. */
export function scaleBar(x:number,y:number,scale:number,room:number){
  const unit=inFeet()?304.8:1000,length=[400_000,200_000,80_000,40_000,20_000,8000,4000,2000,800,400,200,80,40,20,8,4,2,1].find(count=>count*unit/scale<=room)??1;
  const long=length*unit/scale,name=(part:number)=>`${length*part}${part===1?inFeet()?' ft':' m':''}`;
  const blocks=[0,1,2,3].map(i=>`<rect x="${n(x+i*long/4)}" y="${n(y)}" width="${n(long/4)}" height="1.8" fill="${i%2?'#fff':INK}" stroke="${INK}" stroke-width=".15"/>`).join('');
  return {long,svg:`<g data-bar="${length*unit}">${blocks}</g>${words(x,y+4.6,'0',2.2)}${words(x+long/2,y+4.6,name(.5),2.2,{anchor:'middle'})}${words(x+long,y+4.6,name(1),2.2,{anchor:'end'})}`};
}

/**
 * One page with the plan at a round scale, its measurements, the rooms and a scale bar. It is a picture of its own, with
 * nothing from the page around it, so the same text is what is shown, printed and saved.
 */
export function sheet(plan:Plan,view:View,{paper,furniture,measures,name,date}:SheetOptions):Sheet|undefined{
  if(!plan.walls.length||!view.solids.size)return;
  const {name:paperName,long,short:narrow}=PAPERS[paper],{home:outer,out}=reach(plan,view,furniture),found=measures?chains(plan,view):[];
  const across=outer.right-outer.left,down=outer.bottom-outer.top;
  /** How the page is filled at a scale, or nothing when the drawing does not fit. */
  const fitted=([scale,scaleName]:readonly [number,string],upright:boolean)=>{
    const [width,height]=upright?[narrow,long]:[long,narrow],room=upright?{w:width-2*MARGIN,h:height-2*MARGIN-BELOW-GAP}:{w:width-2*MARGIN-ASIDE-GAP,h:height-2*MARGIN};
    const rows=Object.fromEntries(SIDES.map(side=>[side,found.filter(chain=>chain.side===side).map(chain=>row(chain,scale))])) as Record<SideOfPlan,Row[]>;
    const deep=Object.fromEntries(SIDES.map(side=>[side,out[side]/scale+deepOf(rows[side])])) as Record<SideOfPlan,number>;
    const w=across/scale+deep.left+deep.right,h=down/scale+deep.top+deep.bottom;
    return w<=room.w&&h<=room.h?{scale,scaleName,upright,width,height,rows,left:MARGIN+(room.w-w)/2+deep.left,top:MARGIN+(room.h-h)/2+deep.top}:undefined;
  };
  let page:ReturnType<typeof fitted>;
  for(const scale of scales()){page=fitted(scale,false)??fitted(scale,true);if(page)break;}
  if(!page)return;
  const {scale,scaleName,upright,width,height,rows,left,top}=page,right=left+across/scale,bottom=top+down/scale;
  const at=({x,y}:Point)=>({x:left+(x-outer.left)/scale,y:top+(y-outer.top)/scale});

  // The rows of measurements around the home, from the inside out.
  const drawn=SIDES.flatMap(side=>{
    const flat=side==='top'||side==='bottom',sign=side==='top'||side==='left'?-1:1;
    const edge={top,bottom,left,right}[side],start=flat?left-outer.left/scale:top-outer.top/scale;
    let away=out[side]/scale+FIRST;
    return rows[side].map(({kind,marks,texts,deep},i)=>{
      if(i)away+=2.2;
      const line=edge+sign*away,ends=[Math.min(...marks)+start-1.2,Math.max(...marks)+start+1.2] as const;
      const spot=(along:number,across:number)=>flat?`${n(along)} ${n(across)}`:`${n(across)} ${n(along)}`;
      const ticks=marks.map(mark=>{const u=mark+start;return `M${spot(u,i?line-1.2:edge+sign*(out[side]/scale+1.5))}L${spot(u,line+sign*1.2)}M${spot(u-.7,line+(flat?.7:-.7))}L${spot(u+.7,line-(flat?.7:-.7))}`;}).join('');
      const told=texts.map(({at:u,text,level})=>{
        const off=.9+level*3,base=line+(sign<0?-off:off+DIMENSION*.74);
        return words(flat?u+start:base,flat?base:u+start,text,DIMENSION,{anchor:'middle',halo:true,turn:!flat});
      }).join('');
      away+=deep;
      return `<g data-row="${side} ${kind}"><path d="M${spot(ends[0],line)}L${spot(ends[1],line)}${ticks}" fill="none" stroke="#535b61" stroke-width=".15"/>${told}</g>`;
    });
  }).join('');

  const {labels,list}=rooms(view,scale,at);
  const thick=[...new Set(plan.walls.map(({thickness})=>thickness))].sort((a,b)=>a-b),thin=thick[0] as number,most=thick.at(-1) as number;
  const walls=`Walls ${thick.length>2?`${plain(thin)} to ${plain(most)}`:thick.map(plain).join(' and ')} thick.`;
  const about=`Sizes in ${inFeet()?'feet and inches':'millimetres'}. ${walls}${measures?' Around the home: doors and windows, then rooms from wall to wall, then the whole.':''}`;
  const table=(x:number,y:number,w:number,all:readonly (typeof list)[number][])=>all.map(({name:room,floor,number},i)=>words(x,y+i*4.6,short(`${number?`${number}  `:''}${room}`,2.5,w-wide(floor,2.5)-2),2.5)+words(x+w,y+i*4.6,floor,2.5,{anchor:'end'})).join('');
  const total=(x:number,y:number,w:number)=>`<path d="M${n(x)} ${n(y-3.4)}h${n(w)}" stroke="${MUTED}" stroke-width=".15"/>${words(x,y,'Net floor area',2.5,{bold:true})}${words(x+w,y,area(view.netAreaMm2),2.5,{anchor:'end',bold:true})}`;
  // Where the list is too short for all rooms, those with a number come first. A number that the list cannot explain is not drawn.
  let marks='';
  const kept=(count:number)=>{
    const shown=list.length<=count?list:[...list.filter(({number})=>number),...list.filter(({number})=>!number)].slice(0,count-1),left=list.length-shown.length;
    marks=shown.map(({mark})=>mark).join('');
    return {shown,more:left?`and ${left} more rooms`:''};
  };
  const paragraph=(x:number,y:number,w:number,text:string,rowsOf=6)=>lines(text,2.3,w,rowsOf).map((line,i)=>words(x,y+i*3.2,line,2.3,{fill:MUTED})).join('');
  const check=(x:number,y:number,w:number)=>{
    const bar=scaleBar(x,y+3,scale,w);
    return `${words(x,y,`Scale ${scaleName} on ${paperName}`,2.8,{bold:true})}${bar.svg}${paragraph(x,y+12,w,`Print at 100 % for this scale. The bar is then ${inFeet()?feetAndInches(bar.long):`${bar.long.toFixed(1)} mm`} long.`,2)}`;
  };
  const heading=(x:number,y:number,w:number)=>{
    const title=lines(name,5,w,2,true),low=y+(title.length-1)*6;
    return {svg:`${title.map((line,i)=>words(x,y+i*6,line,5,{bold:true})).join('')}${words(x,low+5,date,2.5,{fill:MUTED})}`,end:low+5};
  };
  let info:string;
  if(upright){
    const x=MARGIN,y=height-MARGIN-BELOW,w=width-2*MARGIN,column=(w-2*GAP)/3,head=heading(x,y+8,column),{shown,more}=kept(14),rest=shown.slice(7);
    const second=x+column+GAP,third=second+column+GAP;
    info=`<path d="M${x} ${n(y)}h${n(w)}" stroke="${INK}" stroke-width=".25"/>${head.svg}${check(x,y+29,column)}
      ${table(second,y+7,column,shown.slice(0,7))}${table(third,y+7,column,rest)}${more?words(third,y+7+rest.length*4.6,more,2.5,{fill:MUTED}):''}
      ${total(second,y+8.4+Math.min(7,shown.length)*4.6,column)}${paragraph(second,y+46,2*column+GAP,about,2)}`;
  }else{
    const x=width-MARGIN-ASIDE,y=MARGIN,head=heading(x+5,y+6,ASIDE-5),w=ASIDE-5,foot=height-MARGIN,from=head.end+10,{shown,more}=kept(Math.floor((foot-49-from)/4.6)-1),end=from+(shown.length+(more?1:0))*4.6;
    info=`<path d="M${n(x)} ${y}V${n(foot)}" stroke="${INK}" stroke-width=".25"/>${head.svg}${table(x+5,from,w,shown)}${more?words(x+5,end-4.6,more,2.5,{fill:MUTED}):''}${total(x+5,end+1.4,w)}
      ${check(x+5,foot-41,w)}${paragraph(x+5,foot-19.5,w,about,7)}`;
  }
  const note=words(MARGIN,height-MARGIN/2+.5,NOTE,2.3,{fill:MUTED});
  const picture=inPlace(home(plan,view,furniture,scale),left-outer.left/scale,top-outer.top/scale,scale);
  return {width,height,scale,scaleName,svg:asPage(width,height,`${name}, scale ${scaleName}`,`${picture}${drawn}${labels}${marks}${info}${note}`)};
}
