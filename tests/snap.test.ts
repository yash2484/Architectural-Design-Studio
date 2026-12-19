import assert from 'node:assert/strict';
import {test} from 'node:test';
import {snapWall} from '../studio/plan/snap.ts';
import type {Wall} from '../packages/plan/model.ts';

const walls:Wall[]=[{id:'w',start:{x:0,y:0},end:{x:1000,y:0},thickness:100}];

test('prefers endpoints, centerlines, then endpoint alignment',()=>{
  assert.deepEqual(snapWall({x:4,y:3},walls,1,undefined,undefined,true),{point:{x:0,y:0},kind:'endpoint',reference:{x:0,y:0}});
  assert.equal(snapWall({x:321,y:4},walls,1,undefined,undefined,true).kind,'axis');
  assert.deepEqual(snapWall({x:996,y:300},walls,1,undefined,undefined,true).point,{x:1000,y:300});
});

test('tolerance follows zoom and ignores wall axes beyond their ends',()=>{
  assert.equal(snapWall({x:400,y:12},walls,1,undefined,undefined,true).kind,'grid');
  assert.equal(snapWall({x:400,y:12},walls,2,undefined,undefined,true).kind,'axis');
  assert.equal(snapWall({x:1100,y:3},walls,1,undefined,undefined,true).kind,'alignment');
});

test('holds a snap until release distance and Alt releases it',()=>{
  const first=snapWall({x:400,y:7},walls,1,undefined,undefined,true);
  const held=snapWall({x:410,y:11},walls,1,undefined,first,true);
  assert.equal(held.kind,'axis');
  assert.equal(snapWall({x:410,y:13},walls,1,undefined,held,true).kind,'grid');
  assert.deepEqual(snapWall({x:410.4,y:11.2},walls,1,undefined,held,false),{point:{x:410,y:11},kind:'free'});
});

test('second point stays orthogonal and cannot claim unreachable endpoints',()=>{
  const start={x:100,y:100};
  const result=snapWall({x:995,y:4},walls,1,start,undefined,true);
  assert.equal(result.point.y,100);
  assert.notEqual(result.kind,'endpoint');
  assert.deepEqual(snapWall({x:105.4,y:212.8},walls,1,start,undefined,false),{point:{x:100,y:213},kind:'free'});
});

test('approaching a corner along a wall or guide catches the exact endpoint',()=>{
  for(const from of [{x:980,y:1},{x:999,y:30}]){
    const held=snapWall(from,walls,1,undefined,undefined,true);
    const corner=snapWall({x:995,y:1},walls,1,undefined,held,true);
    assert.equal(corner.kind,'endpoint');
    assert.deepEqual(corner.point,{x:1000,y:0});
  }
});

test('a held horizontal alignment cannot extend the catch radius on the vertical axis',()=>{
  const held=snapWall({x:-200,y:3},walls,1,undefined,undefined,true);
  assert.equal(held.kind,'alignment');
  assert.equal(snapWall({x:10,y:200},walls,1,undefined,held,true).kind,'grid');
});
