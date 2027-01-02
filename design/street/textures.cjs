// The textures of the street and of the apartment's building, from the example recipes of Material Maker. Run it in the folder of Material Maker.
const fs=require('fs');
const load=n=>JSON.parse(fs.readFileSync(`examples/${n}.ptex`)),save=(n,j)=>fs.writeFileSync(`examples/own_${n}.ptex`,JSON.stringify(j));
const g=(j,n,pts)=>{const x=j.nodes.find(x=>x.name===n);x.parameters.gradient.points=pts.map(([pos,r,gg,b,a=1])=>({pos,r,g:gg,b,a}));};
const p=(j,n,o)=>Object.assign(j.nodes.find(x=>x.name===n).parameters,o);
const u=(j,n,r,gg,b)=>p(j,n,{color:{r,g:gg,b,a:1,type:'Color'}});
let j=load('improved_brick');g(j,'colorize',[[0,.60,.37,.29],[.33,.68,.44,.34],[.66,.55,.33,.27],[1,.72,.50,.40]]);u(j,'uniform',.42,.30,.25);save('brick',j);
j=load('improved_brick');g(j,'colorize',[[0,.80,.74,.65],[.33,.86,.80,.71],[.66,.75,.68,.59],[1,.88,.83,.75]]);u(j,'uniform',.62,.55,.47);save('pale_brick',j);
// Lawn: two sizes of noise, no flowers.
j=load('grass_with_flowers');p(j,'perlin_0',{scale_x:32,scale_y:32,iterations:6,persistence:.9});g(j,'colorize_0',[[.25,.22,.28,.13],[.5,.36,.43,.21],[.75,.50,.55,.31]]);p(j,'blend_0',{amount:0});p(j,'blend_1',{amount:0});g(j,'colorize_1',[[0,1,1,1],[1,1,1,1]]);p(j,'normal_map_0',{param1:.9});save('lawn',j);
// Leaves of a hedge: cells.
j=load('grass_with_flowers');p(j,'voronoi_0',{scale_x:30,scale_y:30,intensity:1});g(j,'colorize_0',[[.3,.17,.25,.11],[.7,.33,.42,.20]]);p(j,'perlin_0',{scale_x:10,scale_y:10});g(j,'colorize_1',[[.15,1,1,1],[.7,0,0,0]]);u(j,'uniform_0',.1,.15,.07);p(j,'blend_0',{amount:.35});p(j,'blend_1',{amount:0});j.connections=j.connections.filter(c=>c.to!=='normal_map_0').concat({from:'voronoi_0',from_port:0,to:'normal_map_0',to_port:0});save('hedge',j);
// Paving: large slabs.
j=load('floor2');p(j,'bricks_0',{columns:2,rows:4,row_offset:.5,mortar:.012,bevel:.012});g(j,'colorize_0',[[0,.70,.66,.59],[.5,.80,.77,.70],[1,.88,.85,.79]]);g(j,'colorize_1',[[0,1,1,1],[1,.85,.85,.85]]);u(j,'uniform_0',0,0,0);save('paving',j);
j=load('floor2');p(j,'bricks_0',{columns:1,rows:1,mortar:0,bevel:0});p(j,'perlin_0',{scale_x:48,scale_y:48,iterations:5});g(j,'colorize_0',[[.2,.33,.34,.35],[.8,.47,.47,.47]]);g(j,'colorize_1',[[0,1,1,1],[1,.9,.9,.9]]);u(j,'uniform_0',0,0,0);j.connections=j.connections.filter(c=>c.to!=='normal_map_0').concat({from:'perlin_0',from_port:0,to:'normal_map_0',to_port:0});save('asphalt',j);
j=load('tiles');g(j,'colorize_2',[[0,.68,.42,.32],[.5,.60,.35,.27],[1,.50,.29,.23]]);save('rooftiles',j);
j=load('stone_wall');save('stone',j);
{
const fs=require('fs');const P=n=>`examples/own_${n}.ptex`,load=n=>JSON.parse(fs.readFileSync(P(n)));
let j=load('lawn');j.connections=j.connections.filter(c=>c.to!=='Material'||c.to_port!==0).concat({from:'colorize_0',from_port:0,to:'Material',to_port:0});fs.writeFileSync(P('lawn'),JSON.stringify(j));
j=load('hedge');j.nodes.find(n=>n.name==='blend_0').parameters.amount=1;j.connections=j.connections.filter(c=>!(c.to==='blend_0'&&c.to_port===1)&&!(c.to==='Material'&&c.to_port===0)).concat({from:'uniform_0',from_port:0,to:'blend_0',to_port:1},{from:'blend_0',from_port:0,to:'Material',to_port:0});fs.writeFileSync(P('hedge'),JSON.stringify(j));
}
