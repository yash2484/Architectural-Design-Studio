import {doorGeometry,intersectsSwing} from './door.ts';
import type {analyze} from './engine.ts';
import {blocksDoors,furnitureBounds,furnitureCollides,furnitureForm,furnitureObstacleBoxes,hangs,hangsFromCeiling,liesFlat} from './furniture.ts';
import {bounds,contains} from './geometry.ts';
import type {Box,Item,Plan} from './model.ts';

/** How far from the original a copy is tried, and in what steps, in millimetres. */
const REACH_MM=4000,STEP_MM=50;
/** The steps in which the whole room is looked through afterwards. */
const SEARCH_MM=100;

/**
 * A copy of an item beside it, in the same room. It takes the nearest place where it overlaps nothing and is out of the
 * way of doors, first to the sides of the item and then in front and behind, and after that anywhere in the room. What hangs on a wall stays there, and a rug in a
 * full room lies partly on the original. With no free place it goes right next to the item, where the usual warning tells what it overlaps.
 */
export function duplicateFurniture(plan:Plan,item:Item,id:string,view:ReturnType<typeof analyze>):Item{
  // An item from an early project is known by its ID, so the copy has to say what it is.
  const {kind,rotation,footprint}=furnitureForm(item),{locked:_,...rest}=item;
  const copy:Item={...rest,id,...(kind?{kind}:{}),rotation,footprint};
  const [x,y,w,h]=furnitureBounds(copy),centre={x:Math.round(x+w/2),y:Math.round(y+h/2)};
  const room=view.faces.find(face=>contains(face.outline,centre))?.outline;
  const obstacles=furnitureObstacleBoxes(plan,[...view.solids.values()].flat(),view.cuts);
  const doors=!blocksDoors(copy)?[]:plan.openings.flatMap(opening=>{
    const cut=view.cuts.get(opening.id),host=plan.walls.find(wall=>wall.id===opening.host);
    return opening.kind==='door'&&cut&&host?[doorGeometry(opening,cut,host.start.y===host.end.y)]:[];
  });
  const turned=([dx,dy]:readonly [number,number]):readonly [number,number]=>rotation===90?[-dy,dx]:rotation===180?[-dx,-dy]:rotation===270?[dy,-dx]:[dx,dy];
  const sides=([[1,0],[-1,0],[0,1],[0,-1]] as const).slice(0,hangs(copy)&&!hangsFromCeiling(copy)?2:4).map(turned);
  const at=([dx,dy]:readonly [number,number],gap:number):Item=>({...copy,footprint:[footprint[0]+dx*(w+gap),footprint[1]+dy*(h+gap),footprint[2],footprint[3]]});
  const inside=(box:Box)=>!room||[box[0]+1,box[0]+box[2]-1].every(px=>[box[1]+1,box[1]+box[3]-1].every(py=>contains(room,{x:px,y:py})));
  for(let gap=0;gap<=REACH_MM;gap+=STEP_MM)for(const side of sides){
    const placed=at(side,gap),box=furnitureBounds(placed);
    if(inside(box)&&!furnitureCollides(plan,placed,obstacles)&&!doors.some(door=>intersectsSwing(door,box)))return placed;
  }
  if(room&&(!hangs(copy)||hangsFromCeiling(copy))&&!liesFlat(copy)){
    const {minX,minY,maxX,maxY}=bounds(room),places:{dx:number;dy:number;far:number}[]=[];
    for(let dx=Math.ceil((minX-x)/SEARCH_MM)*SEARCH_MM;x+dx+w<=maxX;dx+=SEARCH_MM)for(let dy=Math.ceil((minY-y)/SEARCH_MM)*SEARCH_MM;y+dy+h<=maxY;dy+=SEARCH_MM)places.push({dx,dy,far:Math.hypot(dx,dy)});
    for(const {dx,dy} of places.sort((a,b)=>a.far-b.far)){
      const placed:Item={...copy,footprint:[footprint[0]+dx,footprint[1]+dy,footprint[2],footprint[3]]},box=furnitureBounds(placed);
      if(inside(box)&&!furnitureCollides(plan,placed,obstacles)&&!doors.some(door=>intersectsSwing(door,box)))return placed;
    }
  }
  // A rug may lie on another one, so it goes as far as the room lets it.
  if(liesFlat(copy))for(let gap=-STEP_MM;gap>-Math.max(w,h);gap-=STEP_MM){
    for(const side of sides)if(-gap<(side[0]?w:h)&&inside(furnitureBounds(at(side,gap))))return at(side,gap);
  }
  return at(sides.find(side=>inside(furnitureBounds(at(side,0))))??sides[0] as readonly [number,number],0);
}
