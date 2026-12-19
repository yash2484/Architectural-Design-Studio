import {analyze} from '../plan/engine.ts';
import type {Plan} from '../plan/model.ts';

interface Branch {name:string; steps:readonly Plan[]; cursor:number}
export interface Project {branches:readonly Branch[]; active:number; plan:Plan}

export function begin(name:string,plan:Plan):Project {
  return {branches:[{name,steps:[plan],cursor:0}],active:0,plan};
}

function select(branches:readonly Branch[],active:number,revision:number):Project {
  const branch=branches[active];
  const snapshot=branch?.steps[branch.cursor];
  if(!snapshot || !Number.isSafeInteger(revision)) throw new Error('Invalid history position');
  return {branches,active,plan:{...snapshot,revision}};
}

export function activate(doc:Project,index:number) {
  return select(doc.branches,index,doc.plan.revision+1);
}

export function fork(doc:Project,name:string,seed=doc.plan) {
  name=name.trim();
  if(!name || name.length>60 || doc.branches.some(b=>b.name===name)) throw new Error('Choose a unique name (1–60 characters).');
  analyze(seed);
  return select([...doc.branches,{name,steps:[seed],cursor:0}],doc.branches.length,doc.plan.revision+1);
}

function replace(doc:Project,change:(b:Branch)=>Branch) {
  return select(doc.branches.map((b,i)=>i===doc.active?change(b):b),doc.active,doc.plan.revision+1);
}

export function record(doc:Project,plan:Plan) {
  if(plan.revision!==doc.plan.revision+1) throw new Error('Stale proposal');
  return replace(doc,b=>({...b,steps:[...b.steps.slice(0,b.cursor+1),plan],cursor:b.cursor+1}));
}

export function travel(doc:Project,delta:-1|1) {
  return replace(doc,b=>({...b,cursor:b.cursor+delta}));
}

export function restore(raw:unknown):Project {
  const doc=raw as Project;
  if(!Array.isArray(doc?.branches)||!Number.isInteger(doc.active)||!Number.isSafeInteger(doc.plan?.revision)||doc.plan.revision<0) throw new Error('Invalid project');
  const names=new Set<string>();
  for(const branch of doc.branches){
    if(typeof branch.name!=='string'||!branch.name.trim()||branch.name.length>60||names.has(branch.name)||!Array.isArray(branch.steps)||!Number.isInteger(branch.cursor)||!branch.steps[branch.cursor]) throw new Error('Invalid alternative');
    names.add(branch.name);
    for(const step of branch.steps) {
      if(![step.rooms,step.openings,step.items,step.walls].every(Array.isArray)) throw new Error('Invalid plan');
      analyze(step);
    }
  }
  const loaded=select(doc.branches,doc.active,doc.plan.revision);
  if(JSON.stringify(loaded.plan)!==JSON.stringify(doc.plan))throw new Error('Active plan does not match its history');
  return loaded;
}

/** Keep every imported history without overwriting existing alternatives. */
export function importCopy(doc:Project,raw:unknown) {
  const copy=restore(raw);
  const names=new Set(doc.branches.map(b=>b.name));
  const incoming=copy.branches.map(b=>{
    let name=b.name;
    for(let i=2;names.has(name);i++)name=`${b.name.slice(0,48)} (${i})`;
    names.add(name);
    return {...b,name};
  });
  return select([...doc.branches,...incoming],doc.branches.length+copy.active,doc.plan.revision+1);
}
