import type {Box,FurnitureKind,Item,Plan} from './model.ts';

/** How high doors reach in millimetres above the floor. The plan stores no heights, so every door shares this. */
export const DOOR_HEAD_MM=2100;

/**
 * `high` is the most a kind reaches above the floor at any size and `low` is its underside, both in millimetres.
 * Without `low` it stands on the floor. `flat` lies on the floor and is never in the way. `tucks` may stand under
 * anything with `room` below its top.
 */
interface Fit {readonly high:number;readonly low?:number;readonly flat?:true;readonly tucks?:true;readonly room?:true}
/** How each kind fits with its surroundings. The engine accepts exactly the kinds listed here. */
const FIT:Readonly<Record<FurnitureKind,Fit>>={
  bed:{high:1060},nightstand:{high:850},wardrobe:{high:2120},'chest-of-drawers':{high:900},
  sofa:{high:800},armchair:{high:790},'coffee-table':{high:400},'side-table':{high:830},'tv-unit':{high:1370},
  bookshelf:{high:1900},console:{high:1220},bench:{high:530},rug:{high:20,flat:true},'round-rug':{high:20,flat:true},
  'floor-lamp':{high:1560},plant:{high:1390},
  'dining-table':{high:740,room:true},'dining-chair':{high:810,tucks:true},'bar-stool':{high:690,tucks:true},
  counter:{high:900},'sink-counter':{high:1150},'hob-counter':{high:920},island:{high:900,room:true},fridge:{high:1850},
  'wall-cabinet':{low:1400,high:2100},'tall-cabinet':{high:2100},
  bathtub:{high:710},shower:{high:2060},toilet:{high:810},vanity:{high:1070},'washing-machine':{high:850},
  desk:{high:730,room:true},'office-chair':{high:1000,tucks:true},
};
export const FURNITURE_KINDS=Object.keys(FIT) as readonly FurnitureKind[];
export const isFurnitureKind=(kind:unknown):kind is FurnitureKind=>typeof kind==='string'&&Object.hasOwn(FIT,kind);

// The ten editable Willow pieces were first saved without a kind, then with both counters as plain `counter`.
const EARLIER:ReadonlyMap<string,FurnitureKind>=new Map([['item-0','bed'],['item-1','bed'],['item-2','bathtub'],['item-3','vanity'],
  ['item-4','sink-counter'],['item-5','hob-counter'],['item-6','island'],['item-7','dining-table'],['item-8','sofa'],['item-9','coffee-table']]);
/** An earlier Willow counter, whose sink or hob is part of the fixed illustrations. */
export const isEarlierCounter=({id,kind}:Item)=>(id==='item-4'||id==='item-5')&&(kind===undefined||kind==='counter');

/** What an item is, including items saved before every kind had a name. */
export function furnitureKind(item:Item):FurnitureKind|undefined{
  return item.kind===undefined||isEarlierCounter(item)?EARLIER.get(item.id)??item.kind:item.kind;
}

/** The kind, footprint and direction to build. Earlier counters always faced right with a sink and up with a hob. */
export function furnitureForm(item:Item):Pick<Item,'footprint'>&{readonly kind:FurnitureKind|undefined;readonly rotation:0|90|180|270}{
  const kind=furnitureKind(item),rotation=item.rotation??0,[x,y,w,h]=item.footprint;
  if(!isEarlierCounter(item))return {kind,rotation,footprint:item.footprint};
  if(kind==='hob-counter')return {kind,rotation:(rotation+180)%360 as 0|90|180|270,footprint:item.footprint};
  return {kind,rotation:(rotation+270)%360 as 0|90|180|270,footprint:[x+(w-h)/2,y+(h-w)/2,h,w]};
}

/** Details that depend on the width of an item, so that the plan and the 3D view change at the same size. */
export const TWO_PILLOWS_MM=1250;
export const FITTED_COUNTER_MM=560;
/** From this width a hob has cupboards beside its oven and stands to the side. */
export const HOB_BESIDE_MM=700;

const fit=(item:Item):Fit=>{const kind=furnitureKind(item);return kind?FIT[kind]:{high:Infinity};};
export const liesFlat=(item:Item)=>fit(item).flat===true;
/** The heights an item takes up above the floor, in millimetres. */
export const furnitureHeights=(item:Item):readonly [low:number,high:number]=>{const {low=0,high}=fit(item);return [low,high];};
export const hangs=(item:Item)=>furnitureHeights(item)[0]>0;
/** Whether an item in the path of a door stops it. */
export const blocksDoors=(item:Item)=>!liesFlat(item)&&furnitureHeights(item)[0]<DOOR_HEAD_MM;
/** Drawing order from the floor up: rugs, then what tucks under a top, then what stands, then what hangs. */
export const furnitureLayer=(item:Item)=>{const {flat,tucks,low}=fit(item);return flat?0:tucks?1:low?3:2;};

export const overlap=(a:Box,b:Box)=>a[0]<b[0]+b[2]&&a[0]+a[2]>b[0]&&a[1]<b[1]+b[3]&&a[1]+a[3]>b[1];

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
  return new Set(plan.items.filter(item=>furnitureCollides(plan,item,wallBoxes)).map(item=>item.id));
}

/** Whether an item stands in a wall. */
export const furnitureHitsWall=(item:Item,wallBoxes:readonly Box[])=>{
  const box=furnitureBounds(item);
  return !liesFlat(item)&&wallBoxes.some(other=>overlap(box,other));
};

/** What each item is in the way of, by the items it was compared with. They never change in place, so a moving wall has nothing to compare again. */
const CLASHES=new WeakMap<Plan['items'],Map<Item,readonly Item[]>>();
/** The other items that this one is in the way of. */
export function furnitureClashes({items}:Pick<Plan,'items'>,item:Item):readonly Item[]{
  const known=CLASHES.get(items)??new Map<Item,readonly Item[]>(),found=known.get(item)??clashesAmong(items,item);
  CLASHES.set(items,known.set(item,found));
  return found;
}
function clashesAmong(items:Plan['items'],item:Item):Item[]{
  const own=fit(item),box=furnitureBounds(item),[low,high]=furnitureHeights(item);
  if(own.flat)return [];
  return items.filter(other=>{
    if(other.id===item.id||!overlap(box,furnitureBounds(other)))return false;
    const its=fit(other),[itsLow,itsHigh]=furnitureHeights(other);
    return low<itsHigh&&itsLow<high&&!(its.flat||own.tucks&&its.room||own.room&&its.tucks);
  });
}

/** Predict whether an item footprint intersects any derived wall solid or other furniture. */
export function furnitureCollides(plan:Plan,item:Item,wallBoxes:readonly Box[]):boolean{
  return furnitureHitsWall(item,wallBoxes)||furnitureClashes(plan,item).length>0;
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
