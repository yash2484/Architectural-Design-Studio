import {banyanPlan} from '../../fixtures/banyan.ts';
import {willowPlan} from '../../fixtures/willow.ts';
import type {Plan} from '../../packages/plan/model.ts';

const blank:Plan={revision:0,level:willowPlan.level,walls:[],openings:[],rooms:[],items:[]};

/** What a new plan can start from. The first one is chosen until someone picks another. */
export const STARTS=[
  {id:'blank',name:'Blank plan',about:'Draw your own walls',plan:blank},
  {id:'willow',name:'Willow House',about:'Two bedrooms on one level, furnished',plan:willowPlan},
  {id:'banyan',name:'Banyan Apartment',about:'Five bedrooms in a building, furnished',plan:banyanPlan},
] as const;
export const startFrom=(id:unknown)=>STARTS.find(start=>start.id===id)??STARTS[0];

/** `name`, with the first free number behind it when an alternative already has that name. */
export function freeName(name:string,taken:readonly string[]){
  let free=name;
  for(let i=2;taken.includes(free);i++)free=`${name} ${i}`;
  return free;
}
