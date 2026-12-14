// Compare putting bath on private or public side of a straight hall.
// 100 mm grid. Enumerate all bedroom depth choices, then test for a
// centered 900 mm opening with 150 mm margins on each shared hall edge.
function fit(w,h,n,bathByKitchen){
  const privateSide=Array(n).fill([28,1000]),publicSide=[[36,2000],[24,800]]
  ;(bathByKitchen?publicSide:privateSide).push([18,450])
  function row(rooms,d){
    const spans=rooms.map(([width,area])=>Math.max(width,Math.ceil(area/d)))
    return spans.every(s=>s>=12)&&spans.reduce((a,b)=>a+b)+spans.length-1<=w
  }
  for(let d=28;d<=h-44;d++) if(row(privateSide,d)&&row(publicSide,h-d-13))return true
  return false
}
for(const n of [2,3]){
  const stats=[0,0,0,0]
  for(let w=80;w<=140;w+=10)for(let h=70;h<=120;h+=10){
    const ok=[false,true].map(b=>fit(w,h,n,b)||fit(h,w,n,b))
    stats[Number(ok[0])+2*Number(ok[1])]++
  }
  console.log(n,'neither, private only, public only, both',stats)
}
// Walk already split edges, in clockwise screen order. T at the top and
// bottom, third T on divider. Move divider by 300 mm. No polygon offsets.
function walk(x){
 const v=[[0,0],[x,0],[9000,0],[9000,6000],[x,6000],[0,6000],[x,3000],[9000,3000]]
 const adj=v.map(()=>[])
 for(const [a,b] of [[0,1],[1,2],[2,7],[7,3],[3,4],[4,5],[5,0],[1,6],[6,4],[6,7]]){adj[a].push(b);adj[b].push(a)}
 adj.forEach((ar,i)=>{const angle=j=>Math.atan2(v[j][1]-v[i][1],v[j][0]-v[i][0]);ar.sort((a,b)=>angle(a)-angle(b))})
 const seen=new Set(),areas=[]
 for(let i=0;i<v.length;i++)for(const j of adj[i]){
  let a=i,b=j,s=0
  while(!seen.has(a*10+b)){
   seen.add(a*10+b);s+=v[a][0]*v[b][1]-v[a][1]*v[b][0]
   const next=adj[b].at(adj[b].indexOf(a)-1);a=b;b=next
  }
  if(s)areas.push(s/2e6)
 }
 return areas
}
console.log([4000,4300,4000].map(walk))
