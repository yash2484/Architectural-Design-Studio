import type {Point,Wall} from '../../packages/plan/model.ts';
import {inFeet,onGrid} from '../units.ts';

export interface SnapResult {point:Point;kind:'endpoint'|'axis'|'alignment'|'grid'|'free';reference?:Point}

/** Snap in screen-space tolerance while keeping all returned coordinates in integer mm. */
export function snapWall(p:Point,walls:readonly Wall[],mmPerPixel:number,start:Point|undefined,previous:SnapResult|undefined,enabled:boolean):SnapResult {
  const horizontal=start!==undefined&&Math.abs(p.x-start.x)>=Math.abs(p.y-start.y);
  const constrained=(point:Point):Point=>({x:Math.round(start&&!horizontal?start.x:point.x),y:Math.round(start&&horizontal?start.y:point.y)});
  const raw=constrained(p);
  if(!enabled)return {point:raw,kind:'free'};
  type Candidate={result:SnapResult;distance:number;rank:number};
  const candidates:Candidate[]=[];
  const add=(point:Point,kind:SnapResult['kind'],reference:Point,distance:number,rank:number,dimension?:'x'|'y')=>{
    const held=previous?.kind===kind&&previous.reference?.x===reference.x&&previous.reference?.y===reference.y
      &&(!dimension||previous.point[dimension]===reference[dimension]);
    // Retain the guide among peers, but let an endpoint take over from an axis.
    if(distance<=(held?12:8)*Math.max(0,mmPerPixel))candidates.push({result:{point:constrained(point),kind,reference},distance,rank:held?rank-.5:rank});
  };
  for(const wall of walls){
    for(const endpoint of [wall.start,wall.end]){
      // An endpoint must lie on the drawing axis to be reachable without moving the start.
      if(!start||(horizontal?endpoint.y===start.y:endpoint.x===start.x))
        add(endpoint,'endpoint',endpoint,Math.hypot(p.x-endpoint.x,p.y-endpoint.y),0);
    }
    const isHorizontal=wall.start.y===wall.end.y;
    const min=Math.min(isHorizontal?wall.start.x:wall.start.y,isHorizontal?wall.end.x:wall.end.y);
    const max=Math.max(isHorizontal?wall.start.x:wall.start.y,isHorizontal?wall.end.x:wall.end.y);
    const at=isHorizontal?wall.start.y:wall.start.x;
    const along=isHorizontal?raw.x:raw.y;
    if(along>=min&&along<=max){
      const target=isHorizontal?{x:along,y:at}:{x:at,y:along};
      if(!start||(horizontal?target.y===start.y:target.x===start.x))
        add(target,'axis',wall.start,Math.hypot(p.x-target.x,p.y-target.y),1);
    }
    for(const endpoint of [wall.start,wall.end]){
      for(const dimension of ['x','y'] as const){
        if(start&&(horizontal?dimension==='y':dimension==='x'))continue;
        const target={...raw,[dimension]:endpoint[dimension]};
        add(target,'alignment',endpoint,Math.abs(p[dimension]-endpoint[dimension]),2,dimension);
      }
    }
  }
  candidates.sort((a,b)=>a.rank-b.rank||a.distance-b.distance);
  if(candidates[0])return candidates[0].result;
  // Whole millimetres are not whole inches. Counted from where the wall starts, its length is still a round one.
  const from=inFeet()&&start||{x:0,y:0};
  return {point:constrained({x:from.x+onGrid(raw.x-from.x),y:from.y+onGrid(raw.y-from.y)}),kind:'grid'};
}

/** A corner of a rectangle, with the lines of walls that it lies on. */
export interface CornerSnap {point:Point;x?:number;y?:number}

/** Snaps a corner in both directions by itself, so that a rectangle lines up with walls on all four sides. */
export function snapCorner(p:Point,walls:readonly Wall[],mmPerPixel:number,start:Point|undefined,previous:CornerSnap|undefined,enabled:boolean):CornerSnap{
  if(!enabled)return {point:{x:Math.round(p.x),y:Math.round(p.y)}};
  const line=(dimension:'x'|'y')=>{
    let found:number|undefined,nearest=Infinity;
    for(const wall of walls)for(const at of [wall.start[dimension],wall.end[dimension]]){
      const off=Math.abs(p[dimension]-at);
      if(off<=(previous?.[dimension]===at?12:8)*mmPerPixel&&off<nearest){nearest=off;found=at;}
    }
    return found;
  };
  const x=line('x'),y=line('y'),from=inFeet()&&start||{x:0,y:0};
  return {point:{x:x??from.x+onGrid(p.x-from.x),y:y??from.y+onGrid(p.y-from.y)},...(x===undefined?{}:{x}),...(y===undefined?{}:{y})};
}
