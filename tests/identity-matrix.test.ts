import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { test } from "node:test";
import { analyze, applyProposal } from "../packages/plan/engine.ts";
import type { Edit } from "../packages/plan/engine.ts";
import { indexFaceBounds } from "../packages/plan/geometry.ts";
import type { Plan, Wall } from "../packages/plan/model.ts";

const wall=(id:string,x:number,y:number,u:number,v:number):Wall=>({id,start:{x,y},end:{x:u,y:v},thickness:100});
const shell=[wall("n",0,0,6000,0),wall("s",0,4000,6000,4000),wall("e",6000,0,6000,4000),wall("w",0,0,0,4000)];

test("large queries include broad and small faces but exclude edge-only contact",()=>{
  const face = (x:number,size:number) => ({outline:[{x,y:0},{x:x+size,y:0},{x:x+size,y:size},{x,y:size}]});
  const large=face(-900000,800000), small=face(0,2000), outside=face(3000,500);
  const query=indexFaceBounds([large,small,outside]);
  assert.deepEqual(query({minX:-950000,minY:-1000,maxX:3000,maxY:990000}),[large,small]);
  assert.deepEqual(query({minX:-100001,minY:0,maxX:-99999,maxY:10}),[large]);
});
const plan:Plan={revision:0,level:{id:"ground",elevation:0},walls:[...shell,wall("split",3000,0,3000,4000)],
  rooms:[{id:"study",name:"Study",anchor:{x:2000,y:2000}}],items:[],openings:[]};
const moveWholeHouse=()=>applyProposal(plan,[
  ...plan.walls.map(w=>({type:"deleteWall" as const,id:w.id})),
  ...plan.walls.map(w=>({type:"createWall" as const,wall:{...w,start:{x:w.start.x+100,y:w.start.y},end:{x:w.end.x+100,y:w.end.y}}})),
],0);

test("preserve the room through delete and recreate for an unchanged, translated or thicker boundary",()=>{
  for(const result of [
    applyProposal(plan,[{type:"deleteWall",id:"n"},{type:"createWall",wall:wall("n",0,0,6000,0)}],0),
    moveWholeHouse(),
    applyProposal(plan,[{type:"setThickness",id:"split",thickness:300}],0),
    applyProposal(plan,[{type:"deleteWall",id:"split"},{type:"createWall",wall:wall("replacement",3000,0,3000,4000)}],0),
  ]) assert.equal(analyze(result).faces.find(f=>f.room?.id==="study")?.room?.name,"Study");
});

test("retain identity across a bent edit when its previous room contributes the most floor",()=>{
  const oldL=[{type:"deleteWall",id:"split"},
    {type:"createWall",wall:wall("p1",3000,4000,3000,1000)},
    {type:"createWall",wall:wall("p2",3000,1000,0,1000)}] as const;
  const movedSplit=[{type:"createWall",wall:wall("p2",1500,0,1500,4000)},
    {type:"moveWall",id:"split",delta:2500}] as const;
  assert.equal(analyze(applyProposal(plan,oldL,0)).faces.find(f=>f.room?.id==="study")?.areaMm2,8410000);
  assert.throws(()=>applyProposal(plan,movedSplit,0),/Ambiguous.*room study/);
});

test("reassignment lets the user deliberately choose a room where its old contribution is not largest",()=>{
  const edits=[{type:"unassignRoom",id:"study"},
    {type:"createWall",wall:wall("p2",1500,0,1500,4000)},
    {type:"moveWall",id:"split",delta:2500},
    {type:"assignRoom",room:{id:"study",name:"Study",anchor:{x:3000,y:2000}}}] as const;
  const result=applyProposal(plan,edits,0);
  assert.equal(analyze(result).faces.find(f=>f.room?.id==="study")?.room?.name,"Study");
});

test("reject the reviewed create-and-move proposal that transfers the Study into its neighbor",()=>{
  const source={...plan,rooms:[{id:"study",name:"Study",anchor:{x:2000,y:2000}}]};
  const edits=[{type:"createWall",wall:wall("new",1500,0,1500,4000)},
    {type:"moveWall",id:"split",delta:2500}] as const;
  assert.throws(()=>applyProposal(source,edits,0),/Ambiguous.*study/);
});

test("replacement detection handles an old run split into collinear segments",()=>{
  const source:Plan={...plan,walls:[...shell,wall("sa",5500,0,5500,1000),wall("sb",5500,1000,5500,4000)],
    rooms:[{id:"study",name:"Study",anchor:{x:5400,y:500}}]};
  assert.throws(()=>applyProposal(source,[{type:"deleteWall",id:"sa"},{type:"deleteWall",id:"sb"},
    {type:"createWall",wall:wall("replacement",4900,0,4900,4000)}],0),/anchor.*study/i);
});

test("rebuilding or extending an unrelated exterior wall cannot hide a divider crossing",()=>{
  const source:Plan={...plan,walls:[...shell,wall("sa",5500,0,5500,1000),wall("sb",5500,1000,5500,4000)],
    rooms:[{id:"study",name:"Study",anchor:{x:5400,y:500}}]};
  for (const west of [0,-1000]) {
    const edits: Edit[] = [
      {type:"deleteWall",id:"sa"},{type:"deleteWall",id:"sb"},{type:"deleteWall",id:"w"},
      {type:"createWall",wall:wall("replacement",4900,4000,4900,0)},
      {type:"createWall",wall:wall("w",west,0,west,4000)},
    ];
    if (west) edits.push({type:"createWall",wall:wall("north",west,0,0,0)},
      {type:"createWall",wall:wall("south",west,4000,0,4000)});
    assert.throws(()=>applyProposal(source,edits,0),/anchor.*study/i);
  }
});

for (const mask of ["remote merge", "stub", "second divider"] as const) {
  test(`an anchor crossing survives a simultaneous ${mask} on either axis`,()=>{
    for (const transpose of [false,true]) {
      const point=({x,y}:{x:number;y:number})=>transpose?{x:y,y:x}:{x,y};
      const transform=(w:Wall)=>({...w,start:point(w.start),end:point(w.end)});
      const divider=mask==="remote merge" ? [wall("d",5500,0,5500,4000)] :
        [wall("a",5500,0,5500,500),wall("b",5500,500,5500,4000)];
      const source:Plan={...plan,rooms:[{id:"study",name:"Study",anchor:point({x:5400,y:500})}],
        walls:[...shell,wall("p1",1000,0,1000,4000),wall("p2",2000,0,2000,4000),...divider].map(transform)};
      const changes:Edit[]=divider.map(w=>({type:"deleteWall",id:w.id}));
      changes.push(mask==="remote merge"?{type:"deleteWall",id:"p1"}:
        {type:"createWall",wall:transform(wall("extra",5800,0,5800,mask==="stub"?1000:4000))});
      changes.push({type:"createWall",wall:transform(wall("new",4900,4000,4900,0))});
      assert.throws(()=>applyProposal(source,changes,0),/anchor.*study/i);
      const reassigned=applyProposal(source,[{type:"unassignRoom",id:"study"},...changes,
        {type:"assignRoom",room:{id:"study",name:"Study",anchor:point({x:3000,y:500})}}],0);
      assert.equal(analyze(reassigned).faces.find(f=>f.room)?.areaMm2,2800*3900);
    }
  });
}

test("a remote merge beyond a fixed wall cannot veto a local split",()=>{
  const source={...plan,walls:[...plan.walls,wall("remote",5000,0,5000,4000)]};
  const result=applyProposal(source,[{type:"deleteWall",id:"remote"},
    {type:"createWall",wall:wall("local",1200,0,1200,4000)}],0);
  assert.equal(analyze(result).faces.find(f=>f.room)?.areaMm2,1700*3900);
});

test("a stub left on the old centerline does not preserve a room boundary",()=>{
  const source={...plan,walls:[...shell,wall("d",5500,0,5500,4000)],
    rooms:[{id:"study",name:"Study",anchor:{x:5400,y:500}}]};
  assert.throws(()=>applyProposal(source,[{type:"deleteWall",id:"d"},
    {type:"createWall",wall:wall("stub",5500,0,5500,1000)},
    {type:"createWall",wall:wall("new",4900,0,4900,4000)}],0),/anchor.*study/i);
});

test("a retained upper fragment ending on the anchor line cannot mask a crossing below",()=>{
  const source={...plan,walls:[...shell,wall("d",5500,0,5500,4000)],
    rooms:[{id:"study",name:"Study",anchor:{x:5400,y:500}}]};
  assert.throws(()=>applyProposal(source,[{type:"deleteWall",id:"d"},
    {type:"createWall",wall:wall("upper",5500,0,5500,500)},
    {type:"createWall",wall:wall("link",5500,500,6000,500)},
    {type:"createWall",wall:wall("new",4900,0,4900,4000)}],0),/anchor.*study/i);
});

test("a translation can reverse, rename and subdivide the original walls",()=>{
  const walls=[...shell,wall("a",3000,0,3000,1000),wall("b",3000,1000,3000,4000)];
  const shifted=applyProposal(plan,[...plan.walls.map(w=>({type:"deleteWall" as const,id:w.id})),
    ...walls.map(w=>({type:"createWall" as const,wall:wall(`new-${w.id}`,w.end.x+200,w.end.y,w.start.x+200,w.start.y)}))],0);
  assert.equal(analyze(shifted).faces.find(f=>f.room)?.areaMm2,2900*3900);
});

test("a rigid translation cannot put a stationary anchor into the next room",()=>{
  const source={...plan,rooms:[{id:"study",name:"Study",anchor:{x:2949,y:500}}]};
  const edits:Edit[]=[...source.walls.map(w=>({type:"deleteWall" as const,id:w.id})),
    ...source.walls.map(w=>({type:"createWall" as const,wall:{...w,start:{...w.start,x:w.start.x-200},end:{...w.end,x:w.end.x-200}}}))];
  assert.throws(()=>applyProposal(source,edits,0),/anchor.*study/i);
});

test("a shortened host cannot silently relocate a window to the other fragment",()=>{
  const window = {id:"win",host:"split",kind:"window",offset:500,width:900} as const;
  const source: Plan = {...plan,openings:[window]};
  const replace: Edit[] = [{type:"deleteWall",id:"split"},
    {type:"createWall",wall:wall("split",3000,2000,3000,4000)},
    {type:"createWall",wall:wall("upper",3000,0,3000,2000)}];
  assert.throws(()=>applyProposal(source,replace,0),/opening.*remap/i);
  const remapped = applyProposal(source,[...replace,{type:"deleteOpening",id:"win"},
    {type:"createOpening",opening:{...window,host:"upper"}}],0);
  assert.deepEqual(analyze(remapped).cuts.get("win"),[2950,500,100,900]);
});

test("whole-plan translation with a retained opening carries the opening with its host",()=>{
  const source:Plan={...plan,openings:[{id:"door",host:"split",kind:"door",offset:500,width:900}]};
  const translate:Edit[]=source.walls.map(w=>({type:"deleteWall",id:w.id}));
  for(const w of source.walls)translate.push({type:"createWall" as const,wall:{...w,start:{x:w.start.x+100,y:w.start.y},end:{x:w.end.x+100,y:w.end.y}}});
  const result=applyProposal(source,translate,0);
  assert.equal(analyze(result).cuts.get("door")?.[0],3050);
});

test("horizontal openings retain their local offset when the building translates",()=>{
  const source:Plan={...plan,openings:[{id:"window",host:"n",kind:"window",offset:1700,width:900}]};
  const edits=[...source.walls.map(w=>({type:"deleteWall" as const,id:w.id})),
    ...source.walls.map(w=>({type:"createWall" as const,wall:{...w,start:{x:w.start.x+100,y:w.start.y+100},end:{x:w.end.x+100,y:w.end.y+100}}}))];
  assert.deepEqual(analyze(applyProposal(source,edits,0)).cuts.get("window"),[1800,50,900,100]);
});

test("a reversed replacement host requires deleting and explicitly remapping its opening",()=>{
  const source:Plan={...plan,openings:[{id:"window",host:"split",kind:"window",offset:1700,width:900}]};
  const reversed={...wall("split",3000,4000,3000,0)};
  assert.throws(()=>applyProposal(source,[{type:"deleteWall",id:"split"},{type:"createWall",wall:reversed}],0),/opening.*remap/i);
  const edits=[{type:"deleteWall",id:"split"},{type:"deleteOpening",id:"window"},
    {type:"createWall",wall:reversed},{type:"createOpening",opening:{id:"window",host:"split",kind:"window" as const,offset:1400,width:900}}] as const;
  assert.equal(analyze(applyProposal(source,edits,0)).cuts.get("window")?.[1],1700);
});

test("a replacement wall cannot cross a retained room anchor",()=>{
  const source:Plan={...plan,walls:[...shell,wall("split",5500,0,5500,4000)],
    rooms:[{id:"study",name:"Study",anchor:{x:5400,y:2000}}]};
  const replace=[{type:"deleteWall",id:"split"},{type:"createWall",wall:wall("replacement",4900,0,4900,4000)}] as const;
  assert.throws(()=>applyProposal(source,replace,0),/anchor.*study/i);
  assert.doesNotThrow(()=>applyProposal(source,[{type:"unassignRoom",id:"study"},...replace],0));
});

test("identity overlap checks stay bounded for 100 shifted named rooms",()=>{
  const n=10, size=n*3000, walls:Wall[]=[], rooms=[];
  for(let i=0;i<=n;i++) {
    walls.push(wall(`h${i}`,0,i*3000,size,i*3000));
    walls.push(wall(`v${i}`,i*3000,0,i*3000,size));
    if(i<n) for(let j=0;j<n;j++) rooms.push({id:`r${i}-${j}`,name:"Room",anchor:{x:i*3000+1500,y:j*3000+1500}});
  }
  const source:Plan={revision:0,level:{id:"ground",elevation:0},walls,rooms,items:[],openings:[]};
  const edits=[...walls.map(w=>({type:"deleteWall" as const,id:w.id})),
    ...walls.map(w=>({type:"createWall" as const,wall:{...w,start:{x:w.start.x+100,y:w.start.y},end:{x:w.end.x+100,y:w.end.y}}}))];
  const times:number[]=[];
  for(let i=0;i<60;i++){const start=performance.now();applyProposal(source,edits,0);if(i>=10)times.push(performance.now()-start);}
  times.sort((a,b)=>a-b);
  assert.ok((times[47]??Infinity)<50,`100-room identity check p95 ${times[47]?.toFixed(2)} ms`);
});

test("reassigning Study does not remove its former floor from Living identity checks",()=>{
  const source={...plan,rooms:[
    {id:"study",name:"Study",anchor:{x:1000,y:2000}},
    {id:"living",name:"Living",anchor:{x:3500,y:2000}},
  ]};
  const replacement=[{type:"unassignRoom",id:"study"},
    {type:"deleteWall",id:"split"},
    {type:"createWall",wall:wall("p1",1500,0,1500,4000)},
    {type:"createWall",wall:wall("p2",4000,0,4000,4000)},
    {type:"assignRoom",room:{id:"study",name:"Study",anchor:{x:1000,y:2000}}}] as const;
  assert.throws(()=>applyProposal(source,replacement,0),/Ambiguous.*living|crosses the anchor of room living/);
});

test("releasing a neighboring room does not allow Study to absorb its floor",()=>{
  const source={...plan,rooms:[{id:"study",name:"Study",anchor:{x:2000,y:2000}},
    {id:"living",name:"Living",anchor:{x:4500,y:2000}}]};
  const edits=[{type:"unassignRoom",id:"living"},
    {type:"createWall",wall:wall("p2",1500,0,1500,4000)},
    {type:"moveWall",id:"split",delta:2500}] as const;
  assert.throws(()=>applyProposal(source,edits,0),/Ambiguous.*study/);
});

test("proposals cannot create already-locked walls or rooms under a fresh ID",()=>{
  assert.throws(()=>applyProposal(plan,[{type:"deleteWall",id:"split"},
    {type:"createWall",wall:{...wall("replacement",3000,0,3000,4000),locked:true}}],0),/lock/);
  assert.throws(()=>applyProposal(plan,[{type:"assignRoom",room:{id:"new",name:"Locked",anchor:{x:1000,y:2000},locked:true}}],0),/lock/);
});
