import {contains} from '../../packages/plan/geometry.ts';
import type {Point} from '../../packages/plan/model.ts';

// Places for the marks on the page of switches and sockets, in millimetres on the paper.

export type Area=readonly [left:number,top:number,right:number,bottom:number];
/** Something on the drawing that a mark had better leave free. A higher cost keeps marks farther away. */
export interface Keep {readonly box:Area;readonly cost:number}
/** Where marks can go. `walls` has the windows too, because a mark on a window belongs to nothing. */
export interface Ground {readonly zone:Area;readonly walls:readonly Area[];readonly keep:readonly Keep[]}
/** A place on the face of a wall that needs a mark. `nx` and `ny` point into the room. */
export interface Seat extends Point {readonly nx:number;readonly ny:number;readonly radius:number;readonly room:readonly Point[]|undefined}

/** Space between two marks, and between a mark and the wall. */
const APART=.4,OFF=1.1;
/** Costs in millimetres: a mark goes this much farther away before it does the other thing. */
const ON_WALL=60,NOT_IN_ROOM=40,THROUGH_WALL=15,ACROSS=12,HIDES=8;
/** From this cost on a place anywhere on the drawing may be better. */
const POOR=30;

export const meets=(a:Area,b:Area)=>a[0]<b[2]&&b[0]<a[2]&&a[1]<b[3]&&b[1]<a[3];
export const within=(a:Area,b:Area)=>a[0]>=b[0]&&a[1]>=b[1]&&a[2]<=b[2]&&a[3]<=b[3];
export const around=({x,y}:Point,w:number,h=w):Area=>[x-w/2,y-h/2,x+w/2,y+h/2];
const inRoom=(room:readonly Point[],[a,b,c,d]:Area)=>[[a,b],[c,b],[c,d],[a,d]].every(([x,y])=>contains(room,{x:x as number,y:y as number}));
/** Whether a box is in a room as a whole, also where a corner of the room comes into it. */
export const boxInRoom=(room:readonly Point[],box:Area)=>inRoom(room,box)&&room.every((p,i)=>{const q=room.at(i-1) as Point;return !meets(box,[Math.min(p.x,q.x)-.01,Math.min(p.y,q.y)-.01,Math.max(p.x,q.x)+.01,Math.max(p.y,q.y)+.01]);});
/** How far a point is from a line between two others. */
function toLine(p:Point,a:Point,b:Point){
  const dx=b.x-a.x,dy=b.y-a.y,long=dx*dx+dy*dy,at=long?Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/long)):0;
  return Math.hypot(a.x+at*dx-p.x,a.y+at*dy-p.y);
}
const turn=(a:Point,b:Point,c:Point)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
const cross=(a:Point,b:Point,c:Point,d:Point)=>turn(a,b,c)*turn(a,b,d)<0&&turn(c,d,a)*turn(c,d,b)<0;
/** Whether a line passes through a box. */
export function lineMeets(a:Point,b:Point,box:Area){
  if(!meets([Math.min(a.x,b.x)-.01,Math.min(a.y,b.y)-.01,Math.max(a.x,b.x)+.01,Math.max(a.y,b.y)+.01],box))return false;
  const steps=Math.max(2,Math.ceil(Math.hypot(b.x-a.x,b.y-a.y)/.4));
  for(let i=1;i<=steps;i++){const x=a.x+(b.x-a.x)*i/steps,y=a.y+(b.y-a.y)*i/steps;if(x>box[0]&&x<box[2]&&y>box[1]&&y<box[3])return true;}
  return false;
}

/** Steps along and away from the wall around the usual place of a mark, the nearest first. */
const STEPS=Array.from({length:17*65},(_,i)=>({along:(i%65-32)*.6,deep:Math.floor(i/65)})).map(step=>({...step,way:Math.abs(step.along)+step.deep*.8})).sort((a,b)=>a.way-b.way);
const REACH=2*(32*.6+4);
interface Place extends Point {/** What it costs at least, which is how far it is. */ readonly way:number;cost?:number}
/** The middles of all marks. None covers another one, and each is as near to its place as it can be without hiding anything. */
export function placeMarks(seats:readonly Seat[],{zone,walls,keep}:Ground):Point[]{
  const costOf=(seat:Seat,at:Place,near:readonly Area[]):number=>{
    const {radius:r,room}=seat,box=around(at,2*r+.3);
    if(!within(box,zone))return Infinity;
    let cost=at.way;
    if(near.some(wall=>meets(box,wall)))cost+=ON_WALL;else if(room&&!inRoom(room,box))cost+=NOT_IN_ROOM;
    for(const one of keep)if(meets(box,one.box))cost+=one.cost;
    for(const other of seats)if(other!==seat&&Math.hypot(other.x-at.x,other.y-at.y)<r+.7)cost+=HIDES;
    // Just off the wall, because the place itself is on its face.
    const from={x:seat.x+seat.nx*.3,y:seat.y+seat.ny*.3};
    return near.some(wall=>lineMeets(from,at,wall))?cost+THROUGH_WALL:cost;
  };
  const close=seats.map((seat):readonly Place[]=>STEPS.map(({along,deep,way})=>{const off=seat.radius+OFF+deep;return {x:seat.x+seat.nx*off+seat.ny*along,y:seat.y+seat.ny*off+seat.nx*along,way};}));
  const nearby=seats.map(seat=>{const box=around(seat,2*REACH);return walls.filter(wall=>meets(box,wall));});
  const everywhere=new Map<Seat,readonly Place[]>();
  const anywhere=(seat:Seat)=>{
    const known=everywhere.get(seat);
    if(known)return known;
    const found:Place[]=[],{radius:r}=seat;
    for(let x=zone[0]+r+.2;x<=zone[2]-r-.2;x+=r)for(let y=zone[1]+r+.2;y<=zone[3]-r-.2;y+=r)found.push({x,y,way:Math.hypot(x-seat.x,y-seat.y)});
    everywhere.set(seat,found.sort((a,b)=>a.way-b.way));
    return found;
  };
  const placed:(Point|undefined)[]=seats.map(()=>undefined);
  const best=(seat:Seat,own:number,places:readonly Place[],near:readonly Area[])=>{
    let least=Infinity,found:Place|undefined;
    for(const at of places){
      if(at.way>=least)break;
      at.cost??=costOf(seat,at,near);
      let cost=at.cost;
      if(cost>=least)continue;
      for(const [i,other] of placed.entries()){
        if(!other||i===own)continue;
        const its=seats[i] as Seat;
        if(Math.hypot(other.x-at.x,other.y-at.y)<seat.radius+its.radius+APART){cost=Infinity;break;}
        if(cost>=least)break;
        if(toLine(at,its,other)<seat.radius+.3)cost+=ACROSS;
        if(toLine(other,seat,at)<its.radius+.3)cost+=ACROSS;
        if(cross(seat,at,its,other))cost+=ACROSS;
      }
      if(cost<least){least=cost;found=at;}
    }
    return {least,found};
  };
  // First one after another, then each again now that the others are there, until all stay.
  for(let round=0,moved=true;moved&&round<4;round++){moved=false;for(const [i,seat] of seats.entries()){
    const here=best(seat,i,close[i] as readonly Place[],nearby[i] as readonly Area[]),wide=here.least<POOR?undefined:best(seat,i,anywhere(seat),walls);
    const found=wide&&wide.least<here.least?wide.found:here.found;
    // Only a page that is full of marks leaves no place at all.
    const was=placed[i],now=found?{x:found.x,y:found.y}:{x:Math.max(zone[0]+seat.radius,Math.min(zone[2]-seat.radius,seat.x)),y:Math.max(zone[1]+seat.radius,Math.min(zone[3]-seat.radius,seat.y))};
    if(was?.x!==now.x||was.y!==now.y)moved=true;
    placed[i]=now;
  }}
  return placed as Point[];
}

/** Something small beside an item, such as the letter of a lamp: the best of many places around it. */
export function placeBeside(item:Area,w:number,h:number,zone:Area,cost:(box:Area,at:Point)=>number):Point|undefined{
  const middle={x:(item[0]+item[2])/2,y:(item[1]+item[3])/2},half={x:Math.min(3,(item[2]-item[0])/2),y:Math.min(3,(item[3]-item[1])/2)};
  let least=Infinity,found:Point|undefined;
  for(let away=0;away<=24;away++)for(let angle=0;angle<16;angle++){
    if(away*.7>=least)return found;
    const turned=(angle-1)*Math.PI/8,cos=Math.cos(turned),sin=Math.sin(turned),reach=Math.min((half.x+w/2+.3)/Math.max(.001,Math.abs(cos)),(half.y+h/2+.3)/Math.max(.001,Math.abs(sin)))+away*.7;
    const at={x:middle.x+cos*reach,y:middle.y+sin*reach},box=around(at,w,h);
    if(!within(box,zone))continue;
    const all=away*.7+angle*.01+cost(box,at);
    if(all<least){least=all;found=at;}
  }
  return found;
}
