// Design experiment only. Run with node design/scratch/probe.mjs
// Coordinates in 100 mm units for synthetic sampling only. Clear interior box.
function bands(w,h,n,rotated) {
  if(rotated) [w,h]=[h,w]
  // Bedrooms plus bath along a hall. Living and kitchen on opposite side.
  // Allocate widths for minimum areas and spans, leaving a 100 mm partition.
  const line=(rooms,depth)=>rooms.reduce((s,[min,area])=>s+Math.max(min,Math.ceil(area/depth)),rooms.length-1)<=w
  let count=0
  for(let d=28;d<=h-44;d++){
    if(line([...Array(n).fill([28,1000]),[18,450]],d) && line([[36,2000],[24,800]],h-13-d)) count++
  }
  return count
}
for (const n of [2,3]) {
  let area=0,one=0,either=0,both=0,short=[]
  for(let w=80;w<=140;w+=10)for(let h=70;h<=120;h+=10){
    const a=bands(w,h,n,false), b=bands(w,h,n,true)
    area+=w*h>=n*1000+3250; one+=!!a; either+=!!(a||b);both+=!!(a&&b)
    if(!a&&!b)short.push([w,h])
  }
  console.log({n,area,one,either,both,miss:short.length})
}
// A fixed door occupies [2200,3100] mm on a 6 m wall. Move the T-junction.
const counts={left:0,right:0,blocked:0}
for(let x=500;x<=5500;x+=50){
  const side=x>=3200?'left':x<=2100?'right':'blocked'
  counts[side]++
  if(side==='blocked') continue
  const start=side==='right'?x:0, local=2200-start
  if(start+local!==2200 || local<100 || start+local+900+100>(side==='right'?6000:x))throw Error('host')
}
console.log(counts)
// Compare exhaustive and bucket broad phases with identical exact filtering.
let seed=42
function rand(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
for(const size of [128,1024,4096]){
 const segments=Array.from({length:size},(_,i)=>{const x=rand()*30000,y=rand()*30000,l=500+rand()*5000;return [x,y,x+(i%2?l:0),y+(i%2?0:l)]})
 const points=Array.from({length:500},()=>[rand()*30000,rand()*30000])
 function visit(x,y,X,Y,fn){for(let u=Math.floor(x/2000);u<=Math.floor(X/2000);u++)for(let v=Math.floor(y/2000);v<=Math.floor(Y/2000);v++)fn(u*100+v)}
 function index(){const grid=new Map();for(const s of segments)visit(...s,k=>{if(!grid.has(k))grid.set(k,[]);grid.get(k).push(s)});return grid}
 const grid=index()
 function queries(use){return points.map(([x,y])=>{
   let pool=segments
   if(use){pool=new Set();visit(x-150,y-150,x+150,y+150,k=>{for(const s of grid.get(k)||[])pool.add(s)})}
   let best=150**2
   for(const s of pool){const dx=Math.max(s[0]-x,0,x-s[2]),dy=Math.max(s[1]-y,0,y-s[3]);best=Math.min(best,dx*dx+dy*dy)}return best
 })}
 if(JSON.stringify(queries(true))!==JSON.stringify(queries(false)))throw Error('different nearest distances')
 const trials=[[],[],[]];let sink=0
 for(let i=0;i<35;i++)for(let j=0;j<3;j++){
  const k=(i+j)%3,t=performance.now();sink+=k===2?index().size:queries(k)[i];const dt=performance.now()-t
  if(i>=5)trials[k].push(dt)
 }
 console.log(size,trials.map(v=>{v.sort((a,b)=>a-b);return [v[14],v[28]].map(x=>x.toFixed(3))}),sink)
}
