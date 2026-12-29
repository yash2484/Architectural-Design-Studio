import type {Edit} from '../../packages/plan/engine.ts';
import {typedLength} from '../../packages/plan/units.ts';
import {inFeet} from '../units.ts';

/** Metres as people type them, with a point or a comma, in whole millimetres. */
export function metres(text:string):number|undefined{
  const found=/^\s*(\d{1,3})(?:[.,](\d{1,3}))?\s*m?\s*$/.exec(text);
  return found?Number(found[1])*1000+Number((found[2]??'').padEnd(3,'0')):undefined;
}

/** The size of a room or a home as it is typed in the units that are shown. A number alone means metres or feet here. */
export function roomLength(text:string):number|undefined{
  if(!inFeet())return metres(text);
  return typedLength(/^\s*\d+(?:[.,]\d+)?\s*$/.test(text)?`${text.trim().replace(',','.')}'`:text);
}

/** What a first room can measure inside. A larger number is most likely a mistake, such as centimetres. */
const SMALLEST=1000,LARGEST=30_000,THICK=200;

/** A rectangular room of this clear size with four outside walls around it, or what is wrong with a number. */
export function firstRoom(width:string,depth:string,name:string,nextId:(kind:string)=>string):{readonly edits:Edit[]}|{readonly field:'width'|'depth';readonly problem:string}{
  const sizes={width:roomLength(width),depth:roomLength(depth)};
  for(const field of ['width','depth'] as const){
    const size=sizes[field];
    if(size===undefined)return {field,problem:`Enter the ${field} in ${inFeet()?`feet, for example 14 or 14' 6"`:'metres, for example 4.5'}.`};
    if(size<SMALLEST||size>LARGEST)return {field,problem:`The ${field} has to be between ${inFeet()?'4 and 98 feet':`${SMALLEST/1000} and ${LARGEST/1000} m`}.`};
  }
  const [w,h]=[sizes.width as number,sizes.depth as number],near=-THICK/2,right=w-near,bottom=h-near;
  const corners=[{x:near,y:near},{x:right,y:near},{x:right,y:bottom},{x:near,y:bottom}];
  const walls=corners.map((start,i):Edit=>({type:'createWall',wall:{id:nextId('wall'),start,end:corners[(i+1)%4] as typeof start,thickness:THICK}}));
  return {edits:[...walls,{type:'assignRoom',room:{id:nextId('room'),name:name.trim()||'Room 1',anchor:{x:Math.round(w/2),y:Math.round(h/2)}}}]};
}
