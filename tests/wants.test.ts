import assert from 'node:assert/strict';
import test from 'node:test';
import {briefOf,squareMetres,told,USUAL,wantsOf} from '../studio/projects/wants.ts';

const problem=(changes:object)=>{const found=briefOf({...USUAL,...changes});assert.ok('problem' in found);return [found.field,found.problem];};

test('the usual answers make a request without wishes',()=>{
  assert.deepEqual(briefOf(USUAL),{version:1,width:11_000,depth:8000,bedrooms:2,bathrooms:1,kitchen:'open',entry:'south'});
});

test('every answer reaches the request, and the request fills the form again',()=>{
  const wants={...USUAL,width:'12.5',depth:'9.25',bedrooms:3,kitchen:'separate',entry:'west',neighbours:['north','east'],outlook:'south',together:true,bath:true,door:true,living:'24.5',main:'13'} as const,brief=briefOf(wants);
  assert.deepEqual(brief,{
    version:1,width:12_500,depth:9250,bedrooms:3,bathrooms:1,kitchen:'separate',entry:'west',neighbours:['north','east'],outlook:'south',
    areas:{living:{min:24_500_000},'bedroom-1':{min:13_000_000}},
    near:[{rooms:['bedroom-1','bedroom-2'],how:'wall'},{rooms:['bedroom-2','bedroom-3'],how:'wall'},{rooms:['bedroom-1','bath'],how:'wall'},{rooms:['kitchen','living'],how:'door'}],
  });
  assert.ok(!('problem' in brief));assert.deepEqual(wantsOf(brief),wants);
  assert.equal(told(brief),'12.5 × 9.25 m · 3 bedrooms · Separate kitchen · Front door in the west');
});

test('a comma is a point, and an open kitchen has no door to the living room',()=>{
  const brief=briefOf({...USUAL,width:'10,5',living:'30,25 m²',door:true});
  assert.ok(!('problem' in brief));assert.equal(brief.width,10_500);assert.equal(brief.areas?.living?.min,30_250_000);assert.equal(brief.near,undefined);
});

test('an answer that cannot be used is named with its field',()=>{
  assert.deepEqual(problem({width:'wide'}),['width','Enter the width in metres, for example 9.5.']);
  assert.deepEqual(problem({depth:'3.9'}),['depth','The depth has to be between 4 and 30 m.']);
  assert.equal(problem({width:'1100'})[0],'width');
  assert.equal(problem({neighbours:['north','east','south','west']})[0],'neighbours');
  assert.deepEqual(problem({neighbours:['east'],outlook:'east'}),['outlook','The living room cannot look east, because another home is there.']);
  assert.equal(problem({living:'big'})[0],'living');assert.equal(problem({main:'0'})[0],'main');
});

test('areas are read with two decimals and with or without a unit',()=>{
  assert.equal(squareMetres('25'),25_000_000);assert.equal(squareMetres(' 25.5 m2 '),25_500_000);assert.equal(squareMetres('-3'),undefined);assert.equal(squareMetres(''),undefined);
});
