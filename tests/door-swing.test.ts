import assert from 'node:assert/strict';
import {test} from 'node:test';
import {willowPlan as plan} from '../fixtures/willow.ts';
import {analyze,applyEdit,previewProposal} from '../packages/plan/engine.ts';
import {doorGeometry,intersectsSwing} from '../packages/plan/door.ts';
import type {Opening,Plan,Wall} from '../packages/plan/model.ts';
import {draw} from '../studio/plan/drawing.ts';
import {preview} from '../studio/study-plan.ts';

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

const warnings=(example:Plan)=>{const view=analyze(example);return draw(example,view,view,'').warnings.map(({text})=>text).join('; ');};
const meetsWall='cannot open fully, because a wall is in the way';
const run=(id:string,horizontal:boolean,at:number,from:number,to:number,thickness=100):Wall=>horizontal
  ?{id,start:{x:from,y:at},end:{x:to,y:at},thickness}:{id,start:{x:at,y:from},end:{x:at,y:to},thickness};
const swings=[true,false].flatMap(horizontal=>(['min','max'] as const).flatMap(hinge=>(['negative','positive'] as const).map(swing=>({horizontal,hinge,swing}))));

test('a door swing reports the wall at a window but not an open threshold, for every hinge, swing and host direction',()=>{
  for(const {horizontal,hinge,swing} of swings){
    const door:Opening={id:'door',host:'host',kind:'door',offset:2000,width:900,hinge,swing};
    // The far wall is parallel to the host. At 100 mm thick its face just touches the open leaf, at 101 mm it is 0.5 mm inside.
    // A far door opens away from the host, so only the swing under test can report.
    const check=(kind:Opening['kind'],distance:number,thickness:number)=>warnings({...plan,rooms:[],items:[],
      walls:[run('host',horizontal,0,0,5000),run('far',horizontal,swing==='positive'?distance:-distance,0,5000,thickness)],
      openings:[door,{id:'far-cut',host:'far',kind,offset:1500,width:1900,...(kind==='door'?{swing}:{})}]});
    const label=`${horizontal?'horizontal':'vertical'} ${hinge} ${swing}`;
    assert.ok(!check('window',1000,100).includes('cannot open fully'),`${label} touching`);
    assert.ok(check('window',1000,101).includes(meetsWall),`${label} 0.5 mm inside`);
    assert.ok(check('window',600,100).includes(meetsWall),`${label} across the window`);
    for(const kind of ['door','passage'] as const)assert.ok(!check(kind,600,100).includes(meetsWall),`${label} ${kind}`);
  }
});

test('a door ignores windows beside it in its host wall and in the walls it only touches',()=>{
  for(const {horizontal,hinge,swing} of swings){
    // The side walls meet the host exactly at both jambs, so the open leaf lies along a window.
    const across=run('host',horizontal,0,0,5000);
    const side=(id:string,at:number)=>run(id,!horizontal,at,-3000,3000);
    const example={...plan,rooms:[],items:[],walls:[across,side('low',1950),side('high',2950)],openings:[
      {id:'door',host:'host',kind:'door',offset:2000,width:900,hinge,swing},
      {id:'left',host:'host',kind:'window',offset:900,width:900},{id:'right',host:'host',kind:'window',offset:3100,width:900},
      ...['low','high'].flatMap(host=>[100,3100].map(offset=>({id:`${host}-${offset}`,host,kind:'window' as const,offset,width:2700}))),
    ]} satisfies Plan;
    assert.ok(!warnings(example).includes('cannot open fully'),`${horizontal?'horizontal':'vertical'} ${hinge} ${swing}`);
  }
});

test('the Willow and office plans have no door swing warnings as they stand',()=>{
  for(const example of [plan,preview(false,0).plan,preview(true,0).plan]){
    assert.ok(example.openings.some(o=>o.kind==='door'));
    assert.ok(!warnings(example).includes('cannot open fully'));
  }
});
