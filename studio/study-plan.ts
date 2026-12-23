import { willow } from '../fixtures/willow.ts';
import { bedrooms } from '../fixtures/bedrooms.ts';
import { previewProposal } from '../packages/plan/engine.ts';
import type { Plan, Wall, Box } from '../packages/plan/model.ts';

function wall(id:string,x:number,y:number,u:number,v:number):Wall {
  return {id,start:{x,y},end:{x:u,y:v},thickness:100};
}

// Same two enclosures and desk groups as the readiness study.
const office:Plan = {
  level:{id:'office',elevation:0},revision:0,
  walls:[wall('north',0,0,10000,0),wall('east',10000,0,10000,6000),
    wall('south',10000,6000,0,6000),wall('west',0,6000,0,0),wall('divider',2500,0,2500,6000)],
  rooms:[{id:'bay',name:'Meeting',anchor:{x:900,y:3000}},
    {id:'main',name:'Studio',anchor:{x:6000,y:3000}}],
  openings:[{id:'meeting-door',kind:'door',host:'divider',offset:2600,width:900,hinge:'max',swing:'negative'}],
  items:Array.from({length:12},(_,i)=>({id:`desk-${i}`,footprint:[3000+i%4*1700,600+Math.floor(i/4)*1800,1400,700]})),
};

export function preview(isOffice:boolean, offset:number) {
  const {plan,view} = isOffice ? previewProposal(office,[{type:'moveWall',id:'divider',delta:offset}],0) : willow(offset);
  const id = isOffice ? 'divider' : 'partition';
  const divider = view.solids.get(id)?.[0];
  const item = plan.items.find(i=>i.id===(isOffice?'desk-0':'item-1'));
  if (!divider || !item) throw Error('Study geometry missing');
  const gap = item.footprint[0]-divider[0]-divider[2];
  const door = view.cuts.get('door-1');
  const shortfall = door ? door[0]+door[2]+bedrooms.doorReserveMm-divider[0] : 0;
  const rooms = plan.rooms.map(room=>{
    const face = view.faces.find(f=>f.room?.id===room.id);
    if(!face) throw Error('Missing room');
    return {name:room.name,area:face.areaMm2};
  });
  return {view,rooms,divider,gap,shortfall,id,plan};
}

export type Study = ReturnType<typeof preview>;
export const area = (mm2:number) => `${(mm2/1e6).toFixed(2)} m²`;
export const signed = (value:number) => value>0 ? '+' : value<0 ? '−' : '';
export const change = (mm2:number) => signed(mm2)+area(Math.abs(mm2));
const mm = (n:number) => String(n).replace(/(\d)(\d{3})$/, '$1 $2');

function box([x,y,w,h]:Box) {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}"/>`;
}

function dimension(a:number,b:number,y:number) {
  return `<g transform="translate(0 ${y})"><path d="M${a-80} 0H${b+80} M${a} -110v220 M${b} -110v220 M${a-55} 55l110 -110 M${b-55} 55l110 -110"/>
    <text x="${(a+b)/2}" y="-77">${mm(b-a)}</text></g>`;
}

// The fixtures have known door handing; cuts and glass come from the preview.
function opening([x,y,w,h]:Box,kind:string) {
  if(kind==='passage') return '';
  const vertical = h>w;
  if(kind==='window') return `<g class="glass">${box([x,y,w,h])}${box(vertical?[x+w*.36,y,w*.28,h]:[x,y+h*.36,w,h*.28])}</g>`;
  const size=Math.max(w,h);
  const turn = vertical ? (x<0 ? `translate(${x+w} ${y}) rotate(90)` : `translate(${x} ${y+h}) rotate(-90)`) : `translate(${x} ${y})`;
  return `<g transform="${turn}" class="swing"><path d="M0 -${size} A${size} ${size} 0 0 1 ${size} 0"/><rect x="0" y="-${size}" width="45" height="${size}"/></g>`;
}

export function drawing(current:Study, applied:Study) {
  const {view,rooms,divider:[x,,width],plan,gap,id}=current;
  const office = id==='divider';
  const positions=office ? [[1250,1050],[6250,5260]] : [[1470,2730],[5350,2730],[9330,2350],[5600,4070],[7260,5550]];
  const labels=rooms.map((room,i)=>{
    const p=positions[i];
    if(!p) return '';
    const delta=room.area-(applied.rooms[i]?.area??room.area);
    return `<g transform="translate(${p.join(' ')})"><text>${room.name}</text>
      <text y="225" class="size">${area(room.area)}</text>${delta?`<text y="435" class="${delta>0?'gain':'loss'}">${change(delta)}</text>`:''}</g>`;
  }).join('');
  const walls=[...view.solids.values()].flat().map(box).join('');
  const cuts=plan.openings.map(o=>{
    const cut=view.cuts.get(o.id);
    return cut?opening(cut,o.kind):'';
  }).join('');
  const left=office?50:0, right=office?9950:11200, bottom=office?5950:7600;
  const old=applied.divider[0]+width/2;
  const teams=office ? plan.items.map(({footprint:[x,y]},i)=>
    `<text class="team" x="${x+700}" y="${y-75}">${i<6?'A':'B'}${i%6+1}</text>`).join('') : '';
  const travel=office?'M0 50V2600M0 3500V5950':'M0 0V3400';
  return `<g fill="#282d30">${walls}</g>${cuts}
    <g class="dimensions"><text x="${right/2}" y="-975">Clear widths · ${office?'one':'two'} 100 mm partition${office?'':'s'} excluded</text>${dimension(left,x,-570)}${dimension(x+width,office?right:8000,-570)}
    ${office?'':dimension(8100,right,-570)}${dimension(left,right,bottom+545)}
    <g transform="rotate(-90)">${dimension(-bottom,-left,-615)}
    ${office?'':dimension(-3400,0,right+690)+dimension(-4600,-3500,right+690)+dimension(-7600,-4700,right+690)}</g></g>
    <g class="labels">${labels}${office?teams:'<text x="2020" y="6240">Kitchen</text><text class="size" x="2020" y="6465">Part of Living</text>'}</g>
    ${applied.divider[0]!==x?`<path transform="translate(${old} 0)" class="ghost" d="${travel}"/>`:''}
    <path transform="translate(${x+width/2} 0)" class="highlight" d="${travel}"/>
    ${current.shortfall>0?`<g class="collision"><path d="M3500 3400v-465" stroke="#a22e18" stroke-width="30"/><rect x="2340" y="2020" width="1080" height="360" rx="55"/><text x="2880" y="2250">${current.shortfall} mm short</text></g>`:''}
    ${gap<0?`<g class="collision"><rect class="footprint" x="4150" y="350" width="1600" height="2000" rx="55"/><rect x="4290" y="1150" width="1320" height="370" rx="65"/><text x="4950" y="1395">${-gap} mm overlap</text></g>`:''}`;
}
