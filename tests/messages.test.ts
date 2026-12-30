import assert from 'node:assert/strict';
import {test} from 'node:test';
import {banyanPlan} from '../fixtures/banyan.ts';
import {willowPlan as willow} from '../fixtures/willow.ts';
import {clearSizeEdits,wallLengthEdits} from '../packages/plan/dimensions.ts';
import {analyze,applyEdit,type Edit,previewProposal} from '../packages/plan/engine.ts';
import {resizeFurniture,rotateFurniture} from '../packages/plan/furniture.ts';
import type {Item,Plan,Wall} from '../packages/plan/model.ts';
import {leftBehind} from '../studio/plan/against.ts';
import {openingMark} from '../studio/plan/drawing.ts';
import {caption} from '../studio/plan/inspector.ts';
import {changeBetween,explain,FieldError,heldBy,type How,inTheWay,noLongerTouches,removed,summary} from '../studio/plan/messages.ts';
import {listed,openingPlace,overlapWarnings} from '../studio/plan/names.ts';

const wall=(id:string,x:number,y:number,u:number,v:number,thickness=100):Wall=>({id,start:{x,y},end:{x:u,y:v},thickness});
const state=(plan:Plan)=>({plan,view:analyze(plan)});
const after=(plan:Plan,...edits:Edit[])=>previewProposal(plan,edits,plan.revision);
const item=(plan:Plan,id:string)=>plan.items.find(one=>one.id===id) as Item;
/** The refusal of the edits that `make` asks for, as it is told. */
function refused(plan:Plan,how:How,make:()=>Edit[]):{text:string;marked:string[]}{
  try{after(plan,...make());}
  catch(e){return {text:explain(plan,e,how),marked:inTheWay(plan,e)};}
  return assert.fail(`the edit works: ${JSON.stringify(make())}`);
}

test('a preview names the rooms that change, the largest first, and at most three of them',()=>{
  const told=(id:string,...edits:Edit[])=>summary(state(willow),after(willow,...edits),id);
  assert.equal(told('partition',{type:'moveWall',id:'partition',delta:200}),'Bedroom 1 +0.68 m², Bedroom 2 −0.68 m²');
  assert.match(told('hall-top',{type:'moveWall',id:'hall-top',delta:-200}),/^Entry \+2\.24 m², \S.* and 2 more$/);
  assert.match(told('new',{type:'createWall',wall:wall('new',3200,4650,3200,7700)}),/^New wall · Living −/);
});

test('a preview that leaves every area as it was names the object and what was done to it',()=>{
  const sofa=item(willow,'item-8'),told=(id:string,...edits:Edit[])=>summary(state(willow),after(willow,...edits),id);
  assert.equal(told('door-1',{type:'resizeOpening',id:'door-1',offset:2500,width:800}),'Door 2, now 800 mm wide');
  assert.equal(told('north-1',{type:'resizeOpening',id:'north-1',offset:810,width:2000}),'Window 1, moved');
  assert.equal(told('door-1',{type:'setDoorSwing',id:'door-1',hinge:'max',swing:'positive'}),'Door 2, now opens another way');
  assert.equal(told('bath',{type:'renameRoom',id:'bath',name:'Shower room'}),'Bath, now called Shower room');
  assert.equal(told('partition',{type:'setThickness',id:'partition',thickness:101}),'Inner wall, now 101 mm thick');
  assert.equal(told('item-8',{type:'moveItem',id:'item-8',x:8000,y:6500}),'Sofa, moved');
  assert.equal(told('item-8',{type:'rotateItem',id:'item-8'}),'Sofa, now 900 × 2180 mm');
  assert.equal(told('item-8',{type:'updateItem',item:resizeFurniture(sofa,2000,900)}),'Sofa, now 2000 × 900 mm');
  assert.equal(told('item-8',{type:'updateItem',item:rotateFurniture(rotateFurniture(sofa))}),'Sofa, turned');
  assert.equal(told('tv',{type:'createItem',item:{id:'tv',kind:'tv-unit',footprint:[5000,5000,1800,420]}}),'New TV unit');
  assert.equal(told('w',{type:'createOpening',opening:{id:'w',kind:'window',host:'west',offset:5000,width:1200}}),'New window, 1200 mm wide');
});

test('a list names three things, or two and how many more',()=>{
  assert.deepEqual([[],['A'],['A','B'],['A','B','C'],['A','B','C','D'],['Study, small','B']].map(names=>listed(names)),['','A','A and B','A, B and C','A, B and 2 more','Study, small and B']);
});

test('what is deleted is named, with the way to get it back',()=>{
  assert.equal(removed(willow,'item-8'),'Sofa deleted · Undo brings it back');
  assert.equal(removed(willow,'partition'),'Inner wall deleted · Undo brings it back');
  assert.equal(removed(willow,'living'),'Name Living removed · Undo brings it back');
  assert.equal(removed(applyEdit(willow,{type:'setFinish',id:'living',use:'floor',name:'stone'},0),'living'),'Name Living and its finishes removed · Undo brings it back');
  const held=(host:string)=>heldBy(willow,host,willow.openings.filter(o=>o.host===host));
  assert.equal(held('hall-top'),'Hall top wall has 3 doors in it. Delete them first, then the wall.');
  assert.equal(held('west'),'West wall has a door in it. Delete it first, then the wall.');
});

test('undo and redo tell which change they are about',()=>{
  const told=(...edits:Edit[])=>changeBetween(state(willow),after(willow,...edits));
  assert.equal(told({type:'moveItem',id:'item-8',x:8000,y:6500}),'Sofa, moved');
  assert.equal(told({type:'deleteItem',id:'item-8'}),'Sofa deleted');
  assert.equal(told({type:'unassignRoom',id:'living'}),'Name Living removed');
  assert.equal(told({type:'renameRoom',id:'bath',name:'Shower room'}),'Bath, now called Shower room');
  assert.equal(told({type:'setFinish',id:'living',use:'floor',name:'stone'}),'Living, with another finish');
  assert.equal(told({type:'setDoorSwing',id:'door-1',hinge:'max',swing:'positive'}),'Door 2, now opens another way');
  assert.equal(told({type:'moveWall',id:'partition',delta:200}),'Bedroom 1 +0.68 m², Bedroom 2 −0.68 m²');
  assert.equal(told({type:'moveWall',id:'west',delta:-1}),'West wall, moved','it is the wall itself, and not the ones that reach to it');
  assert.equal(told({type:'createItem',item:{id:'tv',kind:'tv-unit',footprint:[5000,5000,1800,420]}}),'New TV unit');
  assert.equal(told({type:'createWall',wall:wall('n',12000,0,12000,3000)}),'New wall');
  const box=[wall('n',20000,0,23000,0),wall('e',23000,0,23000,3000),wall('s',23000,3000,20000,3000),wall('w',20000,3000,20000,0)].map((one):Edit=>({type:'createWall',wall:one}));
  assert.equal(told(...box),'4 new walls');
  assert.equal(told(...box,{type:'assignRoom',room:{id:'x',name:'Studio',anchor:{x:21000,y:1000}}}),'New room: Studio');
  const locked=(is:boolean,plan=willow)=>applyEdit(plan,{type:'lock',id:'item-8',locked:is},plan.revision);
  assert.equal(changeBetween(state(willow),state(locked(true))),'Sofa locked');
  assert.equal(changeBetween(state(locked(true)),state(locked(false,locked(true)))),'Sofa unlocked');
  assert.equal(changeBetween(state(willow),state(willow)),'');
});

test('a door is called by what it connects, and the only one to the outside is the front door',()=>{
  const place=(plan:Plan,id:string)=>openingPlace(plan,analyze(plan),plan.openings.find(o=>o.id===id) as Plan['openings'][number]);
  assert.equal(place(willow,'entry'),'front door');
  assert.equal(place(willow,'door-1'),'door between Bedroom 1 and Entry');
  assert.equal(place(willow,'north-2'),'window in Bedroom 2');
  assert.equal(place(willow,'living-entry'),'passage between Entry and Living');
  const back=applyEdit(willow,{type:'createOpening',opening:{id:'back',kind:'door',host:'south',offset:500,width:900}},0);
  assert.equal(place(back,'entry'),'door from Entry to the outside');
  assert.equal(place(applyEdit(willow,{type:'unassignRoom',id:'hall'},0),'door-1'),'door between Bedroom 1 and a space without a name');
});

test('a blocked wall names the opening, marks it, and fits its advice to what was done',()=>{
  const move=(how:How)=>refused(willow,how,()=>[{type:'moveWall',id:'hall-top',delta:200}]);
  assert.deepEqual(move('drag'),{text:'The front door is in the way of this move. Move the door first, or move the wall less.',marked:['entry']});
  assert.equal(move('distance').text,'The front door is in the way of this move. Move the door first, or enter a smaller distance.');
  assert.deepEqual(refused(willow,'length',()=>wallLengthEdits(willow,'partition',3750,'start')),
    {text:'The front door is in the way. Move the door first, change the length less, or keep the other end fixed.',marked:['entry']});
  assert.equal(refused(willow,'size',()=>clearSizeEdits(willow,'bedroom-1','y',3700,'min')).text,
    'The front door is in the way. Move the door first, change the size less, or keep the other side fixed.');
  const mark=openingMark(willow,analyze(willow),'entry');
  assert.match(mark,/In the way/);assert.equal(openingMark(willow,analyze(willow),'gone'),'');
});

test('every refusal that a person can meet is told without the words and IDs of the engine',()=>{
  const free:Plan={...willow,walls:[wall('a',0,0,5000,0),wall('b',2000,0,2000,3000)],openings:[],rooms:[],items:[]};
  const lock=(id:string,plan=willow)=>applyEdit(plan,{type:'lock',id,locked:true},plan.revision);
  const hosting:Plan={...free,openings:[{id:'gap',host:'b',kind:'window',offset:1000,width:900},{id:'gate',host:'b',kind:'door',offset:2000,width:800}]};
  const north=banyanPlan.walls.find(({id})=>id==='bedroom-4-north') as Wall;
  const cases:[Plan,How,()=>Edit[],RegExp][]=[
    [willow,'drag',()=>[{type:'moveWall',id:'hall-bottom',delta:-1300}],/./],
    [willow,'drag',()=>[{type:'moveWall',id:'partition',delta:4300}],/./],
    [willow,'drag',()=>[{type:'moveWall',id:'hall-bottom',delta:1500}],/^The wall would cross the name of Living\. Select Living and choose Remove name first, or move the wall less\.$/],
    [banyanPlan,'drag',()=>[{type:'moveWall',id:north.id,delta:300}],/continues another wall/],
    [lock('living'),'drag',()=>[{type:'moveWall',id:'south',delta:100}],/^Living is locked, and this would change it\. Unlock it first, or move the wall less\.$/],
    [willow,'delete',()=>[{type:'deleteWall',id:'partition'}],/^Two rooms with names would become one\. Select one of them and choose Remove name first, or keep this wall\.$/],
    [willow,'delete',()=>[{type:'deleteWall',id:'west'}],/^[A-Z][a-z ]+ has a door in it\. Delete it first, then the wall\.$/],
    [free,'length',()=>wallLengthEdits(free,'b',0,'start'),/^Enter a length above zero/],
    [hosting,'length',()=>wallLengthEdits(hosting,'b',2900,'start'),/^This wall has a door and a window in it, so its loose end cannot move\. Delete them first/],
    [banyanPlan,'length',()=>wallLengthEdits(banyanPlan,'dressing-south',4000,'end'),/./],
    [willow,'length',()=>wallLengthEdits(willow,'partition',5000,'start'),/./],
    [lock('hall-top'),'length',()=>wallLengthEdits(lock('hall-top'),'partition',3600,'start'),/^Hall top wall is locked/],
    [willow,'size',()=>clearSizeEdits(willow,'bedroom-1','x',3900.5,'min'),/^Bedroom 1 is 3800 mm wide inside, and walls move in whole millimetres\. Try 3901 mm\.$/],
    [willow,'size',()=>clearSizeEdits(willow,'bedroom-1','x',1200,'min'),/^The room would be too small to hold its name/],
    [willow,'slide',()=>[{type:'resizeOpening',id:'north-1',offset:4200,width:600}],/^Another wall meets this one on the way\. Move it less, or make it narrower\./],
    [willow,'opening',()=>[{type:'resizeOpening',id:'north-1',offset:800,width:3400}],/^It does not fit there\. Another wall meets this one in that place\. Make it narrower, or change its distance\.$/],
    [willow,'opening',()=>[{type:'resizeOpening',id:'north-1',offset:800,width:9000}],/^Another wall meets this one on the way\. Make it narrower/],
    [willow,'opening',()=>[{type:'resizeOpening',id:'north-1',offset:-5,width:900}],/^Enter a width above zero/],
    [willow,'place',()=>[{type:'createOpening',opening:{id:'n',kind:'door',host:'west',offset:3700,width:900}}],/^It does not fit there.*Click a longer free piece of wall, or choose a smaller width\.$/],
    [willow,'place',()=>[{type:'createOpening',opening:{id:'n',kind:'door',host:'west',offset:-200,width:900}}],/^It does not fit there\. It would go past the end of the wall\. Click a longer free piece of wall/],
    [willow,'draw',()=>[{type:'createWall',wall:wall('n',5000,5500,6000,5500)}],/^A wall cannot stand on its own inside a room\. Connect/],
    [willow,'draw',()=>[{type:'createWall',wall:wall('n',3850,0,3850,3000)}],/^The new wall would lie on top of Inner wall/],
    [willow,'draw',()=>[{type:'createWall',wall:wall('n',2900,3450,2900,4650)}],/^The door between Bedroom 1 and Entry is in the way\. Move the door first, or draw the wall somewhere else\.$/],
    [willow,'thickness',()=>[{type:'setThickness',id:'partition',thickness:0}],/for example 100/],
    [willow,'thickness',()=>[{type:'setThickness',id:'partition',thickness:9000}],/./],
    [willow,'other',()=>[{type:'renameRoom',id:'bath',name:' '}],/^Enter a name for the room/],
    [willow,'other',()=>[{type:'moveItem',id:'item-8',x:2_000_000,y:0}],/too far away/],
    [willow,'distance',()=>[{type:'moveWall',id:'south',delta:3_000_000}],/too far away/],
  ];
  // Every wall of both homes pushed far and near in both directions, as someone who drags does.
  for(const plan of [willow,banyanPlan])for(const {id} of plan.walls)for(const delta of [-6000,-1500,-300,300,1500,6000]){
    try{after(plan,{type:'moveWall',id,delta});}catch{cases.push([plan,'drag',()=>[{type:'moveWall',id,delta}],/./]);}
    try{after(plan,{type:'deleteWall',id});}catch{if(delta===300)cases.push([plan,'delete',()=>[{type:'deleteWall',id}],/./]);}
  }
  for(const plan of [willow,banyanPlan])for(const {id} of plan.rooms)for(const [axis,fixed] of [['x','min'],['x','max'],['y','min'],['y','max']] as const)for(const size of [500,2500.5,6000]){
    try{after(plan,...clearSizeEdits(plan,id,axis,size,fixed));}catch{cases.push([plan,'size',()=>clearSizeEdits(plan,id,axis,size,fixed),/./]);}
  }
  const seen=new Set<string>();
  for(const [plan,how,make,wanted] of cases){
    const {text}=refused(plan,how,make);seen.add(text);
    assert.match(text,wanted);
    assert.doesNotMatch(text,/\b(junction|axis|anchor|remap|collinear|endpoint|element|identity|enclosure|offset|orthogonal|partition|clear)|does not work here|undefined|\b[a-z]+-[a-z0-9]+\b/i,text);
    assert.match(text,/^[A-Z].*\.$/);assert.ok(text.length<230,text);
  }
  assert.ok(seen.size>20,`${seen.size} different answers`);
  assert.equal(explain(willow,new FieldError('Enter a whole number.')),'Enter a whole number.');
  assert.doesNotMatch(explain(willow,new Error('Missing host span for x')),/host/);
});

test('the list shows a turned piece in the size it has now, and no wall is called a partition',()=>{
  assert.equal(caption(willow,'item-8'),'Sofa · 2180 × 900 mm');
  assert.equal(caption(after(willow,{type:'rotateItem',id:'item-8'}).plan,'item-8'),'Sofa · 900 × 2180 mm');
  assert.equal(caption(willow,'partition'),'Inner wall · 3550 mm');assert.equal(caption(willow,'west'),'West wall · 7800 mm');
});

test('one piece among many is one line, whether it is selected or not',()=>{
  const chair=(id:string,x:number):Item=>({id,kind:'dining-chair',footprint:[x,0,400,400]});
  const plan:Plan={...willow,walls:[],openings:[],rooms:[],items:[chair('a',0),chair('b',500),chair('c',1000),chair('d',1500),{id:'s',kind:'sofa',footprint:[0,0,2000,900]}]};
  const clash=(id:string)=>({item:item(plan,id),wall:false,others:id==='s'?plan.items.slice(0,4):[item(plan,'s')]});
  const lines=(selected:string)=>overlapWarnings(plan,selected,['a','b','c','d','s'].map(clash)).map(({id,text})=>`${id}: ${text}`);
  assert.deepEqual(lines(''),['s: Sofa overlaps Dining chair 1, Dining chair 2 and 2 more']);
  assert.deepEqual(lines('s'),['s: Sofa overlaps Dining chair 1, Dining chair 2, Dining chair 3 and Dining chair 4']);
  assert.deepEqual(lines('a'),['a: Dining chair 1 overlaps Sofa','s: Sofa overlaps Dining chair 2, Dining chair 3 and Dining chair 4']);
});

test('a counter that loses the wall at its back is told, and nothing else is',()=>{
  const left=(...edits:Edit[])=>leftBehind(state(willow),after(willow,...edits)).map(({kind})=>kind);
  const south=(delta:number)=>left({type:'moveWall',id:'south',delta});
  assert.deepEqual(south(300),['hob-counter'],'also in a corner, where its end still touches the other wall');
  assert.deepEqual(south(20),[]);assert.deepEqual(south(21),['hob-counter']);
  assert.deepEqual(south(-200),[],'a wall that comes closer overlaps, which has its own line');
  assert.ok(left({type:'moveWall',id:'west',delta:-300}).includes('fridge'));
  assert.ok(!left({type:'moveWall',id:'west',delta:-300}).includes('hob-counter'),'its back stays at the south wall');
  assert.deepEqual(left({type:'moveItem',id:'item-8',x:8000,y:5000}),[],'only a wall that moves');
  assert.deepEqual(left({type:'setThickness',id:'south',thickness:100}),['hob-counter']);
  const next=after(willow,{type:'moveWall',id:'south',delta:300});
  assert.equal(noLongerTouches(next.plan,leftBehind(state(willow),next)),'Hob counter no longer touches the wall');
  assert.equal(noLongerTouches(willow,willow.items.slice(4,6)),'Sink counter and Hob counter no longer touch the wall');
  assert.equal(noLongerTouches(willow,[]),'');
});
