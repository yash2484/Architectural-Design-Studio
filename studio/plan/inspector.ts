import {handing} from '../../packages/plan/door.ts';
import {axis} from '../../packages/plan/geometry.ts';
import {furnitureBounds} from '../../packages/plan/furniture.ts';
import type {Item,Opening,Plan,Wall} from '../../packages/plan/model.ts';
import {length,lengths,plain,unitOf} from '../units.ts';
import {escapeText} from './drawing.ts';
import {kindTitle,objectName} from './names.ts';

export function field(id:string,label:string,value:string){
  return `<label>${label}<input id="${id}" maxlength="60" value="${escapeText(value)}"></label>`;
}
/** A field for a length. It keeps the exact one, because feet and inches show it rounded. The number keys of a phone have no marks for feet. */
export function lengthField(id:string,label:string,mm:number){
  return `<label>${label} (${unitOf()})<input id="${id}" ${unitOf()==='mm'?'inputmode="numeric"':'autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="40"'} data-mm="${mm}" value="${escapeText(plain(mm))}"></label>`;
}

/** A list. With `keep` the choice is about the next change and not a part of the plan. */
export function choice(id:string,label:string,options:Record<string,string>,selected:string,keep=false){
  const entries=Object.entries(options).map(([value,name])=>`<option value="${value}" ${value===selected?'selected':''}>${name}</option>`);
  return `<label>${label}<select id="${id}"${keep?' data-keep':''}>${entries.join('')}</select></label>`;
}

export function wallFields(wall:Wall){
  const r=axis(wall);
  const ends=r.horizontal?['Left','Right']:['Top','Bottom'];
  const [start,end]=r.sign>0?ends:ends.reverse();
  return `<p>${r.horizontal?'Runs across':'Runs up and down'} · Length from wall centre to wall centre</p>
    <div class="pair">${lengthField('length','Length',r.max-r.min)}${choice('fixed','Keep fixed',{start:start??'',end:end??''},'start',true)}</div>
    ${lengthField('delta',`Move ${r.horizontal?'down':'right'} by`,0)}${lengthField('thickness','Thickness',wall.thickness)}`;
}

export function roomFields(name:string,size:{width:number;height:number}|undefined){
  const title=field('roomName','Room name',name);
  if(!size)return `${title}<p>This room is not a rectangle. Select one of its walls to change its size.</p>`;
  return `${title}<p>Inside size, wall to wall</p>
    <div class="pair">${lengthField('clearWidth','Width',size.width)}${choice('fixedX','Keep fixed',{min:'Left',max:'Right'},'min',true)}</div>
    <div class="pair">${lengthField('clearDepth','Depth',size.height)}${choice('fixedY','Keep fixed',{min:'Top',max:'Bottom'},'min',true)}</div>`;
}

export function openingFields(o:Opening,wall:Wall){
  const r=axis(wall),{hinge,swing}=handing(o,r.horizontal);
  const start=r.horizontal?(r.sign>0?'left':'right'):(r.sign>0?'top':'bottom');
  return `<p>Distance from the ${start} end of the wall</p>
    <div class="pair">${lengthField('offset','Distance',o.offset)}${lengthField('width','Width',o.width)}</div>
    ${o.kind==='door'?`<div class="pair">${choice('hinge','Hinge',r.horizontal?{min:'Left',max:'Right'}:{min:'Top',max:'Bottom'},hinge)}
    ${choice('swing','Opens toward',r.horizontal?{negative:'Top',positive:'Bottom'}:{negative:'Left',positive:'Right'},swing)}</div>`:''}`;
}

export function furnitureFields(item:Item){
  const [,,w,h]=furnitureBounds(item);
  return `<p>${kindTitle(item)} · turn by 90° with R</p>
    <div class="pair">${lengthField('itemWidth','Width',w)}${lengthField('itemHeight','Depth',h)}</div><button type="button" data-rotate ${item.locked?'disabled':''}>Rotate 90°</button>`;
}

/** A closed space that has no name yet. */
export const spaceFields=()=>`${field('roomName','Room name','')}<p>This space has no name yet. With a name it can have its own floor and walls.</p>`;

/** What an object is called in the list and in the heading, with its size as it stands. */
export function caption(plan:Plan,id:string){
  const room=plan.rooms.find(r=>r.id===id),wall=plan.walls.find(w=>w.id===id);
  if(room)return `Room · ${room.name}`;
  const name=objectName(plan,id),o=plan.openings.find(other=>other.id===id),item=plan.items.find(other=>other.id===id),plate=plan.plates?.find(other=>other.id===id);
  if(plate)return `${name} · ${length(plate.height)} high`;
  if(wall){const r=axis(wall);return `${name} · ${length(r.max-r.min)}`;}
  if(o)return `${name} · ${length(o.width)}`;
  if(!item)return name;
  const [,,w,h]=furnitureBounds(item);
  return `${name} · ${lengths(w,h)}`;
}
