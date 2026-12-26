import {test} from 'node:test';
import assert from 'node:assert/strict';
import {willowPlan as plan} from '../fixtures/willow.ts';
import {analyze,applyEdit,applyProposal} from '../packages/plan/engine.ts';
import {begin,record,travel,fork,activate,restore} from '../packages/document/history.ts';
import {contains} from '../packages/plan/geometry.ts';
import {draw} from '../studio/plan/drawing.ts';

test('opening changes keep the host and reject overlap, stale edits and locks',()=>{
  const edit={type:'resizeOpening',id:'north-1',offset:1000,width:1500} as const;
  const moved=applyEdit(plan,edit,0);
  assert.deepEqual(analyze(moved).cuts.get(edit.id),[900,-200,1500,200]);
  assert.throws(()=>applyEdit(moved,edit,0),/Stale/);
  assert.throws(()=>applyEdit(plan,{...edit,width:5000},0));
  // The final cut fits between Bedroom 2's partition and window, but reaches
  // another room. It must not silently inherit Bedroom 1's opening identity.
  assert.throws(()=>applyEdit(plan,{...edit,offset:4200,width:600},0),/junction/);
  for(const id of ['north','north-1']){
    const locked=applyEdit(plan,{type:'lock',id,locked:true},0);
    assert.throws(()=>applyEdit(locked,edit,1),/locked/i);
  }
});

test('split, name and merge an enclosure without silently losing its identity',()=>{
  const split=applyProposal(plan,[{type:'createWall',wall:{id:'study',start:{x:3200,y:4650},end:{x:3200,y:7700},thickness:100}},
    {type:'assignRoom',room:{id:'work',name:'Work',anchor:{x:1500,y:6000}}}],0);
  assert.equal(analyze(split).faces.length,6);
  assert.throws(()=>applyEdit(split,{type:'deleteWall',id:'study'},1),/identity/);
  const merged=applyProposal(split,[{type:'unassignRoom',id:'work'},{type:'deleteWall',id:'study'}],1);
  assert.equal(analyze(merged).netAreaMm2,analyze(plan).netAreaMm2);
});

test('100 undo/redo steps preserve geometry and invalidate stale proposals across alternatives',()=>{
  let doc=begin('Home',plan);
  for(let i=0;i<100;i++)doc=record(doc,applyEdit(doc.plan,{type:'moveWall',id:'partition',delta:1},doc.plan.revision));
  for(let i=0;i<100;i++)doc=travel(doc,-1);
  assert.deepEqual(doc.plan.walls,plan.walls);
  for(let i=0;i<100;i++)doc=travel(doc,1);
  assert.equal(doc.plan.revision,300);
  doc=fork(doc,'Option B');
  doc=record(doc,applyEdit(doc.plan,{type:'deleteOpening',id:'north-2'},301));
  const original=activate(restore(JSON.parse(JSON.stringify(doc))),0);
  assert.equal(original.plan.openings.length,plan.openings.length);
  assert.throws(()=>record(original,doc.plan),/Stale/);
  assert.throws(()=>restore({...doc,active:500}));
  assert.throws(()=>restore({...doc,branches:[]}));
});

test('an unnamed L-shaped space is labelled inside its own floor',()=>{
  const corners=[[0,0],[6000,0],[6000,2000],[2000,2000],[2000,6000],[0,6000]] as const;
  const walls=corners.map(([x,y],i)=>{
    const [u,v]=corners[(i+1)%corners.length]??corners[0];
    return {id:`w${i}`,start:{x,y},end:{x:u,y:v},thickness:200};
  });
  const shape={revision:0,level:{id:'ground',elevation:0},walls,rooms:[],openings:[],items:[]};
  const view=analyze(shape),[face]=view.faces;
  assert.ok(face&&view.faces.length===1);
  const label=/<g transform="translate\((\S+) (\S+)\)">(?:<g class="label"[^>]*>)?<text>Space 1<\/text>/.exec(draw(shape,view,view,'').lines.join(''));
  assert.ok(label,'the plan shows Space 1');
  // The group sits 100 mm above its anchor.
  assert.ok(contains(face.outline,{x:Number(label[1]),y:Number(label[2])+100}));
});
