import {test} from 'node:test';
import assert from 'node:assert/strict';
import {willowPlan} from '../fixtures/willow.ts';
import {activate,backup,begin,fork,importCopy,record,restore,travel,type Project} from '../packages/document/history.ts';
import type {Plan} from '../packages/plan/model.ts';

const bytes=(text:string)=>new TextEncoder().encode(text).length;
const reopened=(text:string)=>restore(JSON.parse(text));
// The room name is multi-byte, so counting characters would let an oversized file through.
const renamed=(plan:Plan,n:number):Plan=>({...plan,revision:plan.revision+1,rooms:plan.rooms.map((room,i)=>i?room:{...room,name:`寝室 ${n}`})});
function edited(doc:Project,count:number){for(let i=0;i<count;i++)doc=record(doc,renamed(doc.plan,i));return doc;}

test('a backup within the limit keeps the whole project',()=>{
  const doc=travel(edited(begin('Home',willowPlan),4),-1),full=JSON.stringify(doc);
  assert.deepEqual(backup(doc,bytes(full)),{text:full,undo:0,redo:0,fits:true});
  assert.equal(backup(doc,bytes(full)-1).undo,1);
});

test('an oversized backup leaves out the oldest undo steps across alternatives and reopens',()=>{
  let doc=edited(begin('First',willowPlan),20);
  doc=edited(fork(doc,'Second'),20);
  doc=travel(travel(edited(activate(doc,0),10),-1),-1);
  const limit=Math.round(bytes(JSON.stringify(doc))*.6),copy=backup(doc,limit),opened=reopened(copy.text);
  assert.ok(copy.fits&&bytes(copy.text)<=limit);
  assert.ok(limit-bytes(copy.text)<bytes(JSON.stringify(doc.plan))+16,'no more is left out than needed');
  assert.deepEqual(opened.plan,doc.plan);
  assert.deepEqual(opened.branches.map(b=>[b.name,b.steps[b.cursor]]),doc.branches.map(b=>[b.name,b.steps[b.cursor]]));
  assert.equal(copy.redo,0);
  const lost=doc.branches.flatMap((b,i)=>b.steps.slice(0,b.steps.length-(opened.branches[i]?.steps.length??0)));
  const kept=opened.branches.flatMap(b=>b.steps.slice(0,b.cursor));
  assert.equal(lost.length,copy.undo);
  assert.ok(Math.max(...lost.map(s=>s.revision))<=Math.min(...kept.map(s=>s.revision)),'what is left out is older than what stays');
  assert.equal(importCopy(begin('Other',willowPlan),JSON.parse(copy.text)).branches.length,3);
});

test('a cursor that loses a digit counts toward the limit',()=>{
  const doc=edited(begin('Home',willowPlan),10),[branch]=doc.branches;
  assert.ok(branch&&branch.cursor===10);
  const trimmed={...doc,branches:[{...branch,steps:branch.steps.slice(1),cursor:9}]},text=JSON.stringify(trimmed);
  assert.deepEqual(backup(doc,bytes(text)),{text,undo:1,redo:0,fits:true});
  assert.equal(backup(doc,bytes(text)-1).undo,2);
});

test('redo steps go only after every undo step, and the current plans are always handed over',()=>{
  let doc=edited(begin('Home',willowPlan),6);
  for(let i=0;i<3;i++)doc=travel(doc,-1);
  const step=bytes(JSON.stringify(doc.plan)),some=backup(doc,step*3+200);
  assert.deepEqual([some.undo,some.redo,some.fits],[3,2,true]);
  assert.deepEqual(reopened(some.text).branches[0]?.steps,doc.branches[0]?.steps.slice(3,5));
  const none=backup(doc,10);
  assert.deepEqual([none.undo,none.redo,none.fits],[3,3,false]);
  assert.deepEqual(reopened(none.text).plan,doc.plan);
});
