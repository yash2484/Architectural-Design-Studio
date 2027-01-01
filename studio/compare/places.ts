import type {Change,Comparison,Link,Side} from '../../packages/compare/index.ts';
import type {Box,Point} from '../../packages/plan/model.ts';
import {plateSpot} from '../../packages/plan/plates.ts';

/** What one difference is marked by in one plan: outlines, and the places of its number. Everything is in millimetres. */
export interface Places {readonly shapes:readonly (readonly Point[])[];readonly numbers:readonly Point[];/** Whether the shapes are whole rooms, which stay as clear as they are. */readonly rooms?:boolean;/** Where a wall or a piece was before, without a number. Only in the second plan. */readonly was:readonly (readonly Point[])[]}

const PAD=40;
/** Boxes as near as this to each other share one outline, such as a bed and its nightstands. */
const NEAR=260;
/** More places than this get no number of their own. The list has them all. */
const MOST_NUMBERS=4;
const corners=([x,y,w,h]:Box,pad=PAD):Point[]=>[{x:x-pad,y:y-pad},{x:x+w+pad,y:y-pad},{x:x+w+pad,y:y+h+pad},{x:x-pad,y:y+h+pad}];

/** Boxes that are near each other, each group as the box around all of it. */
function together(boxes:readonly Box[]):Box[]{
  const groups=[...boxes];
  for(let i=0;i<groups.length;i++)for(let j=i+1;j<groups.length;j++){
    const [x,y,w,h]=groups[i] as Box,[u,v,s,t]=groups[j] as Box;
    if(x-NEAR>u+s||u-NEAR>x+w||y-NEAR>v+t||v-NEAR>y+h)continue;
    const left=Math.min(x,u),top=Math.min(y,v);
    groups[i]=[left,top,Math.max(x+w,u+s)-left,Math.max(y+h,v+t)-top];
    // The larger box can reach others that were too far away before.
    groups.splice(j,1);i=-1;break;
  }
  return groups;
}
/** In the middle, and on a tall wall further up, where no door or other number usually is. */
const number=([x,y,w,h]:Box):Point=>({x:x+w/2,y:y+(h>2500&&w<500?h*.3:h/2)});
const first=<T>(links:readonly Link<T>[])=>links.flatMap(({a})=>a??[]),second=<T>(links:readonly Link<T>[])=>links.flatMap(({b})=>b??[]);
const both=<T>(which:'a'|'b',links:readonly Link<T>[])=>which==='a'?first(links):second(links);

function platesOf({plan}:Side,ids:readonly string[]):Box[]{
  return (plan.plates??[]).filter(({id})=>ids.includes(id)).map(plate=>{const {x,y}=plateSpot(plan,plate);return [x-110,y-110,220,220];});
}
function boxOf({plan,view,items,walls,openings}:Side,id:string):Box[]{
  const found=items.find(one=>one.id===id)??openings.find(one=>one.id===id)??walls.find(one=>one.id===id);
  if(found)return [found.box];
  const room=plan.rooms.find(one=>one.id===id),outline=view.faces.find(face=>room&&face.room===room)?.outline;
  return outline&&room?[[room.anchor.x-400,room.anchor.y-250,800,500]]:[];
}

/** The places of a difference in the first or the second plan. */
export function placesOf(all:Comparison,change:Change,which:'a'|'b'):Places{
  const side=all[which],old=(boxes:readonly Box[])=>which==='b'?boxes.map(box=>corners(box,0)):[];
  const boxes=(groups:readonly Box[],was:readonly Box[]=[]):Places=>({shapes:groups.map(box=>corners(box)),numbers:groups.slice(0,MOST_NUMBERS).map(number),was:old(was)});
  if(change.about==='wall'){
    // Only a wall that left its line leaves a place behind. The openings that went along show in both plans anyway.
    const gone=change.act==='changed'&&(change.shift.x||change.shift.y||change.longer)?first(change.walls).map(({box})=>box):[];
    return boxes(both(which,change.walls).map(({box})=>box),gone);
  }
  if(change.about==='opening')return boxes(together(both(which,change.openings).map(({box})=>box)));
  if(change.about==='item'){
    const moved=change.act==='changed'&&!change.swapped&&(change.shift.x||change.shift.y)?first(change.items).map(({box})=>box):[];
    return boxes(together(both(which,change.items).map(({box})=>box)),together(moved));
  }
  if(change.about==='plate')return boxes(platesOf(side,both(which,change.plates).map(({id})=>id)));
  if(change.about==='lock')return boxes(both(which,change.ids).flatMap(id=>boxOf(side,id)));
  const faces=change.rooms.flatMap(pair=>{const i=pair[which],face=i===undefined?undefined:side.view.faces[i];return face?[face]:[];});
  // The name of a room stands in the middle, so the number goes into the upper left corner.
  const corner=(outline:readonly Point[]):Point=>{const top=Math.min(...outline.map(({y})=>y)),left=Math.min(...outline.filter(({y})=>y===top).map(({x})=>x));return {x:left+330,y:top+330};};
  return {shapes:faces.map(({outline})=>outline),numbers:faces.slice(0,MOST_NUMBERS).map(({outline})=>corner(outline)),was:[],rooms:true};
}

/** Small things of which a home has many. They are only marked while their row is chosen. */
export const isQuiet=(change:Change)=>change.about==='lock'||change.about==='plate'&&change.plates.length>6;

/** The IDs that one difference is about, for outlining them in 3D. */
export function idsOf(all:Comparison,change:Change,which:'a'|'b'):readonly string[]{
  if(change.about==='wall')return both(which,change.walls).map(({id})=>id);
  if(change.about==='opening')return both(which,change.openings).map(({id})=>id);
  if(change.about==='item')return both(which,change.items).map(({id})=>id);
  if(change.about==='plate')return both(which,change.plates).map(({id})=>id);
  if(change.about==='lock')return both(which,change.ids);
  return change.rooms.flatMap(pair=>{const i=pair[which],room=i===undefined?undefined:all[which].view.faces[i]?.room;return room?[room.id]:[];});
}
