import assert from "node:assert/strict";
import { test } from "node:test";
import { analyze, applyEdit, applyProposal, previewProposal, type Edit } from "../packages/plan/engine.ts";
import type { Plan, Wall } from "../packages/plan/model.ts";
import { distance, project } from "../packages/plan/geometry.ts";
import { topology } from "../packages/plan/topology.ts";

function run(id: string, x: number, y: number, u: number, v: number): Wall {
  return { id, start: { x, y }, end: { x: u, y: v }, thickness: 100 };
}

const shell: Plan = {
  revision: 1,
  level: { id: "ground", elevation: 0 },
  walls: [run("n",0,0,6000,0),run("s",0,4000,6000,4000),run("w",0,0,0,4000),run("e",6000,0,6000,4000)],
  rooms: [{ id: "a", name: "Study", anchor: { x: 800, y: 500 } }],
  openings: [{ id: "window", kind: "window", host: "n", offset: 1700, width: 900 }],
  items: [],
};
const split = { type: "createWall", wall: run("split",3000,0,3000,4000) } as const;

test("the grid shortcut agrees with the general walk for uneven spacing and reversed runs", () => {
  const walls = [...shell.walls,split.wall,run("row",6000,1750,0,1750),run("col",4670,4000,4670,0)]
    .map((wall,i)=>({...wall,thickness:101+8*i}));
  const grid = topology(walls);
  // An isolated garden wall selects the general algorithm without changing the house.
  const general = topology([...walls,run("garden",0,5000,2500,5000)]);
  assert.deepEqual(grid.faces,general.faces);
  assert.deepEqual(grid.segments,general.segments.slice(0,-1));
  assert.deepEqual(grid.junctions,general.junctions.slice(0,-2));
  assert.equal(grid.grossAreaMm2,general.grossAreaMm2);
});

test("reject malformed serialized plans before geometry processing", () => {
  const badPlans = [
    {...shell,items:[{id:"bed",footprint:[0,0]}]},
    {...shell,openings:shell.openings.map(o=>({...o,kind:"unknown"}))},
    {...shell,rooms:shell.rooms.map(room=>({...room,locked:"false"}))},
    {...shell,walls:shell.walls.map(w=>({...w,id:17}))},
    {...shell,level:{id:"",elevation:0}},
  ];
  for (const data of badPlans) assert.throws(()=>analyze(JSON.parse(JSON.stringify(data))));
});

test("a split keeps the anchored room, host identity and net areas", () => {
  const plan = applyEdit(shell, split, 1);
  const view = analyze(plan);
  assert.equal(view.faces.length,2);
  assert.equal(view.faces.find(f => f.room?.id === "a")?.areaMm2,11310000);
  assert.equal(view.segments.length,7);
  assert.deepEqual(view.cuts.get("window"),[1700,-50,900,100]);
  assert.equal(view.grossAreaMm2,25010000);
  assert.equal(shell.walls.length,4);
  const merged = applyEdit(plan,{type:"deleteWall",id:"split"},2);
  assert.equal(analyze(merged).faces[0]?.areaMm2,23010000);
});

test("perpendicular endpoints follow an exterior move while the window keeps its offset", () => {
  const moved = applyEdit(shell,{type:"moveWall",id:"n",delta:-500},1);
  assert.equal(analyze(moved).faces[0]?.areaMm2,25960000);
  assert.deepEqual(analyze(moved).cuts.get("window"),[1700,-550,900,100]);
});

test("reject stale edits, host loss, junction through window and indirect lock changes", () => {
  assert.throws(()=>applyEdit(shell,split,0),/revision/);
  assert.throws(()=>applyEdit(shell,{type:"deleteWall",id:"n"},1),/host/);
  assert.throws(()=>applyEdit(shell,{...split,wall:run("t",2000,0,2000,4000)},1),/opening/i);
  const move = {type:"moveWall",id:"n",delta:100} as const;
  for (const key of ["rooms","openings","walls"] as const) {
    const plan = {...shell,[key]:shell[key].map(e=>({...e,locked:e.id!=="n"}))};
    assert.throws(()=>applyEdit(plan,move,1),/locked/i);
  }
});

test("projection clamps to a reversed run and an opening measures from the directed start", () => {
  const reverse = run("n",6000,0,0,0);
  const plan = {...shell,walls:[reverse,...shell.walls.slice(1)]};
  assert.deepEqual(project({x:200,y:400},reverse), {x:200,y:0});
  assert.equal(distance({x:-300,y:400},project({x:-300,y:400},reverse)),500);
  assert.deepEqual(analyze(plan).cuts.get("window"),[3400,-50,900,100]);
});

test("a named merge requires resolving the second identity, then preserves the first", () => {
  const divided = applyEdit(shell,split,1);
  const named = applyEdit(divided,{type:"assignRoom",room:{id:"b",name:"Office",anchor:{x:4500,y:500}}},2);
  const merge = {type:"deleteWall",id:"split"} as const;
  assert.throws(()=>applyEdit(named,merge,3),/identity/);
  const combined = applyProposal(named,[{type:"unassignRoom",id:"b"},merge],3);
  assert.equal(combined.revision,4);
  assert.equal(analyze(combined).faces[0]?.room?.id,"a");
  assert.equal(named.rooms.length,2);
  const resolved = applyEdit(named,{type:"unassignRoom",id:"b"},3);
  assert.equal(analyze(applyEdit(resolved,merge,4)).faces[0]?.room?.id,"a");
});

test("a proposal cannot unlock geometry or leave behind a partial edit", () => {
  const locked = applyEdit(shell,{type:"lock",id:"a",locked:true},1);
  assert.throws(()=>applyProposal(locked,[{type:"lock",id:"a",locked:false},split],2),/lock/i);
  assert.throws(()=>applyProposal(shell,[split,{type:"deleteWall",id:"n"}],1),/host/);
  assert.equal(shell.walls.length,4);
  assert.equal(shell.revision,1);
});

test("an opening cannot overlap a neighbor, cross a corner or duplicate an ID", () => {
  const insert = (offset:number,id="door")=>applyEdit(shell,{
    type:"createOpening", opening:{kind:"door",id,host:"n",offset,width:900},
  },1);
  assert.throws(()=>insert(2500),/opening/i);
  assert.throws(()=>insert(5051),/opening/i);
  assert.throws(()=>insert(3000,"a"),/duplicate/);
  const plan = insert(3000);
  assert.equal(analyze(plan).cuts.size,2);
  assert.deepEqual(applyEdit(plan,{type:"deleteOpening",id:"door"},2).openings,shell.openings);
});

test("moving a host start cannot carry a window through a stationary junction",()=>{
  const opening={id:"window",kind:"window",host:"n",offset:3200,width:900} as const;
  const source:Plan={...shell,walls:[...shell.walls,split.wall],openings:[opening],rooms:[
    {id:"a",name:"Bedroom",anchor:{x:1500,y:2000}}, {id:"b",name:"Living",anchor:{x:4500,y:2000}}]};
  const move=(delta:number)=>({type:"moveWall",id:"w",delta} as const);
  for(const delta of [-1199,-1500,-200]) assert.throws(()=>applyEdit(source,move(delta),1),/opening/i);
  assert.deepEqual(analyze(applyEdit(source,move(-150),1)).cuts.get("window"),[3050,-50,900,100]);
  const remapped=applyProposal(source,[{type:"deleteOpening",id:"window"},move(-1500),
    {type:"createOpening",opening:{...opening,offset:4700}}],1);
  assert.deepEqual(analyze(remapped).cuts.get("window"),[3200,-50,900,100]);
  const reversed={...source,walls:source.walls.map(w=>w.id==="n"?run("n",6000,0,0,0):w),
    openings:[{...opening,offset:1900}]};
  assert.deepEqual(analyze(applyEdit(reversed,move(-1500),1)).cuts.get("window"),[3200,-50,900,100]);
  assert.throws(()=>applyEdit(reversed,{type:"moveWall",id:"e",delta:-1300},1),/opening/i);
});

test("rebuilding a straight facade cannot carry an opening through a fixed partition",()=>{
  const window={id:"window",kind:"window",host:"n",offset:1700,width:900} as const;
  const source:Plan={...shell,walls:[...shell.walls.slice(1),split.wall,run("n1",0,0,1500,0),run("n",1500,0,6000,0)],
    openings:[window],rooms:[]};
  const slide=(x:number)=>[
    {type:"deleteWall",id:"n1"},{type:"deleteWall",id:"n"},
    {type:"createWall",wall:run("n",x,0,x+4500,0)},
    {type:"createWall",wall:run("n1",x+4500,0,6000,0)}] as const;
  assert.throws(()=>applyProposal(source,slide(0),1),/opening.*remap/i);
  for (const x of [2999,3001]) {
    assert.throws(()=>applyProposal(source,[...slide(0),{type:"deleteWall",id:"split"},
      {type:"createWall",wall:run("div",x,4000,x,0)}],1),/opening.*remap/i);
  }
  assert.throws(()=>applyProposal(source,[...slide(0),{type:"deleteWall",id:"split"},
    {type:"createWall",wall:run("renamed",3000,4000,3000,0)}],1),/opening.*remap/i);
  assert.throws(()=>applyProposal(source,[...slide(0),{type:"deleteWall",id:"split"},
    {type:"createWall",wall:run("renamed",3000,4000,3000,0)},
    {type:"createWall",wall:run("split",1500,0,1500,4000)}],1),/opening.*remap/i);
  const safe=applyProposal(source,[...slide(1350),{type:"createWall",wall:run("left",0,0,1350,0)}],1);
  assert.deepEqual(analyze(safe).cuts.get("window"),[3050,-50,900,100]);
  const remap=applyProposal(source,[...slide(0),{type:"deleteOpening",id:"window"},
    {type:"createOpening",opening:{...window,offset:3200}}],1);
  assert.deepEqual(analyze(remap).cuts.get("window"),[3200,-50,900,100]);
  const translated=applyProposal(source,[...source.walls.map(w=>({type:"deleteWall" as const,id:w.id})),
    ...source.walls.map(w=>({type:"createWall" as const,wall:run(w.id,w.start.x-1500,w.start.y,w.end.x-1500,w.end.y)}))],1);
  assert.deepEqual(analyze(translated).cuts.get("window"),[1700,-50,900,100]);
});

test("a rebuilt partition cannot jump a retained window even on an untouched host",()=>{
  const opening={id:"window",kind:"window",host:"n",offset:3200,width:900} as const;
  const rooms=[{id:"a",name:"Bedroom",anchor:{x:1000,y:2000}},{id:"b",name:"Living",anchor:{x:5500,y:2000}}];
  for (const labels of [rooms,[]]) for (const id of ["split","div"]) {
    const source={...shell,walls:[...shell.walls,split.wall],rooms:labels,openings:[opening]};
    const edits=[{type:"deleteWall",id:"split"},{type:"createWall",wall:run(id,4500,0,4500,4000)}] as const;
    assert.throws(()=>applyProposal(source,edits,1),/opening.*remap/i);
    assert.doesNotThrow(()=>applyProposal(source,[{type:"deleteOpening",id:"window"},...edits,
      {type:"createOpening",opening}],1));
  }
});

test("a dangling branch cannot stand in for a room boundary beside a retained window",()=>{
  const opening={id:"W",kind:"window",host:"n",offset:3200,width:900} as const;
  const bedroom={id:"a",name:"Bedroom",anchor:{x:1500,y:3000}};
  const living={id:"b",name:"Living",anchor:{x:7000,y:3000}};
  const walls=[run("n",0,0,9000,0),run("s",0,6000,9000,6000),run("w",0,0,0,6000),
    run("e",9000,0,9000,6000),run("p",3000,0,3000,6000)];
  for (const rooms of [[],[bedroom],[bedroom,living]]) for (const length of [100,5850]) {
    const source={...shell,walls,rooms,openings:[opening]};
    const rebuild=(x:number)=>[
      ...(rooms.includes(living)?[{type:"unassignRoom" as const,id:"b"}]:[]),
      {type:"deleteWall",id:"p"},{type:"createWall",wall:run("p2",x,0,x,6000)},
      {type:"createWall",wall:run("stub",3000,0,3000,length)}] as const;
    assert.throws(()=>applyProposal(source,rebuild(4500),1),/opening.*remap/i);
    assert.doesNotThrow(()=>applyProposal(source,rebuild(2500),1));
    const confirmed=applyProposal(source,[{type:"deleteOpening",id:"W"},...rebuild(4500),
      {type:"createOpening",opening}],1);
    assert.deepEqual(analyze(confirmed).cuts.get("W"),[3200,-50,900,100]);
  }
});

for (const transpose of [false,true]) for (const mirror of [false,true]) {
  test(`closet and window continuity, transpose=${transpose}, mirror=${mirror}`,()=>{
  const point=(x:number,y:number)=>{
    const u=mirror?9000-x:x;
    return transpose ? {x:y,y:u} : {x:u,y};
  };
  const wall=(id:string,x:number,y:number,u:number,v:number):Wall=>({id,start:point(x,y),end:point(u,v),thickness:100});
  const opening={id:"W",kind:"window",host:"n",offset:3200,width:900} as const;
  const bedroom={id:"a",name:"Bedroom",anchor:point(1500,3000)};
  const living={id:"b",name:"Living",anchor:point(7000,3000)};
  const walls=[wall("n",0,0,9000,0),wall("s",0,6000,9000,6000),wall("w",0,0,0,6000),
    wall("e",9000,0,9000,6000),wall("p",3000,0,3000,6000)];
  for (const rooms of [[],[bedroom],[bedroom,living]]) for (const size of [300,600,3000]) {
    const source={...shell,walls,rooms,openings:[opening]};
    const depth=Math.min(size,600);
    const closet=[...(size===3000?[]:[wall("c1",3000-size,0,3000-size,depth)]),
      wall("c2",3000-size,depth,3000,depth),wall("c3",3000,0,3000,depth)]
      .map(wall=>({type:"createWall" as const,wall}));
    const rebuild=(x:number)=>[...(rooms.includes(living)?[{type:"unassignRoom" as const,id:"b"}]:[]),
      {type:"deleteWall",id:"p"},{type:"createWall",wall:wall("p2",x,0,x,6000)},...closet] as const;
    assert.throws(()=>applyProposal(source,rebuild(4500),1),/opening.*remap/i);
    assert.doesNotThrow(()=>applyProposal(source,rebuild(3150),1));
    if (rooms.includes(bedroom)) {
      // At 6400 the window's former room supplies more floor. The Bedroom
      // label would move to a space dominated by Living, so it must be resolved.
      assert.throws(()=>applyProposal(source,rebuild(6400),1),/Ambiguous room a/);
    }
    const confirmed=applyProposal(source,[{type:"deleteOpening",id:"W"},...rebuild(4500),{type:"createOpening",opening}],1);
    const start=mirror?4900:3200;
    assert.deepEqual(analyze(confirmed).cuts.get("W"),transpose?[-50,start,100,900]:[start,-50,900,100]);
  }
  });
}

for (const transpose of [false,true]) for (const mirror of [false,true]) {
  test(`opening continuity across equivalent edits, transpose=${transpose}, mirror=${mirror}`,()=>{
    const point=(x:number,y:number)=>{
      const u=mirror?9000-x:x;
      return transpose ? {x:y,y:u} : {x:u,y};
    };
    const wall=(id:string,x:number,y:number,u:number,v:number,thickness=100):Wall=>
      ({id,start:point(x,y),end:point(u,v),thickness});
    const opening={id:"W",kind:"window",host:"n",offset:3200,width:900} as const;
    const living={id:"L",name:"Living",anchor:point(1000,3000)};
    const middle={id:"M",name:"Study",anchor:point(5000,3000)};
    const garden:Edit={type:"createWall",wall:wall("garden",0,8000,1000,8000)};
    const closet=[wall("c1",2700,0,2700,300),wall("c2",2700,300,3000,300),wall("c3",3000,0,3000,300)];
    for (const existing of [false,true]) for (const rooms of [[],[living],[living,middle]]) {
      const walls=[wall("n",0,0,9000,0),wall("s",0,6000,9000,6000),wall("w",0,0,0,6000),
        wall("e",9000,0,9000,6000),wall("p3",3000,existing?300:0,3000,6000),
        wall("p6",6000,0,6000,6000),...(existing?closet:[])];
      const source={...shell,walls,rooms,openings:[opening]};
      const release:Edit[]=rooms.includes(middle)?[{type:"unassignRoom",id:"M"}]:[];
      const remove:Edit[]=[...release,{type:"deleteWall",id:"p3"}];
      const move:Edit={type:"moveWall",id:"p6",delta:mirror?1500:-1500};
      const rebuild:Edit[]=[...remove,{type:"deleteWall",id:"p6"}];
      const fill:Edit[]=existing?[]:closet.map(wall=>({type:"createWall",wall}));
      const paths:Edit[][]=[
        [...remove,move], [...remove,move,garden], [...release,move,{type:"deleteWall",id:"p3"}],
        [...rebuild,{type:"createWall",wall:wall("p6",4500,0,4500,6000)}],
        [...rebuild,{type:"createWall",wall:wall("thick",5250,0,5250,6000,1400)},...fill],
        [...rebuild,{type:"deleteWall",id:"e"},{type:"createWall",wall:wall("e2",4500,0,4500,6000)},...fill],
      ];
      for (const edits of paths) {
        assert.throws(()=>previewProposal(source,edits,1),/opening.*remap/i);
        const confirmed=applyProposal(source,[{type:"deleteOpening",id:"W"},...edits,{type:"createOpening",opening}],1);
        assert.deepEqual(analyze(confirmed).cuts.get("W"),analyze(source).cuts.get("W"));
      }
      // Moving the far partition outward keeps all the window's previous floor.
      assert.doesNotThrow(()=>applyProposal(source,[...remove,{...move,delta:mirror?-500:500}],1));
      if (!existing) {
        // A pure merge retains all 2900 mm. One more millimetre of wall
        // thickness takes 0.5 mm of the middle floor, leaving Living dominant.
        assert.doesNotThrow(()=>applyProposal(source,remove,1));
        assert.throws(()=>applyProposal(source,[...remove,{type:"setThickness",id:"p6",thickness:101}],1),
          /opening.*remap/i);
      }
    }
  });
}

test("a split separating a window from its room needs a remap with or without a remote deletion",()=>{
  const source={...shell,walls:[...shell.walls,run("garden",0,6000,1000,6000)]};
  const divide={type:"createWall",wall:run("new",1300,0,1300,4000)} as const;
  assert.throws(()=>applyEdit(source,divide,1),/opening.*remap/i);
  assert.throws(()=>applyProposal(source,[divide,{type:"deleteWall",id:"garden"}],1),/opening.*remap/i);
});

test("a retained window survives a pure merge into a larger room and a subsequent split",()=>{
  const source={...shell,walls:[...shell.walls,run("p",2800,0,2800,4000)],rooms:[]};
  const merge=applyProposal(source,[{type:"deleteWall",id:"p"},
    {type:"createWall",wall:run("garden",0,6000,1000,6000)}],1);
  const divided=applyProposal(merge,[{type:"deleteWall",id:"garden"},split],2);
  assert.deepEqual(analyze(divided).cuts.get("window"),[1700,-50,900,100]);
});

test("a replacement T cannot jump an opening before the room is enclosed",()=>{
  const source={...shell,rooms:[],walls:[run("n",0,0,6000,0),run("t",3000,0,3000,1000)]};
  assert.throws(()=>applyProposal(source,[{type:"deleteWall",id:"t"},
    {type:"createWall",wall:run("new",1000,0,1000,1000)}],1),/opening.*remap/i);
});

test("translating a house with a separate stationary garden wall preserves its openings",()=>{
  const house=[...shell.walls,split.wall];
  const source={...shell,rooms:[],walls:[...house,run("garden",0,7000,5000,7000)]};
  const result=applyProposal(source,[...house.map(w=>({type:"deleteWall" as const,id:w.id})),
    ...house.map(w=>({type:"createWall" as const,wall:run(w.id,w.start.x+3000,w.start.y,w.end.x+3000,w.end.y)}))],1);
  assert.deepEqual(analyze(result).cuts.get("window"),[4700,-50,900,100]);
});

for (const transpose of [false,true]) for (const reverse of [false,true]) {
  test(`a moved window must keep its enclosed sides, transpose=${transpose}, reverse=${reverse}`,()=>{
    const point=(x:number,y:number)=>transpose?{x:y,y:x}:{x,y};
    const facade=(id:string,y:number):Wall=>({id,thickness:100,
      start:point(reverse?9000:0,y),end:point(reverse?0:9000,y)});
    const side=(id:string,x:number,y:number,end:number):Wall=>({id,thickness:100,start:point(x,y),end:point(x,end)});
    const walls=[facade("n",0),facade("s",6000),facade("h",3000),side("w",0,0,6000),side("e",9000,0,6000)];
    const opening={id:"W",kind:"window",host:"n",offset:reverse?4900:3200,width:900} as const;
    const north={id:"N",name:"North",anchor:point(4500,1500)};
    const bedroom={id:"B",name:"Bedroom",anchor:point(4500,4500)};
    const add=(wall:Wall):Edit=>({type:"createWall",wall});
    const remove=(id:string):Edit=>({type:"deleteWall",id});
    const shed=[facade("shed-s",-2000),facade("shed-n",-5000),side("sw",0,-5000,-2000),side("se",9000,-5000,-2000)];
    for (const label of ["unnamed","released","retained"]) {
      const source={...shell,walls,openings:[opening],rooms:label==="unnamed"?[bedroom]:[bedroom,north]};
      const release:Edit[]=label==="released"?[{type:"unassignRoom",id:"N"}]:[];
      for (const [target,other] of [["s",6000],["shed-s",-2000],["garden",-2000]] as const) {
        const plan=target==="shed-s"?{...source,walls:[...walls,...shed]}:source;
        const edits=[...release,remove("n"),...(target==="garden"?[]:[remove(target)]),
          add(facade("n",other)),add(facade("n0",0))];
        assert.throws(()=>applyProposal(plan,edits,1),/opening.*remap/i,`${label} to ${target}`);
        const explicit=applyProposal(plan,[{type:"deleteOpening",id:"W"},...edits,{type:"createOpening",opening}],1);
        assert.deepEqual(analyze(explicit).cuts.get("W"),transpose?[other-50,3200,100,900]:[3200,other-50,900,100]);
        if (target==="garden") {
          assert.throws(()=>applyProposal(explicit,[remove("n"),remove("n0"),add(facade("n",0))],2),/opening.*remap/i);
        }
      }
      const extension=[add(side("west",0,-2000,0)),add(side("east",9000,-2000,0))];
      assert.doesNotThrow(()=>applyProposal(source,[...extension,add(facade("sunroom",-2000))],1));
      const expanded=applyProposal(source,[remove("n"),...extension,add(facade("n",-2000))],1);
      const moved=applyEdit(source,{type:"moveWall",id:"n",delta:-2000},1);
      assert.deepEqual(analyze(expanded).cuts.get("W"),analyze(moved).cuts.get("W"));
    }
  });
}

test("a move cannot jump over a window, even with a valid final position", () => {
  const divided = applyEdit(shell,split,1);
  assert.throws(()=>applyEdit(divided,{type:"moveWall",id:"split",delta:-1800},2),/opening/);
});

test("an explicit unlock permits edits again", () => {
  const locked = applyEdit(shell,{type:"lock",id:"a",locked:true},1);
  assert.throws(()=>applyEdit(locked,split,2),/locked/);
  const unlocked = applyEdit(locked,{type:"lock",id:"a",locked:false},2);
  assert.equal(analyze(applyEdit(unlocked,split,3)).faces.length,2);
});

test("a partition cannot jump past another parallel wall", () => {
  const divided = applyEdit(shell,split,1);
  const three = applyEdit(divided,{type:"createWall", wall:run("next",4500,0,4500,4000)},2);
  assert.throws(()=>applyEdit(three,{type:"moveWall",id:"split",delta:2000},3),/parallel/);
});

test("room anchors belong strictly inside the finished surface", () => {
  for (const x of [0,49,50,5950,6000]) {
    const rooms = shell.rooms.map(room=>({...room,anchor:{x,y:500}}));
    assert.throws(()=>analyze({...shell,rooms}),/anchor/);
  }
  const rooms = shell.rooms.map(room=>({...room,anchor:{x:51,y:500}}));
  assert.equal(analyze({...shell,rooms}).faces[0]?.room?.id,"a");
});

test("thickening a partition removes equal floor strips from each side and respects room locks", () => {
  const divided = applyEdit(shell,split,1);
  const edit = {type:"setThickness",id:"split",thickness:200} as const;
  const result = analyze(applyEdit(divided,edit,2));
  assert.deepEqual(result.faces.map(face=>face.areaMm2),[2850*3900,2850*3900]);
  const locked = applyEdit(divided,{type:"lock",id:"a",locked:true},2);
  assert.throws(()=>applyEdit(locked,edit,3),/locked/);
  assert.throws(()=>applyEdit(divided,{...edit,thickness:0},2));
});

test("construct an L from empty and measure the same inside and outside after winding reversal", () => {
  const empty: Plan = {...shell,walls:[],rooms:[],openings:[],revision:0};
  const boundary = [run("a",0,0,6000,0),run("b",6000,0,6000,2000),
    run("c",6000,2000,3000,2000),run("d",3000,2000,3000,4000),
    run("e",3000,4000,0,4000),run("f",0,4000,0,0)];
  for (const walls of [boundary, boundary.map(w=>({...w,start:w.end,end:w.start})).reverse()]) {
    const l = walls.reduce((p,wall)=>applyEdit(p,{type:"createWall",wall},p.revision),empty);
    const view = analyze(l);
    assert.equal(view.netAreaMm2,5900*3900-3000*2000);
    assert.equal(view.grossAreaMm2,6100*4100-3000*2000);
    assert.equal(view.faces[0]?.perimeterMm,19600);
    const open = applyEdit(l,{type:"deleteWall",id:"c"},6);
    assert.equal(analyze(open).faces.length,0);
  }
});
