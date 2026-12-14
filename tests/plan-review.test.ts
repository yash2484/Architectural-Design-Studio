import assert from "node:assert/strict";
import { test } from "node:test";
import { analyze, applyEdit, applyProposal } from "../packages/plan/engine.ts";
import type { Plan, Wall } from "../packages/plan/model.ts";
import { topology } from "../packages/plan/topology.ts";

function wall(id:string,x:number,y:number,u:number,v:number):Wall {
  return {id,start:{x,y},end:{x:u,y:v},thickness:100};
}
const shell = [wall("n",0,0,6000,0),wall("s",0,4000,6000,4000),
  wall("e",6000,0,6000,4000),wall("w",0,0,0,4000)];
const split = wall("split",3000,0,3000,4000);
const plan:Plan = { revision:0, level:{id:"ground",elevation:0}, walls:[...shell,split],
  openings:[],items:[],rooms:[{id:"study",name:"Study",anchor:{x:800,y:500}}] };

for (const end of [2000,4000]) {
  test(`stepped ${end===2000?"T":"X"} solids cover each junction exactly once in both orders`,()=>{
    const runs = [...shell,wall("v",3000,0,3000,end),wall("a",0,2000,3000,2000),wall("b",3000,2000,6000,2000)];
    for (const walls of [runs,[...runs].reverse()]) {
      const edited = applyEdit({...plan,walls},{type:"setThickness",id:"a",thickness:300},0);
      const view = analyze(edited);
      const boxes = [...view.solids.values()].flat();
      const area = boxes.reduce((sum,b)=>sum+b[2]*b[3],0);
      assert.equal(area+view.netAreaMm2,view.grossAreaMm2);
      for (const [i,[x,y,w,h]] of boxes.entries()) {
        for (const [a,b,c,d] of boxes.slice(0,i)) assert.ok(x+w<=a || a+c<=x || y+h<=b || b+d<=y);
      }
    }
  });
}
test("a numeric edit cannot move the Study name across a partition",()=>{
  assert.throws(()=>applyEdit(plan,{type:"moveWall",id:"split",delta:-2500},0),/anchor/);
});
test("replacing a partition cannot transfer an existing name",()=>{
  assert.throws(()=>applyProposal(plan,[{type:"deleteWall",id:"split"},
    {type:"createWall",wall:wall("new",500,4000,500,0)}],0),/anchor/);
});
test("a proposal cannot set a lock via replacement",()=>{
  assert.throws(()=>applyProposal(plan,[{type:"deleteWall",id:"split"},
    {type:"createWall",wall:{...split,locked:true}}],0),/lock/);
});
test("replacing both sides of a room in place and subdividing a wall preserves its identity",()=>{
  const result = applyProposal(plan,[
    {type:"deleteWall",id:"w"},{type:"deleteWall",id:"split"},
    {type:"createWall",wall:wall("w",0,0,0,4000)},
    {type:"createWall",wall:wall("upper",3000,0,3000,2000)},
    {type:"createWall",wall:wall("lower",3000,2000,3000,4000)},
  ],0);
  assert.equal(analyze(result).faces[0]?.room?.id,"study");
});
test("an unfinished stub can be completely hidden by its join",()=>{
  const view = analyze({...plan,walls:[...shell,wall("stub",3000,0,3000,40)]});
  assert.deepEqual(view.solids.get("stub"),[]);
});
test("zero move preserves contiguous runs",()=>{
  const joined = {...plan,walls:[...shell,wall("a",3000,0,3000,2000),wall("b",3000,2000,3000,4000)]};
  assert.deepEqual(applyEdit(joined,{type:"moveWall",id:"a",delta:0},0).walls,joined.walls);
});
test("null wall endpoints report coordinate errors at both entry points",()=>{
  const walls = JSON.parse(JSON.stringify([{...split,start:null}]));
  for (const operation of [()=>topology(walls),()=>analyze({...plan,walls})]) {
    assert.throws(operation,{name:"TopologyError",code:"coordinate"});
  }
});
