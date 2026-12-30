import {furnitureBounds} from '../../packages/plan/furniture.ts';
import type {Item,Point} from '../../packages/plan/model.ts';

export type Side='left'|'top'|'right'|'bottom';
export type Sides=ReadonlySet<Side>;
/** How near a wall a piece goes flush against it, and how far it has to come away before the wall lets go, in millimetres. */
const CATCH_MM=50,HOLD_MM=80;

/** The faces of the walls around a floor. The outline runs clockwise, so the floor lies to the right of every edge. */
function facesOf(outline:readonly Point[]){
  return outline.map((from,i)=>{
    const to=outline[(i+1)%outline.length] as Point,level=from.y===to.y;
    const side:Side=level?(to.x>from.x?'top':'bottom'):to.y>from.y?'right':'left';
    const [low,high]=level?[from.x,to.x]:[from.y,to.y];
    return {side,at:level?from.y:from.x,low:Math.min(low,high),high:Math.max(low,high)};
  });
}

/**
 * The item with its sides on the faces of the walls that it touches, enters or almost touches, and which sides those are.
 * `held` are the sides that lay on a wall a moment ago. Where the room is too small for the item there is no such place.
 */
export function flush(item:Item,outline:readonly Point[],held:Sides=new Set(),offGrid:Point={x:0,y:0}):{readonly item:Item;readonly sides:Sides}|undefined{
  const [x,y,w,h]=furnitureBounds(item),faces=facesOf(outline);
  let left=x,top=y;
  /** How far the item has to go from each wall beside it. More than zero is out of the wall. */
  const pushes=()=>faces.flatMap(face=>{
    const flat=face.side==='top'||face.side==='bottom',[from,to]=flat?[left,left+w]:[top,top+h];
    if(from>=face.high||to<=face.low)return [];
    const [near,size]=flat?[top,h]:[left,w],into=face.side==='top'||face.side==='left'?face.at-near:near+size-face.at;
    // Behind this wall with its whole length, the item is in another part of the room.
    return into>=size?[]:[{...face,flat,into}];
  });
  const put=({side,flat,into}:{side:Side;flat:boolean;into:number})=>{const by=side==='top'||side==='left'?into:-into;if(flat)top+=by;else left+=by;};
  // The smallest push goes first. At the inner corner of an L it often makes the other one unnecessary.
  for(let turn=0;turn<8;turn++){
    const next=pushes().filter(({into})=>into>0).sort((a,b)=>a.into-b.into)[0];
    if(!next)break;
    put(next);
  }
  for(const near of pushes().filter(({into})=>into<0).sort((a,b)=>b.into-a.into)){
    const before=[left,top] as const,now=pushes().find(({side,at,low})=>side===near.side&&at===near.at&&low===near.low);
    if(!now||now.into>=0)continue;
    // A tiny tremor can cross a whole grid step. Release a held side by
    // pointer distance, while still placing the released item on the grid.
    const drift={left:offGrid.x,right:-offGrid.x,top:offGrid.y,bottom:-offGrid.y}[near.side];
    if(held.has(near.side)?-now.into+drift>HOLD_MM:-now.into>CATCH_MM)continue;
    put(now);
    if(pushes().some(({into})=>into>0))[left,top]=before;
  }
  const last=pushes();
  if(last.some(({into})=>into>0))return undefined;
  const sides=new Set(last.filter(({into})=>into===0).map(({side})=>side));
  if(left===x&&top===y)return {item,sides};
  const [u,v,width,depth]=item.footprint;
  return {item:{...item,footprint:[u+left-x,v+top-y,width,depth]},sides};
}
