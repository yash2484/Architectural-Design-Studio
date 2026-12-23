import {handing} from '../../packages/plan/door.ts';
import {axis} from '../../packages/plan/geometry.ts';
import {furnitureBounds} from '../../packages/plan/furniture.ts';
import {fixtureFurnitureKindById} from '../furnishings.ts';
import type {Item,Opening,Plan,Wall} from '../../packages/plan/model.ts';
import {TopologyError} from '../../packages/plan/topology.ts';
import {escapeText} from './drawing.ts';

export function field(id:string,label:string,value:number|string){
  return `<label>${label}<input id="${id}" ${typeof value==='number'?'inputmode="numeric"':'maxlength="60"'} value="${escapeText(String(value))}"></label>`;
}

function choice(id:string,label:string,options:Record<string,string>,selected:string){
  const entries=Object.entries(options).map(([value,name])=>`<option value="${value}" ${value===selected?'selected':''}>${name}</option>`);
  return `<label>${label}<select id="${id}">${entries.join('')}</select></label>`;
}

export function wallFields(wall:Wall){
  const r=axis(wall);
  const ends=r.horizontal?['Left','Right']:['Top','Bottom'];
  const [start,end]=r.sign>0?ends:ends.reverse();
  return `<p>${r.horizontal?'Horizontal':'Vertical'} · Measured between endpoints</p>
    <div class="pair">${field('length','Length (mm)',r.max-r.min)}${choice('fixed','Keep fixed',{start:start??'',end:end??''},'start')}</div>
    ${field('delta',`Move ${r.horizontal?'down':'right'} by (mm)`,0)}${field('thickness','Thickness (mm)',wall.thickness)}`;
}

export function roomFields(name:string,size:{width:number;height:number}|undefined){
  const title=field('roomName','Room name',name);
  if(!size)return `${title}<p>For an irregular room, select a wall to adjust its position.</p>`;
  return `${title}<p>Clear size between finished faces</p>
    <div class="pair">${field('clearWidth','Width (mm)',size.width)}${choice('fixedX','Keep fixed',{min:'Left',max:'Right'},'min')}</div>
    <div class="pair">${field('clearDepth','Depth (mm)',size.height)}${choice('fixedY','Keep fixed',{min:'Top',max:'Bottom'},'min')}</div>`;
}

export function openingFields(o:Opening,wall:Wall){
  const r=axis(wall),{hinge,swing}=handing(o,r.horizontal);
  const start=r.horizontal?(r.sign>0?'left':'right'):(r.sign>0?'top':'bottom');
  return `<p>Measured from the ${start} end of the wall</p>
    <div class="pair">${field('offset','Offset (mm)',o.offset)}${field('width','Width (mm)',o.width)}</div>
    ${o.kind==='door'?`<div class="pair">${choice('hinge','Hinge',r.horizontal?{min:'Left',max:'Right'}:{min:'Top',max:'Bottom'},hinge)}
    ${choice('swing','Opens toward',r.horizontal?{negative:'Top',positive:'Bottom'}:{negative:'Left',positive:'Right'},swing)}</div>`:''}`;
}

export function furnitureFields(item:Item){
  const [,,w,h]=furnitureBounds(item),kind=item.kind??fixtureFurnitureKindById(item.id);
  return `<p>${kind?.replace('-',' ')??'Furniture'} · rotate by 90° with R</p>
    <div class="pair">${field('itemWidth','Width (mm)',w)}${field('itemHeight','Depth (mm)',h)}</div><button type="button" data-rotate ${item.locked?'disabled':''}>Rotate 90°</button>`;
}

export function caption(plan:Plan,id:string){
  const room=plan.rooms.find(r=>r.id===id);
  if(room)return `Room · ${room.name}`;
  const wall=plan.walls.find(w=>w.id===id);
  if(wall){
    const r=axis(wall);
    const name=/^wall-[0-9a-f]{8}$/.test(id)?`Wall ${plan.walls.indexOf(wall)+1}`:id.replaceAll('-',' ');
    return `${name[0]?.toUpperCase()}${name.slice(1)} · ${r.max-r.min} mm`;
  }
  const o=plan.openings.find(item=>item.id===id);
   if(!o){
     const item=plan.items.find(candidate=>candidate.id===id);
     if(item){
       const [,,w,h]=furnitureBounds(item),kind=item.kind??fixtureFurnitureKindById(item.id);
       const matches=plan.items.filter(candidate=>(candidate.kind??fixtureFurnitureKindById(candidate.id))===kind);
       const number=matches.length>1?` ${matches.indexOf(item)+1}`:'';
       return `${kind?.replace('-',' ')??'Furniture'}${number} · ${w} × ${h} mm`;
     }
     return 'Element';
   }
  const number=plan.openings.filter(item=>item.kind===o.kind).indexOf(o)+1;
  return `${o.kind[0]?.toUpperCase()}${o.kind.slice(1)} ${number} · ${o.width} mm`;
}

export function explain(plan:Plan,e:unknown){
  const reason=e instanceof Error?e.message:String(e);
  if(e instanceof TopologyError){
    if(e.code==='hole')return 'Connect the new wall to a room boundary. A room cannot surround a separate wall or enclosed space.';
    if(e.code==='overlap')return 'The walls overlap. Snap the end to the other wall’s axis or leave a clear gap.';
    if(e.code==='thickness')return 'Enter a whole wall thickness from 1 to 1,000,000 mm.';
  }
  if(reason==='Missing room name')return 'Enter a room name or choose Release name to remove it.';
  if(reason==='Move would change a junction'||reason==='Move crosses a parallel wall'||reason==='Inverted wall')return 'This move would change how the walls join. Try a smaller move or change the fixed side.';
  if(reason.startsWith('Invalid or overlapping opening'))return 'The opening goes beyond the wall or overlaps another opening. Reduce its width or adjust its offset.';
  if(reason.startsWith('Invalid opening'))return 'Use a positive width and an offset of zero or more.';
  if(reason.startsWith('A junction intersects'))return 'The opening crosses a wall junction. Move it away from the join or reduce its width.';
  if(reason.startsWith('Move crosses an opening on '))return `This move would cross an opening on ${caption(plan,reason.slice('Move crosses an opening on '.length))}. Move the opening first or change the fixed side.`;
  if(reason.startsWith('Changed locked element '))return `${caption(plan,reason.slice('Changed locked element '.length))} is locked. Unlock it first or change the fixed side.`;
  if(reason.startsWith('Wall crosses the anchor'))return 'The wall would cross the room label. Move a different boundary or release the name first.';
  if(reason.includes('lost its enclosure'))return 'The room would lose its enclosure or label. Choose a smaller change or release the name first.';
  return reason;
}
