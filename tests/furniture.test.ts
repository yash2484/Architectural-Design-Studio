import assert from 'node:assert/strict';
import {test} from 'node:test';
import {earlierWillow,furniture,willowPlan as source} from '../fixtures/willow.ts';
import {analyze,applyEdit,previewProposal} from '../packages/plan/engine.ts';
import {FURNITURE_KINDS,furnitureBounds,furnitureCollisionIds,furnitureObstacleBoxes,resizeFurniture,rotateFurniture} from '../packages/plan/furniture.ts';
import {FURNITURE_GROUPS} from '../studio/furnishings/catalog.ts';
import {furnitureCatalog} from '../studio/furnishings.ts';
import {draw} from '../studio/plan/drawing.ts';
import {begin,record,restore,travel} from '../packages/document/history.ts';

const plan={...source,revision:0,rooms:[],openings:[],walls:[],items:[]};

test('the south window blocks the sofa below its sill but open thresholds do not',()=>{
  const base=analyze(source);
  for(const [y,blocked] of [[6700,false],[6700.5,true],[7000,true]] as const){
    const next=previewProposal(source,[{type:'moveItem',id:'item-8',x:8190,y}],0);
    const drawing=draw(next.plan,next.view,base,'item-8');
    assert.equal(drawing.warnings.some(({text})=>text.includes('overlaps a wall')),blocked,`sofa y=${y}`);
  }
  for(const kind of ['window','door','passage'] as const){
    const example={...plan,walls:[{id:'east',start:{x:0,y:0},end:{x:0,y:3000},thickness:100}],
      openings:[{id:'cut',host:'east',kind,offset:1000,width:900}],
      items:[{id:'seat',footprint:[-100,1200,300,300] as const}]};
    const view=analyze(example);
    assert.equal(draw(example,view,view,'seat').warnings.some(({text})=>text.includes('overlaps a wall')),kind==='window',kind);
  }
});

test('a window hole acts as wall for fit but doors and passages remain open',()=>{
  const wall={id:'edge',start:{x:0,y:0},end:{x:0,y:3000},thickness:100};
  const item={id:'chair',footprint:[-100,1200,300,300] as const};
  for(const kind of ['window','door','passage'] as const){
    const example={...plan,walls:[wall],openings:[{id:'opening',host:'edge',kind,offset:1000,width:900}],items:[item]};
    const view=analyze(example),obstacles=furnitureObstacleBoxes(example,[...view.solids.values()].flat(),view.cuts);
    assert.equal(furnitureCollisionIds(example,obstacles).has('chair'),kind==='window',kind);
  }
});

test('furniture catalog keeps typed kinds and measurable whole-millimetre footprints',()=>{
  const catalog=furnitureCatalog();
  assert.equal(catalog.length,34);
  assert.deepEqual([...new Set(catalog.map(item=>item.kind))].toSorted(),[...FURNITURE_KINDS].toSorted(),'every kind can be placed');
  assert.deepEqual([...new Set(catalog.map(item=>item.group))],[...FURNITURE_GROUPS],'entries come in the order of the groups');
  for(const key of ['id','name'] as const)assert.equal(new Set(catalog.map(item=>item[key])).size,catalog.length,`${key} is unique`);
  for(const {name,words} of catalog)assert.ok(words.length>1&&words.every(word=>/^[a-z]+$/.test(word)&&!name.toLowerCase().split(' ').includes(word)),`${name}: ${words}`);
  for(const item of catalog)assert.ok(item.width>0&&item.height>0&&Number.isSafeInteger(item.width)&&Number.isSafeInteger(item.height)&&item.symbol.includes('<'));
});

test('legacy Willow fixtures identify editable furniture symbols without changing their footprints',()=>{
  assert.deepEqual(earlierWillow.items.map(item=>item.kind),['bed','bed','bathtub','vanity','counter','counter','island','dining-table','sofa','coffee-table']);
  assert.deepEqual(earlierWillow.items.map(item=>item.footprint),furniture);
});

test('place, move, rotate, undo and restore preserve furniture identity and footprint',()=>{
  const bed={id:'bed-1',kind:'bed' as const,footprint:[1000,1000,1600,2000] as const,rotation:0 as const};
  const added=applyEdit(plan,{type:'createItem',item:bed},0);
  assert.deepEqual(added.items,[bed]);
  assert.equal(Object.hasOwn(added.items[0]??{},'collision'),false);
  const moved=applyEdit(added,{type:'moveItem',id:'bed-1',x:1250,y:1300},1);
  assert.deepEqual(moved.items[0]?.footprint,[1250,1300,1600,2000]);
  const rotated=applyEdit(moved,{type:'rotateItem',id:'bed-1'},2);
  assert.deepEqual(rotated.items[0]?.footprint,[1250,1300,1600,2000]);
  assert.equal(rotated.items[0]?.rotation,90);
  const rotatedItem=rotated.items[0];assert.ok(rotatedItem);
  assert.deepEqual(furnitureBounds(rotatedItem),[1050,1500,2000,1600]);
  const rotatedAgain=applyEdit(rotated,{type:'rotateItem',id:'bed-1'},3);
  const twice=applyEdit(rotatedAgain,{type:'rotateItem',id:'bed-1'},4);
  const four=applyEdit(twice,{type:'rotateItem',id:'bed-1'},5);
  assert.deepEqual(four.items[0],moved.items[0]);
  const resized=applyEdit(rotated,{type:'resizeItem',id:'bed-1',width:1800,height:800},3);
  const resizedItem=resized.items[0];assert.ok(resizedItem);
  assert.deepEqual(furnitureBounds(resizedItem),[1150,1900,1800,800]);
  assert.equal(analyze(rotated).netAreaMm2,0);
  let doc=begin('Furniture',plan);
  doc=record(doc,added);doc=record(doc,moved);doc=record(doc,rotated);doc=record(doc,resized);
  doc=travel(doc,-1);assert.deepEqual(doc.plan.items,[rotated.items[0]]);
  doc=travel(doc,-1);assert.deepEqual(doc.plan.items,[moved.items[0]]);
  doc=travel(doc,1);doc=travel(doc,1);
  assert.deepEqual(restore(JSON.parse(JSON.stringify(doc))).plan,doc.plan);
});

test('locked furniture cannot be moved, rotated, deleted or changed through proposals',()=>{
  const item={id:'desk-1',kind:'desk' as const,footprint:[0,0,1400,700] as const};
  const initial={...plan,items:[item]};
  const locked=applyEdit(initial,{type:'lock',id:item.id,locked:true},0);
  assert.throws(()=>applyEdit(locked,{type:'moveItem',id:item.id,x:50,y:50},1),/locked/i);
  assert.throws(()=>applyEdit(locked,{type:'rotateItem',id:item.id},1),/locked/i);
  assert.throws(()=>applyEdit(locked,{type:'deleteItem',id:item.id},1),/locked/i);
  assert.throws(()=>previewProposal(locked,[{type:'moveItem',id:item.id,x:50,y:50}],1),/locked/i);
});

test('preview reports wall and furniture overlap without blocking a valid arrangement',()=>{
  const item={id:'bed-1',kind:'bed' as const,footprint:[1000,1000,1600,2000] as const};
  const original={...plan,walls:[{id:'partition',start:{x:2000,y:0},end:{x:2000,y:4000},thickness:100}],items:[item]};
  const moved=previewProposal(original,[{type:'moveItem',id:'bed-1',x:500,y:1000}],0);
  assert.ok(moved.plan.revision===1);
  assert.throws(()=>previewProposal(original,[{type:'moveItem',id:'bed-1',x:999_500,y:0}],0),/boundary/);
  assert.throws(()=>previewProposal(original,[{type:'createItem',item:{...item,id:'bad',footprint:[0,0,-1,5]}}],0),/footprint/i);
  const view=analyze(original),walls=[...view.solids.values()].flat();
  const colliding={...item,footprint:[1900,1000,1600,2000] as const};
  assert.equal(furnitureCollisionIds({...original,items:[colliding]},walls).has('bed-1'),true);
  const contact={...item,footprint:[400,1000,1600,2000] as const};
  assert.equal(furnitureCollisionIds({...original,walls:[],items:[contact]},[[2000,0,100,4000]]).has('bed-1'),false);
  const neighbor={...item,id:'bed-2',footprint:[2400,1000,1600,2000] as const};
  assert.equal(furnitureCollisionIds({...original,walls:[],items:[item,neighbor]},[]).has('bed-1'),true);
  const rotated=rotateFurniture(item);
  assert.deepEqual(furnitureBounds(rotated),[800,1200,2000,1600]);
  assert.deepEqual(furnitureBounds(resizeFurniture(rotated,1800,800)),[900,1600,1800,800]);
});

test('analysis rejects invalid item kinds, rotation metadata and rotated bounds',()=>{
  const item={id:'desk-1',kind:'desk' as const,footprint:[0,0,1400,700] as const,rotation:0 as const};
  assert.throws(()=>analyze({...plan,items:[{...item,kind:'door' as never}]}),/kind/);
  assert.throws(()=>analyze({...plan,items:[{...item,rotation:45 as never}]}),/rotation/);
  assert.throws(()=>analyze({...plan,items:[{...item,footprint:[999_000,0,100,2000],rotation:90}]}),/boundary/);
  assert.throws(()=>analyze({...plan,items:[{...item,footprint:[0.2,0,1400,700]}]}),/footprint/);
  for(const x of [null,'0',false])assert.throws(()=>restore(begin('Invalid',{...plan,items:[{...item,footprint:[x as never,0,1400,700]}]})),/footprint/);
});

test('a pending rotation and later resize compose against the pending item',()=>{
  const item={id:'bed-1',kind:'bed' as const,footprint:[1000,1000,1600,2000] as const,rotation:0 as const};
  const rotated=previewProposal(plan,[{type:'createItem',item}],0).plan;
  const turned=applyEdit(rotated,{type:'rotateItem',id:item.id},1);
  const resized=applyEdit(turned,{type:'resizeItem',id:item.id,width:2100,height:1600},2);
  assert.equal(resized.items[0]?.rotation,90);
  const result=resized.items[0];assert.ok(result);
  assert.deepEqual(furnitureBounds(result),[750,1200,2100,1600]);
});

test('updating furniture changes only that item, undoes exactly and respects locks',()=>{
  const item=source.items.find(candidate=>candidate.id==='item-8');
  assert.ok(item);
  const before=structuredClone(source),[x,y,w,h]=item.footprint;
  const changed={...item,rotation:90 as const,footprint:[x-100,y-50,h,w] as const};
  const next=applyEdit(source,{type:'updateItem',item:changed},source.revision);
  assert.deepEqual(next.items.find(candidate=>candidate.id===item.id),changed);
  assert.deepEqual(next.items.filter(candidate=>candidate.id!==item.id),source.items.filter(candidate=>candidate.id!==item.id));
  assert.deepEqual(source,before);
  const undone=travel(record(begin('Update',source),next),-1);
  assert.deepEqual(undone.plan.items,source.items);
  const locked=applyEdit(source,{type:'lock',id:item.id,locked:true},source.revision);
  assert.throws(()=>applyEdit(locked,{type:'updateItem',item:changed},locked.revision),/locked/i);
  assert.throws(()=>applyEdit(source,{type:'updateItem',item:{...changed,id:'missing'}},source.revision));
});
