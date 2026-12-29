import {banyanPlan} from '../../fixtures/banyan.ts';
import {willowPlan} from '../../fixtures/willow.ts';
import type {Plan} from '../../packages/plan/model.ts';
import {inUnits} from '../units.ts';

const blank:Plan={revision:0,level:willowPlan.level,walls:[],openings:[],rooms:[],items:[]};

/** What a new plan can start from, with its floor area in square metres. The first one is chosen until someone picks another. */
export const STARTS=[
  {id:'blank',name:'Blank plan',about:'Draw your own walls',size:0,plan:blank},
  {id:'willow',name:'Willow House',about:'Two bedrooms, furnished',size:82,plan:willowPlan},
  {id:'banyan',name:'Banyan Apartment',about:'Five bedrooms, furnished',size:244,plan:banyanPlan},
] as const;
/** What a start is and how large, in one line. */
export const aboutStart=({about,size}:{readonly about:string;readonly size:number})=>`${about}${size?` · ${inUnits(`${size} m²`)}`:''}`;
export const startFrom=(id:unknown)=>STARTS.find(start=>start.id===id)??STARTS[0];

/** `name`, with the first free number behind it when an alternative already has that name. */
export function freeName(name:string,taken:readonly string[]){
  let free=name;
  for(let i=2;taken.includes(free);i++)free=`${name} ${i}`;
  return free;
}

/** A free name for a copy, short enough to be allowed. A copy of a copy counts on instead of piling up words. */
export function copyName(name:string,taken:readonly string[]){
  return freeName(`${name.replace(/ copy(?: \d+)?$/,'').slice(0,50).trimEnd()} copy`,taken);
}
