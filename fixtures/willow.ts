import { previewProposal } from "../packages/plan/engine.ts";
import type { Box, FurnitureKind, Item, Opening, Plan, Wall } from "../packages/plan/model.ts";
import { bedrooms } from "./bedrooms.ts";

// Clear interior origin at the upper left. CAD uses the lower left, Y up.
export const width = 11200;
export const depth = 7600;
export type { Box } from "../packages/plan/model.ts";
export const furniture: readonly Box[] = [
  [550, 350, 1600, 2000], [bedrooms.rightBedStartMm, 350, 1600, 2000],
  [8500, 200, 2200, 950], [10500, 1600, 700, 1200],
  [0, 4700, 600, 2300], [0, 7000, 3350, 600], [1450, 5060, 1700, 750],
  [4930, 5160, 1340, 1800], [8190, 6500, 2180, 900], [8930, 5200, 990, 990],
];
const fixtureKinds:Readonly<Partial<Record<number,FurnitureKind>>>=
  {0:'bed',1:'bed',2:'bathtub',3:'vanity',4:'counter',5:'counter',6:'island',7:'dining-table',8:'sofa',9:'coffee-table'};
function wall(id:string,x:number,y:number,u:number,v:number,thickness=100):Wall {
  return {id,start:{x,y},end:{x:u,y:v},thickness};
}

// Runs start 100 mm before the inside datum, at the exterior wall centerline.
function opening(id:string,host:string,kind:Opening["kind"],position:number,size:number):Opening {
  return {id,host,kind,offset:position+100,width:size};
}

/** Willow as it was saved before the full catalog: ten items, with the other pieces drawn as fixed illustrations. */
export const earlierWillow: Plan = {
  revision:0,
  level:{id:"ground",elevation:0},
  walls:[
    wall("north",-100,-100,width+100,-100,200),
    wall("east",width+100,-100,width+100,depth+100,200),
    wall("south",-100,depth+100,width+100,depth+100,200),
    wall("west",-100,-100,-100,depth+100,200),
    wall("hall-top",-100,3450,width+100,3450),
    wall("hall-bottom",-100,4650,width+100,4650),
    wall("partition",3850,-100,3850,3450),
    wall("bath-wall",8050,-100,8050,3450),
  ],
  openings:[
    opening("entry","west","door",3550,900),
    opening("door-1","hall-top","door",bedrooms.leftDoorEndMm-900,900),
    opening("door-2","hall-top","door",6600,900),
    opening("door-bath","hall-top","door",8400,900),
    opening("living-entry","hall-bottom","passage",3650,3550),
    opening("north-1","north","window",700,2000),
    opening("north-2","north","window",5000,2000),
    opening("north-3","north","window",9200,1000),
    opening("east-1","east","window",5300,1500),
    opening("south-1","south","window",4200,2700),
    opening("south-2","south","window",7900,2700),
  ],
  rooms:[
    {id:"bedroom-1",name:"Bedroom 1",anchor:{x:1500,y:2820}},
    {id:"bedroom-2",name:"Bedroom 2",anchor:{x:5160,y:2820}},
    {id:"bath",name:"Bath",anchor:{x:9580,y:1980}},
    {id:"hall",name:"Entry",anchor:{x:1700,y:4120}},
    {id:"living",name:"Living",anchor:{x:8090,y:6010}},
  ],
  items:furniture.map((footprint,i)=>({id:`item-${i}`,footprint,...(fixtureKinds[i]?{kind:fixtureKinds[i]}:{})})),
};

/** An item that covers `box` in the plan. Its own width and depth swap on a sideways turn. */
export function piece(kind:FurnitureKind,[x,y,w,h]:Box,rotation:0|90|180|270=0):Omit<Item,"id"> {
  return {kind,footprint:rotation%180 ? [x+(w-h)/2,y+(h-w)/2,h,w] : [x,y,w,h],rotation};
}
export const around=(x:number,y:number,size:number):Box=>[x-size/2,y-size/2,size,size];
const seats=[5610,6060,6510];

/** The furnished home that new projects start with. The first ten items keep the IDs they have always had. */
export const willowPlan: Plan = {
  ...earlierWillow,
  furnished:true,
  items:[
    ...earlierWillow.items.slice(0,4),
    piece("sink-counter",[0,5400,600,1600],270),
    piece("hob-counter",[0,7000,3350,600],180),
    ...earlierWillow.items.slice(6),
    // Bedroom 1
    piece("rug",[260,1170,2180,1360]),
    piece("nightstand",[90,380,420,400]),
    piece("nightstand",[2200,380,420,400]),
    piece("plant",around(3180,470,600)),
    // Bedroom 2
    piece("round-rug",around(6720,1700,1120)),
    piece("nightstand",[bedrooms.rightBedStartMm+1650,380,420,400]),
    piece("wardrobe",[7400,1000,600,1300],90),
    piece("armchair",[6350,1310,740,700]),
    piece("floor-lamp",around(7200,1130,320)),
    piece("plant",around(7630,470,640)),
    // Bath
    piece("rug",[9150,1270,800,480]),
    piece("toilet",[8100,1550,680,400],270),
    piece("plant",around(10920,3110,480)),
    piece("washing-machine",[9720,2795,600,600],180),
    // Entry
    piece("rug",[1150,3940,2200,500]),
    piece("console",[1250,3505,1100,330]),
    piece("bench",[9700,4250,1200,340]),
    piece("plant",around(10930,3770,460)),
    // Kitchen and dining
    piece("fridge",[0,4700,600,700],270),
    ...[5400,6200].map(y=>piece("wall-cabinet",[0,y,350,800],270)),
    ...[5230,5640].map(y=>piece("bar-stool",around(3380,y,400))),
    piece("rug",[4400,4980,2400,2180]),
    ...seats.map(y=>piece("dining-chair",[4455,y-210,500,420],90)),
    ...seats.map(y=>piece("dining-chair",[6245,y-210,500,420],270)),
    piece("plant",around(4120,7280,560)),
    // Living
    piece("rug",[7880,4880,3080,2380]),
    piece("armchair",[10245,5160,770,820],270),
    piece("side-table",around(10880,6290,430)),
    piece("plant",around(10790,7160,720)),
    // Lights came last, so everything before them keeps its ID.
    piece("mirror-light",[11110,1900,90,600],90),
    piece("ceiling-light",around(9600,1700,400)),
    ...[1900,5600,9300].map(x=>piece("ceiling-light",around(x,4050,400))),
    piece("bar-pendants",[1600,5315,1400,240]),
    piece("pendant",around(5600,6060,500)),
    // Then a mirror over the washbasin
    piece("mirror",[11160,1850,40,700],90),
  ].map((item,i)=>({...item,id:`item-${i}`})),
};

/** The bedroom study, which draws its companion furniture itself. */
export function willow(offset: number) {
  const {plan,view} = previewProposal(earlierWillow,[{type:"moveWall",id:"partition",delta:offset}],earlierWillow.revision);
  const walls = [...view.solids.values()].flat();
  const partition = view.solids.get("partition")?.[0];
  const door = view.cuts.get("door-1");
  const bed = plan.items[1];
  if (!partition || !door || !bed) throw new Error("Incomplete bedroom study");
  const leftMm = partition[0];
  const areasMm2 = ["bedroom-1","bedroom-2"].map(id => {
    const face = view.faces.find(f=>f.room?.id===id);
    if (!face) throw new Error(`Missing room ${id}`);
    return face.areaMm2;
  });
  const bedOverlapMm = Math.max(0,leftMm+partition[2]-bed.footprint[0]);
  const doorShortfallMm = Math.max(0,door[0]+door[2]+bedrooms.doorReserveMm-leftMm);
  const windows:Box[] = [];
  const doors:number[] = [];
  const lines: {layer:string; x1:number; y1:number; x2:number; y2:number}[] = [];
  function line(layer:string, x1:number,y1:number,x2:number,y2:number) {
    lines.push({layer,x1,y1:depth-y1,x2,y2:depth-y2});
  }
  function outline(layer:string, [x,y,w,h]:Box) {
    line(layer,x,y,x+w,y);
    line(layer,x+w,y,x+w,y+h);
    line(layer,x+w,y+h,x,y+h);
    line(layer,x,y+h,x,y);
  }
  for (const wall of walls) outline("WALLS",wall);
  for (const item of plan.items) outline("FURNITURE",item.footprint);
  for (const o of plan.openings) {
    const cut = view.cuts.get(o.id);
    if (!cut) throw new Error(`Missing cut for ${o.id}`);
    const [x,y,w] = cut;
    if (o.kind === "window") {
      windows.push(cut);
      outline("OPENINGS",cut);
    } else if (o.host === "hall-top") {
      doors.push(x);
      line("OPENINGS",x,y,x,y-o.width);
    } else if (o.id === "entry") line("OPENINGS",x+w,y,x+w+o.width,y);
  }
  line("DIMENSIONS",0,-650,width,-650);
  line("DIMENSIONS",-650,0,-650,depth);
  for (const x of [0,width]) line("DIMENSIONS",x,-800,x,-350);
  for (const y of [0,depth]) line("DIMENSIONS",-800,y,-350,y);
  return {plan,view,leftMm,areasMm2,bedOverlapMm,doorShortfallMm,doors,windows,walls,lines};
}
