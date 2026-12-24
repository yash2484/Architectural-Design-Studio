import type {Box,Item,Plan} from './model.ts';

const overlap=(a:Box,b:Box)=>a[0]<b[0]+b[2]&&a[0]+a[2]>b[0]&&a[1]<b[1]+b[3]&&a[1]+a[3]>b[1];

/** Axis-aligned world extent of a locally oriented furniture footprint. */
export function furnitureBounds(item:Item):Box{
  const [x,y,w,h]=item.footprint;
  return (item.rotation??0)%180===90?[x+(w-h)/2,y+(h-w)/2,h,w]:item.footprint;
}

/** A window cut is still occupied by wall for furniture and door swings; doors and passages stay open. */
export function furnitureObstacleBoxes(plan:Plan,wallBoxes:readonly Box[],cuts:ReadonlyMap<string,Box>):Box[]{
  return [...wallBoxes,...plan.openings.filter(opening=>opening.kind==='window').flatMap(opening=>{
    const cut=cuts.get(opening.id);return cut?[cut]:[];
  })];
}

/** Report strict positive-area wall or furniture intersections. */
export function furnitureCollisionIds(plan:Plan,wallBoxes:readonly Box[]):ReadonlySet<string>{
  const colliding=new Set<string>();
  for(const item of plan.items){
    const box=furnitureBounds(item);
    if(wallBoxes.some(other=>overlap(box,other))||plan.items.some(other=>other.id!==item.id&&overlap(box,furnitureBounds(other))))colliding.add(item.id);
  }
  return colliding;
}

/** Predict whether an item footprint intersects any derived wall solid or other furniture. */
export function furnitureCollides(plan:Plan,item:Item,wallBoxes:readonly Box[]):boolean{
  const box=furnitureBounds(item);
  return wallBoxes.some(other=>overlap(box,other))||plan.items.some(other=>other.id!==item.id&&overlap(box,furnitureBounds(other)));
}

/** Store local dimensions and orientation separately; rotating never accumulates rounding drift. */
export function rotateFurniture(item:Item){
  const rotation=(((item.rotation??0)+90)%360) as 0|90|180|270;
  return {...item,rotation};
}

/** Resize displayed world dimensions around the current item centre. */
export function resizeFurniture(item:Item,width:number,height:number):Item{
  const [x,y,w,h]=item.footprint,centerX=x+w/2,centerY=y+h/2,rotated=(item.rotation??0)%180===90;
  const localWidth=rotated?height:width,localHeight=rotated?width:height;
  return {...item,footprint:[centerX-localWidth/2,centerY-localHeight/2,localWidth,localHeight]};
}
