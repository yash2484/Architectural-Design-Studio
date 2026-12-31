import type {analyze} from '../../packages/plan/engine.ts';
import {furnitureForm,furnitureKind,furnitureObstacleBoxes} from '../../packages/plan/furniture.ts';
import type {Box,FurnitureKind,Item,Plan} from '../../packages/plan/model.ts';

/** A plan with its analysis, before or after a change. */
export interface State {readonly plan:Plan;readonly view:ReturnType<typeof analyze>}

/** What belongs at a wall. The number is the side of its back before any turn: up, right, down or left. A bathtub has none. */
const BACK:Readonly<Partial<Record<FurnitureKind,0|1|2|3|undefined>>>={
  counter:0,'sink-counter':0,'hob-counter':0,fridge:0,'wall-cabinet':0,'tall-cabinet':0,wardrobe:0,'chest-of-drawers':0,bookshelf:0,
  'tv-unit':0,console:0,toilet:0,shower:0,'washing-machine':0,vanity:1,mirror:0,bathtub:undefined,'wall-light':0,'mirror-light':0,
  'air-conditioner':0,tv:0,'water-heater':0,
};
/** How far from a wall something still stands against it, in millimetres. */
const NEAR_MM=20;

/** The sides of an item, clockwise from the top, that have a wall behind at least half of their length. */
function touching(box:Box,walls:readonly Box[]):boolean[]{
  const [x,y,w,h]=box,n=NEAR_MM;
  const strips:Box[]=[[x,y-n,w,2*n],[x+w-n,y,2*n,h],[x,y+h-n,w,2*n],[x-n,y,2*n,h]];
  return strips.map(([left,top,width,height],side)=>{
    let covered=0;
    for(const [u,v,a,b] of walls){
      const dx=Math.min(left+width,u+a)-Math.max(left,u),dy=Math.min(top+height,v+b)-Math.max(top,v);
      // The edge itself may lie on either side of the wall face, so touching counts here.
      if(side%2?dx>=0&&dy>0:dy>=0&&dx>0)covered+=side%2?dy:dx;
    }
    return covered*2>=(side%2?h:w);
  });
}
const turnedBox=(item:Item):Box=>{
  const {rotation,footprint:[x,y,w,h]}=furnitureForm(item);
  return rotation%180?[x+(w-h)/2,y+(h-w)/2,h,w]:[x,y,w,h];
};
const wallsOf=({plan,view}:State)=>furnitureObstacleBoxes(plan,[...view.solids.values()].flat(),view.cuts);

/** A drag compares many previews with one saved plan, which never changes in place. */
const STOOD=new WeakMap<State['view'],Map<string,boolean[]>>();
function stood(before:State){
  const known=STOOD.get(before.view);
  if(known)return known;
  const walls=wallsOf(before),found=new Map(before.plan.items.filter(item=>Object.hasOwn(BACK,furnitureKind(item)??''))
    .map(item=>[item.id,touching(turnedBox(item),walls)] as const).filter(([,sides])=>sides.includes(true)));
  STOOD.set(before.view,found);
  return found;
}

/**
 * What stood against a wall before a wall changed and does not any more. A counter in a corner still touches the other
 * wall with its narrow end, so the side of its back decides.
 */
export function leftBehind(before:State,after:State):Item[]{
  if(before.plan.walls===after.plan.walls)return [];
  const sides=stood(before),walls=wallsOf(after);
  return after.plan.items.filter(item=>{
    const old=sides.get(item.id);
    if(!old)return false;
    const now=touching(turnedBox(item),walls),back=BACK[furnitureKind(item) as FurnitureKind];
    if(!now.includes(true))return true;
    const behind=back===undefined?-1:(back+furnitureForm(item).rotation/90)%4;
    return old[behind]===true&&!now[behind];
  });
}
