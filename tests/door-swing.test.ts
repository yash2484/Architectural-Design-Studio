import assert from 'node:assert/strict';
import {test} from 'node:test';
import {willowPlan as plan} from '../fixtures/willow.ts';
import {analyze,applyEdit,previewProposal} from '../packages/plan/engine.ts';
import {doorGeometry,intersectsSwing} from '../packages/plan/door.ts';

const flip={type:'setDoorSwing',id:'door-1',hinge:'max',swing:'positive'} as const;

test('door handing is a reversible plan change with the same wall cut',()=>{
  const before=analyze(plan);
  const {view,plan:next}=previewProposal(plan,[flip],0);
  assert.deepEqual(view.cuts,before.cuts);
  assert.equal(view.netAreaMm2,before.netAreaMm2);
  const door=next.openings.find(o=>o.id===flip.id),cut=view.cuts.get(flip.id);
  assert.ok(door&&cut);
  const geometry=doorGeometry(door,cut,true);
  assert.deepEqual(geometry.pivot,{x:3500,y:3500});
  assert.deepEqual(geometry.tip,{x:3500,y:4400});
  assert.equal(plan.openings.find(o=>o.id===flip.id)?.swing,undefined);
  assert.throws(()=>applyEdit(next,flip,0),/Stale/);
});

test('door-only edits respect locks and validate imported values',()=>{
  const locked=applyEdit(plan,{type:'lock',id:'door-1',locked:true},0);
  assert.throws(()=>applyEdit(locked,flip,1),/locked/i);
  assert.throws(()=>applyEdit(plan,{...flip,id:'north-1'},0),/door/i);
  for(const value of [{swing:'up'},{hinge:null},{swing:1}]){
    const copy=structuredClone(plan);Object.assign(copy.openings[0]??{},value);
    assert.throws(()=>analyze(copy),/swing|hinge/i);
  }
});

test('legacy entry opens to the right and its swept quarter circle excludes the far corner',()=>{
  const cut=analyze(plan).cuts.get('entry'),entry=plan.openings[0];
  assert.ok(entry&&cut);
  const g=doorGeometry(entry,cut,false);
  assert.deepEqual(g.pivot,{x:0,y:3550});assert.deepEqual(g.tip,{x:900,y:3550});
  assert.ok(intersectsSwing(g,[300,3850,100,100]));
  assert.ok(!intersectsSwing(g,[800,4350,50,50]));
  assert.ok(!intersectsSwing(g,[-100,3550,100,800]));
  assert.ok(!intersectsSwing(g,[900,3550,50,50]));
});
