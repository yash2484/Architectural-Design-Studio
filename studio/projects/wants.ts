import {SIDES,type Brief,type Side} from '../../packages/layout/brief.ts';
import {feetAndInches,squareFeet} from '../../packages/plan/units.ts';
import {inFeet,lengths} from '../units.ts';
import {roomLength} from './begin.ts';

const USUAL_FEET={width:'36',depth:'26'};
/** The answers in the form, as they were typed or chosen. */
export interface Wants {
  readonly width:string;readonly depth:string;
  readonly bedrooms:2|3;readonly kitchen:'open'|'separate';
  readonly entry:Side;readonly neighbours:readonly Side[];
  /** Wishes about places. A layout may miss them. */
  readonly outlook:Side|'';readonly together:boolean;readonly bath:boolean;readonly door:boolean;
  /** Smallest areas in square metres. A layout has to have them. */
  readonly living:string;readonly main:string;
}
export const USUAL:Wants={width:'11',depth:'8',bedrooms:2,kitchen:'open',entry:'south',neighbours:[],outlook:'',together:false,bath:false,door:false,living:'',main:''};
/** The answers to begin with. A size is a round number in the units that are shown. */
export const usual=():Wants=>inFeet()?{...USUAL,...USUAL_FEET}:USUAL;
export type Field=keyof Wants;

const SMALLEST=4000,LARGEST=30_000;
/** Square metres as people type them, in square millimetres. */
export function squareMetres(text:string):number|undefined{
  const found=/^\s*(\d{1,3})(?:[.,](\d{1,2}))?\s*(?:m²|m2|m)?\s*$/.exec(text);
  return found?Number(found[1])*1e6+Number((found[2]??'').padEnd(2,'0'))*1e4:undefined;
}

/** A floor area as it is typed in the units that are shown, in whole square millimetres. */
export function typedArea(text:string):number|undefined{
  if(!inFeet())return squareMetres(text);
  const found=/^\s*(\d{1,4}(?:[.,]\d)?)\s*(?:sq\.? ?ft\.?|ft²|ft2)?\s*$/i.exec(text)?.[1];
  return found?Math.round(Number(found.replace(',','.'))*92_903.04):undefined;
}

/** What the search is asked for, or the first answer that it cannot use. */
export function briefOf(wants:Wants):Brief|{readonly field:Field;readonly problem:string}{
  const sizes={width:roomLength(wants.width),depth:roomLength(wants.depth)};
  for(const field of ['width','depth'] as const){
    const size=sizes[field];
    if(size===undefined)return {field,problem:`Enter the ${field} in ${inFeet()?`feet, for example 32 or 32' 6"`:'metres, for example 9.5'}.`};
    if(size<SMALLEST||size>LARGEST)return {field,problem:`The ${field} has to be between ${inFeet()?'14 and 98 feet':`${SMALLEST/1000} and ${LARGEST/1000} m`}.`};
  }
  if(wants.neighbours.length===SIDES.length)return {field:'neighbours',problem:'Leave at least one side free. The rooms need windows.'};
  if(wants.outlook&&wants.neighbours.includes(wants.outlook))return {field:'outlook',problem:`The living room cannot look ${wants.outlook}, because another home is there.`};
  const areas:{-readonly [key in keyof NonNullable<Brief['areas']>]:NonNullable<Brief['areas']>[key]}={};
  for(const [field,room,name] of [['living','living','living room'],['main','bedroom-1','main bedroom']] as const){
    if(!wants[field].trim())continue;
    const min=typedArea(wants[field]);
    if(!min)return {field,problem:`Enter the area of the ${name} in square ${inFeet()?'feet, for example 270':'metres, for example 25'}, or leave it empty.`};
    areas[room]={min};
  }
  const near:NonNullable<Brief['near']>[number][]=[];
  if(wants.together){near.push({rooms:['bedroom-1','bedroom-2'],how:'wall'});if(wants.bedrooms===3)near.push({rooms:['bedroom-2','bedroom-3'],how:'wall'});}
  if(wants.bath)near.push({rooms:['bedroom-1','bath'],how:'wall'});
  if(wants.door&&wants.kitchen==='separate')near.push({rooms:['kitchen','living'],how:'door'});
  return {
    version:1,width:sizes.width as number,depth:sizes.depth as number,bedrooms:wants.bedrooms,bathrooms:1,kitchen:wants.kitchen,entry:wants.entry,
    ...wants.neighbours.length&&{neighbours:SIDES.filter(side=>wants.neighbours.includes(side))},
    ...Object.keys(areas).length&&{areas},...near.length&&{near},...wants.outlook&&{outlook:wants.outlook},
  };
}

const size=(mm:number)=>inFeet()?feetAndInches(mm):String(mm/1000);
const floor=(mm2:number|undefined)=>mm2===undefined?'':inFeet()?String(Math.round(squareFeet(mm2)*10)/10):String(mm2/1e6);
/** The answers for a brief, so that a changed one can be taken over into the form. */
export function wantsOf(brief:Brief):Wants{
  const wish=(a:string,b:string)=>brief.near?.some(({rooms})=>rooms.includes(a as never)&&rooms.includes(b as never))??false;
  return {
    width:size(brief.width),depth:size(brief.depth),bedrooms:brief.bedrooms,kitchen:brief.kitchen,entry:brief.entry,neighbours:brief.neighbours??[],
    outlook:brief.outlook??'',together:wish('bedroom-1','bedroom-2'),bath:wish('bedroom-1','bath'),door:wish('kitchen','living'),
    living:floor(brief.areas?.living?.min),main:floor(brief.areas?.['bedroom-1']?.min),
  };
}

/** The request in one line, above the answer to it. */
export function told({width,depth,bedrooms,kitchen,entry}:Brief){
  return `${inFeet()?lengths(width,depth):`${width/1000} × ${depth/1000} m`} · ${bedrooms} bedrooms · ${kitchen==='open'?'Open':'Separate'} kitchen · Front door in the ${entry}`;
}
