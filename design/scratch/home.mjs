// Throwaway clear-space fixture. All rectangles [x,y,width,height] in mm.
// Interior 11000 x 8000. Hall runs west to east with an exterior entry at west.
const hall=[0,3500,11000,1100]
const furniture=[[400,300,1600,2000],[4150,300,1600,2000],[9000,300,1500,750],[500,6700,2200,850],[10400,5000,600,2600]]
const doors=[2600,6600,8300,5000,8500]
const contains=([x,y,w,h],[a,b,c,d])=>a>=x&&b>=y&&a+c<=x+w&&b+d<=y+h
const overlaps=([x,y,w,h],[a,b,c,d])=>a<x+w&&x<a+c&&b<y+h&&y<b+d
function check(divider){
 const rooms=[[0,0,divider,3400],[divider+100,0,7900-divider,3400],[8100,0,2900,3400],[0,4700,6400,3300],[6500,4700,4500,3300]]
 const errors=[]
 const connected=new Set(['outside','hall']) // west entry stipulated
 rooms.forEach((room,i)=>{
   const [x,y,w,h]=room,a=doors[i],above=i<3
   const clear=[a,above?2500:4700,900,900]
   if(a<x+150||a+1050>x+w||!contains(hall,[a,3500,900,1100])||!contains(room,clear))errors.push('door '+i)
   else connected.add(i)
   if(!contains(room,furniture[i])||overlaps(furniture[i],clear))errors.push('furniture '+i)
 })
 console.log(divider,rooms.map(([, ,w,h])=>w*h/1e6),connected.size-2,'rooms linked',errors)
}
for(const d of [3800,4100,3600,3800])check(d)
