import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {afterEach,test} from 'node:test';
import {banyanPlan} from '../fixtures/banyan.ts';
import {willowPlan} from '../fixtures/willow.ts';
import {suggestPlates,WISHES} from '../packages/layout/sockets.ts';
import {planDxf} from '../packages/plan/cad.ts';
import {analyze,applyProposal} from '../packages/plan/engine.ts';
import type {Plan,Plate,Wall} from '../packages/plan/model.ts';
import {numberedPlates} from '../packages/plan/plate-order.ts';
import {plateProblems,plateSpot,roomAt} from '../packages/plan/plates.ts';
import {placeMarks,type Seat} from '../studio/export/marks.ts';
import {PAPERS,type PaperId,sheet} from '../studio/export/sheet.ts';
import {letter,wiring,type WiringOptions} from '../studio/export/wiring.ts';
import {plain,type Units,useUnits} from '../studio/units.ts';

afterEach(()=>useUnits('metric'));
const wired=(plan:Plan)=>{let i=0;return applyProposal(plan,suggestPlates(plan,WISHES,kind=>`${kind}-new-${++i}`),plan.revision);};
/** The same home with left and top changed over, so that it stands. */
const turned=(plan:Plan):Plan=>({...plan,items:[],walls:plan.walls.map(w=>({...w,start:{x:w.start.y,y:w.start.x},end:{x:w.end.y,y:w.end.x}})),rooms:plan.rooms.map(r=>({...r,anchor:{x:r.anchor.y,y:r.anchor.x}}))});
const willow=wired(willowPlan),banyan=wired(banyanPlan),tall=wired(turned(willowPlan));
const wall=(id:string,x:number,y:number,u:number,v:number):Wall=>({id,start:{x,y},end:{x:u,y:v},thickness:100});
const plate=(id:string,host:string,offset:number,more:Partial<Plate>={}):Plate=>({id,host,side:'positive',offset,height:300,modules:[{kind:'socket'}],...more});
/** One room of 1.5 by 1.5 m with this many plates on one wall. */
const closet=(count:number):Plan=>({revision:0,level:willowPlan.level,openings:[],rooms:[],items:[],walls:[wall('n',0,0,1500,0),wall('e',1500,0,1500,1500),wall('s',1500,1500,0,1500),wall('w',0,1500,0,0)],plates:Array.from({length:count},(_,i)=>plate(`p${i}`,'n',600+i*20))});
const make=(plan:Plan,options:Partial<WiringOptions>={})=>{const made=wiring(plan,analyze(plan),{paper:'a4',furniture:true,name:'Home',date:'1 January 2027',...options});assert.ok(made);return made;};
const plainText=(text:string)=>text.replaceAll('&quot;','"').replaceAll('&lt;','<').replaceAll('&amp;','&');
const texts=(svg:string)=>[...svg.matchAll(/<text (?:transform="translate\((\S+) (\S+)\) rotate\(-90\)"|x="(\S+)" y="(\S+)") font-size="(\S+?)"(?: text-anchor="(\w+)")?[^>]*>([^<]*)</g)].map(([,a,b,c,d,font,anchor='start',text=''])=>({text:plainText(text),x:Number(a??c),y:Number(b??d),size:Number(font),anchor,turn:a!==undefined}));
const marks=(svg:string)=>[...svg.matchAll(/<g data-mark="(\d+)">.*?<circle cx="(\S+)" cy="(\S+)" r="(\S+)" fill="(\S+?)".*?>(\d+)<\/text>/g)].map(([,id,x,y,r,fill,told])=>{assert.equal(id,told);return {number:Number(id),x:Number(x),y:Number(y),r:Number(r),dark:fill!=='#fff'};});
const entries=(svg:string)=>[...svg.matchAll(/<g data-entry="(\d+)">(.*?)<\/g>/g)].map(([,id,inner=''])=>({number:Number(id),said:texts(inner).map(({text})=>text)}));
const tags=(svg:string)=>[...svg.matchAll(/<g data-tag="(\w+)"><rect x="(\S+)" y="(\S+)" width="(\S+)" height="(\S+)"/g)].map(([,name='',x,y,w,h])=>({name,x:Number(x),y:Number(y),w:Number(w),h:Number(h)}));

/** What is right on every page of every home. */
function sound(plan:Plan,options:Partial<WiringOptions>={}){
  const {pages}=make(plan,options),order=numberedPlates(plan,analyze(plan)),[first]=pages;
  assert.ok(first);
  const all=marks(first.svg),listed=pages.flatMap(({svg})=>entries(svg)),wanted=order.map(({number})=>number);
  assert.deepEqual(all.map(({number})=>number),wanted,'every plate has one mark');
  assert.deepEqual(listed.map(({number})=>number),wanted,'every plate is in the list once, in order');
  for(const [i,{plate:{height,modules}}] of order.entries()){
    assert.equal(listed[i]?.said.at(-1),plain(height));
    assert.equal(all[i]?.dark,modules.some(({kind})=>kind==='switch'||kind==='fan'));
  }
  for(const [i,a] of all.entries()){
    assert.ok(a.x-a.r>=0&&a.y-a.r>=0&&a.x+a.r<=first.width&&a.y+a.r<=first.height,`mark ${a.number} is on the paper`);
    for(const b of all.slice(i+1))assert.ok(Math.hypot(a.x-b.x,a.y-b.y)>=a.r+b.r,`marks ${a.number} and ${b.number} are apart`);
  }
  for(const {svg,width,height} of pages){
    assert.ok(!/NaN|Infinity|undefined/.test(svg));
    for(const {text,x,y,size,anchor,turn} of texts(svg)){
      assert.ok(size>=2.2,`"${text}" can be read`);
      // Segoe UI needs less than .56 of its size for a letter on average.
      const long=[...text].length*size*.56,from=anchor==='middle'?-long/2:anchor==='end'?-long:0;
      const box=turn?[x-size,y-from-long,x,y-from]:[x+from,y-size,x+from+long,y];
      assert.ok(box[0]as number>=0&&box[1]as number>=0&&box[2]as number<=width&&box[3]as number<=height,`"${text}" is on the paper`);
    }
    // No entry of the list runs into the one below it, or into the note at the foot.
    const rows=[...svg.matchAll(/<g data-entry="\d+">(.*?)<\/g>/g)].map(([,inner=''])=>texts(inner));
    for(const [i,row] of rows.entries()){
      const x=row[1]?.x,next=rows[i+1],low=Math.max(...row.map(({y})=>y));
      assert.ok(low<height-10);
      if(next&&next[1]?.x===x)assert.ok(Math.min(...next.map(({y})=>y))-low>3);
    }
  }
  return pages;
}

for(const units of ['metric','feet'] as const satisfies readonly Units[])for(const paper of Object.keys(PAPERS) as PaperId[])test(`every plate has one mark and one line on ${PAPERS[paper].name}, in ${units}`,()=>{
  useUnits(units);
  for(const plan of [willow,banyan,tall])sound(plan,{paper});
});

test('the list of a large home goes on, and the paper lies or stands as it is told',()=>{
  const pages=sound(banyan);
  assert.ok(pages.length>1);assert.ok(entries(pages.at(-1)?.svg??'').length);assert.equal(marks(pages[1]?.svg??'').length,0);
  assert.match(pages[1]?.svg??'',/Switches and sockets, continued/);
  for(const {svg} of pages)assert.match(svg,/Positions and wishes only\. An electrician decides wires, loads and safety\./);
  assert.equal(pages.filter(({svg})=>svg.includes('data-sums')).length,1);
  for(const upright of [true,false])for(const {width,height} of sound(banyan,{upright}))assert.equal(height>width,upright);
  assert.ok((sound(tall)[0]?.height??0)>(sound(tall)[0]?.width??0),'a tall home stands');
});

test('the numbers go around each room, and are those of the CAD drawing',()=>{
  for(const plan of [willow,banyan])for(const unit of ['mm','in'] as const){
    const order=numberedPlates(plan,analyze(plan)),lines=planDxf(plan,analyze(plan),{unit}).split('\r\n'),told:string[]=[];
    for(let i=0;i<lines.length;i+=2)if(lines[i]==='0'&&lines[i+1]==='TEXT'&&lines[i+3]==='ELECTRICAL'){let j=i+2;while(lines[j]!=='1')j+=2;told.push(lines[j+1] as string);}
    useUnits(unit==='in'?'feet':'metric');
    assert.deepEqual(told,order.flatMap(({number,plate:{height}})=>[String(number),plain(height)]));
    const rooms=order.map(({face})=>face?.room?.name);
    assert.equal(rooms.filter((room,i)=>room!==rooms[i-1]).length,new Set(rooms).size,'no room comes twice');
  }
  // From the upper left corner, clockwise, and the higher one first.
  const four={...closet(0),plates:[plate('west','w',700),plate('low','n',400),plate('south','s',700,{side:'negative'}),plate('high','n',400,{height:1200}),plate('east','e',700,{side:'negative'}),plate('right','n',1200)]};
  assert.deepEqual(numberedPlates(four,analyze(four)).map(({plate:{id}})=>id),['high','low','right','east','south','west']);
});

test('every lamp with a switch has a letter on the plan that the list uses',()=>{
  for(const plan of [willow,banyan]){
    const pages=make(plan).pages,shown=tags(pages[0]?.svg??''),runs=new Set((plan.plates??[]).flatMap(({modules})=>modules.flatMap(({runs:own=[]})=>own)));
    assert.equal(shown.length,runs.size);assert.equal(new Set(shown.map(({name})=>name)).size,runs.size);
    const said=pages.flatMap(({svg})=>entries(svg)).map(({said:all})=>all.join(' ')).join(' ');
    for(const {name} of shown)assert.match(said,new RegExp(`[(\u00a0 ]${name}[,)]`));
    for(const tag of shown)for(const {x,y,r,number} of marks(pages[0]?.svg??''))assert.ok(Math.hypot(Math.max(tag.x-x,0,x-tag.x-tag.w),Math.max(tag.y-y,0,y-tag.y-tag.h))>=r,`${tag.name} and ${number}`);
    for(const [i,a] of shown.entries())for(const b of shown.slice(i+1))assert.ok(a.x+a.w<=b.x||b.x+b.w<=a.x||a.y+a.h<=b.y||b.y+b.h<=a.y,`${a.name} and ${b.name}`);
  }
  assert.deepEqual([0,7,8,13,23,24].map(letter),['A','H','J','P','Z','AA']);
  assert.match(plainText(make(willow).pages[0]?.svg??''),/switch for 3 ceiling lights/);
  assert.match(plainText(make(willow).pages[0]?.svg??''),/switch for Lamp on Nightstand\u00a0\(A\)/);
});

test('the sums count every use',()=>{
  const uses=(willow.plates??[]).flatMap(({modules})=>modules),count=(kind:string)=>uses.filter(use=>use.kind===kind).length;
  const sums=make(willow).pages.map(({svg})=>/<g data-sums="">(.*?)<\/g>/.exec(svg)?.[1]??'').flatMap(texts).map(({text})=>text).join(' ').replaceAll('\u00a0',' ');
  for(const [kind,name] of [['switch','switches'],['fan','fan controls'],['socket','sockets'],['power','power sockets'],['usb','USB chargers']] as const)assert.ok(sums.includes(`${count(kind)} ${name}`),`${name}: ${sums}`);
  assert.match(texts(make(closet(1)).pages[0]?.svg??'').map(({text})=>text).join('|'),/\|1\u00a0socket\|/);
});

test('one plate, many in a closet, and spaces without a name',()=>{
  for(const count of [1,2,12,40])assert.match(sound(closet(count))[0]?.svg??'',/>Space 1</);
});

test('marks at the edge of the drawing stay inside it',()=>{
  // All on the outside of a wall that ends at the edge, so each would like to be beyond it.
  const seats=Array.from({length:6},(_,i):Seat=>({x:i,y:1,nx:0,ny:-1,radius:2.1,room:undefined})),places=placeMarks(seats,{zone:[0,0,60,12],walls:[],keep:[]});
  for(const [i,a] of places.entries()){
    assert.ok(a.x>=2.1&&a.y>=2.1&&a.x<=57.9&&a.y<=9.9,`${a.x} ${a.y}`);
    for(const b of places.slice(i+1))assert.ok(Math.hypot(a.x-b.x,a.y-b.y)>=4.2);
  }
});

test('a plate that is no longer on free wall stays in the list, which says so',()=>{
  const door=willow.openings.find(({kind})=>kind==='door')??assert.fail(),[one,...rest]=willow.plates??[];
  assert.ok(one);
  const off={...willow,plates:[{...one,host:door.host,side:'positive' as const,offset:door.offset+Math.round(door.width/2)},...rest]};
  assert.ok(plateProblems(off,analyze(off)).some(({kind})=>kind==='off'));
  const says=(plan:Plan)=>make(plan).pages.some(({svg})=>svg.includes('Not on free wall'));
  sound(off);assert.ok(says(off));assert.ok(!says(willow));
  // The outside of a wall belongs to no room.
  const outside={...closet(2),plates:[plate('in','n',500),plate('out','n',500,{side:'negative'})]};
  assert.deepEqual(outside.plates.map(own=>!!roomAt(analyze(outside),plateSpot(outside,own))).toSorted(),[false,true]);
  assert.match(sound(outside)[0]?.svg??'',/Not in a room/);
});

test('names stay text, and long ones stay on the paper',()=>{
  const named=(name:string)=>({...willow,rooms:willow.rooms.map(room=>({...room,name}))}),evil='<b>A & "B"\u0007';
  const svg=make(named(evil),{name:'</svg><script>x</script>'}).pages.map(page=>page.svg).join('');
  assert.doesNotMatch(svg,/<script|<b>|url\(|href|<image/);assert.ok(!svg.includes('\u0007'));assert.match(svg,/&lt;b>A &amp; &quot;B&quot;/);
  for(const name of ['The large bedroom of our two youngest children and their cousins','我们在上海的新家平面图第二版','W'.repeat(60)])sound(named(name),{name});
});

test('without plates there is no such page, and sheet and CAD drawing are what they were before',()=>{
  // Made by the version before switches and sockets. A home without furniture, so that new pictures of it do not matter here.
  const hash=(text:string)=>createHash('sha256').update(text).digest('hex').slice(0,16),{plates:_,...bare}=closet(0),plan:Plan={...bare,rooms:[{id:'r',name:'Store',anchor:{x:750,y:750}}],openings:[{id:'d',host:'n',kind:'door',offset:300,width:700}]},view=analyze(plan);
  assert.equal(wiring(plan,view,{paper:'a4',furniture:true,name:'',date:''}),undefined);
  assert.equal(wiring({...plan,plates:[]},view,{paper:'a4',furniture:true,name:'',date:''}),undefined);
  const page=sheet(plan,view,{paper:'a4',furniture:true,measures:true,name:'Home',date:'1 January 2027'});
  assert.deepEqual([hash(page?.svg??''),hash(planDxf(plan,view,{unit:'mm'})),hash(planDxf(plan,view,{unit:'in'}))],['cdf9c44ccfc80173','bcfcd0357f41a371','33e154c91ebdbd32']);
  assert.doesNotMatch(planDxf(plan,view,{unit:'mm'}),/ELECTRICAL|electrician/);
});
