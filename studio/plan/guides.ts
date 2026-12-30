import type {Item,Plan,Point} from '../../packages/plan/model.ts';
import {length as shown} from '../units.ts';
import {extent} from './drawing.ts';
import type {CornerSnap,SnapResult} from './snap.ts';

// What the plan shows about the next click, or about the end of a drag. `pixel` is the length of one on the screen, in millimetres.

const spot=({x,y}:Point,pixel:number)=>`<circle cx="${x}" cy="${y}" r="${pixel*5}" stroke="#2056d9" fill="white" stroke-width="${pixel*2}"/>`;
const aid=(from:Point,to:Point)=>`<path d="M${from.x} ${from.y}L${to.x} ${to.y}" stroke-dasharray="65 45" stroke="#2056d9" vector-effect="non-scaling-stroke"/>`;

/** The point that a wall goes to, and from its beginning the wall itself with its length. */
export function wallGuide({point:p,kind,reference}:SnapResult,start:Point|undefined,pixel:number){
  const segment=start?`<path class="highlight" d="M${start.x} ${start.y}L${p.x} ${p.y}"/><text x="${(p.x+start.x)/2}" y="${(p.y+start.y)/2-180}">${shown(Math.hypot(p.x-start.x,p.y-start.y))}</text>`:'';
  return `${kind==='alignment'&&reference?aid(reference,p):''}${segment}${spot(p,pixel)}`;
}

/** The corner of a room, with the lines of walls that it lies on. */
export function cornerGuide({point,x,y}:CornerSnap,plan:Plan,pixel:number){
  const {left,top,width,height}=extent(plan.walls);
  return `${x===undefined?'':aid({x,y:Math.min(top,point.y)},{x,y:Math.max(top+height,point.y)})}${y===undefined?'':aid({x:Math.min(left,point.x),y},{x:Math.max(left+width,point.x),y})}${spot(point,pixel)}`;
}

/** The rectangle that someone draws for a room. Without a size inside there is no room for it. */
export function roomGuide(p:Point,q:Point,inside:string){
  const [x,y,w,h]=[Math.min(p.x,q.x),Math.min(p.y,q.y),Math.abs(p.x-q.x),Math.abs(p.y-q.y)];
  // The middle belongs to the name of the room.
  return `<rect class="drawn${inside?'':' wrong'}" x="${x}" y="${y}" width="${w}" height="${h}"/>${inside?`<text x="${x+w/2}" y="${h>1600?y+450:y-200}">${inside} inside</text>`:''}`;
}

/** The outline of a piece in its real size, before the click that puts it there. */
export function itemGuide({footprint:[x,y,w,h],rotation=0}:Item){
  return `<rect class="coming" x="${-w/2}" y="${-h/2}" width="${w}" height="${h}" rx="40" transform="translate(${x+w/2} ${y+h/2}) rotate(${rotation})"/>`;
}

export const floorGuide=(outline:readonly Point[])=>`<polygon class="tint" points="${outline.map(({x,y})=>`${x},${y}`).join(' ')}"/>`;
