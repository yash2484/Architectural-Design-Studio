import assert from 'node:assert/strict';
import {test} from 'node:test';
import {willowPlan} from '../fixtures/willow.ts';
import {begin,record,type Project} from '../packages/document/history.ts';
import {applyEdit} from '../packages/plan/engine.ts';
import {mountKeeper} from '../studio/projects/keeper.ts';
import {SaveConflict} from '../studio/projects/storage.ts';

/** A keeper whose storage answers only when the test lets it. */
function setup(){
  let doc=begin('Home',willowPlan);
  const writes:{project:Project;done:()=>void;fail:(e:Error)=>void}[]=[],told:string[]=[],failed:boolean[]=[];
  const keeper=mountKeeper({write:project=>new Promise((done,fail)=>{writes.push({project,done,fail});}),newest:()=>doc,tell:text=>told.push(text),failed:conflict=>failed.push(conflict)});
  keeper.opened(doc);
  const edit=()=>{doc=record(doc,applyEdit(doc.plan,{type:'renameRoom',id:'bath',name:`Bath ${doc.plan.revision}`},doc.plan.revision));void keeper.save();return doc;};
  const settled=()=>new Promise(resolve=>setTimeout(resolve,0));
  return {keeper,writes,told,failed,edit,settled,now:()=>doc};
}
test('changes that come faster than storage are written once more, and only the newest counts as saved',async()=>{
  const {keeper,writes,told,edit,settled}=setup(),first=edit();edit();const last=edit();
  assert.equal(writes.length,1);assert.equal(writes[0]?.project,first);
  writes[0]?.done();await settled();
  assert.equal(told.includes('Saved locally'),false,'the last change is not in storage yet');assert.ok(!keeper.has(last));
  assert.equal(writes.length,2);assert.equal(writes[1]?.project,last);
  writes[1]?.done();await settled();
  assert.equal(told.at(-1),'Saved locally');assert.ok(keeper.has(last));
  edit();assert.equal(writes.length,3,'and it goes on with the next change');
});
test('a failed write is told, unless a newer change gets its own try',async()=>{
  const {writes,told,failed,edit,settled,keeper,now}=setup();
  edit();edit();writes[0]?.fail(new Error('full'));await settled();
  assert.deepEqual(failed,[]);assert.equal(writes.length,2);
  writes[1]?.fail(new Error('full'));await settled();
  assert.deepEqual(failed,[false]);assert.equal(told.at(-1),'Unsaved');assert.ok(!keeper.has(now()));
  void keeper.save();writes[2]?.done();await settled();assert.equal(told.at(-1),'Saved locally');
});
test('behind another tab it stops, also when there are newer changes',async()=>{
  const {writes,failed,edit,settled}=setup();
  edit();edit();writes[0]?.fail(new SaveConflict());await settled();
  assert.deepEqual(failed,[true]);assert.equal(writes.length,1);
});
