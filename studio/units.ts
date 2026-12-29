import {feetAndInches,metresSquared,squareFeet,typedLength} from '../packages/plan/units.ts';

/**
 * How lengths and areas are shown and typed. Plans always hold millimetres, so this is a habit of whoever sits here: the
 * browser keeps it, and a plan that goes to somebody else does not carry it along.
 */
export type Units='metric'|'feet';
const KEY='plan-studio-units';
let now:Units='metric';
export const units=()=>now,inFeet=()=>now==='feet';
export function useUnits(next:Units){now=next;}
/** Storage can be closed to the page. Then the choice lasts until the page is closed. */
export function recallUnits(){try{if(localStorage.getItem(KEY)==='feet')now='feet';}catch{/* Metric it is. */}}
export function keepUnits(){try{localStorage.setItem(KEY,now);}catch{/* It has to be chosen again next time. */}}

/** A length as the text of a field, whose label says the unit in metric. */
export const plain=(mm:number)=>inFeet()?feetAndInches(mm):String(mm);
/** A length by itself, such as 3500 mm or 11' 5 13/16". */
export const length=(mm:number)=>inFeet()?feetAndInches(mm):`${mm} mm`;
export const lengths=(a:number,b:number,between=' × ')=>inFeet()?`${feetAndInches(a)}${between}${feetAndInches(b)}`:`${a}${between}${b} mm`;
export const area=(mm2:number)=>inFeet()?`${squareFeet(mm2).toFixed(1)} sq ft`:`${metresSquared(mm2).toFixed(2)} m²`;
export const signed=(value:number)=>value>0?'+':value<0?'−':'';
export const change=(mm2:number)=>signed(mm2)+area(Math.abs(mm2));
/** What stands behind the name of a field. */
export const unitOf=()=>inFeet()?'ft, in':'mm';

/**
 * What someone typed into a field for a length, in millimetres, or undefined. `was` is the length that stood there. Walls
 * move in whole millimetres, so where a room measures half a millimetre more, its new size has to have that half too.
 */
export function typed(text:string,was=0):number|undefined{
  const value=text.trim().replace('−','-');
  if(!inFeet()&&/^[+-]?\d+$/.test(value))return Number.isSafeInteger(Number(value))?Number(value):undefined;
  const found=typedLength(value);
  return found===undefined||!inFeet()?found:found+(was%1);
}

/** Distances on the grid: every 50 mm, or every 2 inches as whole millimetres. */
const gap=()=>inFeet()?50.8:50;
export const gridName=()=>inFeet()?'2-inch grid':'50 mm grid';
export const onGrid=(mm:number)=>Math.round(Math.round(mm/gap())*gap());
/** Where an arrow key takes a distance: 10 mm on, or to the next whole inch. `steps` is negative for the way back. */
export function stepped(mm:number,steps:number):number{
  if(!inFeet())return mm+10*steps;
  const inches=mm/25.4,near=Math.round(inches),from=Math.abs(near*25.4-mm)<=.5?near:steps>0?Math.floor(inches):Math.ceil(inches);
  return Math.round((from+steps)*25.4);
}

/** A text of the layout search, which knows metric units only, in the units that are shown. */
export function inUnits(text:string):string{
  if(!inFeet())return text;
  const number=(digits:string)=>Number(digits.replaceAll(',',''));
  return text.replace(/([\d,]*\d) × ([\d,]*\d) mm\b/g,(_,a:string,b:string)=>`${feetAndInches(number(a))} × ${feetAndInches(number(b))}`)
    .replace(/([\d,]*\d(?:\.\d+)?) (m²|mm\b|m\b)/g,(_,digits:string,unit:string)=>{
      const value=number(digits);
      return unit==='mm'?feetAndInches(value):unit==='m'?`${Math.round(value/.3048)} ft`:`${squareFeet(value*1e6).toLocaleString('en-US',{maximumFractionDigits:value<1?1:0})} sq ft`;
    });
}
