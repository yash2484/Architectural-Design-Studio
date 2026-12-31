import {furnitureBounds,furnitureKind,hangs,hangsFromCeiling,liesFlat} from '../../packages/plan/furniture.ts';
import {axis,contains} from '../../packages/plan/geometry.ts';
import type {FurnitureKind,Item,Point} from '../../packages/plan/model.ts';
import type {State} from './against.ts';

type Turn=0|90|180|270;
/** A clear stretch of a wall as a room sees it. Something with this turn has its back at `at`. */
interface Face {readonly turn:Turn;readonly at:number;readonly from:number;readonly to:number}

/** How far behind the face of a wall a point still means this face, in millimetres. */
const BEHIND_MM=300;

/** Mirrors, wall lights, wall cabinets, TVs, air conditioners and water heaters. Their back belongs on a wall, wherever they are put. */
export const hangsOnWall=(item:Item)=>hangs(item)&&!hangsFromCeiling(item);

const middle=(item:Item):Point=>{const [x,y,w,h]=item.footprint;return {x:x+w/2,y:y+h/2};};
/** The wall lies above an item without a turn, then to its right, below and to its left. */
const lengthwise=(turn:Turn)=>turn%180?'y' as const:'x' as const;
const outward=(turn:Turn)=>turn===0||turn===270?1:-1;

/** Whether the back of an item is on this stretch of wall. */
function backOn(face:Face,item:Item):boolean{
  const turn=item.rotation??0,{x,y}=middle(item),[along,over]=turn%180?[y,x]:[x,y];
  return face.turn===turn&&Math.abs(over-outward(turn)*item.footprint[3]/2-face.at)<=1&&along>=face.from&&along<=face.to;
}

/** The faces of all walls, with `depth` in front of them free of other walls. Doors, passages and windows interrupt them. */
function facesFor({plan,view}:State,depth:number):Face[]{
  // An opening that begins right at a corner leaves no wall there, and still has to stay free.
  const boxes=[...[...view.solids.values()].flat(),...view.cuts.values()],raw=new Map<string,Face[]>();
  for(const wall of plan.walls){
    const {horizontal}=axis(wall);
    for(const [x,y,w,h] of view.solids.get(wall.id)??[]){
      const [from,to]=horizontal?[x,x+w]:[y,y+h];
      for(const face of horizontal?[{turn:0,at:y+h},{turn:180,at:y}] as const:[{turn:270,at:x+w},{turn:90,at:x}] as const){
        const key=`${face.turn} ${face.at}`;
        raw.set(key,[...raw.get(key)??[],{...face,from,to}]);
      }
    }
  }
  return [...raw.values()].flatMap(parts=>{
    // Walls in one line are one wall to whoever looks at them.
    const joined:Face[]=[];
    for(const part of parts.sort((a,b)=>a.from-b.from)){
      const last=joined.at(-1);
      if(last&&part.from<=last.to)joined[joined.length-1]={...last,to:Math.max(last.to,part.to)};else joined.push(part);
    }
    return joined.flatMap(face=>{
      const [low,high]=outward(face.turn)>0?[face.at,face.at+depth]:[face.at-depth,face.at];
      let clear=[face];
      for(const [x,y,w,h] of boxes){
        const [from,to,near,far]=face.turn%180?[y,y+h,x,x+w]:[x,x+w,y,y+h];
        if(near<high&&far>low)clear=clear.flatMap(part=>from>=part.to||to<=part.from?[part]:[{...part,to:from},{...part,from:to}].filter(rest=>rest.to>rest.from));
      }
      return clear;
    });
  });
}

/** A drag asks for each step, and the plan under it never changes in place. */
const KNOWN=new WeakMap<State['view'],Map<number,readonly Face[]>>();
function facesOf(state:State,depth:number):readonly Face[]{
  const known=KNOWN.get(state.view)??new Map<number,readonly Face[]>(),found=known.get(depth)??facesFor(state,depth);
  KNOWN.set(state.view,known.set(depth,found));
  return found;
}

/** The item with its back at a face, and its middle `along` it. */
function backTo(face:Face,item:Item,along:number):Item{
  const [,,width,depth]=item.footprint,way=lengthwise(face.turn),at={x:0,y:0,[way]:along,[way==='x'?'y':'x']:face.at+outward(face.turn)*depth/2};
  // The plan keeps whole millimetres, or halves where a turn needs them.
  return {...item,rotation:face.turn,footprint:[Math.round((at.x-width/2)*2)/2,Math.round((at.y-depth/2)*2)/2,width,depth]};
}
/** The place on a face nearest to the wanted one where all of the item has wall behind it. */
const within=(face:Face,width:number,wanted:number)=>Math.max(face.from+width/2,Math.min(face.to-width/2,wanted));

interface Wish {
  /** Where the middle of the item should be while its turn stays the same. On another wall it goes to the point itself. */
  readonly centre?:Point;
  /** Only walls that need this turn. */
  readonly turn?:Turn;
  /** How close the middle of something at the same wall catches it, in millimetres. */
  readonly catches?:number;
}
/** The item on the wall nearest to a point, in the room of that point. Without a wall that is wide enough there is none. */
export function hang(item:Item,point:Point,state:State,{centre,turn,catches=0}:Wish={}):Item|undefined{
  const [,,width,depth]=item.footprint,outlineAt=(at:Point)=>state.view.faces.find(({outline})=>contains(outline,at))?.outline;
  const room=outlineAt({x:Math.round(point.x),y:Math.round(point.y)});
  let best:{readonly face:Face;readonly along:number;readonly far:number}|undefined;
  for(const face of facesOf(state,depth)){
    if(turn!==undefined&&face.turn!==turn||face.to-face.from<width)continue;
    const way=lengthwise(face.turn),across=way==='x'?'y':'x',front=(point[across]-face.at)*outward(face.turn);
    if(front<-BEHIND_MM||!room&&front>0)continue;
    const wanted=(centre&&face.turn===(item.rotation??0)?centre:point)[way];
    const along=within(face,width,wanted);
    const far=Math.hypot(front,Math.max(0,face.from-point[way],point[way]-face.to));
    if(best&&best.far<=far)continue;
    const spot={x:0,y:0,[way]:Math.round(along),[across]:face.at+outward(face.turn)};
    if(room?contains(room,spot):outlineAt(spot))best={face,along,far};
  }
  if(!best)return undefined;
  const {face}=best,way=lengthwise(face.turn);
  let {along}=best,nearest=catches;
  for(const other of state.plan.items){
    if(!catches||other.id===item.id||liesFlat(other)||hangsFromCeiling(other))continue;
    const [x,y,w,h]=furnitureBounds(other),[start,size,near,far]=way==='x'?[x,w,y,y+h]:[y,h,x,x+w],off=Math.abs(start+size/2-along);
    // Only what stands or hangs at this wall counts.
    if(near>face.at+100||far<face.at-100||off>nearest||start+size/2<face.from+width/2||start+size/2>face.to-width/2)continue;
    nearest=off;along=start+size/2;
  }
  return backTo(face,item,along);
}

/** Whether the back of an item is on a wall now. */
export function isHung(item:Item,state:State):boolean{
  return facesOf(state,item.footprint[3]).some(face=>backOn(face,item));
}
/** The same item on the next wall of its room, clockwise. */
export function hangOnNext(item:Item,state:State):Item|undefined{
  for(const more of [90,180,270]){
    const found=hang(item,middle(item),state,{turn:((item.rotation??0)+more)%360 as Turn});
    if(found)return found;
  }
  return undefined;
}
/** An item with another size or a step further, on the stretch of wall where it hung `before`, however far the step goes. Where that is too short there is none. */
export function hangAgain(item:Item,before:Item,state:State):Item|undefined{
  const [,,width,depth]=item.footprint,face=facesOf(state,depth).find(each=>each.to-each.from>=width&&backOn(each,before));
  return face&&backTo(face,item,within(face,width,middle(item)[lengthwise(face.turn)]));
}
/** What does not go to the middle of what is below it. Cabinets stand in rows, and an air conditioner goes wherever the wall has room. */
const FREE:ReadonlySet<FurnitureKind|undefined>=new Set<FurnitureKind>(['wall-cabinet','air-conditioner']);
/** Whether something goes to the middle of what is below it, as lights, mirrors, TVs and water heaters do. */
export const centres=(item:Item)=>!FREE.has(furnitureKind(item));
/** The direction along the wall of something that hangs there. */
export const slides=(item:Item)=>lengthwise(item.rotation??0);
