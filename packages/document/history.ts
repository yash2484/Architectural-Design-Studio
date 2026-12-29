import {analyze} from '../plan/engine.ts';
import type {Plan} from '../plan/model.ts';

export interface Branch {name:string; steps:readonly Plan[]; cursor:number}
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

function usable(name:string,others:readonly Branch[]) {
  name=name.trim();
  if(!name || name.length>60) throw new Error('Give the plan a name of 1 to 60 characters.');
  if(others.some(b=>b.name===name)) throw new Error('Another plan already has this name.');
  return name;
}

/** A name like this one that no branch has yet. */
function free(name:string,taken:ReadonlySet<string>) {
  let made=name;
  for(let i=2;taken.has(made);i++)made=`${name.slice(0,48)} (${i})`;
  return made;
}

export function fork(doc:Project,name:string,seed=doc.plan) {
  name=usable(name,doc.branches);
  analyze(seed);
  return select([...doc.branches,{name,steps:[seed],cursor:0}],doc.branches.length,doc.plan.revision+1);
}

/** Gives the active branch another name. */
export function rename(doc:Project,name:string) {
  name=usable(name,doc.branches.filter((_,i)=>i!==doc.active));
  return replace(doc,b=>({...b,name}));
}

/** Drops the active branch with its history. The one after it opens, or the one before the last. */
export function remove(doc:Project) {
  if(doc.branches.length<2) throw new Error('This is the only plan. Make another one before you delete it.');
  const branches=doc.branches.filter((_,i)=>i!==doc.active);
  return select(branches,Math.min(doc.active,branches.length-1),doc.plan.revision+1);
}

/** Opens a dropped branch again at the place it had. Work done since then stays. */
export function putBack(doc:Project,branch:Branch,at:number) {
  const name=free(branch.name,new Set(doc.branches.map(b=>b.name))),place=Math.min(at,doc.branches.length);
  return select(doc.branches.toSpliced(place,0,{...branch,name}),place,doc.plan.revision+1);
}

function replace(doc:Project,change:(b:Branch)=>Branch) {
  return select(doc.branches.map((b,i)=>i===doc.active?change(b):b),doc.active,doc.plan.revision+1);
}

export function record(doc:Project,plan:Plan) {
  if(plan.revision!==doc.plan.revision+1) throw new Error('Stale proposal');
  return replace(doc,b=>({...b,steps:[...b.steps.slice(0,b.cursor+1),plan],cursor:b.cursor+1}));
}

/** Puts a plan in the place of the last step, for a change that goes on, such as an arrow key pressed several times. */
export function amend(doc:Project,plan:Plan) {
  return replace(doc,b=>{
    const step=b.steps[b.cursor];
    if(!step||!b.cursor) throw new Error('No step to go on with');
    return {...b,steps:[...b.steps.slice(0,b.cursor),{...plan,revision:step.revision}]};
  });
}

/** Drops the last step, for a change that came to nothing. Unlike an undo it cannot be done again. */
export function takeBack(doc:Project) {
  return replace(doc,b=>{
    if(!b.cursor) throw new Error('No step to take back');
    return {...b,steps:b.steps.slice(0,b.cursor),cursor:b.cursor-1};
  });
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
    const name=free(b.name,names);
    names.add(name);
    return {...b,name};
  });
  return select([...doc.branches,...incoming],doc.branches.length+copy.active,doc.plan.revision+1);
}

/** The largest file Import opens, in bytes. */
export const importLimit=16*1024*1024;

/**
 * A copy Import can open again. When the whole history is too large, the oldest undo steps are left out first,
 * then the furthest redo steps. Every alternative and its current plan always stay, even if that exceeds the limit.
 */
export function backup(doc:Project,limit=importLimit) {
  const encoder=new TextEncoder(),bytes=(value:unknown)=>encoder.encode(JSON.stringify(value)).length;
  // Each step is measured once, with the comma that separates it from the next.
  const sizes=doc.branches.map(b=>b.steps.map(step=>bytes(step)+1));
  let total=bytes({...doc,branches:doc.branches.map(b=>({...b,steps:[]}))});
  for(const steps of sizes)total+=steps.reduce((sum,size)=>sum+size,-1);
  const first=doc.branches.map(()=>0),last=doc.branches.map(b=>b.steps.length),left={undo:0,redo:0};
  if(total>limit){
    // Revisions order steps across alternatives. The running maximum keeps each alternative's own order.
    const older=doc.branches.flatMap((b,branch)=>{
      let age=0;
      return b.steps.slice(0,b.cursor).map((step,i)=>{age=Math.max(age,step.revision);return {branch,size:sizes[branch]?.[i]??0,age};});
    }).sort((a,b)=>a.age-b.age);
    for(const {branch,size} of older){
      if(total<=limit)break;
      // The cursor is written as a number, so it can lose a digit too.
      const cursor=(doc.branches[branch]?.cursor??0)-(first[branch]??0);
      first[branch]=(first[branch]??0)+1;total-=size+String(cursor).length-String(cursor-1).length;left.undo++;
    }
    const later=doc.branches.flatMap((b,branch)=>b.steps.slice(b.cursor+1).map((_,i)=>({branch,size:sizes[branch]?.[b.cursor+1+i]??0,distance:i})))
      .sort((a,b)=>b.distance-a.distance);
    for(const {branch,size} of later){
      if(total<=limit)break;
      last[branch]=(last[branch]??0)-1;total-=size;left.redo++;
    }
  }
  const branches=doc.branches.map((b,i)=>({...b,steps:b.steps.slice(first[i],last[i]),cursor:b.cursor-(first[i]??0)}));
  return {text:JSON.stringify({...doc,branches}),...left,fits:total<=limit};
}
