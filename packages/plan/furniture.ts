import type {Box,FurnitureKind,Item,Plan,Point} from './model.ts';

/** How high doors reach in millimetres above the floor. The plan stores no heights, so every door shares this. */
export const DOOR_HEAD_MM=2100;
/** How high every room is, for the same reason. */
export const CEILING_MM=2700;

/**
 * `high` is the most a kind reaches above the floor at any size and `low` is its underside, both in millimetres.
 * Without `low` it stands on the floor. `flat` lies on the floor and is never in the way. `tucks` may stand under
 * anything with `room` below its top. `rests` stands on the top that is under it, and `high` counts from there.
 */
interface Fit {readonly high:number;readonly low?:number;readonly flat?:true;readonly tucks?:true;readonly room?:true;readonly rests?:true}
/** How each kind fits with its surroundings. The engine accepts exactly the kinds listed here. */
const FIT:Readonly<Record<FurnitureKind,Fit>>={
  bed:{high:1060},nightstand:{high:850},wardrobe:{high:2120},'chest-of-drawers':{high:900},
  sofa:{high:800},armchair:{high:790},'coffee-table':{high:400},'side-table':{high:830},'tv-unit':{high:1370},
  bookshelf:{high:1900},console:{high:1220},bench:{high:530},rug:{high:20,flat:true},'round-rug':{high:20,flat:true},
  plant:{high:1390},
  'dining-table':{high:740,room:true},'dining-chair':{high:810,tucks:true},'bar-stool':{high:690,tucks:true},
  counter:{high:900},'sink-counter':{high:1150},'hob-counter':{high:920},island:{high:900,room:true},fridge:{high:1850},
  'wall-cabinet':{low:1400,high:2100},'tall-cabinet':{high:2100},
  bathtub:{high:710},shower:{high:2060},toilet:{high:810},vanity:{high:1070},'washing-machine':{high:850},
  // Between the tap of a washbasin and the light above it.
  mirror:{low:1080,high:1930},
  // An air conditioner hangs above wardrobes, and a water heater above showers and doors. A TV hangs above a chest of drawers.
  'air-conditioner':{low:2200,high:2500},'water-heater':{low:2100,high:2550},tv:{low:900,high:1600},
  // Its motor is the lowest part. The blades turn above the head of anyone who stands under it.
  'ceiling-fan':{low:2380,high:CEILING_MM},
  desk:{high:730,room:true},'office-chair':{high:1000,tucks:true},
  'floor-lamp':{high:1560},'table-lamp':{high:420,rests:true},
  // A chandelier ends above doors and wardrobes. Bar pendants end above the head of a visitor. A pendant hangs lower,
  // over its table. Without one it is in the way like a wall cabinet.
  'ceiling-light':{low:2590,high:CEILING_MM},chandelier:{low:2120,high:CEILING_MM},'bar-pendants':{low:1750,high:CEILING_MM},pendant:{low:1600,high:CEILING_MM},
  'wall-light':{low:1500,high:1720},'mirror-light':{low:1950,high:2010},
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
/** The radius of the corners of a dining table. */
export const tableCorner=(w:number,d:number)=>Math.min(300,Math.min(w,d)*0.224);
/** The middles of the pendants on one rail, from the middle of its width. A longer rail has more, from two to four. */
export function pendantsAlong(w:number):readonly number[]{
  const n=Math.max(2,Math.min(4,Math.round(w/470)));
  return Array.from({length:n},(_,i)=>(i-(n-1)/2)*w/n);
}
/** The ends of the six arms of a chandelier, as shares of the way from its middle to the edges. They reach all four. */
export const chandelierArms:readonly {readonly across:number;readonly along:number}[]=
  [[1,0],[0.5,1],[-0.5,1],[-1,0],[-0.5,-1],[0.5,-1]].map(([across=0,along=0])=>({across,along}));

/** Where the blades of a ceiling fan point, in degrees clockwise from the right as the plan shows them. */
export const FAN_BLADES:readonly number[]=[-90,30,150];

const fit=(item:Item):Fit=>{const kind=furnitureKind(item);return kind?FIT[kind]:{high:Infinity};};
export const liesFlat=(item:Item)=>fit(item).flat===true;
/** The heights an item takes up above the floor, in millimetres. `restingHeight` tells how much higher a table lamp stands. */
export const furnitureHeights=(item:Item):readonly [low:number,high:number]=>{const {low=0,high}=fit(item);return [low,high];};
export const hangs=(item:Item)=>furnitureHeights(item)[0]>0;
/** Whether an item in the path of a door stops it. */
export const blocksDoors=(item:Item)=>!liesFlat(item)&&furnitureHeights(item)[0]<DOOR_HEAD_MM;
/** Whether an item hangs from the ceiling and not on a wall. */
export const hangsFromCeiling=(item:Item)=>hangs(item)&&furnitureHeights(item)[1]===CEILING_MM;
/** Drawing order from the floor up: rugs, then what tucks under a top, then what stands, then what can stand on that, then what hangs. */
export const furnitureLayer=(item:Item)=>{const {flat,tucks,rests,low}=fit(item);return flat?0:tucks?1:low??(rests?3:2);};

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

/**
 * A top that a table lamp can stand on, in millimetres above the floor. `corner` holds the radii of its corners along its
 * width and depth. `taken` is the part of its width that something fixed takes up, measured from its middle.
 */
interface Top {readonly high:number;readonly corner?:(w:number,d:number)=>readonly [number,number];readonly taken?:(w:number)=>readonly [from:number,to:number]|undefined}
const about=(middle:number,width:number)=>[middle-width/2,middle+width/2] as const;
const TOPS:Readonly<Partial<Record<FurnitureKind,Top>>>={
  desk:{high:730},'dining-table':{high:740,corner:(w,d)=>[tableCorner(w,d),tableCorner(w,d)]},'coffee-table':{high:400,corner:(w,d)=>[w/2,d/2]},
  console:{high:780},'chest-of-drawers':{high:818},counter:{high:895},island:{high:895},
  'tv-unit':{high:460,taken:w=>about(0,Math.min(1500,w*0.66))},
  'sink-counter':{high:895,taken:w=>w<FITTED_COUNTER_MM?undefined:about(-w*0.035,Math.min(540,w*0.6))},
  'hob-counter':{high:895,taken:w=>w<FITTED_COUNTER_MM?undefined:about(w<HOB_BESIDE_MM?0:-w*0.103,Math.min(760,w*0.74))},
};
/** The foot of a table lamp, as a share of its shade. */
export const LAMP_FOOT=0.5;
export const rests=(item:Item)=>fit(item).rests===true;

/** A box in the plan as someone sees it who faces the front of an item, from the middle of the item. */
function seenFrom(item:Item,[x,y,w,h]:Box):Box{
  const {rotation,footprint:[u,v,a,b]}=furnitureForm(item),dx=x+w/2-u-a/2,dy=y+h/2-v-b/2;
  const [cx,cy]=rotation===90?[dy,-dx]:rotation===180?[-dx,-dy]:rotation===270?[-dy,dx]:[dx,dy],[wide,deep]=rotation%180?[h,w]:[w,h];
  return [cx-wide/2,cy-deep/2,wide,deep];
}
function holds(item:Item,{corner}:Top,p:Point):boolean{
  const [x,y]=seenFrom(item,[p.x,p.y,0,0]),[,,w,d]=furnitureForm(item).footprint,[rx,ry]=corner?.(w,d)??[0,0];
  const dx=Math.max(0,Math.abs(x)-w/2+rx),dy=Math.max(0,Math.abs(y)-d/2+ry);
  return Math.abs(x)<=w/2&&Math.abs(y)<=d/2&&(!dx||!dy||(dx/rx)**2+(dy/ry)**2<=1);
}
/**
 * How high above the floor an item stands. A table lamp stands on a table, counter or chest when its whole foot has room
 * there, also across the joint of two counters. Everything else, and a lamp with nothing under it, stands on the floor.
 */
export function restingHeight({items}:Pick<Plan,'items'>,item:Item):number{
  if(!rests(item))return 0;
  const box=furnitureBounds(item),[x,y,w,h]=box,cx=x+w/2,cy=y+h/2,dx=w*LAMP_FOOT/2,dy=h*LAMP_FOOT/2;
  const tops=items.flatMap(other=>{const kind=furnitureKind(other),top=kind&&TOPS[kind];return top&&overlap(box,furnitureBounds(other))?[{other,top}]:[];});
  const under=[[-dx,-dy],[dx,-dy],[-dx,dy],[dx,dy]].map(([u=0,v=0])=>Math.max(0,...tops.filter(({other,top})=>holds(other,top,{x:cx+u,y:cy+v})).map(({top})=>top.high)));
  return under.every(high=>high===under[0])?under[0] as number:0;
}
/** Whether something that rests on a top of height `at` is clear of an item that has a top itself or belongs under one. */
function clears(item:Item,at:number,other:Item):boolean{
  if(!at)return false;
  if(fit(other).tucks)return true;
  const kind=furnitureKind(other),top=kind&&TOPS[kind],part=top?.taken?.(furnitureForm(other).footprint[2]);
  if(!top||top.high>at)return false;
  const [x,,w]=seenFrom(other,furnitureBounds(item));
  return !part||x>=part[1]||x+w<=part[0];
}

/** What hangs flat on the wall over a console. Only the plant on the console reaches higher, and that stands in front of it. */
const OVER_CONSOLE:ReadonlySet<FurnitureKind|undefined>=new Set<FurnitureKind>(['mirror','tv']);
const overConsole=(flat:Item,other:Item)=>OVER_CONSOLE.has(furnitureKind(flat))&&furnitureKind(other)==='console';

/** What each item is in the way of, by the items it was compared with. They never change in place, so a moving wall has nothing to compare again. */
const CLASHES=new WeakMap<Plan['items'],Map<Item,readonly Item[]>>();
/** The other items that this one is in the way of. */
export function furnitureClashes({items}:Pick<Plan,'items'>,item:Item):readonly Item[]{
  const known=CLASHES.get(items)??new Map<Item,readonly Item[]>(),found=known.get(item)??clashesAmong(items,item);
  CLASHES.set(items,known.set(item,found));
  return found;
}
function clashesAmong(items:Plan['items'],item:Item):Item[]{
  const own=fit(item),box=furnitureBounds(item),[low,high]=furnitureHeights(item),at=restingHeight({items},item);
  if(own.flat)return [];
  return items.filter(other=>{
    if(other.id===item.id||!overlap(box,furnitureBounds(other)))return false;
    const its=fit(other),[itsLow,itsHigh]=furnitureHeights(other),itsAt=restingHeight({items},other);
    return at+low<itsAt+itsHigh&&itsAt+itsLow<at+high&&!(its.flat||own.tucks&&its.room||own.room&&its.tucks||clears(item,at,other)||clears(other,itsAt,item)||overConsole(item,other)||overConsole(other,item));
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
