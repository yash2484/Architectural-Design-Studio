import assert from 'node:assert/strict';
import {afterEach,beforeEach,test} from 'node:test';
import {willowPlan as willow} from '../fixtures/willow.ts';
import {analyze,previewProposal} from '../packages/plan/engine.ts';
import {draw} from '../studio/plan/drawing.ts';
import {caption,lengthField} from '../studio/plan/inspector.ts';
import {summary} from '../studio/plan/messages.ts';
import {snapWall} from '../studio/plan/snap.ts';
import {firstRoom,roomLength} from '../studio/projects/begin.ts';
import {briefOf,told,typedArea,usual,wantsOf} from '../studio/projects/wants.ts';
import {area,inUnits,length,onGrid,stepped,typed,useUnits} from '../studio/units.ts';

beforeEach(()=>useUnits('feet'));
afterEach(()=>useUnits('metric'));

test('in metric everything is told and typed as before',()=>{
  useUnits('metric');
  assert.equal(length(3500),'3500 mm');assert.equal(area(12_345_678),'12.35 m²');
  assert.equal(typed('3500'),3500);assert.equal(typed('−20'),-20);assert.equal(typed('3500.5'),undefined);assert.equal(typed('wide'),undefined);
  assert.equal(typed(`11' 6"`),3505,'feet and inches are clear without a choice');
  assert.equal(onGrid(1234),1250);assert.equal(stepped(1234,-10),1134);
  assert.equal(inUnits('900 × 2,000 mm, 22.4 m² and 8 m'),'900 × 2,000 mm, 22.4 m² and 8 m');
});

test('lengths and areas are told in feet and inches everywhere',()=>{
  const view=analyze(willow),drawn=draw(willow,view,view,'partition');
  assert.equal(caption(willow,'door-1'),`Door 2 · 2' 11 7/16"`);
  assert.doesNotMatch([...drawn.floors,...drawn.lines,drawn.rows,...drawn.warnings.map(({text,advice})=>text+advice)].join(' '),/\d (?:mm|m²)/);
  assert.match(drawn.rows,/ sq ft</);
  const after=previewProposal(willow,[{type:'resizeOpening',id:'door-1',offset:2500,width:914}],willow.revision);
  assert.equal(summary({plan:willow,view},after,'door-1'),`Door 2, now 3' 0" wide`);
});

test('a field keeps the exact length, and its marks do not end the text',()=>{
  assert.match(lengthField('width','Width',900),/Width \(ft, in\).* data-mm="900" value="2' 11 7\/16&quot;"/);
});

test('a room that measures half a millimetre more keeps that half, so that its walls stay on whole ones',()=>{
  assert.equal(typed(`12' 6"`,3799.5),3810.5);assert.equal(typed(`12' 6"`,3800),3810);
  assert.equal(typed('12'),undefined,'12 can be feet or inches');
});

test('the grid is two inches, counted from where a wall starts, so that its length is a round one',()=>{
  const start={x:137,y:211};
  for(let far=100;far<9000;far+=37){
    const {point,kind}=snapWall({x:start.x+far,y:start.y},[],1,start,undefined,true),inches=(point.x-start.x)/25.4;
    assert.equal(kind,'grid');assert.ok(Math.abs(inches-Math.round(inches/2)*2)<.02,length(point.x-start.x));
    assert.match(length(point.x-start.x),/^(?:\d+' )?\d+"$/);
  }
});

test('an arrow goes to the next whole inch, and as many back lead to the beginning',()=>{
  let at=0;
  for(let i=1;i<=100;i++){at=stepped(at,1);assert.equal(at,Math.round(i*25.4));}
  for(let i=0;i<10;i++)at=stepped(at,-10);
  assert.equal(at,0);
  assert.deepEqual([stepped(1000,1),stepped(1000,-1)],[1016,991],'from between two inches it goes to the next one');
});

test('a first room and a home are asked for in feet, where a number alone means feet',()=>{
  assert.deepEqual(['16','16.5',`16' 6"`,'5 m','wide'].map(roomLength),[4877,5029,5029,5000,undefined]);
  const found=firstRoom('16','13','',kind=>kind);assert.ok('edits' in found);
  assert.deepEqual(firstRoom('wide','13','',kind=>kind),{field:'width',problem:`Enter the width in feet, for example 14 or 14' 6".`});
  assert.deepEqual(firstRoom('3','13','',kind=>kind),{field:'width',problem:'The width has to be between 4 and 98 feet.'});
  assert.ok('edits' in firstRoom('4','98','',kind=>kind),'the limits that are told are allowed');
});

test('a request for layouts in feet fills the form again and asks for the same home',()=>{
  const brief=briefOf({...usual(),living:'270',main:'150'});
  assert.ok(!('problem' in brief));assert.deepEqual([brief.width,brief.depth],[10_973,7925]);
  assert.equal(told(brief),`36' 0" × 26' 0" · 2 bedrooms · Open kitchen · Front door in the south`);
  assert.deepEqual(briefOf(wantsOf(brief)),brief);
  assert.equal(typedArea('270 sq ft'),25_083_821);assert.equal(typedArea('big'),undefined);
  for(const width of ['14','98'])assert.ok(!('problem' in briefOf({...usual(),width})),width);
});

test('the words of the layout search are told in feet',()=>{
  assert.equal(inUnits('The living room has 22.4 m² and looks out to the south.'),'The living room has 241 sq ft and looks out to the south.');
  assert.equal(inUnits('about 8 m on foot'),'about 26 ft on foot');
  assert.equal(inUnits('there are 10,400 mm × 7,400 mm, less than 0.1 m²'),`there are 34' 1 7/16" × 24' 3 5/16", less than 1.1 sq ft`);
  assert.equal(inUnits('a bed of at least 900 × 2,000 mm'),`a bed of at least 2' 11 7/16" × 6' 6 3/4"`);
});
