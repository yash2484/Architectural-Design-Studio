import { measurePartition } from "../packages/plan/partition.ts";
import { bedrooms } from "./bedrooms.ts";

// Clear interior origin at the upper left. CAD uses the lower left, Y up.
export const width = 11200;
export const depth = 7600;
export type Box = readonly [x: number, y: number, w: number, h: number];
export const furniture: readonly Box[] = [
  [550, 350, 1600, 2000], [bedrooms.rightBedStartMm, 350, 1600, 2000],
  [8500, 200, 2200, 950], [10500, 1600, 700, 1200],
  [0, 4700, 600, 2300], [0, 7000, 3350, 600], [1450, 5060, 1700, 750],
  [4930, 5160, 1340, 1800], [8190, 6500, 2180, 900], [8930, 5200, 990, 990],
];
export const doors = [bedrooms.leftDoorEndMm - 900, 6600, 8400];
export const windows: readonly Box[] = [
  [700,-200,2000,200], [5000,-200,2000,200], [9200,-200,1000,200],
  [11200,5300,200,1500], [4200,7600,2700,200], [7900,7600,2700,200],
];

export function willow(offset: number) {
  const result = measurePartition(bedrooms, offset);
  const walls: Box[] = [
    [-200,-200,900,200], [2700,-200,2300,200], [7000,-200,2200,200], [10200,-200,1200,200],
    [-200,0,200,3550], [-200,4450,200,3150], [11200,0,200,5300], [11200,6800,200,800],
    [-200,7600,4400,200], [6900,7600,1000,200], [10600,7600,800,200],
    [result.leftMm,0,bedrooms.thicknessMm,bedrooms.depthMm], [8000,0,100,3400],
    [0,3400,2600,100], [3500,3400,3100,100], [7500,3400,900,100], [9300,3400,1900,100],
    [0,4600,3650,100], [7200,4600,4000,100],
  ];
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
  for (const item of furniture) outline("FURNITURE",item);
  for (const window of windows) outline("OPENINGS",window);
  for (const x of doors) line("OPENINGS",x,3400,x,2500);
  line("OPENINGS",0,3550,900,3550);
  line("DIMENSIONS",0,-650,width,-650);
  line("DIMENSIONS",-650,0,-650,depth);
  for (const x of [0,width]) line("DIMENSIONS",x,-800,x,-350);
  for (const y of [0,depth]) line("DIMENSIONS",-800,y,-350,y);
  return {...result, walls, lines};
}
