import {handing} from '../../packages/plan/door.ts';
import {axis} from '../../packages/plan/geometry.ts';
import {furnitureBounds} from '../../packages/plan/furniture.ts';
import type {Item,Opening,Plan,Wall} from '../../packages/plan/model.ts';
import {escapeText} from './drawing.ts';
import {kindTitle,objectName} from './names.ts';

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
  return `<p>${r.horizontal?'Runs across':'Runs up and down'} · Length from wall centre to wall centre</p>
    <div class="pair">${field('length','Length (mm)',r.max-r.min)}${choice('fixed','Keep fixed',{start:start??'',end:end??''},'start')}</div>
    ${field('delta',`Move ${r.horizontal?'down':'right'} by (mm)`,0)}${field('thickness','Thickness (mm)',wall.thickness)}`;
}

export function roomFields(name:string,size:{width:number;height:number}|undefined){
  const title=field('roomName','Room name',name);
  if(!size)return `${title}<p>This room is not a rectangle. Select one of its walls to change its size.</p>`;
  return `${title}<p>Inside size, wall to wall</p>
    <div class="pair">${field('clearWidth','Width (mm)',size.width)}${choice('fixedX','Keep fixed',{min:'Left',max:'Right'},'min')}</div>
    <div class="pair">${field('clearDepth','Depth (mm)',size.height)}${choice('fixedY','Keep fixed',{min:'Top',max:'Bottom'},'min')}</div>`;
}

export function openingFields(o:Opening,wall:Wall){
  const r=axis(wall),{hinge,swing}=handing(o,r.horizontal);
  const start=r.horizontal?(r.sign>0?'left':'right'):(r.sign>0?'top':'bottom');
  return `<p>Distance from the ${start} end of the wall</p>
    <div class="pair">${field('offset','Distance (mm)',o.offset)}${field('width','Width (mm)',o.width)}</div>
    ${o.kind==='door'?`<div class="pair">${choice('hinge','Hinge',r.horizontal?{min:'Left',max:'Right'}:{min:'Top',max:'Bottom'},hinge)}
    ${choice('swing','Opens toward',r.horizontal?{negative:'Top',positive:'Bottom'}:{negative:'Left',positive:'Right'},swing)}</div>`:''}`;
}

export function furnitureFields(item:Item){
  const [,,w,h]=furnitureBounds(item);
  return `<p>${kindTitle(item)} · turn by 90° with R</p>
    <div class="pair">${field('itemWidth','Width (mm)',w)}${field('itemHeight','Depth (mm)',h)}</div><button type="button" data-rotate ${item.locked?'disabled':''}>Rotate 90°</button>`;
}

/** What an object is called in the list and in the heading, with its size as it stands. */
export function caption(plan:Plan,id:string){
  const room=plan.rooms.find(r=>r.id===id),wall=plan.walls.find(w=>w.id===id);
  if(room)return `Room · ${room.name}`;
  const name=objectName(plan,id),o=plan.openings.find(other=>other.id===id),item=plan.items.find(other=>other.id===id);
  if(wall){const r=axis(wall);return `${name} · ${r.max-r.min} mm`;}
  if(o)return `${name} · ${o.width} mm`;
  if(!item)return name;
  const [,,w,h]=furnitureBounds(item);
  return `${name} · ${w} × ${h} mm`;
}
